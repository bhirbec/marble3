#!/usr/bin/env node
// Plays the room from separate headless browsers and checks what two people would see: both
// join, each moves its own ball, they agree on the shared bodies, a late joiner gets the current
// state, a leaver's ball goes, a dropped connection comes back. Then it measures the room.
//
//   node room/checks/play.mjs [url] [out-dir]      from the repository root (it uses its playwright)
//
// Writes screenshots, a video per browser and results.json to out-dir.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const out = process.argv[3] ?? join(tmpdir(), 'marble3-room-check');
const profiles = process.env.ROOM_CHECK_PROFILES ?? join(out, 'profiles');
mkdirSync(out, { recursive: true });

const size = { width: 960, height: 540 };
const results = { url, at: new Date().toISOString(), checks: [], measurements: {} };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const check = (name, ok, detail = '') => {
  results.checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// One browser per player, each with a profile of its own: nothing is shared but the URL.
const sessions = [];
async function open(name) {
  const context = await chromium.launchPersistentContext(join(profiles, name), {
    headless: true,
    viewport: size,
    recordVideo: { dir: join(out, 'video', name), size },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  // A headless browser has no pointer to lock, and three says so on every key press.
  page.on('console', (message) => message.type() === 'error' && !message.text().includes('Pointer Lock') && errors.push(message.text()));
  const sockets = [];
  page.on('websocket', (socket) => sockets.push(socket.url()));
  await page.goto(`${url}/?debug`);
  await page.waitForFunction(() => globalThis.__room?.status === 'open', null, { timeout: 60_000 });
  const session = { name, context, page, errors, sockets };
  sessions.push(session);
  return session;
}
const room = (session, expression) => session.page.evaluate(`(() => { const r = globalThis.__room; return ${expression}; })()`);
const identity = (session) => room(session, '({ you: r.you, slot: r.slot, players: r.players, ids: r.ids() })');
const positions = (session) => room(session, 'Object.fromEntries(r.ids().map((id) => [id, r.shown(id)]))');
const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const hold = async (session, key, ms) => {
  await session.page.keyboard.down(key);
  await sleep(ms);
  await session.page.keyboard.up(key);
};
// The furthest apart two browsers draw any body they both know.
const disagreement = async (one, two) => {
  const [p, q] = await Promise.all([positions(one), positions(two)]);
  let worst = 0;
  for (const id of Object.keys(p)) if (q[id]) worst = Math.max(worst, distance(p[id], q[id]));
  return worst;
};
// Two browsers draw a moving body at slightly different moments, so they are compared once the
// world has come to rest: the same picture three times running.
const settled = async (one, two) => {
  let agreed = 0;
  let last = null;
  for (let i = 0; i < 80 && agreed < 3; i++) {
    await sleep(500);
    const now = await positions(one);
    const still = last && Object.keys(now).every((id) => last[id] && distance(now[id], last[id]) < 0.002);
    agreed = still && (await disagreement(one, two)) < 0.02 ? agreed + 1 : 0;
    last = now;
  }
  return agreed >= 3;
};

const world = await (await fetch(`${url}/world.json`)).json();
const stats = async () => (await fetch(`${url}/stats`)).json();
const home = Object.fromEntries(world.bodies.map((body) => [body.id, body.pos]));

try {
  // Two people open the same URL.
  const a = await open('a');
  const b = await open('b');
  await sleep(1500);
  const [ia, ib] = [await identity(a), await identity(b)];
  check('two browsers joined the one room as different players', ia.you !== ib.you && ia.slot !== ib.slot && ia.players === 2 && ib.players === 2,
    `ids ${ia.you}/${ib.you}, slots ${ia.slot}/${ib.slot}`);
  check('each sees the other\'s ball', ia.ids.includes(ib.you) && ib.ids.includes(ia.you));
  check('the socket is the page\'s own origin', a.sockets.every((socket) => socket === `${url.replace(/^http/, 'ws')}/ws`), a.sockets.join(' '));
  await a.page.screenshot({ path: join(out, '1-a-joined.png') });
  await b.page.screenshot({ path: join(out, '1-b-joined.png') });

  // A rolls; B watches A's ball move and its own stay put.
  const before = await positions(b);
  await hold(a, 'KeyD', 900);
  await sleep(1500);
  const after = await positions(b);
  check('A\'s input moves A\'s ball in B\'s browser', distance(before[ia.you], after[ia.you]) > 1, `${distance(before[ia.you], after[ia.you]).toFixed(2)} units`);
  check('and not B\'s ball', Math.hypot(before[ib.you][0] - after[ib.you][0], before[ib.you][2] - after[ib.you][2]) < 0.05);

  // Both charge the pyramid from their own sides, then must agree on where every crate ended up.
  const charge = async (session, me) => {
    for (let i = 0; i < 12; i++) {
      const at = (await positions(session))[me];
      // The view starts facing the centre; steer in world terms by turning the view toward the pyramid.
      await session.page.evaluate(([x, z]) => {
        const { camera } = globalThis.__room;
        camera.rotation.set(camera.rotation.x, Math.atan2(-x, -z), 0, 'YXZ');
      }, [0 - at[0], -6 - at[2]]);
      await hold(session, 'KeyW', 250);
    }
  };
  await Promise.all([charge(a, ia.you), charge(b, ib.you)]);
  await sleep(500);
  await a.page.screenshot({ path: join(out, '2-a-after-collision.png') });
  await b.page.screenshot({ path: join(out, '2-b-after-collision.png') });
  const same = await settled(a, b);
  check('the browsers settle on the same picture', same, `${(await disagreement(a, b)).toFixed(3)} units apart at most`);
  const knocked = await positions(a);
  const moved = world.bodies.filter((body) => distance(knocked[body.id], home[body.id]) > 0.2).length;
  check('the players moved shared bodies', moved >= 2, `${moved} of ${world.bodies.length} away from their start`);

  // A third browser arrives late: it must see the knocked pyramid, not the starting one.
  const c = await open('c');
  await sleep(1500);
  const late = await positions(c);
  const worst = Math.max(...world.bodies.map((body) => distance(late[body.id], knocked[body.id])));
  const lateMoved = world.bodies.filter((body) => distance(late[body.id], home[body.id]) > 0.2).length;
  check('a late joiner gets the current state', worst < 0.05 && lateMoved === moved, `${worst.toFixed(3)} units from what A sees, ${lateMoved} bodies away from their start`);
  check('and is counted', (await identity(a)).players === 3);
  await c.page.screenshot({ path: join(out, '3-c-late-join.png') });
  const ic = await identity(c);
  await c.context.close();
  sessions.splice(sessions.indexOf(c), 1);
  await sleep(1500);
  const left = await identity(a);
  check('leaving removes the ball for the others', left.players === 2 && !left.ids.includes(ic.you));

  // B's connection drops; the page reconnects by itself as a new player, and A sees the swap.
  await room(b, 'r.socket.drop()');
  await b.page.waitForFunction((old) => globalThis.__room.status === 'open' && globalThis.__room.you !== old, ib.you, { timeout: 30_000 });
  await sleep(1500);
  const [ra, rb] = [await identity(a), await identity(b)];
  check('a dropped connection rejoins as a new player', rb.you > ib.you && ra.players === 2 && ra.ids.includes(rb.you) && !ra.ids.includes(ib.you),
    `id ${ib.you} → ${rb.you}`);

  // Reset puts the shared bodies back for everyone.
  await a.page.keyboard.press('KeyR');
  await sleep(2500);
  const reset = await positions(b);
  const off = Math.max(...world.bodies.map((body) => distance(reset[body.id], home[body.id])));
  check('reset puts the shared bodies back in both browsers', off < 0.1, `${off.toFixed(3)} units from the start at most`);

  // Measurements: ten seconds with both balls rolling about.
  const sample = (session) => room(session, '({ at: performance.now(), bytesIn: r.socket.bytesIn, bytesOut: r.socket.bytesOut, snapshots: r.snapshots, frames: r.frames, rtt: r.socket.rtt, stale: r.remote.stale })');
  const [s0, t0] = [await stats(), await sample(a)];
  const roam = async (session) => {
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyW', 'KeyD', 'KeyS', 'KeyA']) await hold(session, key, 1200);
  };
  await Promise.all([roam(a), roam(b)]);
  const [s1, t1] = [await stats(), await sample(a)];
  const seconds = (t1.at - t0.at) / 1000;
  results.measurements.active = {
    seconds: +seconds.toFixed(1),
    players: s1.loop.players,
    bodies: s1.loop.bodies,
    serverTickRate: +s1.loop.tickRate.toFixed(2),
    serverSnapshotRate: +s1.loop.snapshotRate.toFixed(2),
    serverStepMicrosAvg: +s1.loop.stepMicrosAvg.toFixed(1),
    serverStepMicrosMax: s1.loop.stepMicrosMax,
    clientSnapshotsPerSecond: +((t1.snapshots - t0.snapshots) / seconds).toFixed(2),
    clientBytesInPerSecond: Math.round((t1.bytesIn - t0.bytesIn) / seconds),
    clientBytesOutPerSecond: Math.round((t1.bytesOut - t0.bytesOut) / seconds),
    serverBytesOutPerPlayerPerSecond: Math.round((s1.bytesOut - s0.bytesOut) / seconds / s1.loop.players),
    clientFramesPerSecond: +((t1.frames - t0.frames) / seconds).toFixed(1),
    pingMs: +t1.rtt.toFixed(1),
    staleSnapshots: t1.stale,
    snapshotsDroppedByServer: s1.snapshotsDropped,
    overruns: s1.loop.overruns,
    respawns: s1.loop.respawns,
    heapBytes: s1.heapBytes,
    sysBytes: s1.sysBytes,
  };
  check('physics and snapshots hold their rates under play',
    Math.abs(s1.loop.tickRate - world.tick) < world.tick * 0.05 && Math.abs(s1.loop.snapshotRate - world.snap) < world.snap * 0.1,
    `${s1.loop.tickRate.toFixed(1)} steps/s, ${s1.loop.snapshotRate.toFixed(1)} snapshots/s`);

  // At rest the room should cost almost nothing to listen to.
  await sleep(6000);
  const [q0, r0] = [await sample(a), await stats()];
  await sleep(5000);
  const [q1, r1] = [await sample(a), await stats()];
  results.measurements.atRest = {
    clientBytesInPerSecond: Math.round(((q1.bytesIn - q0.bytesIn) / (q1.at - q0.at)) * 1000),
    serverBytesOutPerPlayerPerSecond: Math.round(((r1.bytesOut - r0.bytesOut) / (q1.at - q0.at)) * 1000 / r1.loop.players),
  };

  // Key down to the ball being drawn 3 mm away, from rest, eight times.
  await room(a, 'r.latencies.length = 0');
  for (let i = 0; i < 8; i++) {
    await hold(a, i % 2 ? 'KeyS' : 'KeyW', 350);
    await sleep(4000); // until the ball is at rest again
  }
  const latencies = (await room(a, '[...r.latencies]')).map((ms) => Math.round(ms)).sort((p, q) => p - q);
  results.measurements.inputToMotionMs = { samples: latencies, median: latencies[latencies.length >> 1], drawnBackMs: await room(a, 'r.remote.delay') };
  check('a key press reaches the screen', latencies.length >= 4, `median ${latencies[latencies.length >> 1]} ms over ${latencies.length} presses`);

  await a.page.screenshot({ path: join(out, '4-a-end.png') });
  for (const session of sessions) check(`no page errors in browser ${session.name}`, session.errors.length === 0, session.errors.slice(0, 3).join(' | '));
} catch (error) {
  check('the run completed', false, String(error));
} finally {
  for (const session of sessions) await session.context.close();
  results.passed = results.checks.every((entry) => entry.ok);
  writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.measurements, null, 2));
  console.log(`${results.passed ? 'ALL PASSED' : 'FAILED'} → ${out}`);
  process.exit(results.passed ? 0 : 1);
}

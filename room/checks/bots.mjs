#!/usr/bin/env node
// Connects players that have no screen and roll about at random, to measure the room without a
// browser's rendering in the way: bytes and snapshots per player, and the round trip of a ping.
//
//   node room/checks/bots.mjs [url] [players] [seconds]
//
// One address may hold four connections (the server's -per-ip), so more players need more machines.
const url = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const count = Number(process.argv[3] ?? 2);
const seconds = Number(process.argv[4] ?? 20);
const socketUrl = `${url.replace(/^http/, 'ws')}/ws`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const stats = async () => (await fetch(`${url}/stats`)).json();

// mulberry32, seeded per bot: every run steers the same way, so two runs can be compared.
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const bots = Array.from({ length: count }, (_, index) => {
  const bot = { index, bytes: 0, snapshots: 0, rtts: [], seq: 0, open: false, gaps: [], last: 0 };
  const socket = new WebSocket(socketUrl);
  bot.socket = socket;
  socket.onmessage = (event) => {
    const now = performance.now();
    bot.bytes += event.data.length;
    const message = JSON.parse(event.data);
    if (message.t === 'welcome') bot.open = true;
    if (message.t === 'pong') bot.rtts.push(now - message.c);
    if (message.t === 's') {
      bot.snapshots++;
      if (bot.last) bot.gaps.push(now - bot.last);
      bot.last = now;
    }
  };
  socket.onclose = (event) => { bot.closed = event.code; };
  return bot;
});

await sleep(1500);
const joined = bots.filter((bot) => bot.open);
if (joined.length < count) console.log(`only ${joined.length} of ${count} joined (closed: ${bots.map((bot) => bot.closed ?? '-').join(' ')})`);
for (const bot of joined) {
  const next = random(bot.index + 1);
  let angle = next() * 2 * Math.PI;
  bot.turn = setInterval(() => { angle = next() * 2 * Math.PI; }, 700);
  bot.steer = setInterval(() => bot.socket.send(JSON.stringify({ t: 'in', seq: ++bot.seq, x: +Math.cos(angle).toFixed(3), z: +Math.sin(angle).toFixed(3), jump: next() < 0.01 })), 33);
  bot.ping = setInterval(() => bot.socket.send(JSON.stringify({ t: 'ping', c: performance.now() })), 500);
}
await sleep(3000); // let them get going before the window opens
const before = await stats();
for (const bot of joined) Object.assign(bot, { bytes: 0, snapshots: 0, rtts: [], gaps: [] });
const began = performance.now();
await sleep(seconds * 1000);
const elapsed = (performance.now() - began) / 1000;
const after = await stats();

const pick = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
const rtts = joined.flatMap((bot) => bot.rtts).sort((a, b) => a - b);
const gaps = joined.flatMap((bot) => bot.gaps).sort((a, b) => a - b);
const result = {
  url,
  players: joined.length,
  seconds: +elapsed.toFixed(1),
  bytesInPerPlayerPerSecond: Math.round(joined.reduce((sum, bot) => sum + bot.bytes, 0) / joined.length / elapsed),
  snapshotsPerPlayerPerSecond: +(joined.reduce((sum, bot) => sum + bot.snapshots, 0) / joined.length / elapsed).toFixed(2),
  snapshotGapMs: { median: +pick(gaps, 0.5).toFixed(1), p95: +pick(gaps, 0.95).toFixed(1), max: +gaps[gaps.length - 1].toFixed(1) },
  pingMs: { median: +pick(rtts, 0.5).toFixed(1), p95: +pick(rtts, 0.95).toFixed(1), max: +rtts[rtts.length - 1].toFixed(1) },
  server: {
    tickRate: +after.loop.tickRate.toFixed(2),
    snapshotRate: +after.loop.snapshotRate.toFixed(2),
    stepMicrosAvg: +after.loop.stepMicrosAvg.toFixed(1),
    stepMicrosMax: after.loop.stepMicrosMax,
    bodies: after.loop.bodies,
    inputsPerSecond: Math.round((after.inputsIn - before.inputsIn) / elapsed),
    snapshotsDropped: after.snapshotsDropped - before.snapshotsDropped,
    rateLimited: after.rateLimited - before.rateLimited,
    overruns: after.loop.overruns - before.loop.overruns,
    heapBytes: after.heapBytes,
    sysBytes: after.sysBytes,
  },
};
console.log(JSON.stringify(result, null, 2));
for (const bot of bots) bot.socket.close();
process.exit(0);

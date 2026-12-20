// node stills.mjs <dist> <shots.json> <outDir> <profile>
// Look development for a Marble3 scene: one JPEG per shot of shots.json,
//   { size: [cssW, cssH, scale], run: false, rest: [...], shots: [{ name, frame, pos, look, fov, aux }] }.
// A shot with no `pos` is taken through the scene's own camera (see youtube/docs/story.md).
// A scene with window.__scene.seek(frame) is put at each frame directly (authored motion only: no
// physics has run). With `run: true`, or a scene that cannot seek, the scene is run forward one step
// a frame as a take is, physics included, so shots must then be in frame order.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

const { launch, serve, shoot } = await import(
  pathToFileURL(process.env.SHORTKIT_CAPTURE_RUNTIME).href
)

const [dist, file, out, profile] = process.argv.slice(2)
const plan = JSON.parse(readFileSync(file, "utf8"))
const [w, h, scale] = plan.size ?? [432, 768, 2.5]
const [server, url] = await serve(dist)
const ctx = await launch({ profile, css: [w, h], scale })
const page = ctx.pages()[0] ?? (await ctx.newPage())
page.on("console", (m) => m.type() === "error" && console.error("page:", m.text()))
page.on("pageerror", (e) => console.error("page:", e.message))
await page.goto(url)
await page.waitForFunction(() => window.__scene?.ready(), null, { timeout: 30000 })
await page.evaluate(() => window.__vt.hold())
const seeks = !plan.run && (await page.evaluate(() => typeof window.__scene.seek === "function"))
if (!seeks) await page.evaluate(() => window.__scene.go())
// Where a dry run left what the physics moved, for a scene that takes it: sought frames then match the log.
if (seeks && plan.rest) await page.evaluate((r) => window.__scene.rest?.(...r), plan.rest)
mkdirSync(out, { recursive: true })
const cdp = await ctx.newCDPSession(page)
let at = 0
for (const s of plan.shots) {
  const started = Date.now()
  if (seeks) await page.evaluate((f) => window.__scene.seek(f), s.frame)
  else for (; at < s.frame - 1; at++) await page.evaluate(() => window.__vt.tick(1))
  await page.evaluate(([p, l, f, aux]) => (p && window.__scene.setCamera(p, l, f), aux && window.__scene.setAux?.(aux)), [s.pos ?? null, s.look ?? null, s.fov ?? null, s.aux ?? null])
  // A sought scene is drawn twice with time held: a shadow map or texture first used here is not in the first draw.
  if (seeks) for (let k = 0; k < 2; k++) await page.evaluate(() => window.__vt.step(0))
  else at += await page.evaluate(() => window.__vt.step(1).then(() => 1))
  writeFileSync(`${out}/${s.name}.jpg`, await shoot(cdp))
  console.log(`${s.name}: frame ${s.frame}, ${Date.now() - started} ms`)
}
await ctx.close()
server.close()

// node capture.mjs dry <dist> <out.json> <frames> <profile>     physics only: the scene's probe() every frame
// node capture.mjs take <dist> <camera.json> <outDir> <profile>  the same run filmed: one JPEG per 1/60 s step
// A Marble3 scene is a built page exposing window.__scene: ready(), go(), probe(), layout(), setCamera(pos, look, fov).
// Under the stepped clock frame N is always N/60 s of simulation, however long the machine takes to draw it.
//
// A story scene (youtube/docs/story.md) adds three things, each optional. `frames` 0 on a dry run asks the scene how long it
// is (layout().seconds), and its blind() is called first so a run nobody films draws nothing. In a take, camera.json's
// `size` [cssW, cssH, scale] is the window, `scene_frame` names the simulation step each picture is of (the steps
// between are run unfilmed: a cut, or a faster passage), and `aux` is handed to setAux() with each camera.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

const { launch, serve, shoot } = await import(
  pathToFileURL(process.env.SHORTKIT_CAPTURE_RUNTIME).href
)

const [mode, dist, a, b, profile] = process.argv.slice(2)
const cam = mode === "take" ? JSON.parse(readFileSync(a, "utf8")) : null
const [server, url] = await serve(dist)
const [w, h, scale] = cam?.size ?? [432, 768, 2.5]
const ctx = await launch({ profile, css: [w, h], scale })
const page = ctx.pages()[0] ?? (await ctx.newPage())
page.on("console", (m) => m.type() === "error" && console.error("page:", m.text()))
await page.goto(url)
await page.waitForFunction(() => window.__scene?.ready(), null, { timeout: 30000 })
await page.evaluate(() => window.__vt.hold())
const meta = await page.evaluate(() => ({
  size: [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio],
  gpu: (() => { const g = document.createElement("canvas").getContext("webgl2"); const e = g.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : null })(),
  layout: window.__scene.layout(),
}))
console.log(JSON.stringify({ size: meta.size, gpu: meta.gpu }))

const log = []
if (mode === "dry") {
  const frames = +b || Math.ceil(meta.layout.seconds * 60)
  await page.evaluate(() => (window.__scene.blind?.(), window.__scene.go()))
  for (let i = 0; i < frames; i++) {
    await page.evaluate(() => window.__vt.tick(1))
    log.push(await page.evaluate(() => window.__scene.probe()))
    if (i % 1800 === 0 && i) console.log(`step ${i}/${frames}`)
  }
  writeFileSync(a, JSON.stringify({ ...meta, frames, log }))
} else if (mode === "take") {
  mkdirSync(`${b}/frames`, { recursive: true })
  const cdp = await ctx.newCDPSession(page)
  // A camera with no `pos` is the scene's own: it moves itself, and only the steps to film are given.
  const pictures = cam.pos?.length ?? cam.scene_frame.length
  const aim = (i) => page.evaluate(([p, l, f, x]) => (p && window.__scene.setCamera(p, l, f), x && window.__scene.setAux?.(x)), [cam.pos?.[i] ?? null, cam.look?.[i] ?? null, cam.fov?.[i] ?? null, cam.aux?.[i] ?? null])
  await aim(0)
  await page.evaluate(() => window.__scene.go())
  let at = 0
  for (let i = 0; i < pictures; i++) {
    // Steps no picture is of run without a wait for the screen.
    const step = cam.scene_frame?.[i] ?? i
    if (step < at) throw new Error(`picture ${i} is of step ${step}, but the scene is already at ${at}: scene_frame must rise`)
    if (step > at) await page.evaluate(async (n) => { for (let k = 0; k < n; k++) await window.__vt.tick(1) }, step - at)
    // The camera for picture i is set before the step that draws it.
    await aim(i)
    await page.evaluate(() => window.__vt.step(1))
    at = step + 1
    const [shot, seen] = await Promise.all([shoot(cdp), page.evaluate(() => window.__scene.probe())])
    writeFileSync(`${b}/frames/${String(i).padStart(5, "0")}.jpg`, shot)
    log.push(seen)
    if (i % 120 === 0) console.log(`frame ${i}/${pictures}`)
  }
  writeFileSync(`${b}/take.json`, JSON.stringify({ ...meta, frames: pictures, log }))
} else {
  throw new Error(`unknown mode ${mode}`)
}
await ctx.close()
server.close()

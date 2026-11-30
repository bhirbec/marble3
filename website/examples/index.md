---
aside: false
pageClass: wm-gallery-page
---

# Examples

Every preview here is **the real engine, running in this page**: the site consumes `wasmotion`
as an npm package the way your app would, and nothing is a video. Previews start on their own as
you scroll to them and pause when you scroll away (two draw at a time, one on a phone). **Play**
opens the game on a page of its own, the whole window, with the controls in your hands.

<ExampleGallery />

Each example is one directory under
[`website/demos/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos) exporting `mount`,
the small contract these pages embed — its [README](https://github.com/bhirbec/wasmotion/blob/main/website/demos/README.md)
explains it. At its core every one is still the engine's whole integration story: build a world,
`start()` it, mount the element it returns.

---
aside: false
pageClass: wm-gallery-page
---

# Example gallery

Every scene here is **the real engine, running in this page**: the site consumes `wasmotion` as
an npm package the way your app would, and nothing is a video. They start on their own as you
scroll to them and pause when you scroll away (two draw at a time, one on a phone). The
<kbd>⤢</kbd> button takes one full screen — the same world, so nothing restarts — and in the
walkable ones hands you the controls: click to grab the mouse, <kbd>WASD</kbd> and
<kbd>Space</kbd>, or the stick and swipe-look on a phone; <kbd>Esc</kbd> or **Leave** brings it
back.

<ExampleGallery />

Each example is one directory under `website/demos/` exporting `mount`, the small contract the
gallery embeds — see [how an example is built](https://github.com/bhirbec/wasmotion/blob/main/website/demos/README.md).
At its core every one is still the engine's whole integration story: build a world,
`start()` it, mount the element it returns.

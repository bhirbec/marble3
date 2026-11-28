---
layout: home

hero:
  name: Wasmotion
  text: 3D games for the web
  tagline: A small TypeScript 3D game engine — Three.js rendering, Bullet physics, an FPS player with desktop and touch controls, voxel terrain, and a DOM HUD. No framework, no asset pipeline; a game is a function that returns an element.
  image:
    src: /logo.svg
    alt: Wasmotion
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Live examples
      link: /examples/
    - theme: alt
      text: Build an FPS →
      link: /tutorials/build-an-fps/01-world

features:
  - icon: 🎮
    title: A game is () => HTMLElement
    details: new FPS(), add entities, start(player) — you get back a container element. Mount it anywhere; disposeGame(el) tears everything down, physics included.
  - icon: 🧱
    title: Real physics, one import
    details: Bullet (via WASM) drives dynamic bodies, character motion, raycasts and collisions. Box, Sphere, convex hulls, static meshes, and a velocity-based character controller.
  - icon: 🕹️
    title: Desktop and touch, same game
    details: Pointer-lock WASD on desktop; a stick, swipe-look and jump button on phones. The Player picks the right controller by itself.
  - icon: ⛰️
    title: Voxel terrain
    details: Simplex-noise heightmaps with greedy block merging, and physics that streams in around moving entities instead of materializing the whole map.
  - icon: 🖥️
    title: HUD without a framework
    details: Slot-based screen chrome — score lines, bars, hints, banners, buttons, dialogs — plain DOM, styled inline, disposed with the game.
  - icon: 📦
    title: Small on purpose
    details: ~4k lines of TypeScript. Three.js and bullet-ts are peer dependencies; the engine ships zero static assets and zero CSS files.
---

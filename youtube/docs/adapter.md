# Marble3 adapter

A plan names a Vite scene and a director beside it. The scene uses the pinned Marble3 dependency
and exposes window.__scene with ready, go, probe, layout and setCamera. The director turns the dry
log into camera positions, captions, events and effects.

Run dry before make. The adapter builds the scene, runs the deterministic simulation twice and
requires identical logs. It then films one physics step per frame and requires the filmed log to
match the dry log. Product capture scripts live in youtube/capture; Studio33 supplies the browser
runtime, stepped clock, render, mix, QA, review and delivery.

youtube/examples/marble3/chain-machine is the minimal physics Short. A plan with cut film or short
uses adapter/story.py and the contract in story.md. The story examples preserve reusable scenes,
directors and rights records in this repository.

Use the shared CLI from the pinned toolkit:

    ./shorts --product-root PRODUCT/youtube marble3 dry PLAN --out SCRATCH
    ./shorts --product-root PRODUCT/youtube make marble3 PLAN --out ARTIFACT

For a loop, use end_card none and a supported loop/wrap music policy. The actual picture and audio
seam must pass the shared QA and creative playback review.

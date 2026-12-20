# Marble3 YouTube production

This folder owns Marble3-specific video knowledge: its Short adapter and capture, reusable story
scenes and plans, branding, scheduler prompt and asset provenance. Studio33 owns the renderer,
audio/music catalogue, QA, review, delivery, history and the neutral adapter contract.

Archive the Studio33 commit in toolkit.json and this product commit into a ticket's Assets folder.
Run the archived toolkit with this checkout explicitly:

    studio33/shorts/shorts --product-root ./youtube make marble3 PLAN --out ARTIFACT

The marble3 command exposes dry and preview through the same product root. Product plans resolve
scenes and directors beside the plan, so an archived product snapshot remains replayable.

The story examples use committed source and exact dependencies. The Abyss scene pins the public
repository commit that added marble3/camera; the npm marble3@0.5.0 package was checked on
2026-12-20 and does not export that module, so no package was silently published. The old generated
engine tarball is intentionally absent.

See assets/README.md before adding media and schedule/daily.prompt.txt for the inactive scheduler
handoff source. Final videos, frames, browser profiles, caches, logs and production histories remain
under Squad33's external artifact directory, never here.

# What this scene is made from

| Work | By | Source | Licence | Changes |
|---|---|---|---|---|
| The Milky Way panorama (`public/sky/milkyway/*.webp`) | ESO/S. Brunier | https://www.eso.org/public/images/eso0932a/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | cut into six cube faces at 1024 px, WebP (as in Marble3's asteroid-world example, `marble3/website/demos/asteroid-world/assets/milkyway`); turned to stand as an arch, dimmed, half desaturated and graded in `src/world/sky.ts` |
| Marble3, three.js and its post-processing passes, Bullet | their authors | npm `marble3@0.5.0`, `three@0.163.0` | MIT, MIT, zlib | none |
| The sky's shader | the Marble3 author | `marble3/website/demos/asteroid-world/sky.ts` | MIT | given a gain, a knee, a placement and a star layer that follows the photograph's band |

ESO asks that its credit be "clear and visible" and "not be hidden or disassociated from the image
footage": a line in a video's description is not enough (https://www.eso.org/public/outreach/copyright/,
read 2026-12-19). Every cut made from this scene shows `ESO / S. BRUNIER` on screen (the director's
titles). ESO's logo is not used and nothing here implies its endorsement.

Everything else in the scene is drawn by its own code: the terrain's heights and colours, the
capsule, the robot, the sign's pixel type, the dust. The marble on the capsule and the sign is
Marble3's logo (`marble3/website/public/logo.svg`), redrawn cell for cell.

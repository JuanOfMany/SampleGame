# TODO.md — ChronoCube 3D Implementation Plan

## Milestone 1: Pure Cube State Engine & Move Notation
- [x] Create `src/config.js` with sticker colors, inner plastic dark body color (`#111827`), animation duration (`0.18s`), camera defaults (`yaw: -0.65`, `pitch: 0.45`, `fov: 520`), and standard WCA move definitions (`U, U', D, D', L, L', R, R', F, F', B, B'`).
- [x] Implement `src/cube-math.js` with `createSolvedCube()`, `applyMove(cube, move)`, `applyAlgorithm(cube, notationString)`, `generateScramble(length = 20)` (avoiding redundant consecutive moves on the same axis), and `isSolved(cube)`.
- [x] Create `tests/run-tests.js` verifying: initial cube has 26 cubies and 54 stickers, `isSolved()` is `true` initially, rotating any face 4 times returns to solved, `R U R' U'` repeated 6 times returns to solved, and reversing a 25-move scramble solves the cube.
- [x] Run `node tests/run-tests.js` and check off Milestone 1.

## Milestone 2: 3D Perspective Renderer, Slice Animation & Camera Orbit
- [x] Create `index.html` and `style.css` with a sleek dark studio backdrop, centered full-height responsive `<canvas>`, and clean UI overlay bar.
- [x] In `src/renderer.js`, write only the camera math: rotate a point by yaw and pitch, and project it to the screen. Export it for Node and test it.
- [x] Add `buildFaces(cube, camera)`: visible faces in drawing order, using 3 slabs farthest to nearest, and cubies farthest to nearest inside each slab. Put each sticker right after its dark face. Test that a solved cube at the default camera shows 27 stickers.
- [x] Add `render(ctx, cube, camera)`: draw those faces with lighting and rounded stickers, scaled by devicePixelRatio.
- [x] In `src/main.js`, draw a solved cube on page load and on resize. Test with a fake canvas that something is actually drawn.
- [x] Support smooth intermediate slice rotation rendering (`activeTurn = { axis, layer, dir, progress }`) so turning layers animate fluidly in 3D without z-fighting glitches.
- [x] Implement background click-and-drag camera orbit (and Right-Click drag orbit) + mouse wheel zoom in `src/main.js`.
- [x] Run `node tests/run-tests.js` and check off Milestone 2.

## Milestone 3: Intuitive Sticker Click-and-Drag & Keyboard Controls
- [ ] Implement exact 2D point-in-polygon hit testing against rendered sticker quads on `mousedown`.
- [ ] Implement 2D-to-3D drag axis resolution in `src/cube-math.js` (`resolveDragToMove(cubiePos, normal, screenTangentU, screenTangentV, dragDx, dragDy)`): maps the user's screen drag vector onto the two perpendicular face tangents to trigger the exact expected slice turn (`U, D, L, R, F, B, M, E, S` and primes).
- [ ] Add move queueing so fast consecutive drags or keyboard shortcuts (`U, D, L, R, F, B` + `Shift` for prime, `Z` for Undo) execute cleanly without dropping inputs.
- [ ] Add unit tests in `tests/run-tests.js` testing `resolveDragToMove` across multiple camera angles and sticker normals.
- [ ] Run `node tests/run-tests.js` and check off Milestone 3.

## Milestone 4: Scramble, Solve Flow, Timer, Undo/Redo & Synth Audio
- [ ] Add top HUD controls: **Scramble** button (`20`-move animated scramble), **Reset** button, **Undo (`Ctrl+Z` / `Z`)** & **Redo (`Y`)** buttons, live **Move Counter**, and **Inspection/Solve Timer** (starts automatically on the first move after a scramble and stops the instant `isSolved(cube)` becomes `true`).
- [ ] Create `src/audio.js` using Web Audio API to synthesize tactile plastic-click/snap sounds on every slice rotation, a subtle scramble cascade sound, and a celebratory victory chord on solve (with a Mute `M` toggle button).
- [ ] Add unit tests in `tests/run-tests.js` verifying Undo/Redo history stack consistency and timer/solved-state transitions.
- [ ] Run `node tests/run-tests.js` and check off Milestone 4.

## Milestone 5: Solved Celebration, Personal Best Records & Visual Polish
- [ ] Add a celebratory particle burst + glowing pulse animation when the player solves a scrambled cube, along with a clean **Solved Summary Modal** displaying Solve Time, Total Moves, Turns Per Second (TPS), and Best Time (`localStorage` key `chronocube_best_time`).
- [ ] Add a subtle **2D Unfolded Net Mini-Map** toggle in the bottom-right corner (helpful for inspecting the back faces without orbiting) and a collapsible **Controls & Notation Help** popover.
- [ ] Run full end-to-end simulation tests in `tests/run-tests.js` (simulating scramble -> undo/redo -> solve -> high score state) to verify zero errors.
- [ ] Run `node tests/run-tests.js` and check off Milestone 5.
# AGENTS.md - Technical Specification: ChronoCube 3D

## 1. Tech Stack
- Vanilla ES2022 JavaScript, HTML5 and CSS3. No TypeScript, bundlers, npm packages or CDNs.
- Graphics: Canvas 2D API with a custom 3D perspective projection.
- Audio: Web Audio API only, no sound files.
- Storage: localStorage keys `chronocube_best_time` and `chronocube_muted`. Wrap all access in try/catch.
- Tests: Node.js built-in `assert`, run with `node tests/run-tests.js`.
- Must run from `file://`. Do NOT use `<script type="module">`. Load scripts in this order:
  `src/config.js` -> `src/cube-math.js` -> `src/audio.js` -> `src/renderer.js` -> `src/main.js`
- Attach each module to `window.CubeApp` in the browser, and export it with `if (typeof module !== "undefined") module.exports = ...` for Node.

## 2. Cube State and Rotation (`src/cube-math.js`)
- This file must have no DOM, window or canvas references.
- Right-handed coordinates:
  - `+X` Right, Red `#ef4444`. `-X` Left, Orange `#f97316`
  - `+Y` Up, White `#f8fafc`. `-Y` Down, Yellow `#facc15`
  - `+Z` Front, Green `#22c55e`. `-Z` Back, Blue `#3b82f6`
- 26 cubies: every `pos: { x, y, z }` with values -1, 0 or 1, except the hidden core (0,0,0). Face centers ARE included.
- Each cubie has `stickers: [{ color, normal: { x, y, z } }]`. There are 54 stickers in total.
- A turn rotates both `pos` and every sticker `normal` of the cubies in that layer.
- Rotation by +90 degrees:
  - Around X: `(x, y, z) -> (x, -z, y)`
  - Around Y: `(x, y, z) -> (z, y, -x)`
  - Around Z: `(x, y, z) -> (-y, x, z)`
  - For -90 degrees, apply the +90 formula 3 times.
- Add `+ 0` to every rotated value so `-0` becomes `0`.
- Moves (a prime reverses the sign, a 2 applies the move twice):
  - `R`: layer x = 1, -90 around X
  - `L`: layer x = -1, +90 around X
  - `U`: layer y = 1, -90 around Y
  - `D`: layer y = -1, +90 around Y
  - `F`: layer z = 1, -90 around Z
  - `B`: layer z = -1, +90 around Z
  - `M`: layer x = 0, +90 around X
  - `E`: layer y = 0, +90 around Y
  - `S`: layer z = 0, -90 around Z
- Accept primes and doubles (`R2`) for all nine moves.
- `isSolved(cube)` is true when, for each of the 6 normals, all 9 stickers have the same color.

## 3. Mouse Controls
- On mousedown over a sticker, record `cubiePos`, `faceNormal` and the mouse position.
- After 12px of movement, choose the turn:
  1. Project the two tangent axes of `faceNormal` to screen space and normalize both.
  2. Pick the tangent with the larger absolute dot product with the drag vector.
  3. Flip that tangent if its dot product is negative.
  4. Rotation axis = `cross(faceNormal, tangent)`. Its sign gives the direction (+90 or -90).
  5. Layer = the `cubiePos` value on that axis.
- Dragging the empty background, or right-dragging anywhere, orbits the camera. Clamp pitch to -1.35..1.35. Disable the right-click menu on the canvas.
- Hit-test with point-in-polygon in CSS pixels, not device pixels.
- `hitTestSticker` takes an optional `margin` (CSS px, default 0). Exact point-in-polygon hits are unchanged; if the point is inside no sticker but within `max(margin, 0.2 * longest projected sticker edge)` of the nearest sticker polygon, that sticker is returned, so a drag starting on the dark gap between stickers turns a layer instead of orbiting. Polygons are never enlarged. `stickerAt` in main.js passes margin 20 for touch/pen and 6 for mouse; hover and pointerdown both use it.

## 4. Rendering (`src/renderer.js`)
- Scale the canvas by `devicePixelRatio`. Screen Y points down, so flip Y when projecting.
- The idle cube fills about 60% of the smaller canvas side.
- Drawing order: split the cube into 3 slabs along the turning axis (any axis when idle). Draw the slabs farthest to nearest from the camera. Skip faces pointing away from the camera.
- Draw each sticker immediately after its own dark face. Never sort stickers separately.
- Cubies are 0.96 units wide with body color `#111827`. Stickers are 0.84 units wide with rounded corners.
- Lighting: `brightness = 0.78 + 0.22 * dot(normal, lightDir)`.
- Highlight the hovered sticker with a `rgba(255,255,255,0.45)` border.
- Do not use shadowBlur on cube faces; it is slow.

## 5. Required Tests
- From solved, a clockwise move sends stickers like this. R: Front to Up. L: Front to Down. U: Front to Left. D: Front to Right. F: Up to Right. B: Up to Left. M: Front to Down. E: Front to Right. S: Up to Right.
- Every move followed by its prime returns to solved.
- `R U R' U'` repeated 6 times returns to solved.
- `R U` repeated first returns to solved after exactly 105 repeats.
- A scramble followed by its inverse returns to solved.
- `resolveDragToMove()` gives the right move from several camera angles.
- From Milestone 2 on: load all scripts with a fake canvas and page, run 300 frames, press keys, drag the mouse, and fail on any error.

## 6. Unattended Rules
- Work through TODO.md from top to bottom. When an item is finished, reread AGENTS.md and TODO.md and start the next one right away. Do not stop, summarize or ask questions while any `- [ ]` item is left.
- If there are uncommitted changes at the start, an earlier session was interrupted. Continue from them.
- Run `node tests/run-tests.js` before finishing, if it exists. All tests must pass.
- When the item works, change it to `- [x]`, then run `git add -A` and `git commit` with a clear message.
- After 3 failed attempts, change the item to `- [!]`, explain why in BLOCKED.md, make sure the tests still pass, and commit.
- Never delete, skip or weaken a test.
- After each commit, push the current branch. If it has no upstream, use `git push -u origin <branch>`. Never force-push, delete remote branches, or discard work you did not create. Never use the internet except for git push and gh pr or edit files outside this folder.- Shell access is limited. Use your built-in read, glob, grep and edit tools for files. Use the shell only for node, git and gh pr. If a command is denied, do not retry it; use another way.

- Keep thinking short. Write files in pieces of under 150 lines, saving each piece before starting the next.

- When a task is finished and all tests pass, open a pull request into main with `gh pr create --base main --title ... --body ...`. If one is already open for this branch, just push. Never push to main or merge a pull request; the user does that.

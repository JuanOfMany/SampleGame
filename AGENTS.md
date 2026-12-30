# AGENTS.md — Technical Specification: 3D Interactive Rubik's Cube

## Project Overview
Build **ChronoCube 3D**, a smooth 60 FPS interactive 3D Rubik's Cube web app playable directly in Chrome via `index.html` (and testable via Node.js).

## Critical Architecture Rules
1. **No Build Tools & `file://` Safe:**
   - Do NOT use `type="module"` `<script>` tags or external CDN dependencies (no Three.js CDN) so `index.html` runs offline via `file://` without CORS issues.
   - Structure `src/*.js` to attach cleanly to `window.CubeApp` in the browser while exporting via `if (typeof module !== "undefined") module.exports = ...` for Node.js `tests/run-tests.js`.
   - Load scripts in strict order in `index.html`: `config.js` -> `cube-math.js` -> `audio.js` -> `renderer.js` -> `main.js`.
2. **Exact Integer State Representation (`src/cube-math.js`):**
   - Represent the cube as 26 non-center cubies, each with integer coordinates `pos: { x, y, z }` where `x, y, z ∈ {-1, 0, 1}` (excluding `(0,0,0)`), and a list of colored stickers, each with a `color` and an outward unit normal vector `normal: { x, y, z }`.
   - Standard Western color scheme:
     - `+Y` (Up / Top): White (`#f8fafc`)
     - `-Y` (Down / Bottom): Yellow (`#facc15`)
     - `+Z` (Front): Green (`#22c55e`)
     - `-Z` (Back): Blue (`#3b82f6`)
     - `+X` (Right): Red (`#ef4444`)
     - `-X` (Left): Orange (`#f97316`)
   - Applying a 90° move (`U, U', D, D', L, L', R, R', F, F', B, B', M, E, S`) rotates matching cubies' `pos` and sticker `normal` vectors by exact integer 90° rotation matrices—zero floating-point drift.
   - `isSolved(state)`: returns `true` iff on every one of the 6 faces (`+X, -X, +Y, -Y, +Z, -Z`), all 9 stickers sharing that outward normal have the exact same color.
   - `src/cube-math.js` must have ZERO `window`, `document`, or `canvas` dependencies so `node tests/run-tests.js` runs in milliseconds.
3. **3D Projection & Click-and-Drag Picking (`src/renderer.js` & `src/main.js`):**
   - Render using HTML5 Canvas 2D perspective projection with camera `yaw` and `pitch` angles, backface culling (skip faces pointing away from camera), and painter's algorithm depth sorting (sort visible sticker quads back-to-front by average camera-space Z).
   - Store the projected 2D screen polygon (`[{x, y}, ...]`), cubie `pos`, and sticker `normal` for every rendered sticker each frame so mouse hit-testing uses exact 2D point-in-polygon detection.
   - **Mouse Interaction Rules:**
     - **Click & drag on a sticker:** Once mouse moves `> 10px`, project the 2D screen drag vector `(dx, dy)` onto the two 3D tangent axes lying in the plane of the clicked sticker's `normal` (projected to 2D screen space). Pick the tangent axis with the larger dot product to determine the exact slice (`axis: 'x'|'y'|'z'`, `layer: -1|0|1`, and `dir: 1|-1`), and smoothly animate the 90° turn over `0.18s` before committing the integer state update.
     - **Click & drag on empty background (or Right-Click drag anywhere):** Smoothly orbit camera `yaw` and `pitch`.
4. **Verification & Git Discipline:**
   - Every milestone must expand and pass `node tests/run-tests.js` using Node's built-in `assert` module before committing.
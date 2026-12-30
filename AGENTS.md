# AGENTS.md — Technical Specification & Engineering Rules

## Project Overview
Build **Neon Protocol**, a 60 FPS top-down 2D twin-stick arena survival shooter playable directly in Chrome via `index.html` (and testable via Node.js).

## Critical Architecture Rules
1. **No Build Tools & File-Protocol Safe:**
   - Do NOT use `type="module"` `<script>` tags if opening `index.html` over `file://` causes CORS errors—OR structure `src/*.js` so they attach cleanly to a global `window.Game` namespace in the browser while exporting via `if (typeof module !== "undefined") module.exports = ...` for Node.js `tests/run-tests.js`.
   - Load scripts in strict dependency order in `index.html`: `config.js` -> `logic.js` -> `audio.js` -> `renderer.js` -> `main.js`.
2. **Strict Logic / Rendering Separation:**
   - `src/config.js`: All tunable gameplay constants (arena size `1280x720`, player speed `280 px/s`, dash speed `760 px/s`, dash duration `0.16s`, dash cooldown `1.8s`, weapon stats, enemy stats, upgrade definitions).
   - `src/logic.js`: 100% pure functions and deterministic state updates (`dt` clamped to max `0.05s`). Zero `document`, `window`, `canvas`, or `AudioContext` references allowed in `src/logic.js` so `node tests/run-tests.js` runs in milliseconds.
   - `src/audio.js`: Self-contained Web Audio API procedural synthesizer (`AudioContext` initialized lazily on first user click/keypress; includes `muted` flag).
   - `src/renderer.js`: All HTML5 Canvas 2D drawing routines (neon grid, arena pillars/cover, glowing entities, telegraph lines, floating damage text, particles, HUD bars, modal cards).
   - `src/main.js`: Input listeners (WASD/Arrows, Mouse move/down/contextmenu, Space, E, Escape), `requestAnimationFrame` loop, state transitions (`TITLE`, `PLAYING`, `LEVEL_UP`, `PAUSED`, `GAME_OVER`), and `localStorage` high score persistence (`neon_protocol_best`).
3. **Zero External Assets:**
   - No external PNGs, MP3s, fonts, or CDN links. Everything is drawn with Canvas 2D primitives and synthesized with Web Audio oscillators/noise buffers.
4. **Verification & Git Discipline:**
   - Every milestone must add concrete assertions to `tests/run-tests.js` using Node's built-in `assert` module.
   - Run `node tests/run-tests.js` after every code change. Never commit failing tests.
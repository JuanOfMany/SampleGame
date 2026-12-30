# Overnight Game Dev Roadmap: Neon Arena Brawler

Build a polished, playable 2D top-down arena brawler/shooter using vanilla HTML5 Canvas, CSS, and modular ES6 JavaScript (`index.html`, `style.css`, `src/`).

## Rules for Every Milestone
- Zero external image or audio file dependencies (render crisp procedural vector/canvas shapes, glowing particles, and Web Audio API synth sound effects).
- Keep pure game math, collision, and wave-spawning logic in `src/logic.js` so it can be unit-tested via Node.js (`node tests/run-tests.js`).
- After completing each milestone: run `node tests/run-tests.js`, check off the items in `TODO.md`, and run `git add . && git commit -m "Milestone X: ..."`.

## Milestones
- [ ] **Milestone 1: Core Engine & Player Movement** — Create `index.html`, `style.css`, `src/main.js`, and `src/logic.js`. Implement a responsive 1280x720 (auto-scaling) dark neon grid arena, smooth WASD/Arrow movement with dashing (`Space` + cooldown bar), mouse-aimed twin-stick reticle, and a `node tests/run-tests.js` test verifying player bounds and dash cooldown math.
- [ ] **Milestone 2: Combat, Projectiles & Enemy AI** — Add primary fire (left-click rapid plasma bolts) and a secondary AoE Nova blast (`Right-Click` or `E` with cooldown). Add 3 distinct enemy archetypes (Fast Rusher, Tanky Brute, Ranged Sniper) with wave spawning, hit-flash feedback, and unit tests for circle-circle collision and damage calculation.
- [ ] **Milestone 3: Juicy Game Feel & Procedural Audio** — Add screen shake on explosions, particle bursts on enemy death, floating damage numbers, XP/gem pickups with magnetic pull, and a zero-dependency Web Audio API sound synthesizer (`src/audio.js`) for pew, dash, explosion, and level-up chimes (with a mute toggle button).
- [ ] **Milestone 4: Roguelite Upgrades & Boss Wave** — Add an XP bar and a pause-overlay upgrade picker every level-up (choose 1 of 3 random cards: Multishot, Piercing Rounds, Move Speed, Fire Rate, Nova Radius, Max HP). Add a Mini-Boss every 5th wave with telegraphed dash/bullet-ring attacks.
- [ ] **Milestone 5: Polish, Title Screen & Local High Score** — Add a sleek Title Screen ("PLAY"), Pause menu (`ESC`), Game Over summary screen (waves survived, enemies defeated, accuracy %), `localStorage` persistent high score, and a final `node tests/run-tests.js` verification pass.
# TODO.md — Neon Protocol Implementation Plan

## Milestone 1: Foundation, Arena Obstacles & Player Movement
- [ ] Create `index.html` and `style.css` (dark `#0b0e14` background, centered responsive `1280x720` canvas with crisp aspect-ratio scaling and custom crosshair cursor).
- [ ] Create `src/config.js` with arena dimensions (`1280x720`), 4 symmetric tactical cover pillars, and player constants (`radius: 16`, `maxHp: 100`, `speed: 280`, `dashSpeed: 760`, `dashDuration: 0.16`, `dashCooldown: 1.8`, `invulnAfterHit: 0.6`).
- [ ] Implement `src/logic.js` core state factory (`createGameState()`), WASD/Arrow movement with diagonal normalization, circle-vs-rectangle sliding collision against arena walls and the 4 cover pillars, and Spacebar dash with cooldown + brief invulnerability frames.
- [ ] Implement `src/renderer.js` and `src/main.js` to render the arena floor grid, cover pillars, player ship oriented toward mouse aim, aim laser sight, and top-left HP + Dash cooldown HUD.
- [ ] Create `tests/run-tests.js` testing: diagonal speed normalization, arena wall clamping, pillar collision push-out, and dash cooldown/duration state transitions.
- [ ] Run `node tests/run-tests.js`, mark Milestone 1 complete, and commit (`git add . && git commit -m "feat: milestone 1 core arena, pillars, and player movement"`).

## Milestone 2: Twin-Stick Weapons, Projectiles & Cover Blocking
- [ ] Add Primary Fire (Left-Click hold): rapid plasma bolts (`speed: 780`, `fireRate: 6.5/s`, `damage: 18`, `radius: 5`) spawned from the player's barrel toward the cursor.
- [ ] Add Secondary Ability — EMP Nova (`Right-Click` or `E`): expands a shockwave ring (`radius: 170`, `damage: 55`, `knockback: 320`, `cooldown: 5.0s`) around the player that damages/pushes enemies and destroys enemy projectiles.
- [ ] Implement projectile movement, lifetime expiration, and wall/pillar impact destruction in `src/logic.js`.
- [ ] Add unit tests in `tests/run-tests.js` verifying fire-rate throttling, EMP Nova cooldown + AoE radius filtering, and projectile-pillar collision removal.
- [ ] Run `node tests/run-tests.js`, mark Milestone 2 complete, and commit (`git add . && git commit -m "feat: milestone 2 primary plasma fire and EMP nova"`).

## Milestone 3: Enemy Archetypes, Wave Director & AI Behaviors
- [ ] Implement 3 distinct enemy types in `src/config.js` and `src/logic.js`:
  1. **Stalker (Rusher):** Fast crimson triangle (`hp: 36`, `speed: 195`, `damage: 14`, `xp: 12`) that chases the player directly.
  2. **Bruiser (Tank):** Heavy amber hexagon (`hp: 130`, `speed: 95`, `damage: 26`, `xp: 30`, knockback resistant) that advances steadily.
  3. **Rail-Sniper (Ranged):** Violet diamond (`hp: 54`, `speed: 120`, `preferredRange: 360`, `xp: 22`) that keeps distance, projects a `0.9s` warning laser line, and fires a fast sniper bolt (`speed: 560`, `damage: 20`).
- [ ] Implement wave spawning director: spawns enemies along safe edge portals outside a `260px` safety radius around the player, scaling wave budget and enemy mix every wave (`wave 1, 2, 3...`).
- [ ] Add enemy-vs-pillar collision, enemy-vs-enemy soft separation (so enemies don't stack into a single pixel), hit-flash timers, and player damage/invulnerability handling.
- [ ] Add unit tests in `tests/run-tests.js` verifying safe spawn distance from player, sniper telegraph -> fire state machine, and wave progression triggers.
- [ ] Run `node tests/run-tests.js`, mark Milestone 3 complete, and commit (`git add . && git commit -m "feat: milestone 3 enemy archetypes, sniper telegraphs, and wave director"`).

## Milestone 4: Juicy Game Feel, XP Gems & Web Audio Synthesizer
- [ ] Add XP shard drops on enemy death with magnetic pull when within `130px` of the player, combo kill multiplier timer (`2.5s` window), floating damage numbers, explosion particle bursts, and directional screen shake.
- [ ] Create `src/audio.js` using Web Audio API (`OscillatorNode` + `BiquadFilterNode` + white-noise bursts) for distinct sound effects: plasma shot, EMP shockwave, enemy hit, enemy explosion, XP pickup chime (pitch scales with combo), dash whoosh, and level-up fanfare.
- [ ] Add top-right HUD elements: Wave counter, Score + Combo badge, and a clickable Mute (`M` key) toggle icon.
- [ ] Add unit tests in `tests/run-tests.js` verifying XP magnet attraction, combo decay/increment math, and level-up threshold scaling.
- [ ] Run `node tests/run-tests.js`, mark Milestone 4 complete, and commit (`git add . && git commit -m "feat: milestone 4 juice, xp magnets, combos, and synth audio"`).

## Milestone 5: Roguelite Level-Up Upgrades & Wave-5 Boss
- [ ] Implement `LEVEL_UP` pause state when XP fills: present 3 non-duplicate upgrade cards selectable via click or keys `1`, `2`, `3`:
  - **Split Barrel:** +1 projectile per shot (with slight spread)
  - **Overclocked Core:** +20% fire rate & +15% projectile speed
  - **Phase Rounds:** Projectiles pierce +1 additional enemy
  - **Thruster Mod:** +15% move speed & -20% dash cooldown
  - **Capacitor Surge:** +35% EMP Nova radius & -20% EMP cooldown
  - **Nanite Plating:** +25 Max HP & heal 35 HP immediately
- [ ] Implement **Dreadnought Boss** every 5th wave (`hp: 650 * (wave/5)`, `radius: 34`): alternates between a telegraphed charge dash and a 12-projectile radial bullet spiral. Render a dedicated Boss HP bar at the bottom of the arena.
- [ ] Add unit tests in `tests/run-tests.js` verifying unique 3-card upgrade rolls, upgrade stat stacking (multishot + piercing), and Boss wave spawning on wave 5.
- [ ] Run `node tests/run-tests.js`, mark Milestone 5 complete, and commit (`git add . && git commit -m "feat: milestone 5 roguelite upgrade cards and wave-5 dreadnought boss"`).

## Milestone 6: Title Screen, Pause Menu, Game Over Summary & Final QA
- [ ] Implement polished `TITLE` overlay (animated background grid, controls legend: `WASD` Move, `Mouse` Aim/Shoot, `Right-Click/E` EMP, `Space` Dash, `M` Mute, `ESC` Pause, Best Score display, and `START RUN` button).
- [ ] Implement `PAUSED` (`ESC`) overlay with Resume and Restart buttons, and `GAME_OVER` summary card showing Waves Cleared, Enemies Defeated, Shots Fired / Accuracy %, Max Combo, New High Score badge (`localStorage`), and `PLAY AGAIN` button.
- [ ] Run full end-to-end simulation test in `tests/run-tests.js` (simulating 600 ticks of movement, shooting, enemy spawning, leveling up, and game over) to guarantee zero runtime exceptions.
- [ ] Run `node tests/run-tests.js`, mark Milestone 6 complete, and commit (`git add . && git commit -m "feat: milestone 6 title screen, pause/gameover UI, and final QA"`).
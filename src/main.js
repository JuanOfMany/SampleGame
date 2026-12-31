// src/main.js — Bootstrap: canvas sizing, resize handling, drawing.
(function () {
  "use strict";

  // start(app) builds the game on an injected app object so tests can pass a
  // fake canvas/page. app = { window, document, config, cubeMath, renderer }.
  function start(app) {
    const canvas = app.document.getElementById("cube-canvas");
    const ctx = canvas.getContext("2d");
    const state = {
      cube: app.cubeMath.createSolvedCube(),
      camera: app.renderer.buildCamera(),
      hover: null,      // { cubie, normal } of the hovered sticker
      activeTurn: null, // { axis, layer, dir, progress } while a slice animates
      moveQueue: [],    // pending { move, kind } entries (Milestone 3)
      history: [],      // applied moves, oldest first (undo stack)
      redoStack: [],    // undone moves, most recent last (redo stack)
      moves: 0,         // live move counter (player moves only)
      // Solve timer: armed after a scramble, started by the first player
      // move, stopped the instant the cube is solved again.
      timer: { armed: false, running: false, startMs: 0, elapsedMs: 0 },
      // True while the cube is solved; the unsolved -> solved transition is
      // what triggers the victory chord and the solved summary.
      wasSolved: true,
      muted: false,     // sound off flag (persisted via audio.setMuted)
      // Solved celebration effects (Milestone 5): a particle burst and an
      // expanding glow ring, both drawn in screen space over the cube.
      particles: [],    // { x, y, vx, vy, life, maxLife, size, color }
      pulse: null,      // { life, maxLife, maxRadius } while the ring expands
      width: 0,
      height: 0,
      dpr: 1,
    };

    function resize() {
      const rect = canvas.getBoundingClientRect();
      state.dpr = app.window.devicePixelRatio || 1;
      state.width = Math.max(1, Math.floor(rect.width));
      state.height = Math.max(1, Math.floor(rect.height));
      // Backing store is CSS pixels * dpr; render() works in CSS pixels.
      canvas.width = Math.floor(state.width * state.dpr);
      canvas.height = Math.floor(state.height * state.dpr);
      draw();
    }

    function draw() {
      app.renderer.render(
        ctx,
        state.cube,
        state.camera,
        state.width,
        state.height,
        state.dpr,
        state.hover,
        state.activeTurn
      );
      drawCelebration();
    }

    // ---- HUD: move counter, solve timer (Milestone 4) ----
    // HUD elements are optional: when an id is missing (e.g. in tests with a
    // minimal fake document) the wiring is skipped and the state still tracks
    // everything, so the logic stays testable without a DOM.

    let moveCounterEl = null;
    let timerEl = null;

    function nowMs() {
      const w = app.window;
      if (w.performance && typeof w.performance.now === "function") {
        return w.performance.now();
      }
      return Date.now();
    }

    // "M:SS.cc" — minutes, seconds, centiseconds.
    function formatTime(ms) {
      const total = Math.max(0, Math.floor(ms));
      const minutes = Math.floor(total / 60000);
      const seconds = Math.floor((total % 60000) / 1000);
      const centis = Math.floor((total % 1000) / 10);
      return (
        minutes + ":" + String(seconds).padStart(2, "0") + "." + String(centis).padStart(2, "0")
      );
    }

    function timerElapsedMs() {
      return state.timer.running ? nowMs() - state.timer.startMs : state.timer.elapsedMs;
    }

    // The clock is armed once a scramble finishes; the first player move
    // starts it, and solving the cube stops it.
    function armTimer() {
      state.timer.armed = true;
      state.timer.running = false;
      state.timer.startMs = 0;
      state.timer.elapsedMs = 0;
    }

    function startTimer() {
      if (!state.timer.armed || state.timer.running) return;
      state.timer.armed = false;
      state.timer.running = true;
      state.timer.startMs = nowMs();
    }

    function stopTimer() {
      if (!state.timer.running) return;
      state.timer.elapsedMs = nowMs() - state.timer.startMs;
      state.timer.running = false;
    }

    function resetTimer() {
      state.timer.armed = false;
      state.timer.running = false;
      state.timer.startMs = 0;
      state.timer.elapsedMs = 0;
    }

    function updateHud() {
      if (moveCounterEl) moveCounterEl.textContent = String(state.moves);
      if (timerEl) timerEl.textContent = formatTime(timerElapsedMs());
    }

    // ---- Audio unlock (iOS/Safari gesture requirement) ----
    // Browsers only start audio from a direct user gesture, so every
    // pointerdown, keydown and button click calls unlock() first. The audio
    // module is optional: a page without it simply stays silent.
    function unlockAudio() {
      if (app.audio && typeof app.audio.unlock === "function") {
        app.audio.unlock();
      }
    }

    // Wrap a button click handler so the click unlocks audio before running.
    function clickUnlock(fn) {
      return function (e) {
        unlockAudio();
        fn(e);
      };
    }

    // ---- Mute toggle (Milestone 4) ----
    // The M key and the Sound button flip state.muted; the audio module keeps
    // the actual mute flag and persists it to localStorage.
    let muteBtnEl = null;

    function updateMuteButton() {
      if (muteBtnEl) {
        muteBtnEl.textContent = state.muted ? "Sound: Off" : "Sound: On";
      }
    }

    function toggleMute() {
      state.muted = !state.muted;
      if (app.audio && typeof app.audio.setMuted === "function") {
        app.audio.setMuted(state.muted);
      }
      updateMuteButton();
    }

    // ---- Solved celebration: particle burst + glowing pulse (Milestone 5) ----
    // On the unsolved -> solved transition a burst of confetti particles and an
    // expanding glow ring are spawned in screen space. They animate on the same
    // rAF loop as slice turns (see tick()) and are drawn on top of the cube.

    function spawnCelebration() {
      const cx = state.width / 2;
      const cy = state.height / 2;
      const colors = Object.keys(app.config.COLORS).map((k) => app.config.COLORS[k]);
      for (let i = 0; i < 90; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 140 + Math.random() * 300;
        state.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 80,
          life: 0,
          maxLife: 0.8 + Math.random() * 0.7,
          size: 2 + Math.random() * 4,
          color: colors[i % colors.length],
        });
      }
      state.pulse = {
        life: 0,
        maxLife: 0.7,
        maxRadius: Math.min(state.width, state.height) * 0.6,
      };
      scheduleFrame();
    }

    function clearCelebration() {
      state.particles.length = 0;
      state.pulse = null;
    }

    // Advance particles (gravity + drag) and the pulse ring by dt seconds.
    function updateCelebration(dt) {
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          state.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 420 * dt; // gravity pulls confetti down
        p.vx *= Math.max(0, 1 - 1.2 * dt); // air drag slows the burst
      }
      if (state.pulse) {
        state.pulse.life += dt;
        if (state.pulse.life >= state.pulse.maxLife) state.pulse = null;
      }
    }

    function drawCelebration() {
      const cx = state.width / 2;
      const cy = state.height / 2;
      if (state.pulse) {
        const t = state.pulse.life / state.pulse.maxLife;
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255," + (0.55 * (1 - t)).toFixed(3) + ")";
        ctx.lineWidth = 2 + 8 * (1 - t);
        ctx.beginPath();
        ctx.arc(cx, cy, state.pulse.maxRadius * t, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      for (const p of state.particles) {
        const t = p.life / p.maxLife;
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, p.size * (1 - t * 0.6)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // ---- Personal best time (Milestone 5) ----
    // Best solve time in ms, persisted to localStorage (AGENTS.md: every access
    // wrapped in try/catch). An in-memory copy keeps working when storage is
    // unavailable (private mode, file:// restrictions).

    const BEST_KEY = "chronocube_best_time";
    let bestTimeMs = null;

    function loadBestTime() {
      if (bestTimeMs !== null) return bestTimeMs;
      try {
        if (typeof localStorage !== "undefined" && localStorage.getItem) {
          const raw = localStorage.getItem(BEST_KEY);
          if (raw === null || raw === "") return null;
          const v = Number(raw);
          bestTimeMs = Number.isFinite(v) && v > 0 ? v : null;
        }
      } catch (err) {
        // Storage unavailable: best time stays unset for this session.
      }
      return bestTimeMs;
    }

    function saveBestTime(ms) {
      bestTimeMs = ms;
      try {
        if (typeof localStorage !== "undefined" && localStorage.setItem) {
          localStorage.setItem(BEST_KEY, String(ms));
        }
      } catch (err) {
        // Storage unavailable: the in-memory value still works this session.
      }
    }

    // ---- Solved summary modal (Milestone 5) ----
    // Shown on the unsolved -> solved transition with solve time, move count,
    // turns per second and the personal best. Every element is optional.

    let solveModalEl = null;
    let modalTimeEl = null;
    let modalMovesEl = null;
    let modalTpsEl = null;
    let modalBestEl = null;
    let modalBadgeEl = null;

    function showSolvedModal() {
      if (!solveModalEl) return;
      const timeMs = state.timer.elapsedMs;
      const moves = state.moves;
      const tps = timeMs > 0 ? moves / (timeMs / 1000) : 0;
      if (modalTimeEl) modalTimeEl.textContent = formatTime(timeMs);
      if (modalMovesEl) modalMovesEl.textContent = String(moves);
      if (modalTpsEl) modalTpsEl.textContent = tps.toFixed(2);
      // A new personal best is only recorded for a real timed solve.
      const best = loadBestTime();
      let isBest = false;
      if (timeMs > 0 && (best === null || timeMs < best)) {
        saveBestTime(timeMs);
        isBest = true;
      }
      const shownBest = isBest ? timeMs : best;
      if (modalBestEl) {
        modalBestEl.textContent = shownBest === null ? "—" : formatTime(shownBest);
      }
      if (modalBadgeEl) modalBadgeEl.hidden = !isBest;
      solveModalEl.hidden = false;
    }

    function hideSolvedModal() {
      if (solveModalEl) solveModalEl.hidden = true;
    }

    // ---- 2D net mini-map + help popover (Milestone 5) ----
    // The mini-map draws the flat unfolded net (renderer.drawNet) into its own
    // canvas so back faces can be inspected without orbiting. The help popover
    // lists the controls and notation. Both are toggled by their buttons and
    // every element is optional.

    let helpPopoverEl = null;
    let miniMapEl = null;
    let miniMapCanvasEl = null;
    let miniMapCtx = null;

    function updateMiniMap() {
      if (!miniMapEl || !miniMapCtx || !miniMapCanvasEl) return;
      if (miniMapEl.hidden) return;
      app.renderer.drawNet(
        miniMapCtx,
        state.cube,
        miniMapCanvasEl.width,
        miniMapCanvasEl.height,
        8
      );
    }

    function toggleMiniMap() {
      if (!miniMapEl) return;
      miniMapEl.hidden = !miniMapEl.hidden;
      if (!miniMapEl.hidden) updateMiniMap();
    }

    function toggleHelp() {
      if (!helpPopoverEl) return;
      helpPopoverEl.hidden = !helpPopoverEl.hidden;
    }

    function closeHelp() {
      if (helpPopoverEl) helpPopoverEl.hidden = true;
    }

    function closeMiniMap() {
      if (miniMapEl) miniMapEl.hidden = true;
    }

    // Called the instant isSolved(cube) becomes true after a player move.
    // `timerWasRunning` says whether the solve clock was running when the
    // cube landed solved: only a timed solve gets the victory chord, the
    // celebration and the summary popup.
    function onSolved(timerWasRunning) {
      if (!timerWasRunning) {
        // Untimed solve (e.g. exploring after a reset): keep the HUD in sync
        // but stay quiet.
        updateHud();
        return;
      }
      if (app.audio && typeof app.audio.playSolve === "function") app.audio.playSolve();
      spawnCelebration();
      showSolvedModal();
      updateHud();
    }

    // ---- Slice animation driver ----
    // Moves are queued; one animates at a time. While a slice turns,
    // state.activeTurn = { move, axis, layer, dir, progress } and the renderer
    // draws the layer at dir * progress * 90 degrees. When progress reaches 1
    // the move is applied to the cube state and the next queued move starts.

    let rafId = null;
    let lastTime = null;

    function scheduleFrame() {
      if (rafId === null && typeof app.window.requestAnimationFrame === "function") {
        rafId = app.window.requestAnimationFrame(tick);
      }
    }

    function pump() {
      if (state.activeTurn || state.moveQueue.length === 0) return;
      const item = state.moveQueue.shift();
      const parsed = app.cubeMath.parseMove(item.move);
      state.activeTurn = {
        move: item.move,
        kind: item.kind,
        axis: parsed.axis,
        layer: parsed.layer,
        dir: parsed.dir,
        progress: 0,
      };
      lastTime = null;
      scheduleFrame();
    }

    function finishTurn() {
      const turn = state.activeTurn;
      app.cubeMath.applyMove(state.cube, turn.move);
      // Bookkeeping depends on why the move ran:
      //  - "forward": a new move extends the solution, invalidates redo and
      //    counts toward the move counter.
      //  - "undo": undo() already popped history and filled redoStack.
      //  - "redo": redo() already popped redoStack; the move re-enters history.
      //  - "scramble": not a player move; history stays clean so Undo cannot
      //    undo the scramble itself.
      if (turn.kind === "forward") {
        state.history.push(turn.move);
        state.redoStack.length = 0;
        state.moves += 1;
      } else if (turn.kind === "redo") {
        state.history.push(turn.move);
      }
      state.activeTurn = null;
      // Plastic click for every landed turn (skipped while muted).
      if (app.audio && typeof app.audio.playTurn === "function") {
        app.audio.playTurn();
      }
      // The last scramble move just landed: arm the clock for the first
      // player move.
      if (turn.kind === "scramble" && state.moveQueue.length === 0) {
        armTimer();
      }
      // The solve timer stops the instant the cube is solved again. Capture
      // whether it was running before stopping it: only a timed solve is
      // celebrated.
      const solvedNow = app.cubeMath.isSolved(state.cube);
      const timerWasRunning = state.timer.running;
      if (timerWasRunning && solvedNow) {
        stopTimer();
      }
      // Celebrate the unsolved -> solved transition (victory chord, solved
      // summary) — but only when the solve clock was running.
      if (solvedNow && !state.wasSolved) {
        onSolved(timerWasRunning);
      }
      state.wasSolved = solvedNow;
      updateHud();
      // Keep the 2D net mini-map in sync with the landed move (no-op while
      // the mini-map is hidden).
      updateMiniMap();
      pump();
    }

    // Fast-forward every animating or queued move so the board is idle and
    // the cube state matches the final position of each layer. Called before
    // hit testing and undo/redo so a moving layer lands first.
    function settle() {
      while (state.activeTurn) finishTurn();
    }

    // One animation frame. `now` is a timestamp in ms (rAF convention). The
    // frame keeps running while a slice turn animates, while the solved
    // celebration (particles / pulse) is alive, or while the solve clock runs.
    function tick(now) {
      rafId = null;
      const celebrating = state.particles.length > 0 || !!state.pulse;
      // Keep the loop alive while the solve clock runs, even with nothing
      // animating, so the HUD clock keeps advancing.
      if (!state.activeTurn && !celebrating && !state.timer.running) return;
      if (lastTime === null) lastTime = now;
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      if (state.activeTurn) {
        state.activeTurn.progress += dt / app.config.ANIMATION_DURATION;
        if (state.activeTurn.progress >= 1) {
          finishTurn();
        }
      }
      if (state.particles.length > 0 || state.pulse) {
        updateCelebration(dt);
      }
      draw();
      if (state.timer.running) updateHud();
      if (
        state.activeTurn ||
        state.particles.length > 0 ||
        state.pulse ||
        state.timer.running
      ) {
        scheduleFrame();
      }
    }

    // True while a scramble is playing: one of its moves is animating or
    // still queued. Player input is ignored for the duration.
    function scramblePlaying() {
      return (
        (state.activeTurn !== null && state.activeTurn.kind === "scramble") ||
        state.moveQueue.some((q) => q.kind === "scramble")
      );
    }

    // Queue a move ("R", "U'", "F2", ...) for animated execution. `kind` is
    // "forward" (drag/keyboard), "undo" or "redo"; it drives the history
    // bookkeeping in finishTurn().
    function queueMove(move, kind) {
      const k = kind || "forward";
      // Player input is ignored while the scramble plays.
      if (scramblePlaying()) return;
      // A new player move dismisses the solved summary: the player is solving
      // again, so the modal would only be in the way.
      if (k === "forward") {
        hideSolvedModal();
        // The first player move after a scramble starts the clock.
        startTimer();
      }
      state.moveQueue.push({ move, kind: k });
      pump();
    }

    // Undo / redo only run when the board is idle (nothing animating, nothing
    // queued) so the history stacks always match the applied move sequence.
    function idle() {
      return !state.activeTurn && state.moveQueue.length === 0;
    }

    function undo() {
      if (scramblePlaying()) return;
      // Land any moving layer first so the history stacks match the cube.
      settle();
      if (!idle() || state.history.length === 0) return;
      const move = state.history.pop();
      state.redoStack.push(move);
      queueMove(app.cubeMath.invertMove(move), "undo");
    }

    function redo() {
      if (scramblePlaying()) return;
      settle();
      if (!idle() || state.redoStack.length === 0) return;
      const move = state.redoStack.pop();
      queueMove(move, "redo");
    }

    // Scramble: drop anything in flight, restore the solved cube, then queue
    // a 20-move animated scramble. The timer arms once the last move lands.
    function scramble() {
      state.activeTurn = null;
      state.moveQueue.length = 0;
      state.cube = app.cubeMath.createSolvedCube();
      state.history.length = 0;
      state.redoStack.length = 0;
      state.moves = 0;
      state.wasSolved = true;
      resetTimer();
      clearCelebration();
      hideSolvedModal();
      if (app.audio && typeof app.audio.playScramble === "function") {
        app.audio.playScramble();
      }
      // generateScramble returns a space-separated notation string ("R U' F2").
      const moves = app.cubeMath.generateScramble(20).split(" ");
      for (let i = 0; i < moves.length; i++) {
        state.moveQueue.push({ move: moves[i], kind: "scramble" });
      }
      pump();
      updateHud();
      updateMiniMap();
    }

    // Reset: back to a solved cube with empty history, counter and timer.
    function reset() {
      state.activeTurn = null;
      state.moveQueue.length = 0;
      state.cube = app.cubeMath.createSolvedCube();
      state.history.length = 0;
      state.redoStack.length = 0;
      state.moves = 0;
      state.wasSolved = true;
      resetTimer();
      clearCelebration();
      hideSolvedModal();
      updateHud();
      updateMiniMap();
      draw();
    }

    // ---- Pointer controls (AGENTS.md section 3) ----
    // A drag that starts on a sticker turns that slice (the drag is resolved
    // into a move once it passes the 12px threshold). A drag on the
    // background, or a right-button drag anywhere, orbits the camera. The
    // mouse wheel zooms by scaling the camera distance.
    //
    // Touch works alongside the mouse: one finger on a sticker turns a layer,
    // one finger on the background orbits, a second finger cancels a sticker
    // drag, and while two fingers are down their midpoint orbits and the
    // distance between them zooms. Pointers are tracked by pointerId, so
    // mouse, touch and keyboard all work at the same time.

    const ORBIT_SPEED = 0.006; // radians of yaw/pitch per CSS pixel of drag
    const ZOOM_STEP = 1.1;     // multiplicative distance change per wheel notch
    const DRAG_THRESHOLD = 12; // px of movement before a sticker drag turns

    // drag is null, or { mode: "sticker" | "orbit", pointerId, button, x, y, hit }.
    let drag = null;
    // Active pointers by pointerId: { x, y } in client coordinates.
    const activePointers = new Map();
    // Two-finger gesture state, or null: { startDist, startDistance, midX, midY }.
    let pinch = null;
    // True while a multi-finger gesture is winding down: after one of two
    // fingers lifts, the remaining finger is ignored until all pointers are up.
    let muted = false;

    function clamp(v, lo, hi) {
      return Math.max(lo, Math.min(hi, v));
    }

    // Canvas-relative CSS-pixel coordinates of a pointer event. Hit testing
    // works in CSS pixels, not device pixels (AGENTS.md section 3).
    function canvasPoint(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    // The sticker under a pointer event, or null for the background. Touch and
    // pen get a generous 20px margin so a drag that starts on the dark gap
    // between stickers (or just off the cube edge) still turns a layer instead
    // of orbiting; the mouse gets a tighter 6px.
    function stickerAt(e) {
      const pt = canvasPoint(e);
      const margin = e.pointerType === "mouse" ? 6 : 20;
      return app.renderer.hitTestSticker(
        state.cube,
        state.camera,
        state.width,
        state.height,
        pt.x,
        pt.y,
        state.activeTurn,
        margin
      );
    }

    function sameHit(a, b) {
      if (a === null || b === null) return a === b;
      return (
        a.cubie === b.cubie &&
        a.normal.x === b.normal.x &&
        a.normal.y === b.normal.y &&
        a.normal.z === b.normal.z
      );
    }

    // Grab-style orbit: dragging right turns the front face right (yaw up),
    // dragging down tilts the top toward the viewer (pitch up).
    function orbitBy(dx, dy) {
      const cam = state.camera;
      cam.yaw += dx * ORBIT_SPEED;
      cam.pitch = clamp(
        cam.pitch + dy * ORBIT_SPEED,
        app.config.CAMERA.minPitch,
        app.config.CAMERA.maxPitch
      );
    }

    function zoomTo(distance) {
      state.camera.distance = clamp(
        distance,
        app.config.CAMERA.minDistance,
        app.config.CAMERA.maxDistance
      );
    }

    function onPointerDown(e) {
      e.preventDefault();
      unlockAudio();
      if (typeof canvas.setPointerCapture === "function") {
        canvas.setPointerCapture(e.pointerId);
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        // Second pointer down: cancel any sticker drag, then the two-finger
        // gesture owns the camera (midpoint orbits, spread/pinch zooms).
        drag = null;
        const pts = Array.from(activePointers.values());
        pinch = {
          startDist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          startDistance: state.camera.distance,
          midX: (pts[0].x + pts[1].x) / 2,
          midY: (pts[0].y + pts[1].y) / 2,
        };
        return;
      }
      if (activePointers.size > 2 || muted) return;

      // Touch and pen never highlight: clear any stale hover.
      if (e.pointerType !== "mouse" && state.hover !== null) {
        state.hover = null;
      }

      if (e.button === 0) {
        // Land any moving layer first so the hit test matches the final cube
        // state. Never fast-forward a scramble: player input is ignored then.
        if (!scramblePlaying()) settle();
        const hit = stickerAt(e);
        if (hit) {
          drag = {
            mode: "sticker",
            pointerId: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            hit,
          };
          return;
        }
      }
      drag = {
        mode: "orbit",
        pointerId: e.pointerId,
        button: e.button,
        x: e.clientX,
        y: e.clientY,
      };
    }

    function updateHover(e) {
      const hit = stickerAt(e);
      if (sameHit(state.hover, hit)) return;
      state.hover = hit;
      draw();
    }

    function onPointerMove(e) {
      if (!activePointers.has(e.pointerId)) {
        // Not pressed: the hover highlight only follows the mouse (touch and
        // pen never highlight).
        if (e.pointerType === "mouse" && !drag && activePointers.size === 0) {
          updateHover(e);
        }
        return;
      }
      const p = activePointers.get(e.pointerId);
      p.x = e.clientX;
      p.y = e.clientY;

      // Two-finger gesture: the midpoint orbits, the spread zooms.
      if (pinch && activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        orbitBy(midX - pinch.midX, midY - pinch.midY);
        pinch.midX = midX;
        pinch.midY = midY;
        const spread = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (spread > 0 && pinch.startDist > 0) {
          zoomTo(pinch.startDistance * (pinch.startDist / spread));
        }
        draw();
        return;
      }

      if (muted || !drag || drag.pointerId !== e.pointerId) return;

      if (drag.mode === "sticker") {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        // The drag passed the 12px threshold: resolve it into a slice turn.
        // Project the sticker face's two tangent axes to screen space, then
        // map the drag vector onto them (AGENTS.md section 3).
        const hit = drag.hit;
        const axes = app.cubeMath.tangentAxesOf(hit.normal);
        const screenTangents = axes.map((a) => {
          const v = { x: 0, y: 0, z: 0 };
          v[a] = 1;
          return app.renderer.screenDir(v, state.camera);
        });
        const move = app.cubeMath.resolveDragToMove(
          hit.cubie.pos,
          hit.normal,
          screenTangents[0],
          screenTangents[1],
          dx,
          dy
        );
        drag = null; // Consume the drag; the move is queued for animation.
        queueMove(move);
        return;
      }
      if (drag.button !== 0 && drag.button !== 2) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      orbitBy(dx, dy);
      draw();
    }

    // Shared teardown for pointerup and pointercancel. When the last pointer
    // lifts, everything resets. When one of two fingers lifts, the gesture
    // stops and the remaining finger is ignored until all pointers are up.
    function endPointer(e) {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        drag = null;
        pinch = null;
        muted = false;
      } else if (pinch) {
        pinch = null;
        drag = null;
        muted = true;
      }
    }

    function onPointerUp(e) {
      endPointer(e);
    }

    // pointercancel is pointerup, except a canceled drag never turns a layer:
    // the drag is simply dropped here, without resolving anything.
    function onPointerCancel(e) {
      endPointer(e);
    }

    function onWheel(e) {
      e.preventDefault();
      const cam = state.camera;
      const factor = e.deltaY > 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      cam.distance = clamp(
        cam.distance * factor,
        app.config.CAMERA.minDistance,
        app.config.CAMERA.maxDistance
      );
      draw();
    }

    function onContextMenu(e) {
      e.preventDefault();
    }

    // ---- Keyboard controls (Milestone 3) ----
    // U D L R F B turn the faces; holding Shift primes the move. Z (or Ctrl+Z)
    // undoes, Y redoes. Every key press goes through the same move queue, so
    // fast consecutive presses execute in order without dropping inputs.
    const FACE_KEYS = { u: "U", d: "D", l: "L", r: "R", f: "F", b: "B" };

    function onKeyDown(e) {
      // Any key press counts as a user gesture: unlock audio before the
      // repeat/shortcut filters below, even for keys the game ignores.
      unlockAudio();
      // Ignore auto-repeat (holding a key down) and any Alt/Meta combo. Ctrl
      // is only allowed for Ctrl+Z (undo); every other Ctrl combo is a
      // browser/OS shortcut and must not reach the game.
      if (e.repeat || e.altKey || e.metaKey) return;
      const key = (e.key || "").toLowerCase();
      if (e.ctrlKey && key !== "z") return;
      if (key === "m") {
        toggleMute();
        return;
      }
      if (key === "z") {
        undo();
        return;
      }
      if (key === "y") {
        redo();
        return;
      }
      const base = FACE_KEYS[key];
      if (base) queueMove(e.shiftKey ? base + "'" : base);
    }

    function init() {
      resize();
      app.window.addEventListener("resize", resize);
      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("contextmenu", onContextMenu);
      canvas.addEventListener("wheel", onWheel, { passive: false });
      app.window.addEventListener("pointermove", onPointerMove);
      app.window.addEventListener("pointerup", onPointerUp);
      app.window.addEventListener("pointercancel", onPointerCancel);
      app.window.addEventListener("keydown", onKeyDown);

      // HUD wiring (Milestone 4). Every element is optional: a missing one is
      // simply skipped so the game still runs with a minimal DOM.
      moveCounterEl = app.document.getElementById("move-counter");
      timerEl = app.document.getElementById("solve-timer");
      muteBtnEl = app.document.getElementById("btn-mute");
      const btnScramble = app.document.getElementById("btn-scramble");
      const btnReset = app.document.getElementById("btn-reset");
      const btnUndo = app.document.getElementById("btn-undo");
      const btnRedo = app.document.getElementById("btn-redo");
      if (btnScramble) btnScramble.addEventListener("click", clickUnlock(scramble));
      if (btnReset) btnReset.addEventListener("click", clickUnlock(reset));
      if (btnUndo) btnUndo.addEventListener("click", clickUnlock(undo));
      if (btnRedo) btnRedo.addEventListener("click", clickUnlock(redo));
      if (muteBtnEl) muteBtnEl.addEventListener("click", clickUnlock(toggleMute));

      // Milestone 5 UI: solved summary modal, help popover, net mini-map.
      // Every element stays optional, exactly like the HUD above.
      solveModalEl = app.document.getElementById("solve-modal");
      modalTimeEl = app.document.getElementById("modal-time");
      modalMovesEl = app.document.getElementById("modal-moves");
      modalTpsEl = app.document.getElementById("modal-tps");
      modalBestEl = app.document.getElementById("modal-best");
      modalBadgeEl = app.document.getElementById("modal-badge");
      const btnModalScramble = app.document.getElementById("btn-modal-scramble");
      const btnModalClose = app.document.getElementById("btn-modal-close");
      if (btnModalScramble) {
        btnModalScramble.addEventListener("click", clickUnlock(() => {
          hideSolvedModal();
          scramble();
        }));
      }
      if (btnModalClose) btnModalClose.addEventListener("click", clickUnlock(hideSolvedModal));

      helpPopoverEl = app.document.getElementById("help-popover");
      const btnHelp = app.document.getElementById("btn-help");
      const btnHelpClose = app.document.getElementById("btn-help-close");
      if (btnHelp) btnHelp.addEventListener("click", clickUnlock(toggleHelp));
      if (btnHelpClose) btnHelpClose.addEventListener("click", clickUnlock(closeHelp));

      miniMapEl = app.document.getElementById("mini-map");
      miniMapCanvasEl = app.document.getElementById("mini-map-canvas");
      if (miniMapCanvasEl && typeof miniMapCanvasEl.getContext === "function") {
        miniMapCtx = miniMapCanvasEl.getContext("2d");
      }
      const btnMiniToggle = app.document.getElementById("btn-mini-toggle");
      const btnMiniClose = app.document.getElementById("btn-mini-close");
      if (btnMiniToggle) btnMiniToggle.addEventListener("click", clickUnlock(toggleMiniMap));
      if (btnMiniClose) btnMiniClose.addEventListener("click", clickUnlock(closeMiniMap));

      // Restore the persisted mute flag, if any.
      if (app.audio && typeof app.audio.isMuted === "function" && app.audio.isMuted()) {
        state.muted = true;
      }
      updateMuteButton();
      updateHud();
    }

    init();
    return { state, resize, draw, queueMove, undo, redo, scramble, reset };
  }

  const main = {
    start,
    init() {
      start({
        window: window,
        document: document,
        config: window.CubeApp.config,
        cubeMath: window.CubeApp.cubeMath,
        audio: window.CubeApp.audio,
        renderer: window.CubeApp.renderer,
      });
    },
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.main = main;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => main.init());
    } else {
      main.init();
    }
  }
  if (typeof module !== "undefined") module.exports = main;
}());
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
      moveQueue: [],    // pending moves (Milestone 3)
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
      const move = state.moveQueue.shift();
      const parsed = app.cubeMath.parseMove(move);
      state.activeTurn = {
        move,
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
      state.activeTurn = null;
      pump();
    }

    // One animation frame. `now` is a timestamp in ms (rAF convention).
    function tick(now) {
      rafId = null;
      if (!state.activeTurn) return;
      if (lastTime === null) lastTime = now;
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      state.activeTurn.progress += dt / app.config.ANIMATION_DURATION;
      if (state.activeTurn.progress >= 1) {
        finishTurn();
      }
      draw();
      if (state.activeTurn) scheduleFrame();
    }

    // Queue a move ("R", "U'", "F2", ...) for animated execution.
    function queueMove(move) {
      state.moveQueue.push(move);
      pump();
    }

    function init() {
      resize();
      app.window.addEventListener("resize", resize);
    }

    init();
    return { state, resize, draw, queueMove };
  }

  const main = {
    start,
    init() {
      start({
        window: window,
        document: document,
        config: window.CubeApp.config,
        cubeMath: window.CubeApp.cubeMath,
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
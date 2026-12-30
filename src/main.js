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
        state.hover
      );
    }

    function init() {
      resize();
      app.window.addEventListener("resize", resize);
    }

    init();
    return { state, resize, draw };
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
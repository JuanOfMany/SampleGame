// src/main.js — Game bootstrap and input (placeholder until Milestone 2).
(function () {
  "use strict";

  const main = {
    init() {},
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.main = main;
  }
  if (typeof module !== "undefined") module.exports = main;
}());
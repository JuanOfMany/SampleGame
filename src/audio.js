// src/audio.js — Web Audio synthesis (placeholder until Milestone 4).
(function () {
  "use strict";

  const audio = {
    init() {},
    playTurn() {},
    playScramble() {},
    playSolve() {},
    setMuted() {},
    isMuted() { return false; },
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.audio = audio;
  }
  if (typeof module !== "undefined") module.exports = audio;
}());
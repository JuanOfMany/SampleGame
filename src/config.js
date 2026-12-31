// src/config.js — ChronoCube 3D global configuration.
// Pure data: no DOM, window or canvas dependencies required to load it.
// In the browser it attaches to window.CubeApp; in Node it is module.exports.
(function () {
  "use strict";

  // Sticker colors, right-handed scheme (see AGENTS.md section 2).
  const COLORS = {
    right: "#ef4444", // +X
    left: "#f97316", //  -X
    up: "#f8fafc", //  +Y
    down: "#facc15", // -Y
    front: "#22c55e", // +Z
    back: "#3b82f6", // -Z
  };

  // Inner plastic body of every cubie.
  const BODY_COLOR = "#111827";

  // Sticker color keyed by outward normal, for renderer lookups.
  const FACE_COLORS = {
    "+x": COLORS.right,
    "-x": COLORS.left,
    "+y": COLORS.up,
    "-y": COLORS.down,
    "+z": COLORS.front,
    "-z": COLORS.back,
  };

  // Slice turn animation duration, in seconds.
  const ANIMATION_DURATION = 0.18;

  // Camera defaults.
  const CAMERA = {
    yaw: -0.65,
    pitch: 0.45,
    fov: 520,
    minPitch: -1.35,
    maxPitch: 1.35,
    minDistance: 3.5,
    maxDistance: 12,
  };

  // Standard WCA move definitions.
  // axis: rotation axis, layer: slice coordinate, dir: +1 = +90 degrees, -1 = -90 degrees.
  const MOVES = {
    "U": { axis: "y", layer: 1, dir: -1 },
    "U'": { axis: "y", layer: 1, dir: 1 },
    "D": { axis: "y", layer: -1, dir: 1 },
    "D'": { axis: "y", layer: -1, dir: -1 },
    "L": { axis: "x", layer: -1, dir: 1 },
    "L'": { axis: "x", layer: -1, dir: -1 },
    "R": { axis: "x", layer: 1, dir: -1 },
    "R'": { axis: "x", layer: 1, dir: 1 },
    "F": { axis: "z", layer: 1, dir: -1 },
    "F'": { axis: "z", layer: 1, dir: 1 },
    "B": { axis: "z", layer: -1, dir: 1 },
    "B'": { axis: "z", layer: -1, dir: -1 },
  };

  const config = {
    COLORS,
    FACE_COLORS,
    BODY_COLOR,
    ANIMATION_DURATION,
    CAMERA,
    MOVES,
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.config = config;
  }
  if (typeof module !== "undefined") {
    module.exports = config;
  }
})();
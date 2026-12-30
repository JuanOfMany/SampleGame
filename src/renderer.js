// src/renderer.js — 3D perspective renderer for ChronoCube 3D.
// Pure math + canvas drawing. No DOM beyond the optional window.CubeApp
// attachment at the bottom and the ctx passed into render().
(function () {
  "use strict";

  let CONFIG;
  if (typeof module !== "undefined" && typeof require !== "undefined") {
    CONFIG = require("./config.js");
  } else if (typeof window !== "undefined") {
    CONFIG = window.CubeApp.config;
  }

  // Build a camera object from the config defaults plus optional overrides.
  // `distance` is how far the camera sits from the cube centre along the view
  // axis; it is not part of the AGENTS.md defaults, so we supply one here.
  function buildCamera(overrides) {
    const cam = Object.assign({}, CONFIG.CAMERA, overrides || {});
    if (cam.distance === undefined) cam.distance = 6;
    return cam;
  }

  // Rotate a 3D point by yaw (around the Y axis) then pitch (around X).
  // Right-handed coordinates per AGENTS.md section 2. The `+ 0` normalises
  // any -0 produced by trigonometry back to 0.
  function rotatePoint(p, yaw, pitch) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);

    // Yaw around Y: x' = x*cos + z*sin, z' = -x*sin + z*cos.
    const x1 = p.x * cy + p.z * sy;
    const z1 = -p.x * sy + p.z * cy;
    const y1 = p.y;

    // Pitch around X: y' = y*cos - z*sin, z' = y*sin + z*cos.
    const y2 = y1 * cp - z1 * sp;
    const z2 = y1 * sp + z1 * cp;

    return { x: x1 + 0, y: y2 + 0, z: z2 + 0 };
  }

  // Project a world point to screen pixels. The camera looks toward the origin
  // from +Z, so a larger rotated z means a point closer to the camera.
  // Screen Y points down, so we flip Y. Returns null when the point is at or
  // behind the camera plane (depth <= near).
  function projectPoint(p, camera, width, height) {
    const r = rotatePoint(p, camera.yaw, camera.pitch);
    const depth = camera.distance - r.z;
    const near = 0.1;
    if (depth <= near) return null;
    const scale = camera.fov / depth;
    return {
      x: width / 2 + r.x * scale,
      y: height / 2 - r.y * scale,
      depth: depth,
      scale: scale,
    };
  }

  const api = {
    buildCamera,
    rotatePoint,
    projectPoint,
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.renderer = api;
  }
  if (typeof module !== "undefined") module.exports = api;
})();
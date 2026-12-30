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

  // ---- Face building (AGENTS.md section 4) ----

  // Cubie geometry: bodies are 0.96 units wide, stickers 0.84 units wide.
  const CUBIE_HALF = 0.48;
  const STICKER_HALF = 0.42;

  // The six outward face normals, right-handed per AGENTS.md section 2.
  const NORMALS = [
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ];

  // World-space direction from the cube centre toward the camera. This is the
  // inverse rotation of the camera-space +Z axis, i.e. Ry(-yaw) * Rx(-pitch).
  function cameraDirection(camera) {
    const cp = Math.cos(camera.pitch);
    return {
      x: -cp * Math.sin(camera.yaw) + 0,
      y: Math.sin(camera.pitch) + 0,
      z: cp * Math.cos(camera.yaw) + 0,
    };
  }

  // Camera-space z of a world point. Larger means closer to the camera.
  function depthOf(p, camera) {
    return rotatePoint(p, camera.yaw, camera.pitch).z;
  }

  // Four corners of a square face centred at `center`, facing `normal`,
  // with half-width `half`. The two tangent axes of the normal are used.
  function faceCorners(center, normal, half) {
    const axes = ["x", "y", "z"];
    const normalAxis =
      normal.x !== 0 ? "x" : normal.y !== 0 ? "y" : "z";
    const tangents = axes.filter((a) => a !== normalAxis);
    const corners = [];
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = { x: center.x, y: center.y, z: center.z };
      c[tangents[0]] += su * half;
      c[tangents[1]] += sv * half;
      corners.push(c);
    }
    return corners;
  }

  // Build the ordered draw list for a cube. The cube is split into 3 slabs
  // along the axis most aligned with the view direction; slabs are drawn
  // farthest to nearest, and cubies within a slab farthest to nearest.
  // Each camera-facing cubie face is emitted as a dark body quad, with its
  // sticker quad immediately after it. Faces pointing away are skipped.
  function buildFaces(cube, camera) {
    const camDir = cameraDirection(camera);

    // Slab axis: whichever world axis the camera looks along most.
    const axes = ["x", "y", "z"];
    let slabAxis = axes[0];
    for (const a of axes) {
      if (Math.abs(camDir[a]) > Math.abs(camDir[slabAxis])) slabAxis = a;
    }

    // Group cubies into slabs by their coordinate on the slab axis.
    const slabs = new Map();
    for (const k of [-1, 0, 1]) slabs.set(k, []);
    for (const cubie of cube.cubies) {
      slabs.get(cubie.pos[slabAxis]).push(cubie);
    }

    // Order slabs farthest to nearest: the slab centre is `k` units along the
    // axis, so its camera-space z is k * camDir[axis]; smaller z = farther.
    const slabOrder = [-1, 0, 1].sort(
      (a, b) => a * camDir[slabAxis] - b * camDir[slabAxis]
    );

    const faces = [];
    for (const k of slabOrder) {
      const cubies = slabs.get(k);
      // Farthest cubie first inside the slab.
      cubies.sort(
        (a, b) => depthOf(a.pos, camera) - depthOf(b.pos, camera)
      );
      for (const cubie of cubies) {
        for (const normal of NORMALS) {
          // Skip faces pointing away from the camera.
          const dot =
            normal.x * camDir.x + normal.y * camDir.y + normal.z * camDir.z;
          if (dot <= 0) continue;

          const center = {
            x: cubie.pos.x + normal.x * CUBIE_HALF,
            y: cubie.pos.y + normal.y * CUBIE_HALF,
            z: cubie.pos.z + normal.z * CUBIE_HALF,
          };
          const depth = depthOf(center, camera);

          // Dark body face.
          faces.push({
            kind: "face",
            cubie,
            normal,
            center,
            corners: faceCorners(center, normal, CUBIE_HALF),
            color: CONFIG.BODY_COLOR,
            depth,
          });

          // Sticker immediately after its own dark face, never sorted apart.
          const sticker = cubie.stickers.find(
            (s) =>
              s.normal.x === normal.x &&
              s.normal.y === normal.y &&
              s.normal.z === normal.z
          );
          if (sticker) {
            faces.push({
              kind: "sticker",
              cubie,
              normal,
              center,
              corners: faceCorners(center, normal, STICKER_HALF),
              color: sticker.color,
              depth,
            });
          }
        }
      }
    }
    return faces;
  }

  const api = {
    buildCamera,
    rotatePoint,
    projectPoint,
    cameraDirection,
    depthOf,
    faceCorners,
    buildFaces,
    CUBIE_HALF,
    STICKER_HALF,
    NORMALS,
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.renderer = api;
  }
  if (typeof module !== "undefined") module.exports = api;
})();
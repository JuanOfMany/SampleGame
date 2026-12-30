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

  // ---- Drawing (AGENTS.md section 4) ----

  function normalize3(v) {
    const len = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / len, y: v.y / len, z: v.z / len };
  }

  // Fixed world-space studio light, from up-front-right.
  const LIGHT_DIR = normalize3({ x: 0.35, y: 0.85, z: 0.55 });

  // brightness = 0.78 + 0.22 * dot(normal, lightDir)
  function faceBrightness(normal) {
    const dot =
      normal.x * LIGHT_DIR.x + normal.y * LIGHT_DIR.y + normal.z * LIGHT_DIR.z;
    return 0.78 + 0.22 * dot;
  }

  // Multiply a #rrggbb color by a brightness factor, clamped to 255.
  function shadeColor(hex, brightness) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round(((n >> 16) & 255) * brightness));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * brightness));
    const b = Math.min(255, Math.round((n & 255) * brightness));
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  // The 8 extreme corners of the idle cube: cubie centres span +/-1 and each
  // cubie is 0.96 wide, so the shell reaches +/-1.48 on every axis.
  const CUBE_EXTENT = 1 + CUBIE_HALF;
  const CUBE_CORNERS = [];
  for (const x of [-CUBE_EXTENT, CUBE_EXTENT]) {
    for (const y of [-CUBE_EXTENT, CUBE_EXTENT]) {
      for (const z of [-CUBE_EXTENT, CUBE_EXTENT]) {
        CUBE_CORNERS.push({ x, y, z });
      }
    }
  }

  // Return a copy of the camera whose fov makes the idle cube fill about 60%
  // of the shorter canvas side. Projected extent scales linearly with fov, so
  // one pass over the 8 corners gives the exact factor.
  function fitCamera(camera, width, height) {
    const minSide = Math.min(width, height);
    let maxRatio = 0;
    for (const c of CUBE_CORNERS) {
      const r = rotatePoint(c, camera.yaw, camera.pitch);
      const depth = camera.distance - r.z;
      if (depth <= 0.1) continue;
      maxRatio = Math.max(
        maxRatio,
        Math.abs(r.x) / depth,
        Math.abs(r.y) / depth
      );
    }
    if (maxRatio <= 0) return Object.assign({}, camera);
    return Object.assign({}, camera, { fov: (0.3 * minSide) / maxRatio });
  }

  // Trace a rounded-corner path through 4 screen points. Corners are cut by
  // walking `radius` pixels along each edge and bending with a quadratic.
  function roundedQuadPath(ctx, pts, radius) {
    const n = pts.length;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const a = pts[(i + n - 1) % n];
      const b = pts[(i + 1) % n];
      const l1 = Math.hypot(a.x - p.x, a.y - p.y) || 1;
      const l2 = Math.hypot(b.x - p.x, b.y - p.y) || 1;
      const r = Math.min(radius, l1 * 0.5, l2 * 0.5);
      const p1 = {
        x: p.x + ((a.x - p.x) / l1) * r,
        y: p.y + ((a.y - p.y) / l1) * r,
      };
      const p2 = {
        x: p.x + ((b.x - p.x) / l2) * r,
        y: p.y + ((b.y - p.y) / l2) * r,
      };
      if (i === 0) ctx.moveTo(p1.x, p1.y);
      else ctx.lineTo(p1.x, p1.y);
      ctx.quadraticCurveTo(p.x, p.y, p2.x, p2.y);
    }
    ctx.closePath();
  }

  // Draw the cube. width/height are CSS pixels; dpr scales the backing store
  // (the canvas element itself is sized width*dpr x height*dpr by main.js).
  // hover, when given, is { cubie, normal } of the sticker to highlight.
  function render(ctx, cube, camera, width, height, dpr, hover) {
    dpr = dpr || 1;
    const cam = fitCamera(camera, width, height);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const faces = buildFaces(cube, cam);
    for (const f of faces) {
      // Project the four corners; skip the face if any lands behind camera.
      const pts = [];
      let ok = true;
      for (const c of f.corners) {
        const s = projectPoint(c, cam, width, height);
        if (!s) {
          ok = false;
          break;
        }
        pts.push({ x: s.x, y: s.y });
      }
      if (!ok) continue;

      const brightness = faceBrightness(f.normal);
      if (f.kind === "face") {
        // Dark body face: plain quad, no shadowBlur (it is slow).
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fillStyle = shadeColor(f.color, brightness);
        ctx.fill();
      } else {
        // Sticker: rounded corners, drawn right after its own dark face.
        let edge = 0;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          edge += Math.hypot(b.x - a.x, b.y - a.y);
        }
        edge /= pts.length;
        roundedQuadPath(ctx, pts, edge * 0.16);
        ctx.fillStyle = shadeColor(f.color, brightness);
        ctx.fill();
        if (
          hover &&
          hover.cubie === f.cubie &&
          hover.normal.x === f.normal.x &&
          hover.normal.y === f.normal.y &&
          hover.normal.z === f.normal.z
        ) {
          ctx.strokeStyle = "rgba(255,255,255,0.45)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  const api = {
    buildCamera,
    rotatePoint,
    projectPoint,
    cameraDirection,
    depthOf,
    faceCorners,
    buildFaces,
    fitCamera,
    faceBrightness,
    shadeColor,
    roundedQuadPath,
    render,
    LIGHT_DIR,
    CUBE_EXTENT,
    CUBE_CORNERS,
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
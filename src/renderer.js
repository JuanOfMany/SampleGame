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

  // Screen-space direction of a world vector, using only the camera rotation.
  // The perspective scale is a positive constant and does not change a
  // direction, so it is omitted. Screen Y points down, so the Y component is
  // flipped. Returns the normalised direction, or {x:0, y:0} when the vector
  // projects to a point (looking straight down the axis). Used to resolve
  // sticker drags into moves (AGENTS.md section 3).
  function screenDir(v, camera) {
    const r = rotatePoint(v, camera.yaw, camera.pitch);
    const len = Math.hypot(r.x, r.y);
    if (len < 1e-9) return { x: 0, y: 0 };
    return { x: r.x / len, y: -r.y / len };
  }

  // Rotate a point or vector around a world axis by `angle` radians. Matches
  // the AGENTS.md section 2 formulas exactly at angle = +/-PI/2:
  //   X: (x,y,z) -> (x, y*c - z*s, y*s + z*c)
  //   Y: (x,y,z) -> (x*c + z*s, y, -x*s + z*c)
  //   Z: (x,y,z) -> (x*c - y*s, x*s + y*c, z)
  // The `+ 0` normalises any -0 back to 0.
  function rotateAroundAxis(p, axis, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    if (axis === "x") {
      return { x: p.x + 0, y: p.y * c - p.z * s + 0, z: p.y * s + p.z * c + 0 };
    }
    if (axis === "y") {
      return { x: p.x * c + p.z * s + 0, y: p.y + 0, z: -p.x * s + p.z * c + 0 };
    }
    return { x: p.x * c - p.y * s + 0, y: p.x * s + p.y * c + 0, z: p.z + 0 };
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
  // along the turning axis when a slice is mid-animation (`activeTurn`), or
  // along the axis most aligned with the view direction when idle. Slabs are
  // drawn farthest to nearest, and cubies within a slab farthest to nearest.
  // Each camera-facing cubie face is emitted as a dark body quad, with its
  // sticker quad immediately after it. Faces pointing away are skipped.
  //
  // `activeTurn` is { axis, layer, dir, progress } with progress in (0, 1).
  // Cubies whose coordinate on `axis` equals `layer` are drawn rotated by
  // dir * progress * 90 degrees around that axis. Because a rotation around an
  // axis preserves the coordinate along it, the turning layer never leaves its
  // slab, so slab ordering keeps the three layers separated and glitch-free.
  function buildFaces(cube, camera, activeTurn) {
    const camDir = cameraDirection(camera);
    // World position of the camera. `camDir` points from the cube centre
    // toward the camera, so the camera sits at `distance * camDir`. The
    // perspective visibility test below needs the real position, not just the
    // direction: with the camera only a few units away, a single fixed view
    // direction keeps faces the camera actually sees from behind.
    const camPos = {
      x: camDir.x * camera.distance,
      y: camDir.y * camera.distance,
      z: camDir.z * camera.distance,
    };
    const axes = ["x", "y", "z"];

    // Slab axis and rotation state.
    let slabAxis;
    let rot = null;
    if (activeTurn && activeTurn.progress > 0 && activeTurn.progress < 1) {
      slabAxis = activeTurn.axis;
      rot = {
        axis: activeTurn.axis,
        layer: activeTurn.layer,
        angle: (activeTurn.dir * activeTurn.progress * Math.PI) / 2,
      };
    } else {
      slabAxis = axes[0];
      for (const a of axes) {
        if (Math.abs(camDir[a]) > Math.abs(camDir[slabAxis])) slabAxis = a;
      }
    }

    // Group cubies into slabs by their (unrotated) coordinate on the slab axis.
    const slabs = new Map();
    for (const k of [-1, 0, 1]) slabs.set(k, []);
    for (const cubie of cube.cubies) {
      slabs.get(cubie.pos[slabAxis]).push(cubie);
    }

    // Order slabs farthest to nearest by distance from the camera position:
    // the slab plane sits `k` units along the axis, so its distance from the
    // camera along that axis is |k - camPos[axis]|; larger = farther. (The
    // old k * camDir[axis] proxy only agrees while the camera is far away.)
    const slabOrder = [-1, 0, 1].sort(
      (a, b) =>
        Math.abs(b - camPos[slabAxis]) - Math.abs(a - camPos[slabAxis])
    );

    const isTurning = (cubie) => rot && cubie.pos[rot.axis] === rot.layer;
    // Effective (rotated) position of a cubie, used for depth sorting.
    const effPos = (cubie) =>
      isTurning(cubie) ? rotateAroundAxis(cubie.pos, rot.axis, rot.angle) : cubie.pos;
    // Euclidean distance from a world point to the camera position.
    const distToCam = (p) =>
      Math.hypot(p.x - camPos.x, p.y - camPos.y, p.z - camPos.z);

    const faces = [];
    for (const k of slabOrder) {
      const cubies = slabs.get(k);
      // Farthest cubie first inside the slab, by Euclidean distance from the
      // camera position to the cubie's (possibly rotated) centre.
      cubies.sort((a, b) => distToCam(effPos(b)) - distToCam(effPos(a)));
      for (const cubie of cubies) {
        const turning = isTurning(cubie);
        for (const normal of NORMALS) {
          // The normal as drawn: rotated with the cubie when it is turning.
          const n = turning ? rotateAroundAxis(normal, rot.axis, rot.angle) : normal;

          // Face centre in the cubie's unrotated frame, then rotated.
          const base = {
            x: cubie.pos.x + normal.x * CUBIE_HALF,
            y: cubie.pos.y + normal.y * CUBIE_HALF,
            z: cubie.pos.z + normal.z * CUBIE_HALF,
          };
          const center = turning ? rotateAroundAxis(base, rot.axis, rot.angle) : base;

          // Skip faces the camera sees from behind. The face is visible when
          // the camera lies on the side its normal points to, i.e. when
          // dot(normal, cameraPos - faceCenter) > 0. (The old check,
          // dot(normal, camDir) > 0, is only valid for an infinite camera and
          // let back faces bleed over the front at close, shallow angles.)
          const dot =
            n.x * (camPos.x - center.x) +
            n.y * (camPos.y - center.y) +
            n.z * (camPos.z - center.z);
          if (dot <= 0) continue;

          const depth = depthOf(center, camera);

          // Corners: build the axis-aligned quad, then rotate it with the cubie.
          const corners = faceCorners(base, normal, CUBIE_HALF).map((c) =>
            turning ? rotateAroundAxis(c, rot.axis, rot.angle) : c
          );

          // Dark body face.
          faces.push({
            kind: "face",
            cubie,
            normal: n,
            center,
            corners,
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
            const sCorners = faceCorners(base, normal, STICKER_HALF).map((c) =>
              turning ? rotateAroundAxis(c, rot.axis, rot.angle) : c
            );
            faces.push({
              kind: "sticker",
              cubie,
              normal: n,
              center,
              corners: sCorners,
              color: sticker.color,
              depth,
            });
          }
        }
      }
    }
    return faces;
  }

  // ---- Sticker hit testing (AGENTS.md section 3) ----

  // Ray-casting point-in-polygon test. `pt` and every `poly` entry are {x, y}
  // pairs in the same coordinate space (CSS pixels for screen polygons).
  function pointInPolygon(pt, poly) {
    let inside = false;
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = poly[i].x;
      const yi = poly[i].y;
      const xj = poly[j].x;
      const yj = poly[j].y;
      const intersects =
        yi > pt.y !== yj > pt.y &&
        pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  // Screen-space polygons of every currently visible sticker, each paired with
  // the cubie and face normal it belongs to. Polygons are in CSS pixels (the
  // same space as mouse clientX/clientY minus the canvas rect). The list is
  // sorted nearest-first so the first polygon containing a point is the
  // topmost sticker under it.
  function buildHitTargets(cube, camera, width, height, activeTurn) {
    const cam = fitCamera(camera, width, height);
    const faces = buildFaces(cube, cam, activeTurn);
    const targets = [];
    for (const f of faces) {
      if (f.kind !== "sticker") continue;
      const polygon = [];
      let ok = true;
      for (const c of f.corners) {
        const s = projectPoint(c, cam, width, height);
        if (!s) {
          ok = false;
          break;
        }
        polygon.push({ x: s.x, y: s.y });
      }
      if (!ok) continue;
      targets.push({ cubie: f.cubie, normal: f.normal, polygon, depth: f.depth });
    }
    // Nearest first: a larger camera-space depth means closer to the camera.
    targets.sort((a, b) => b.depth - a.depth);
    return targets;
  }

  // Shortest distance from a point to the edges of a polygon. `pt` and every
  // `poly` entry are {x, y} pairs in the same coordinate space.
  function distToPolygonEdges(pt, poly) {
    let best = Infinity;
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = poly[j];
      const b = poly[i];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const l2 = abx * abx + aby * aby;
      let t = l2 > 0 ? ((pt.x - a.x) * abx + (pt.y - a.y) * aby) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(
        best,
        Math.hypot(pt.x - (a.x + abx * t), pt.y - (a.y + aby * t))
      );
    }
    return best;
  }

  // Hit-test a screen point (CSS pixels relative to the canvas) against the
  // rendered sticker quads. Returns { cubie, normal } of the topmost sticker
  // under the point, or null when the point is on the background.
  //
  // `margin` (CSS pixels, default 0) lets a near-miss still resolve to a
  // sticker: when the point is not inside any sticker but sits within
  // max(margin, 0.2 * longest projected sticker edge) of the nearest sticker
  // polygon, that sticker is returned. This makes drags that start on the dark
  // gap between stickers (or just off the cube edge) turn a layer instead of
  // orbiting the camera. Polygons are never enlarged, so exact hits are
  // unchanged.
  function hitTestSticker(cube, camera, width, height, x, y, activeTurn, margin) {
    const pt = { x, y };
    const targets = buildHitTargets(cube, camera, width, height, activeTurn);
    for (const t of targets) {
      if (pointInPolygon(pt, t.polygon)) {
        return { cubie: t.cubie, normal: t.normal };
      }
    }
    const reach = Math.max(margin || 0, 0);
    let best = null;
    let bestDist = Infinity;
    let longest = 0;
    for (const t of targets) {
      const poly = t.polygon;
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % n];
        longest = Math.max(longest, Math.hypot(b.x - a.x, b.y - a.y));
      }
      const d = distToPolygonEdges(pt, poly);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (best && bestDist <= Math.max(reach, 0.2 * longest)) {
      return { cubie: best.cubie, normal: best.normal };
    }
    return null;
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
  // of the shorter canvas side — or 85% of the width on narrow portrait
  // screens (width < 600 and height > width), where 60% of the shorter side
  // would leave the cube tiny on a tall phone display. The fit is computed
  // from the DEFAULT camera orientation and distance, so the fov depends only
  // on the canvas size and stays fixed while the player orbits or zooms. That
  // is what makes wheel zoom work: scaling camera.distance really changes the
  // projected size instead of being cancelled out by a re-fit that shrinks
  // the fov. Projected extent scales linearly with fov, so one pass over the
  // 8 corners gives the exact factor.
  function fitCamera(camera, width, height) {
    const def = buildCamera();
    const portrait = width < 600 && height > width;
    const fitSide = portrait ? width : Math.min(width, height);
    const fitFraction = portrait ? 0.425 : 0.3; // half-extent, in px
    let maxRatio = 0;
    for (const c of CUBE_CORNERS) {
      const r = rotatePoint(c, def.yaw, def.pitch);
      const depth = def.distance - r.z;
      if (depth <= 0.1) continue;
      maxRatio = Math.max(
        maxRatio,
        Math.abs(r.x) / depth,
        Math.abs(r.y) / depth
      );
    }
    if (maxRatio <= 0) return Object.assign({}, camera);
    return Object.assign({}, camera, { fov: (fitFraction * fitSide) / maxRatio });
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
  // activeTurn, when given, is { axis, layer, dir, progress } for a slice that
  // is mid-animation.
  function render(ctx, cube, camera, width, height, dpr, hover, activeTurn) {
    dpr = dpr || 1;
    const cam = fitCamera(camera, width, height);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const faces = buildFaces(cube, cam, activeTurn);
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

  // ---- 2D unfolded net mini-map (Milestone 5) ----

  // Map a sticker (cubie position + face normal) to its (col, row) cell in the
  // 12x9 unfolded cross: U above F, L F R B in a row, D below F.
  //   U (+y): col = x + 4, row = z + 1   (front edge of U meets top of F)
  //   F (+z): col = x + 4, row = 4 - y
  //   L (-x): col = z + 1, row = 4 - y   (front edge of L meets left of F)
  //   R (+x): col = 7 - z, row = 4 - y   (front edge of R meets right of F)
  //   B (-z): col = 10 - x, row = 4 - y  (B unfolds right of R)
  //   D (-y): col = x + 4, row = 7 - z   (front edge of D meets bottom of F)
  function netCellFor(pos, normal) {
    if (normal.y === 1) return { col: pos.x + 4, row: pos.z + 1 };
    if (normal.y === -1) return { col: pos.x + 4, row: 7 - pos.z };
    if (normal.z === 1) return { col: pos.x + 4, row: 4 - pos.y };
    if (normal.z === -1) return { col: 10 - pos.x, row: 4 - pos.y };
    if (normal.x === -1) return { col: pos.z + 1, row: 4 - pos.y };
    return { col: 7 - pos.z, row: 4 - pos.y }; // normal.x === 1
  }

  // Draw the cube as a flat 2D unfolded net. The 12x9 grid is centred inside
  // width x height with `pad` pixels of margin. Each sticker gets a dark cell
  // background plus a rounded coloured sticker, matching the 3D renderer's
  // 0.96 body / 0.84 sticker proportions.
  function drawNet(ctx, cube, width, height, pad) {
    pad = pad || 0;
    const cell = Math.min((width - pad * 2) / 12, (height - pad * 2) / 9);
    const ox = (width - cell * 12) / 2;
    const oy = (height - cell * 9) / 2;
    ctx.clearRect(0, 0, width, height);
    const stickerSize = cell * (0.84 / 0.96);
    const inset = (cell - stickerSize) / 2;
    for (const cubie of cube.cubies) {
      for (const s of cubie.stickers) {
        const c = netCellFor(cubie.pos, s.normal);
        const x = ox + c.col * cell;
        const y = oy + c.row * cell;
        // Dark face background first, sticker on top (same order as render()).
        ctx.fillStyle = CONFIG.BODY_COLOR;
        ctx.fillRect(x, y, cell, cell);
        const pts = [
          { x: x + inset, y: y + inset },
          { x: x + inset + stickerSize, y: y + inset },
          { x: x + inset + stickerSize, y: y + inset + stickerSize },
          { x: x + inset, y: y + inset + stickerSize },
        ];
        roundedQuadPath(ctx, pts, stickerSize * 0.16);
        ctx.fillStyle = shadeColor(s.color, faceBrightness(s.normal));
        ctx.fill();
      }
    }
  }

  const api = {
    buildCamera,
    rotatePoint,
    projectPoint,
    cameraDirection,
    depthOf,
    screenDir,
    rotateAroundAxis,
    faceCorners,
    buildFaces,
    pointInPolygon,
    distToPolygonEdges,
    buildHitTargets,
    hitTestSticker,
    fitCamera,
    faceBrightness,
    shadeColor,
    roundedQuadPath,
    render,
    netCellFor,
    drawNet,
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
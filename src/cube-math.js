// src/cube-math.js — Pure cube state engine.
// No DOM, window or canvas references beyond the optional window.CubeApp
// attachment at the bottom.
(function () {
  "use strict";

  let CONFIG;
  if (typeof module !== "undefined" && typeof require !== "undefined") {
    CONFIG = require("./config.js");
  } else if (typeof window !== "undefined") {
    CONFIG = window.CubeApp.config;
  }

  // The nine moves with their axis, layer and base direction.
  // dir +1 = +90 degrees around the axis, dir -1 = -90 degrees.
  const MOVE_DEFS = {
    R: { axis: "x", layer: 1, dir: -1 },
    L: { axis: "x", layer: -1, dir: 1 },
    U: { axis: "y", layer: 1, dir: -1 },
    D: { axis: "y", layer: -1, dir: 1 },
    F: { axis: "z", layer: 1, dir: -1 },
    B: { axis: "z", layer: -1, dir: 1 },
    M: { axis: "x", layer: 0, dir: 1 },
    E: { axis: "y", layer: 0, dir: 1 },
    S: { axis: "z", layer: 0, dir: -1 },
  };

  const MOVE_BASES = ["U", "D", "L", "R", "F", "B", "M", "E", "S"];

  function stickerColor(nx, ny, nz) {
    if (nx === 1) return CONFIG.COLORS.right;
    if (nx === -1) return CONFIG.COLORS.left;
    if (ny === 1) return CONFIG.COLORS.up;
    if (ny === -1) return CONFIG.COLORS.down;
    if (nz === 1) return CONFIG.COLORS.front;
    return CONFIG.COLORS.back;
  }

  // 26 cubies: every integer position in {-1,0,1}^3 except the hidden core.
  // Face centers ARE included. 54 stickers in total.
  function createSolvedCube() {
    const cubies = [];
    const dirs = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    ];
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (x === 0 && y === 0 && z === 0) continue;
          const stickers = [];
          for (const [nx, ny, nz] of dirs) {
            // A sticker exists only on outward-facing directions.
            const outward =
              (nx !== 0 && x === nx) ||
              (ny !== 0 && y === ny) ||
              (nz !== 0 && z === nz);
            if (!outward) continue;
            stickers.push({
              color: stickerColor(nx, ny, nz),
              normal: { x: nx, y: ny, z: nz },
            });
          }
          cubies.push({ pos: { x, y, z }, stickers });
        }
      }
    }
    return { cubies };
  }
  // Rotate a vector by 90 degrees around one axis.
  // dir = +1 applies the +90 formula once; dir = -1 applies it three times
  // (the -90 rotation); dir = 2 applies it twice (a double move).
  function rotateVec(v, axis, dir) {
    let { x, y, z } = v;
    const steps = ((dir % 4) + 4) % 4;
    for (let i = 0; i < steps; i++) {
      if (axis === "x") {
        const ny = -z;
        const nz = y;
        y = ny;
        z = nz;
      } else if (axis === "y") {
        const nx = z;
        const nz = -x;
        x = nx;
        z = nz;
      } else {
        const nx = -y;
        const ny = x;
        x = nx;
        y = ny;
      }
    }
    return { x: x + 0, y: y + 0, z: z + 0 };
  }

  // Parse "R", "R'", "R2" into { base, dir }.
  // A prime flips the sign; a 2 doubles the rotation.
  function parseMove(move) {
    const base = move[0];
    const suffix = move.slice(1);
    const def = MOVE_DEFS[base];
    if (!def) throw new Error("Unknown move: " + move);
    let dir = def.dir;
    if (suffix === "'") dir = -dir;
    else if (suffix === "2") dir = def.dir * 2;
    else if (suffix !== "") throw new Error("Unknown move suffix: " + move);
    return { base, axis: def.axis, layer: def.layer, dir };
  }

  // Mutates and returns the cube. Rotates pos and every sticker normal
  // of the cubies whose pos[axis] equals the move's layer.
  function applyMove(cube, move) {
    const { axis, layer, dir } = parseMove(move);
    for (const cubie of cube.cubies) {
      if (cubie.pos[axis] !== layer) continue;
      cubie.pos = rotateVec(cubie.pos, axis, dir);
      for (const sticker of cubie.stickers) {
        sticker.normal = rotateVec(sticker.normal, axis, dir);
      }
    }
    return cube;
  }
  function cloneCube(cube) {
    return {
      cubies: cube.cubies.map((c) => ({
        pos: { x: c.pos.x, y: c.pos.y, z: c.pos.z },
        stickers: c.stickers.map((s) => ({
          color: s.color,
          normal: { x: s.normal.x, y: s.normal.y, z: s.normal.z },
        })),
      })),
    };
  }

  // Applies a whitespace-separated notation string, e.g. "R U R' U2".
  function applyAlgorithm(cube, notationString) {
    const moves = String(notationString).trim().split(/\s+/).filter(Boolean);
    for (const move of moves) applyMove(cube, move);
    return cube;
  }

  // Solved when, for each of the 6 normals, all 9 stickers share a color.
  function isSolved(cube) {
    const groups = new Map();
    for (const cubie of cube.cubies) {
      for (const sticker of cubie.stickers) {
        const key = sticker.normal.x + "," + sticker.normal.y + "," + sticker.normal.z;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(sticker.color);
      }
    }
    for (const colors of groups.values()) {
      if (colors.length !== 9) return false;
      const first = colors[0];
      for (const c of colors) if (c !== first) return false;
    }
    return true;
  }

  // Random scramble of `length` moves. The axis never repeats back-to-back,
  // so there are no redundant consecutive moves on the same axis.
  function generateScramble(length = 20, random = Math.random) {
    const moves = [];
    let prevAxis = null;
    for (let i = 0; i < length; i++) {
      let base;
      do {
        base = MOVE_BASES[Math.floor(random() * MOVE_BASES.length)];
      } while (MOVE_DEFS[base].axis === prevAxis);
      const def = MOVE_DEFS[base];
      const prime = random() < 0.5;
      const double = !prime && random() < 0.25;
      moves.push(base + (prime ? "'" : double ? "2" : ""));
      prevAxis = def.axis;
    }
    return moves.join(" ");
  }

  // The inverse of "X" is "X'", of "X'" is "X", of "X2" is "X2".
  // Suffix-based, because each base move's absolute direction differs.
  function invertMove(move) {
    const base = move[0];
    const suffix = move.slice(1);
    if (!MOVE_DEFS[base]) throw new Error("Unknown move: " + move);
    if (suffix === "2") return base + "2";
    if (suffix === "'") return base;
    if (suffix === "") return base + "'";
    throw new Error("Unknown move suffix: " + move);
  }

  function invertAlgorithm(notationString) {
    const moves = String(notationString).trim().split(/\s+/).filter(Boolean);
    return moves.map(invertMove).reverse().join(" ");
  }

  // The two world axes perpendicular to `normal`, in a deterministic order
  // (the ["x","y","z"] order with the normal's own axis removed). The screen
  // tangents passed to resolveDragToMove() must be in this same order:
  //   normal +/-X -> ["y","z"], +/-Y -> ["x","z"], +/-Z -> ["x","y"].
  function tangentAxesOf(normal) {
    const normalAxis = normal.x !== 0 ? "x" : normal.y !== 0 ? "y" : "z";
    return ["x", "y", "z"].filter((a) => a !== normalAxis);
  }

  // Map a (axis, layer, dir) triple to its move name. `dir` is +1 or -1, the
  // direction of a single 90-degree turn. Each (axis, layer) pair belongs to
  // exactly one of the nine base moves, so this is a total function.
  function moveNameFor(axis, layer, dir) {
    for (const base of MOVE_BASES) {
      const def = MOVE_DEFS[base];
      if (def.axis === axis && def.layer === layer) {
        return def.dir === dir ? base : base + "'";
      }
    }
    throw new Error("No move for axis=" + axis + " layer=" + layer);
  }

  // Resolve a sticker drag into the move it should trigger (AGENTS.md s3).
  //   cubiePos        the grabbed cubie's integer position {x,y,z}
  //   normal          the sticker's unit face normal {x,y,z}
  //   screenTangentU  screen-space projection of tangentAxesOf(normal)[0]
  //   screenTangentV  screen-space projection of tangentAxesOf(normal)[1]
  //   dragDx/dragDy   the drag vector in CSS pixels (screen Y points down)
  // Steps: normalise both screen tangents, pick the one with the larger
  // absolute dot product with the drag, flip it when that dot is negative,
  // rotation axis = cross(normal, tangent), layer = cubiePos on that axis.
  // Returns a move name such as "R", "U'" or "E".
  function resolveDragToMove(cubiePos, normal, screenTangentU, screenTangentV, dragDx, dragDy) {
    const axes = tangentAxesOf(normal);
    const lu = Math.hypot(screenTangentU.x, screenTangentU.y) || 1;
    const lv = Math.hypot(screenTangentV.x, screenTangentV.y) || 1;
    const u = { x: screenTangentU.x / lu, y: screenTangentU.y / lu };
    const v = { x: screenTangentV.x / lv, y: screenTangentV.y / lv };
    const dotU = u.x * dragDx + u.y * dragDy;
    const dotV = v.x * dragDx + v.y * dragDy;

    let axisName;
    let sign;
    if (Math.abs(dotU) >= Math.abs(dotV)) {
      axisName = axes[0];
      sign = dotU < 0 ? -1 : 1;
    } else {
      axisName = axes[1];
      sign = dotV < 0 ? -1 : 1;
    }

    // The chosen world tangent, flipped to match the drag direction.
    const t = { x: 0, y: 0, z: 0 };
    t[axisName] = sign;

    // Rotation axis = cross(normal, tangent). Exactly one component is +/-1.
    const rx = normal.y * t.z - normal.z * t.y;
    const ry = normal.z * t.x - normal.x * t.z;
    const rz = normal.x * t.y - normal.y * t.x;
    let rotAxis;
    let dir;
    if (rx !== 0) { rotAxis = "x"; dir = rx; }
    else if (ry !== 0) { rotAxis = "y"; dir = ry; }
    else { rotAxis = "z"; dir = rz; }

    return moveNameFor(rotAxis, cubiePos[rotAxis], dir);
  }

  const api = {
    MOVE_DEFS,
    MOVE_BASES,
    stickerColor,
    createSolvedCube,
    rotateVec,
    parseMove,
    applyMove,
    cloneCube,
    applyAlgorithm,
    isSolved,
    generateScramble,
    invertMove,
    invertAlgorithm,
    tangentAxesOf,
    resolveDragToMove,
  };

  if (typeof window !== "undefined") {
    window.CubeApp = window.CubeApp || {};
    window.CubeApp.cubeMath = api;
  }
  if (typeof module !== "undefined") module.exports = api;
})();
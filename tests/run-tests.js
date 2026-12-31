// tests/run-tests.js — ChronoCube 3D test suite.
// Uses only Node.js built-in `assert`. Run with: node tests/run-tests.js
"use strict";

const assert = require("assert");
const cubeMath = require("../src/cube-math.js");
const CONFIG = require("../src/config.js");
const renderer = require("../src/renderer.js");
const {
  buildCamera,
  rotatePoint,
  projectPoint,
  cameraDirection,
  depthOf,
  screenDir,
  rotateAroundAxis,
  buildFaces,
  pointInPolygon,
  distToPolygonEdges,
  buildHitTargets,
  hitTestSticker,
  fitCamera,
  faceBrightness,
  shadeColor,
  render,
  CUBE_CORNERS,
  NORMALS,
} = renderer;
const {
  createSolvedCube,
  applyMove,
  applyAlgorithm,
  isSolved,
  generateScramble,
  invertAlgorithm,
  invertMove,
  cloneCube,
  tangentAxesOf,
  resolveDragToMove,
  MOVE_DEFS,
  MOVE_BASES,
} = cubeMath;
const audio = require("../src/audio.js");

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("ok   - " + name);
  } catch (err) {
    failures.push(name);
    console.error("FAIL - " + name);
    console.error("       " + (err && err.message ? err.message : err));
  }
}

// Deterministic PRNG so scramble tests are reproducible.
function makeRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------- Structure & solved state ----------

test("initial cube has 26 cubies", () => {
  const cube = createSolvedCube();
  assert.strictEqual(cube.cubies.length, 26);
});

test("initial cube has 54 stickers", () => {
  const cube = createSolvedCube();
  const total = cube.cubies.reduce((n, c) => n + c.stickers.length, 0);
  assert.strictEqual(total, 54);
});

test("isSolved() is true initially", () => {
  assert.strictEqual(isSolved(createSolvedCube()), true);
});

test("every cubie has 1-3 stickers and valid integer positions", () => {
  const cube = createSolvedCube();
  for (const c of cube.cubies) {
    assert.ok(c.stickers.length >= 1 && c.stickers.length <= 3);
    for (const axis of ["x", "y", "z"]) {
      assert.ok(Number.isInteger(c.pos[axis]) && c.pos[axis] >= -1 && c.pos[axis] <= 1);
    }
  }
});

// ---------- Any face 4 times returns to solved ----------

for (const base of MOVE_BASES) {
  test(base + " x4 returns to solved", () => {
    const cube = createSolvedCube();
    applyAlgorithm(cube, Array(4).fill(base).join(" "));
    assert.strictEqual(isSolved(cube), true);
  });
}

// ---------- Classic sequences ----------

test("R U R' U' repeated 6 times returns to solved", () => {
  const cube = createSolvedCube();
  applyAlgorithm(cube, Array(6).fill("R U R' U'").join(" "));
  assert.strictEqual(isSolved(cube), true);
});

test("R U repeated 105 times returns to solved", () => {
  const cube = createSolvedCube();
  applyAlgorithm(cube, Array(105).fill("R U").join(" "));
  assert.strictEqual(isSolved(cube), true);
});

// ---------- Every move followed by its prime ----------

for (const base of MOVE_BASES) {
  test(base + " then " + base + "' returns to solved", () => {
    const cube = createSolvedCube();
    applyAlgorithm(cube, base + " " + base + "'");
    assert.strictEqual(isSolved(cube), true);
  });
  test(base + "2 then " + base + "2 returns to solved", () => {
    const cube = createSolvedCube();
    applyAlgorithm(cube, base + "2 " + base + "2");
    assert.strictEqual(isSolved(cube), true);
  });
}

// ---------- Sticker mappings (AGENTS.md section 5) ----------
// A clockwise move sends stickers: R Front->Up, L Front->Down, U Front->Left,
// D Front->Right, F Up->Right, B Up->Left, M Front->Down, E Front->Right,
// S Up->Right.

function mappingHold(move, from, to) {
  const def = MOVE_DEFS[move[0]];
  const cube = createSolvedCube();
  const tracked = [];
  for (const cubie of cube.cubies) {
    if (cubie.pos[def.axis] !== def.layer) continue;
    for (const s of cubie.stickers) {
      if (s.normal.x === from.x && s.normal.y === from.y && s.normal.z === from.z) {
        tracked.push(s);
      }
    }
  }
  assert.ok(tracked.length > 0, "no sticker found on the turning layer");
  applyMove(cube, move);
  for (const s of tracked) {
    assert.deepStrictEqual(s.normal, to);
  }
}

const MAPPINGS = [
  ["R", { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }],
  ["L", { x: 0, y: 0, z: 1 }, { x: 0, y: -1, z: 0 }],
  ["U", { x: 0, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }],
  ["D", { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }],
  ["F", { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }],
  ["B", { x: 0, y: 1, z: 0 }, { x: -1, y: 0, z: 0 }],
  ["M", { x: 0, y: 0, z: 1 }, { x: 0, y: -1, z: 0 }],
  ["E", { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }],
  ["S", { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }],
];
for (const [move, from, to] of MAPPINGS) {
  test(move + " maps normal " + JSON.stringify(from) + " -> " + JSON.stringify(to), () => {
    mappingHold(move, from, to);
  });
}

// ---------- Scramble + inverse ----------

test("a 25-move scramble followed by its inverse returns to solved", () => {
  const scramble = generateScramble(25, makeRandom(42));
  const cube = createSolvedCube();
  applyAlgorithm(cube, scramble);
  applyAlgorithm(cube, invertAlgorithm(scramble));
  assert.strictEqual(isSolved(cube), true);
});

test("many scrambles invert cleanly (deterministic seeds)", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const scramble = generateScramble(20, makeRandom(seed));
    const cube = createSolvedCube();
    applyAlgorithm(cube, scramble);
    applyAlgorithm(cube, invertAlgorithm(scramble));
    assert.strictEqual(isSolved(cube), true, "seed " + seed + " failed: " + scramble);
  }
});

test("generateScramble avoids consecutive moves on the same axis", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const scramble = generateScramble(20, makeRandom(seed));
    const moves = scramble.split(" ");
    assert.strictEqual(moves.length, 20);
    for (let i = 1; i < moves.length; i++) {
      const prevAxis = MOVE_DEFS[moves[i - 1][0]].axis;
      const axis = MOVE_DEFS[moves[i][0]].axis;
      assert.notStrictEqual(axis, prevAxis, "seed " + seed + " repeated axis at " + i);
    }
  }
});

test("generateScramble default length is 20", () => {
  assert.strictEqual(generateScramble().split(" ").length, 20);
});

// ---------- invertMove ----------

test("invertMove flips primes and keeps doubles", () => {
  assert.strictEqual(invertMove("R"), "R'");
  assert.strictEqual(invertMove("R'"), "R");
  assert.strictEqual(invertMove("R2"), "R2");
  assert.strictEqual(invertMove("M"), "M'");
  assert.strictEqual(invertMove("M'"), "M");
  assert.strictEqual(invertMove("S2"), "S2");
});

test("invertAlgorithm reverses order and inverts each move", () => {
  assert.strictEqual(invertAlgorithm("R U R'"), "R U' R'");
  assert.strictEqual(invertAlgorithm("R U"), "U' R'");
});

// ---------- cloneCube ----------

test("cloneCube produces an independent copy", () => {
  const a = createSolvedCube();
  const b = cloneCube(a);
  applyMove(a, "R");
  assert.strictEqual(isSolved(b), true, "clone should stay solved");
  assert.strictEqual(isSolved(a), false, "original should be unsolved");
});

// ---------- Camera math (renderer.js) ----------

test("buildCamera fills in defaults and respects overrides", () => {
  const cam = buildCamera();
  assert.strictEqual(cam.yaw, -0.65);
  assert.strictEqual(cam.pitch, 0.45);
  assert.strictEqual(cam.fov, 520);
  assert.ok(cam.distance > 0);
  const cam2 = buildCamera({ yaw: 0.1, distance: 9 });
  assert.strictEqual(cam2.yaw, 0.1);
  assert.strictEqual(cam2.distance, 9);
  assert.strictEqual(cam2.pitch, 0.45, "unspecified fields keep defaults");
});

test("rotatePoint is the identity at yaw=0, pitch=0", () => {
  const p = { x: 1, y: -2, z: 3 };
  const r = rotatePoint(p, 0, 0);
  assert.deepStrictEqual(r, { x: 1, y: -2, z: 3 });
});

test("rotatePoint preserves vector length", () => {
  const angles = [0, 0.3, -0.65, Math.PI / 2, Math.PI, -Math.PI / 3];
  const points = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 1.5, y: -1.5, z: 1.5 },
  ];
  for (const yaw of angles) {
    for (const pitch of angles) {
      for (const p of points) {
        const r = rotatePoint(p, yaw, pitch);
        const lenIn = Math.hypot(p.x, p.y, p.z);
        const lenOut = Math.hypot(r.x, r.y, r.z);
        assert.ok(
          Math.abs(lenIn - lenOut) < 1e-9,
          "length changed for " + JSON.stringify(p) + " yaw=" + yaw + " pitch=" + pitch
        );
      }
    }
  }
});

test("rotatePoint yaw=+90deg maps +X to -Z", () => {
  const r = rotatePoint({ x: 1, y: 0, z: 0 }, Math.PI / 2, 0);
  assert.ok(Math.abs(r.x) < 1e-9);
  assert.ok(Math.abs(r.y) < 1e-9);
  assert.ok(Math.abs(r.z + 1) < 1e-9, "expected z=-1, got " + r.z);
});

test("rotatePoint never yields negative zero", () => {
  // sin/cos of common angles can produce -0; the + 0 guard must clean it up.
  const r = rotatePoint({ x: 0, y: 0, z: 0 }, Math.PI, Math.PI);
  assert.ok(!Object.is(r.x, -0));
  assert.ok(!Object.is(r.y, -0));
  assert.ok(!Object.is(r.z, -0));
});

test("projectPoint flips Y (up is up on screen)", () => {
  const cam = buildCamera({ yaw: 0, pitch: 0, distance: 6 });
  const up = projectPoint({ x: 0, y: 1, z: 0 }, cam, 200, 200);
  const down = projectPoint({ x: 0, y: -1, z: 0 }, cam, 200, 200);
  assert.ok(up.y < 100, "up point should be above centre, got y=" + up.y);
  assert.ok(down.y > 100, "down point should be below centre, got y=" + down.y);
});

test("projectPoint centres the origin", () => {
  const cam = buildCamera({ yaw: 0, pitch: 0, distance: 6 });
  const c = projectPoint({ x: 0, y: 0, z: 0 }, cam, 400, 300);
  assert.strictEqual(c.x, 200);
  assert.strictEqual(c.y, 150);
});

test("projectPoint applies perspective (closer points are larger)", () => {
  const cam = buildCamera({ yaw: 0, pitch: 0, distance: 6 });
  const near = projectPoint({ x: 0, y: 1, z: 1 }, cam, 200, 200);
  const far = projectPoint({ x: 0, y: 1, z: -1 }, cam, 200, 200);
  assert.ok(near.scale > far.scale, "near scale should exceed far scale");
  // Same world offset, so the nearer point lands further from the centre.
  assert.ok(Math.abs(near.y - 100) > Math.abs(far.y - 100));
});

test("projectPoint returns null behind the camera plane", () => {
  const cam = buildCamera({ yaw: 0, pitch: 0, distance: 6 });
  const behind = projectPoint({ x: 0, y: 0, z: 10 }, cam, 200, 200);
  assert.strictEqual(behind, null);
});

test("projectPoint keeps the whole solved cube in front of the camera", () => {
  const cam = buildCamera();
  const cube = createSolvedCube();
  for (const cubie of cube.cubies) {
    for (const dx of [-0.5, 0.5]) {
      for (const dy of [-0.5, 0.5]) {
        for (const dz of [-0.5, 0.5]) {
          const corner = {
            x: cubie.pos.x + dx,
            y: cubie.pos.y + dy,
            z: cubie.pos.z + dz,
          };
          const s = projectPoint(corner, cam, 800, 600);
          assert.ok(s !== null, "corner should be in front of the camera");
          assert.ok(s.depth > 0);
        }
      }
    }
  }
});

// ---------- buildFaces (renderer.js) ----------

test("cameraDirection points from the cube centre toward the camera", () => {
  const cam = buildCamera({ yaw: 0, pitch: 0 });
  const d = cameraDirection(cam);
  assert.ok(Math.abs(d.x) < 1e-9);
  assert.ok(Math.abs(d.y) < 1e-9);
  assert.ok(Math.abs(d.z - 1) < 1e-9, "front-facing camera looks down +Z");
});

test("buildFaces shows 27 stickers for a solved cube at the default camera", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const faces = buildFaces(cube, cam);
  const stickers = faces.filter((f) => f.kind === "sticker");
  assert.strictEqual(stickers.length, 27, "expected 27 visible stickers");
});

test("buildFaces emits every sticker right after its own dark face", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const faces = buildFaces(cube, cam);
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    if (f.kind !== "sticker") continue;
    assert.ok(i > 0, "sticker must follow a face");
    const prev = faces[i - 1];
    assert.strictEqual(prev.kind, "face");
    assert.strictEqual(prev.cubie, f.cubie, "sticker follows its own cubie");
    assert.deepStrictEqual(prev.normal, f.normal, "sticker follows its own face");
  }
});

test("buildFaces skips faces pointing away from the camera", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const camDir = cameraDirection(cam);
  const faces = buildFaces(cube, cam);
  for (const f of faces) {
    const dot =
      f.normal.x * camDir.x + f.normal.y * camDir.y + f.normal.z * camDir.z;
    assert.ok(dot > 0, "emitted face points away from the camera: " + JSON.stringify(f.normal));
  }
});

test("buildFaces culls perspective-back-facing faces at a close shallow angle", () => {
  const cube = createSolvedCube();
  // Camera close in, looking almost straight at the -X face from the left and
  // slightly above. A single fixed view direction (the orthographic test) is
  // not valid for a perspective camera this close: it keeps faces the camera
  // actually sees from behind, which then bleed over the front face.
  const cam = buildCamera({ yaw: 1.47, pitch: 0.3, distance: 6 });
  const camDir = cameraDirection(cam);
  const camPos = {
    x: camDir.x * cam.distance,
    y: camDir.y * cam.distance,
    z: camDir.z * cam.distance,
  };
  const faces = buildFaces(cube, cam);

  const faceOf = (pos, normal) =>
    faces.find(
      (f) =>
        f.cubie.pos.x === pos.x &&
        f.cubie.pos.y === pos.y &&
        f.cubie.pos.z === pos.z &&
        f.normal.x === normal.x &&
        f.normal.y === normal.y &&
        f.normal.z === normal.z
    );

  // The -X (orange) face of the left-centre cubie faces the camera: keep it.
  assert.ok(
    faceOf({ x: -1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }),
    "camera-facing -X face of (-1,0,0) must be drawn"
  );

  // The +Z face of the front-centre cubie (0,0,1) sits at z = 1.48 while the
  // camera is at z ~ 0.58, so the camera is behind that face plane. The old
  // fixed-direction check (dot(n, camDir) = +0.096) wrongly kept it and a green
  // sticker bled over the red face; it must now be culled.
  assert.ok(
    !faceOf({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 }),
    "back-facing +Z face of (0,0,1) must be culled"
  );

  // No emitted face may be back-facing with respect to the real camera position.
  for (const f of faces) {
    const c = f.center;
    const dot =
      f.normal.x * (camPos.x - c.x) +
      f.normal.y * (camPos.y - c.y) +
      f.normal.z * (camPos.z - c.z);
    assert.ok(
      dot > 0,
      "emitted a perspective-back-facing face: " + JSON.stringify(f.normal)
    );
  }
});

test("buildFaces draws slabs farthest to nearest", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const camDir = cameraDirection(cam);
  // Slab axis is the axis the camera looks along most.
  const axes = ["x", "y", "z"];
  let slabAxis = axes[0];
  for (const a of axes) {
    if (Math.abs(camDir[a]) > Math.abs(camDir[slabAxis])) slabAxis = a;
  }
  assert.strictEqual(slabAxis, "z", "default camera looks mostly along Z");

  const faces = buildFaces(cube, cam);
  // First occurrence order of slab coordinates must be -1, 0, 1.
  const seen = [];
  for (const f of faces) {
    const k = f.cubie.pos[slabAxis];
    if (seen[seen.length - 1] !== k) seen.push(k);
  }
  assert.deepStrictEqual(seen, [-1, 0, 1], "slabs must draw farthest to nearest");
});

test("buildFaces cubies within a slab are farthest to nearest", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const camDir = cameraDirection(cam);
  let slabAxis = "x";
  for (const a of ["x", "y", "z"]) {
    if (Math.abs(camDir[a]) > Math.abs(camDir[slabAxis])) slabAxis = a;
  }
  // The camera sits at distance * camDir in world space.
  const camPos = {
    x: camDir.x * cam.distance,
    y: camDir.y * cam.distance,
    z: camDir.z * cam.distance,
  };
  const distToCam = (p) =>
    Math.hypot(p.x - camPos.x, p.y - camPos.y, p.z - camPos.z);
  const faces = buildFaces(cube, cam);
  // Within each slab, the first appearance of each cubie must have
  // non-increasing distance to the camera position (farthest cubie first).
  let currentSlab = null;
  let lastCubie = null;
  let lastDist = Infinity;
  for (const f of faces) {
    if (f.kind !== "face") continue;
    const k = f.cubie.pos[slabAxis];
    const key = f.cubie.pos.x + "," + f.cubie.pos.y + "," + f.cubie.pos.z;
    if (k !== currentSlab) {
      currentSlab = k;
      lastCubie = null;
      lastDist = Infinity;
    }
    if (key === lastCubie) continue; // already checked this cubie
    lastCubie = key;
    const d = distToCam(f.cubie.pos);
    assert.ok(
      d <= lastDist + 1e-9,
      "cubies within a slab must be drawn farthest to nearest by distance to the camera"
    );
    lastDist = d;
  }
});

test("buildFaces orders slabs by distance from the camera position", () => {
  const cube = createSolvedCube();
  // A close camera: the slab plane closest to the camera along the axis is
  // not simply the one with the largest k * camDir[axis], so the order must
  // come from |k - camPos[axis]| instead.
  const cam = buildCamera({ distance: 0.6 });
  const camDir = cameraDirection(cam);
  let slabAxis = "x";
  for (const a of ["x", "y", "z"]) {
    if (Math.abs(camDir[a]) > Math.abs(camDir[slabAxis])) slabAxis = a;
  }
  assert.strictEqual(slabAxis, "z", "default angles look mostly along Z");
  const faces = buildFaces(cube, cam);
  const seen = [];
  for (const f of faces) {
    const k = f.cubie.pos[slabAxis];
    if (seen[seen.length - 1] !== k) seen.push(k);
  }
  // camPos.z = 0.6 * camDir.z ~= 0.43, so |k - camPos.z| is 1.43 (k=-1),
  // 0.57 (k=1) and 0.43 (k=0): farthest slab first.
  assert.deepStrictEqual(
    seen,
    [-1, 1, 0],
    "slabs must order by |k - camPos[axis]|, farthest first"
  );
});

test("buildFaces returns one dark face per camera-facing cubie normal", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const faces = buildFaces(cube, cam);
  const faceCount = faces.filter((f) => f.kind === "face").length;
  // 3 visible outer faces * 9 cubies = 27, plus camera-facing inner faces
  // that get overdrawn. At minimum the 27 outer ones must be present.
  assert.ok(faceCount >= 27, "expected at least 27 dark faces, got " + faceCount);
  // Every sticker color must be one of the six face colors.
  const valid = new Set(Object.values(CONFIG.FACE_COLORS));
  for (const f of faces) {
    if (f.kind === "sticker") {
      assert.ok(valid.has(f.color), "unexpected sticker color " + f.color);
    } else {
      assert.strictEqual(f.color, CONFIG.BODY_COLOR);
    }
  }
});

// ---------- rotateAroundAxis (renderer.js) ----------

test("rotateAroundAxis matches the AGENTS.md section 2 formulas at +90", () => {
  const p = { x: 1, y: 2, z: 3 };
  // X: (x,y,z) -> (x,-z,y)
  const rx = rotateAroundAxis(p, "x", Math.PI / 2);
  assert.ok(Math.abs(rx.x - 1) < 1e-9);
  assert.ok(Math.abs(rx.y + 3) < 1e-9, "x-rot y should be -z, got " + rx.y);
  assert.ok(Math.abs(rx.z - 2) < 1e-9, "x-rot z should be y, got " + rx.z);
  // Y: (x,y,z) -> (z,y,-x)
  const ry = rotateAroundAxis(p, "y", Math.PI / 2);
  assert.ok(Math.abs(ry.x - 3) < 1e-9);
  assert.ok(Math.abs(ry.y - 2) < 1e-9);
  assert.ok(Math.abs(ry.z + 1) < 1e-9);
  // Z: (x,y,z) -> (-y,x,z)
  const rz = rotateAroundAxis(p, "z", Math.PI / 2);
  assert.ok(Math.abs(rz.x + 2) < 1e-9);
  assert.ok(Math.abs(rz.y - 1) < 1e-9);
  assert.ok(Math.abs(rz.z - 3) < 1e-9);
});

test("rotateAroundAxis at -90 equals applying +90 three times", () => {
  const points = [
    { x: 1, y: 2, z: 3 },
    { x: -1, y: 0, z: 1 },
    { x: 0, y: -1, z: 0 },
  ];
  for (const axis of ["x", "y", "z"]) {
    for (const p of points) {
      const once = rotateAroundAxis(p, axis, Math.PI / 2);
      const twice = rotateAroundAxis(once, axis, Math.PI / 2);
      const thrice = rotateAroundAxis(twice, axis, Math.PI / 2);
      const neg = rotateAroundAxis(p, axis, -Math.PI / 2);
      assert.ok(
        Math.abs(neg.x - thrice.x) < 1e-9 &&
          Math.abs(neg.y - thrice.y) < 1e-9 &&
          Math.abs(neg.z - thrice.z) < 1e-9,
        axis + " mismatch for " + JSON.stringify(p)
      );
    }
  }
});

test("rotateAroundAxis preserves length and never yields negative zero", () => {
  const angles = [0, 0.4, Math.PI / 2, Math.PI, -Math.PI / 2, -Math.PI];
  const points = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0.5, y: -0.5, z: 0.5 },
  ];
  for (const axis of ["x", "y", "z"]) {
    for (const angle of angles) {
      for (const p of points) {
        const r = rotateAroundAxis(p, axis, angle);
        const lenIn = Math.hypot(p.x, p.y, p.z);
        const lenOut = Math.hypot(r.x, r.y, r.z);
        assert.ok(Math.abs(lenIn - lenOut) < 1e-9, "length changed on " + axis);
        assert.ok(!Object.is(r.x, -0) && !Object.is(r.y, -0) && !Object.is(r.z, -0));
      }
    }
  }
});

// ---------- buildFaces with activeTurn (renderer.js) ----------

test("buildFaces forces the slab axis to the turning axis during a turn", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  // Default camera looks mostly along Z, but an X turn must slab along X.
  const turn = { axis: "x", layer: 1, dir: -1, progress: 0.5 };
  const faces = buildFaces(cube, cam, turn);
  const seen = [];
  for (const f of faces) {
    const k = f.cubie.pos.x;
    if (seen[seen.length - 1] !== k) seen.push(k);
  }
  assert.deepStrictEqual(seen, [-1, 0, 1], "slabs must draw farthest to nearest along X");
});

test("buildFaces rotates the turning layer around the axis", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  // Halfway through an U move: layer y=1, dir -1, progress 0.5 -> -45deg.
  const turn = { axis: "y", layer: 1, dir: -1, progress: 0.5 };
  const angle = (-1 * 0.5 * Math.PI) / 2;
  const faces = buildFaces(cube, cam, turn);

  let turningChecked = 0;
  for (const f of faces) {
    const turning = f.cubie.pos.y === 1;
    if (!turning) {
      // Non-turning cubies keep axis-aligned geometry.
      assert.deepStrictEqual(f.center, {
        x: f.cubie.pos.x + f.normal.x * 0.48,
        y: f.cubie.pos.y + f.normal.y * 0.48,
        z: f.cubie.pos.z + f.normal.z * 0.48,
      });
      continue;
    }
    turningChecked++;
    // Rotated cubie: centre = rotated position + rotated normal * half.
    const eff = rotateAroundAxis(f.cubie.pos, "y", angle);
    assert.ok(
      Math.abs(f.center.x - (eff.x + f.normal.x * 0.48)) < 1e-9 &&
        Math.abs(f.center.y - (eff.y + f.normal.y * 0.48)) < 1e-9 &&
        Math.abs(f.center.z - (eff.z + f.normal.z * 0.48)) < 1e-9,
      "turning face centre not rotated: " + JSON.stringify(f.center)
    );
  }
  assert.ok(turningChecked > 0, "expected some turning-layer faces");
});

test("buildFaces at progress 0 or 1 matches the idle draw list", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const idle = buildFaces(cube, cam);
  for (const progress of [0, 1]) {
    const turn = { axis: "x", layer: 1, dir: -1, progress };
    const faces = buildFaces(cube, cam, turn);
    assert.strictEqual(faces.length, idle.length, "progress " + progress + " length");
    for (let i = 0; i < faces.length; i++) {
      assert.strictEqual(faces[i].kind, idle[i].kind);
      assert.strictEqual(faces[i].cubie, idle[i].cubie);
      assert.strictEqual(faces[i].color, idle[i].color);
      for (let c = 0; c < 4; c++) {
        assert.ok(
          Math.abs(faces[i].corners[c].x - idle[i].corners[c].x) < 1e-9 &&
            Math.abs(faces[i].corners[c].y - idle[i].corners[c].y) < 1e-9 &&
            Math.abs(faces[i].corners[c].z - idle[i].corners[c].z) < 1e-9,
          "progress " + progress + " corner " + c + " differs from idle"
        );
      }
    }
  }
});

test("buildFaces keeps sticker-after-face order during a turn", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const turn = { axis: "z", layer: 1, dir: -1, progress: 0.37 };
  const faces = buildFaces(cube, cam, turn);
  assert.ok(faces.length > 0);
  for (let i = 0; i < faces.length; i++) {
    if (faces[i].kind !== "sticker") continue;
    assert.ok(i > 0);
    const prev = faces[i - 1];
    assert.strictEqual(prev.kind, "face");
    assert.strictEqual(prev.cubie, faces[i].cubie);
    assert.deepStrictEqual(prev.normal, faces[i].normal);
  }
});

// ---------- render helpers (renderer.js) ----------

test("fitCamera makes the idle cube fill about 60% of the shorter side", () => {
  const cam = buildCamera();
  const width = 800;
  const height = 600;
  const fitted = fitCamera(cam, width, height);
  // Project all 8 extreme corners; the largest deviation from the centre
  // must be about half of 60% of the shorter side (300px * 0.6 / 2 = 180px).
  let maxDev = 0;
  for (const c of CUBE_CORNERS) {
    const s = projectPoint(c, fitted, width, height);
    assert.ok(s !== null, "corner must stay in front of the camera");
    maxDev = Math.max(maxDev, Math.abs(s.x - width / 2), Math.abs(s.y - height / 2));
  }
  const target = 0.3 * Math.min(width, height);
  assert.ok(
    Math.abs(maxDev - target) < target * 0.02,
    "cube extent " + maxDev + " should be about " + target
  );
});

test("fitCamera scales fov with canvas size", () => {
  const cam = buildCamera();
  const small = fitCamera(cam, 400, 400);
  const large = fitCamera(cam, 800, 800);
  assert.ok(
    Math.abs(large.fov / small.fov - 2) < 1e-9,
    "doubling the shorter side should double the fov"
  );
});

test("fitCamera fills 85% of the width on narrow portrait screens", () => {
  const cam = buildCamera();
  // A phone in portrait: width < 600 and height > width. The cube should
  // fill about 85% of the WIDTH (not 60% of the shorter side, which would
  // leave it tiny on a tall screen).
  const width = 375;
  const height = 812;
  const fitted = fitCamera(cam, width, height);
  let maxDev = 0;
  for (const c of CUBE_CORNERS) {
    const s = projectPoint(c, fitted, width, height);
    assert.ok(s !== null, "corner must stay in front of the camera");
    maxDev = Math.max(maxDev, Math.abs(s.x - width / 2), Math.abs(s.y - height / 2));
  }
  const target = 0.425 * width; // 85% of width / 2
  assert.ok(
    Math.abs(maxDev - target) < target * 0.02,
    "portrait cube extent " + maxDev + " should be about " + target
  );
});

test("fitCamera keeps 60% of the shorter side outside portrait", () => {
  const cam = buildCamera();
  // Wide-but-short (width >= 600): unchanged 60% rule.
  const wide = fitCamera(cam, 800, 400);
  let maxDev = 0;
  for (const c of CUBE_CORNERS) {
    const s = projectPoint(c, wide, 800, 400);
    maxDev = Math.max(maxDev, Math.abs(s.x - 400), Math.abs(s.y - 200));
  }
  const target = 0.3 * 400;
  assert.ok(
    Math.abs(maxDev - target) < target * 0.02,
    "wide canvas extent " + maxDev + " should be about " + target
  );

  // Narrow-but-landscape (width < 600 but height <= width): also unchanged.
  const squat = fitCamera(cam, 500, 400);
  maxDev = 0;
  for (const c of CUBE_CORNERS) {
    const s = projectPoint(c, squat, 500, 400);
    maxDev = Math.max(maxDev, Math.abs(s.x - 250), Math.abs(s.y - 200));
  }
  assert.ok(
    Math.abs(maxDev - target) < target * 0.02,
    "short landscape extent " + maxDev + " should be about " + target
  );
});

test("a smaller camera distance makes the cube project larger (zoom)", () => {
  const cam = fitCamera(buildCamera(), 800, 600);
  // The fit is fixed per canvas size, so zooming must not change the fov.
  // (If it did, the zoom would be cancelled out by the re-fit.)
  const zoomed = fitCamera(
    Object.assign({}, cam, { distance: cam.distance / 2 }),
    800,
    600
  );
  assert.strictEqual(zoomed.fov, cam.fov, "fov stays fixed when zooming");
  // A smaller distance projects every corner farther from the screen centre.
  for (const c of CUBE_CORNERS) {
    const a = projectPoint(c, cam, 800, 600);
    const b = projectPoint(c, zoomed, 800, 600);
    assert.ok(a !== null && b !== null, "all corners stay in front of the camera");
    const da = Math.hypot(a.x - 400, a.y - 300);
    const db = Math.hypot(b.x - 400, b.y - 300);
    assert.ok(db > da, "the zoomed projection is larger");
  }
  // Hit testing uses the same camera as drawing: a zoomed sticker still hits
  // at the centroid of its zoomed projection.
  const cube = createSolvedCube();
  const targets = buildHitTargets(cube, zoomed, 800, 600, null);
  assert.ok(targets.length > 0, "zoomed camera still has hit targets");
  const t = targets[0];
  let cx = 0;
  let cy = 0;
  for (const p of t.polygon) {
    cx += p.x;
    cy += p.y;
  }
  cx /= t.polygon.length;
  cy /= t.polygon.length;
  const hit = hitTestSticker(cube, zoomed, 800, 600, cx, cy);
  assert.ok(hit, "centroid of a zoomed sticker must hit");
  assert.strictEqual(hit.cubie, t.cubie, "zoomed hit finds the right cubie");
});

test("shadeColor scales and clamps hex colors", () => {
  assert.strictEqual(shadeColor("#ffffff", 1), "rgb(255,255,255)");
  assert.strictEqual(shadeColor("#000000", 1), "rgb(0,0,0)");
  assert.strictEqual(shadeColor("#808080", 0.5), "rgb(64,64,64)");
  // Brightness above 1 clamps at 255 instead of overflowing.
  assert.strictEqual(shadeColor("#ffffff", 1.5), "rgb(255,255,255)");
});

test("faceBrightness stays within the 0.56..1.0 lighting band", () => {
  for (const n of NORMALS) {
    const b = faceBrightness(n);
    assert.ok(b >= 0.56 - 1e-9 && b <= 1.0 + 1e-9, "brightness out of band: " + b);
  }
  // The up face catches the studio light more than the down face.
  assert.ok(faceBrightness({ x: 0, y: 1, z: 0 }) > faceBrightness({ x: 0, y: -1, z: 0 }));
});

// A recording fake 2D context: counts draw calls, stores the last styles.
function makeFakeCtx() {
  const ctx = {
    fills: 0,
    strokes: 0,
    clearRects: 0,
    transforms: 0,
    fillRects: 0,
    lastFillStyle: null,
    lastStrokeStyle: null,
    save() {},
    restore() {},
    setTransform() {
      ctx.transforms++;
    },
    clearRect() {
      ctx.clearRects++;
    },
    fillRect() {
      ctx.fillRects++;
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    quadraticCurveTo() {},
    arc() {},
    fill() {
      ctx.fills++;
    },
    stroke() {
      ctx.strokes++;
    },
  };
  Object.defineProperty(ctx, "fillStyle", {
    set(v) {
      ctx.lastFillStyle = v;
    },
    get() {
      return ctx.lastFillStyle;
    },
  });
  Object.defineProperty(ctx, "strokeStyle", {
    set(v) {
      ctx.lastStrokeStyle = v;
    },
    get() {
      return ctx.lastStrokeStyle;
    },
  });
  return ctx;
}

test("render draws every face and sticker of the solved cube", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const ctx = makeFakeCtx();
  render(ctx, cube, cam, 800, 600, 2);
  assert.strictEqual(ctx.clearRects, 1, "render clears once");
  assert.strictEqual(ctx.transforms, 1, "render applies the dpr transform once");
  const faces = buildFaces(cube, fitCamera(cam, 800, 600));
  assert.strictEqual(ctx.fills, faces.length, "one fill per face entry");
  assert.strictEqual(ctx.strokes, 0, "no hover, no strokes");
  // Sticker fills must not be the body color.
  assert.notStrictEqual(ctx.lastFillStyle, shadeColor(CONFIG.BODY_COLOR, 1));
});

test("render strokes the hovered sticker with the highlight border", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  // Pick a front-face cubie (has a +Z sticker, visible at the default camera).
  const cubie = cube.cubies.find((c) =>
    c.stickers.some((s) => s.normal.x === 0 && s.normal.y === 0 && s.normal.z === 1)
  );
  assert.ok(cubie, "expected a front cubie");
  const ctx = makeFakeCtx();
  render(ctx, cube, cam, 800, 600, 1, {
    cubie,
    normal: { x: 0, y: 0, z: 1 },
  });
  assert.strictEqual(ctx.strokes, 1, "exactly one hovered sticker");
  assert.strictEqual(ctx.lastStrokeStyle, "rgba(255,255,255,0.45)");
});

test("render does not stroke a hover that is not visible", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  // A back-face cubie is hidden at the default camera, so no highlight.
  const cubie = cube.cubies.find((c) =>
    c.stickers.some((s) => s.normal.x === 0 && s.normal.y === 0 && s.normal.z === -1)
  );
  const ctx = makeFakeCtx();
  render(ctx, cube, cam, 800, 600, 1, {
    cubie,
    normal: { x: 0, y: 0, z: -1 },
  });
  assert.strictEqual(ctx.strokes, 0);
});

test("render draws a mid-turn slice without errors", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const ctx = makeFakeCtx();
  const turn = { axis: "y", layer: 1, dir: -1, progress: 0.5 };
  render(ctx, cube, cam, 800, 600, 2, null, turn);
  assert.strictEqual(ctx.clearRects, 1);
  const faces = buildFaces(cube, fitCamera(cam, 800, 600), turn);
  assert.strictEqual(ctx.fills, faces.length, "one fill per face entry mid-turn");
  assert.ok(faces.length > 0, "mid-turn still draws faces");
});

test("render of a full 180-degree double turn draws without errors", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const ctx = makeFakeCtx();
  // dir -2 (R2) at progress 0.5 is a 180-degree slice rotation.
  const turn = { axis: "x", layer: 1, dir: -2, progress: 0.5 };
  render(ctx, cube, cam, 800, 600, 1, null, turn);
  assert.strictEqual(ctx.clearRects, 1);
  assert.ok(ctx.fills > 0);
});

// ---------- main.js bootstrap (fake canvas + page) ----------

const main = require("../src/main.js");

// A fake canvas element: records its backing-store size, serves a fake 2D
// context, reports a CSS-pixel bounding rect the test can change, and captures
// event listeners so tests can dispatch synthetic pointer events.
function makeFakeCanvas(width, height) {
  const canvas = {
    width: 0,
    height: 0,
    _rect: { left: 0, top: 0, width, height },
    _ctx: makeFakeCtx(),
    _listeners: {},
    // Pointers "captured" via setPointerCapture, in call order.
    _captured: [],
    getContext() {
      return canvas._ctx;
    },
    getBoundingClientRect() {
      return canvas._rect;
    },
    addEventListener(type, fn) {
      canvas._listeners[type] = fn;
    },
    setPointerCapture(id) {
      canvas._captured.push(id);
    },
  };
  return canvas;
}

test("main.start draws the solved cube on load and redraws on resize", () => {
  const canvas = makeFakeCanvas(800, 600);
  const listeners = {};
  const fakeWindow = {
    devicePixelRatio: 2,
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
  };
  const fakeDocument = {
    readyState: "complete",
    getElementById(id) {
      // Only the canvas exists here; HUD ids return null and main.start must
      // skip their wiring gracefully.
      return id === "cube-canvas" ? canvas : null;
    },
    addEventListener() {},
  };
  const game = main.start({
    window: fakeWindow,
    document: fakeDocument,
    config: CONFIG,
    cubeMath: cubeMath,
    renderer: renderer,
  });

  // Backing store is CSS size * devicePixelRatio.
  assert.strictEqual(canvas.width, 1600);
  assert.strictEqual(canvas.height, 1200);
  assert.strictEqual(game.state.cube.cubies.length, 26, "starts solved");
  assert.ok(isSolved(game.state.cube));

  // Something is actually drawn on load.
  const fillsAfterLoad = canvas._ctx.fills;
  assert.ok(fillsAfterLoad > 0, "expected fills on load, got " + fillsAfterLoad);
  assert.strictEqual(canvas._ctx.clearRects, 1, "one clear on load");

  // Resize to a new CSS size: backing store and redraw follow.
  canvas._rect = { left: 0, top: 0, width: 400, height: 400 };
  listeners.resize();
  assert.strictEqual(canvas.width, 800);
  assert.strictEqual(canvas.height, 800);
  assert.ok(canvas._ctx.fills > fillsAfterLoad, "redraws after resize");
  assert.strictEqual(canvas._ctx.clearRects, 2, "one clear per draw");
});

// ---------- Slice animation driver (main.js) ----------

// A fake window that captures requestAnimationFrame callbacks and window-level
// event listeners so tests can drive animation frames and mouse events with
// explicit values.
function makeFakeWindowWithRaf() {
  const win = {
    devicePixelRatio: 1,
    _raf: null,
    _listeners: {},
    // Fake clock: performance.now() tracks the last rAF timestamp, so timer
    // tests can drive time deterministically alongside the animation frames.
    _now: 0,
    performance: {
      now() {
        return win._now;
      },
    },
    addEventListener(type, fn) {
      win._listeners[type] = fn;
    },
    requestAnimationFrame(fn) {
      win._raf = fn;
      return 1;
    },
  };
  return win;
}

// Run one animation frame at timestamp `t`, keeping the fake clock in sync
// so performance.now() matches the rAF timestamp.
function rafAt(win, t) {
  win._now = t;
  if (win._raf) win._raf(t);
}

// A minimal fake DOM element: records textContent, hidden state and click
// listeners.
function makeFakeElement(id) {
  const el = {
    id,
    textContent: "",
    hidden: false,
    _listeners: {},
    addEventListener(type, fn) {
      el._listeners[type] = fn;
    },
    click() {
      if (el._listeners.click) el._listeners.click({});
    },
  };
  return el;
}

// The HUD ids main.start looks up, in lookup order. The Milestone 5 ids
// (solved modal, help popover, net mini-map) are included so tests can drive
// the full UI.
const HUD_IDS = [
  "move-counter",
  "solve-timer",
  "btn-scramble",
  "btn-reset",
  "btn-undo",
  "btn-redo",
  "btn-mute",
  "solve-modal",
  "modal-time",
  "modal-moves",
  "modal-tps",
  "modal-best",
  "modal-badge",
  "btn-modal-scramble",
  "btn-modal-close",
  "help-popover",
  "btn-help",
  "btn-help-close",
  "mini-map",
  "btn-mini-toggle",
  "btn-mini-close",
];

function makeGame(win) {
  const canvas = makeFakeCanvas(800, 600);
  const hudElements = {};
  for (const id of HUD_IDS) hudElements[id] = makeFakeElement(id);
  // Panels start hidden in index.html, so mirror that in the fake DOM.
  hudElements["solve-modal"].hidden = true;
  hudElements["help-popover"].hidden = true;
  hudElements["mini-map"].hidden = true;
  // The mini-map has its own canvas (240x164 in index.html) with a fake 2D
  // context so drawNet calls are recorded.
  const miniCanvas = {
    width: 240,
    height: 164,
    _ctx: makeFakeCtx(),
    getContext() {
      return miniCanvas._ctx;
    },
  };
  const fakeDocument = {
    readyState: "complete",
    getElementById(id) {
      if (id === "cube-canvas") return canvas;
      if (id === "mini-map-canvas") return miniCanvas;
      return hudElements[id] || null;
    },
    addEventListener() {},
  };
  // Fake audio records calls instead of touching Web Audio.
  const fakeAudio = {
    _calls: [],
    playTurn() { fakeAudio._calls.push("turn"); },
    playScramble() { fakeAudio._calls.push("scramble"); },
    playSolve() { fakeAudio._calls.push("solve"); },
    unlock() { fakeAudio._calls.push("unlock"); },
    setMuted(v) { fakeAudio._muted = !!v; },
    isMuted() { return !!fakeAudio._muted; },
  };
  const game = main.start({
    window: win,
    document: fakeDocument,
    config: CONFIG,
    cubeMath: cubeMath,
    audio: fakeAudio,
    renderer: renderer,
  });
  return { game, canvas, hud: hudElements, audio: fakeAudio, miniCanvas };
}

test("queueMove starts an animated turn with the right axis, layer and dir", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  game.queueMove("R");
  const t = game.state.activeTurn;
  assert.ok(t, "activeTurn set");
  assert.strictEqual(t.move, "R");
  assert.strictEqual(t.axis, "x");
  assert.strictEqual(t.layer, 1);
  assert.strictEqual(t.dir, -1);
  assert.strictEqual(t.progress, 0);
  assert.ok(win._raf, "a frame was scheduled");
});

test("animation frames advance progress and apply the move at the end", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  game.queueMove("R");

  // First frame at t=0: dt is zero, nothing applied yet.
  win._raf(0);
  assert.ok(game.state.activeTurn, "still turning");
  assert.strictEqual(game.state.activeTurn.progress, 0);
  assert.ok(isSolved(game.state.cube), "cube unchanged mid-animation");

  // 90ms in (half of the 180ms duration): progress 0.5.
  win._raf(90);
  assert.ok(game.state.activeTurn);
  assert.ok(
    Math.abs(game.state.activeTurn.progress - 0.5) < 1e-9,
    "progress should be 0.5, got " + game.state.activeTurn.progress
  );
  assert.ok(isSolved(game.state.cube), "cube unchanged mid-animation");

  // 200ms in: past the duration, the move is applied and the turn ends.
  win._raf(200);
  assert.strictEqual(game.state.activeTurn, null, "turn finished");
  assert.strictEqual(isSolved(game.state.cube), false, "R was applied");

  // The applied state matches a direct applyMove.
  const expected = createSolvedCube();
  applyMove(expected, "R");
  const got = game.state.cube;
  assert.strictEqual(got.cubies.length, expected.cubies.length);
  for (let i = 0; i < got.cubies.length; i++) {
    assert.deepStrictEqual(got.cubies[i].pos, expected.cubies[i].pos);
    assert.deepStrictEqual(got.cubies[i].stickers, expected.cubies[i].stickers);
  }
});

test("queued moves run one after another without dropping inputs", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  game.queueMove("R");
  game.queueMove("U");
  game.queueMove("F'");
  assert.strictEqual(game.state.moveQueue.length, 2, "two waits behind the active turn");
  assert.strictEqual(game.state.activeTurn.move, "R");

  // Finish R (180ms), then U should start automatically.
  win._raf(0);
  win._raf(200);
  assert.ok(game.state.activeTurn, "U starts after R");
  assert.strictEqual(game.state.activeTurn.move, "U");
  assert.strictEqual(game.state.moveQueue.length, 1);

  // Finish U, then F' starts.
  win._raf(400);
  win._raf(600);
  assert.ok(game.state.activeTurn);
  assert.strictEqual(game.state.activeTurn.move, "F'");

  // Finish F': queue empty, no turn active, loop stops scheduling.
  win._raf(800);
  win._raf(1000);
  assert.strictEqual(game.state.activeTurn, null);
  assert.strictEqual(game.state.moveQueue.length, 0);

  // All three moves applied.
  const expected = createSolvedCube();
  applyAlgorithm(expected, "R U F'");
  const got = game.state.cube;
  for (let i = 0; i < got.cubies.length; i++) {
    assert.deepStrictEqual(got.cubies[i].pos, expected.cubies[i].pos);
  }
});

test("player moves, undo and redo are ignored while a scramble plays", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);

  game.scramble();
  // Scramble is playing: first move animating, 19 still queued.
  assert.strictEqual(game.state.activeTurn.kind, "scramble");
  assert.strictEqual(game.state.moveQueue.length, 19);
  const queuedBefore = game.state.moveQueue.map((q) => q.move);

  // Player input during the scramble must be ignored entirely.
  game.queueMove("R", "forward");
  game.undo();
  game.redo();
  assert.strictEqual(game.state.moveQueue.length, 19, "no extra moves queued");
  assert.deepStrictEqual(
    game.state.moveQueue.map((q) => q.move),
    queuedBefore,
    "scramble queue unchanged"
  );
  assert.strictEqual(game.state.activeTurn.kind, "scramble", "scramble still playing");
  assert.strictEqual(game.state.history.length, 0, "history untouched");
  assert.strictEqual(game.state.moves, 0, "move counter untouched");
  assert.strictEqual(game.state.timer.running, false, "timer not started");

  // Once the scramble finishes, input works again.
  rafAt(win, 0);
  for (let t = 20; t <= 5000; t += 20) rafAt(win, t);
  assert.strictEqual(game.state.timer.armed, true, "scramble finished, timer armed");
  game.queueMove("R", "forward");
  assert.strictEqual(game.state.activeTurn.move, "R", "moves accepted after scramble");
});

test("double moves animate with dir +/-2 and land on the doubled state", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  game.queueMove("R2");
  assert.strictEqual(game.state.activeTurn.dir, -2, "R2 keeps the base direction doubled");

  win._raf(0);
  win._raf(100);
  assert.ok(game.state.activeTurn, "still turning at 100ms of 180ms");
  win._raf(300);
  assert.strictEqual(game.state.activeTurn, null);

  const expected = createSolvedCube();
  applyMove(expected, "R2");
  const got = game.state.cube;
  for (let i = 0; i < got.cubies.length; i++) {
    assert.deepStrictEqual(got.cubies[i].pos, expected.cubies[i].pos);
  }
});

test("animation draws intermediate frames to the canvas", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const fillsBefore = canvas._ctx.fills;
  game.queueMove("U");
  win._raf(0);
  win._raf(50);
  assert.ok(
    canvas._ctx.fills > fillsBefore,
    "mid-animation frames are drawn"
  );
  assert.ok(game.state.activeTurn, "still animating");
});

// ---------- Camera orbit and zoom (main.js) ----------

// ORBIT_SPEED and ZOOM_STEP in src/main.js must match these constants.
const ORBIT_SPEED = 0.006;
const ZOOM_STEP = 1.1;

// A fake PointerEvent. `button` follows the PointerEvent convention (0 = left,
// 2 = right); `pointerId` and `pointerType` identify the pointer.
function fakePointerEvent(x, y, opts) {
  const o = opts || {};
  return {
    clientX: x,
    clientY: y,
    button: o.button || 0,
    pointerId: o.pointerId === undefined ? 1 : o.pointerId,
    pointerType: o.pointerType || "mouse",
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };
}

function fakeWheelEvent(deltaY) {
  return {
    deltaY,
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };
}

test("left-drag on the background orbits the camera and redraws", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const yaw0 = game.state.camera.yaw;
  const pitch0 = game.state.camera.pitch;
  const clears0 = canvas._ctx.clearRects;

  canvas._listeners.pointerdown(fakePointerEvent(100, 100, 0));
  win._listeners.pointermove(fakePointerEvent(160, 130, 0));

  assert.ok(
    Math.abs(game.state.camera.yaw - (yaw0 + 60 * ORBIT_SPEED)) < 1e-9,
    "yaw follows horizontal drag"
  );
  assert.ok(
    Math.abs(game.state.camera.pitch - (pitch0 + 30 * ORBIT_SPEED)) < 1e-9,
    "pitch follows vertical drag"
  );
  assert.ok(canvas._ctx.clearRects > clears0, "orbit redraws the scene");
});

test("right-drag orbits the camera and the context menu is suppressed", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const yaw0 = game.state.camera.yaw;

  canvas._listeners.pointerdown(fakePointerEvent(200, 200, { button: 2 }));
  win._listeners.pointermove(fakePointerEvent(140, 200, { button: 2 }));
  assert.ok(
    Math.abs(game.state.camera.yaw - (yaw0 - 60 * ORBIT_SPEED)) < 1e-9,
    "right-drag orbits too"
  );

  const menu = fakePointerEvent(0, 0, 0);
  canvas._listeners.contextmenu(menu);
  assert.ok(menu.prevented, "contextmenu default is prevented");
});

test("orbit pitch is clamped to the configured range", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const { minPitch, maxPitch } = CONFIG.CAMERA;

  // Drag far down: pitch pins at maxPitch and stays there.
  canvas._listeners.pointerdown(fakePointerEvent(100, 100, 0));
  win._listeners.pointermove(fakePointerEvent(100, 1100, 0));
  assert.strictEqual(game.state.camera.pitch, maxPitch);
  win._listeners.pointermove(fakePointerEvent(100, 2100, 0));
  assert.strictEqual(game.state.camera.pitch, maxPitch, "stays clamped");

  // Drag far up from the clamp: pitch pins at minPitch and stays there.
  win._listeners.pointermove(fakePointerEvent(100, 100, 0));
  assert.strictEqual(game.state.camera.pitch, minPitch);
  win._listeners.pointermove(fakePointerEvent(100, 50, 0));
  assert.strictEqual(game.state.camera.pitch, minPitch, "stays clamped at min");
});

test("releasing the pointer ends the orbit drag", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);

  canvas._listeners.pointerdown(fakePointerEvent(100, 100, 0));
  win._listeners.pointermove(fakePointerEvent(160, 100, 0));
  const yawAfterDrag = game.state.camera.yaw;

  win._listeners.pointerup(fakePointerEvent(160, 100, 0));
  win._listeners.pointermove(fakePointerEvent(400, 100, 0));
  assert.strictEqual(game.state.camera.yaw, yawAfterDrag, "no orbit after pointerup");
});

test("pointermove without a pressed button does not orbit", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const yaw0 = game.state.camera.yaw;
  const clears0 = canvas._ctx.clearRects;

  // (50, 50) is well outside the cube's screen footprint: pure background.
  win._listeners.pointermove(fakePointerEvent(50, 50, 0));
  assert.strictEqual(game.state.camera.yaw, yaw0);
  assert.strictEqual(canvas._ctx.clearRects, clears0, "no redraw without a drag");
});

test("wheel zooms the camera distance within the configured bounds", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const { minDistance, maxDistance } = CONFIG.CAMERA;
  const d0 = game.state.camera.distance;
  assert.strictEqual(d0, 6, "default distance");

  // Wheel up (deltaY < 0) zooms in: distance shrinks by one step.
  const wheelUp = fakeWheelEvent(-100);
  canvas._listeners.wheel(wheelUp);
  assert.ok(wheelUp.prevented, "wheel default is prevented");
  assert.ok(
    Math.abs(game.state.camera.distance - d0 / ZOOM_STEP) < 1e-9,
    "zoom in shrinks distance"
  );

  // Wheel down zooms back out.
  canvas._listeners.wheel(fakeWheelEvent(100));
  assert.ok(
    Math.abs(game.state.camera.distance - d0) < 1e-9,
    "zoom out restores distance"
  );

  // Zooming in far pins at minDistance; zooming out far pins at maxDistance.
  for (let i = 0; i < 50; i++) canvas._listeners.wheel(fakeWheelEvent(-100));
  assert.strictEqual(game.state.camera.distance, minDistance);
  for (let i = 0; i < 100; i++) canvas._listeners.wheel(fakeWheelEvent(100));
  assert.strictEqual(game.state.camera.distance, maxDistance);
});

// ---------- Sticker hit testing (renderer.js) ----------

test("pointInPolygon detects inside and outside points", () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  assert.ok(pointInPolygon({ x: 5, y: 5 }, square), "center is inside");
  assert.ok(!pointInPolygon({ x: -1, y: 5 }, square), "left of the square");
  assert.ok(!pointInPolygon({ x: 10, y: 10.5 }, square), "below the square");
  assert.ok(!pointInPolygon({ x: 12, y: -3 }, square), "far corner");

  // A triangle works too (ray casting is winding-agnostic).
  const tri = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 0, y: 4 },
  ];
  assert.ok(pointInPolygon({ x: 1, y: 1 }, tri), "inside the triangle");
  assert.ok(!pointInPolygon({ x: 3, y: 3 }, tri), "beyond the hypotenuse");
});

test("buildHitTargets lists one target per visible sticker, nearest first", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const targets = buildHitTargets(cube, cam, 400, 400, null);
  assert.strictEqual(targets.length, 27, "27 visible stickers at the default camera");
  for (let i = 1; i < targets.length; i++) {
    assert.ok(
      targets[i - 1].depth >= targets[i].depth,
      "targets are sorted nearest-first"
    );
  }
  for (const t of targets) {
    assert.strictEqual(t.polygon.length, 4, "each sticker is a quad");
    assert.ok(t.cubie, "target carries its cubie");
    assert.ok(t.normal, "target carries its face normal");
  }
});

test("hitTestSticker finds the sticker under a polygon centroid", () => {
  const cube = createSolvedCube();
  const cam = buildCamera();
  const targets = buildHitTargets(cube, cam, 400, 400, null);
  for (const t of targets) {
    // The vertex average of a convex quad lies inside it.
    let cx = 0;
    let cy = 0;
    for (const p of t.polygon) {
      cx += p.x;
      cy += p.y;
    }
    cx /= t.polygon.length;
    cy /= t.polygon.length;
    const hit = hitTestSticker(cube, cam, 400, 400, cx, cy);
    assert.ok(hit, "centroid of a visible sticker must hit");
    assert.strictEqual(hit.cubie, t.cubie, "hits the right cubie");
    assert.deepStrictEqual(hit.normal, t.normal, "hits the right face");
  }
  // Background points miss.
  assert.strictEqual(hitTestSticker(cube, cam, 400, 400, 5, 5), null);
  assert.strictEqual(hitTestSticker(cube, cam, 400, 400, 395, 395), null);
});

test("hitTestSticker margin hits every point of a visible dark body face", () => {
  // A drag that starts on the dark gap between stickers (or just off the cube
  // edge) must turn a layer, not orbit the camera. With a margin, every point
  // of a visible dark body face resolves to a sticker.
  const cube = createSolvedCube();
  const base = buildCamera();
  const yaws = [-0.65, 0.3, 1.9, 3.4];
  const pitches = [0.45, -0.55, 1.1];
  const dists = [3.5, 6, 12]; // min, default, max distance
  const sizes = [[390, 760], [844, 390], [1280, 800]];
  const us = [0.02, 0.05, 0.5, 0.95, 0.98];
  for (const yaw of yaws)
    for (const pitch of pitches)
      for (const d of dists)
        for (const [w, h] of sizes) {
          const cam = Object.assign({}, base, { yaw, pitch, distance: d });
          const fitted = fitCamera(cam, w, h);
          const faces = buildFaces(cube, fitted, null);
          for (const f of faces) {
            if (f.kind !== "face") continue;
            // Only faces that carry a sticker sit on the convex hull, so they
            // are the ones the camera can actually see; interior faces between
            // cubies are occluded and never reach the screen.
            const hasSticker = f.cubie.stickers.some(
              (s) =>
                s.normal.x === f.normal.x &&
                s.normal.y === f.normal.y &&
                s.normal.z === f.normal.z
            );
            if (!hasSticker) continue;
            const poly = f.corners.map((pt) => projectPoint(pt, fitted, w, h));
            if (poly.some((p) => !p)) continue;
            for (const u of us)
              for (const v of us) {
                const x =
                  poly[0].x * (1 - u) * (1 - v) +
                  poly[1].x * u * (1 - v) +
                  poly[2].x * u * v +
                  poly[3].x * (1 - u) * v;
                const y =
                  poly[0].y * (1 - u) * (1 - v) +
                  poly[1].y * u * (1 - v) +
                  poly[2].y * u * v +
                  poly[3].y * (1 - u) * v;
                const hit = hitTestSticker(cube, cam, w, h, x, y, null, 20);
                assert.ok(
                  hit,
                  `dark face point must hit: yaw=${yaw} pitch=${pitch} d=${d} ` +
                    `${w}x${h} cubie=(${f.cubie.pos.x},${f.cubie.pos.y},${f.cubie.pos.z}) ` +
                    `n=(${f.normal.x},${f.normal.y},${f.normal.z}) u=${u} v=${v}`
                );
              }
          }
        }
});

test("hitTestSticker margin still returns the exact sticker under a point", () => {
  // The margin must not change exact hits: a point inside a sticker returns
  // that sticker, not a neighbour.
  const cube = createSolvedCube();
  const cam = buildCamera();
  const targets = buildHitTargets(cube, cam, 400, 400, null);
  for (const t of targets) {
    let cx = 0;
    let cy = 0;
    for (const p of t.polygon) {
      cx += p.x;
      cy += p.y;
    }
    cx /= t.polygon.length;
    cy /= t.polygon.length;
    // Centroid plus midpoints toward each vertex: all inside the convex quad.
    const pts = [{ x: cx, y: cy }];
    for (const p of t.polygon) {
      pts.push({ x: (cx + p.x) / 2, y: (cy + p.y) / 2 });
    }
    for (const pt of pts) {
      const hit = hitTestSticker(cube, cam, 400, 400, pt.x, pt.y, null, 20);
      assert.ok(hit, "a point inside a sticker must hit");
      assert.strictEqual(hit.cubie, t.cubie, "returns the exact cubie");
      assert.deepStrictEqual(hit.normal, t.normal, "returns the exact face");
    }
  }
});

test("hitTestSticker margin reaches across the dark gap but not the background", () => {
  // (104, 123) at the default camera sits ~15px from the nearest sticker and
  // outside every dark body face (just off the cube edge). It is within the
  // 20px touch margin but beyond the 0.2*longest-edge floor (~10.4px), so it
  // hits with margin 20 and misses with margin 0.
  const cube = createSolvedCube();
  const cam = buildCamera();
  const W = 400;
  const H = 400;
  const x = 104;
  const y = 123;
  // Sanity: the point is on the background, not on any sticker or dark face.
  const targets = buildHitTargets(cube, cam, W, H, null);
  for (const t of targets) {
    assert.ok(
      !pointInPolygon({ x, y }, t.polygon),
      "test point must not sit on a sticker"
    );
  }
  const fitted = fitCamera(cam, W, H);
  const faces = buildFaces(cube, fitted, null);
  for (const f of faces) {
    if (f.kind !== "face") continue;
    const poly = f.corners.map((pt) => projectPoint(pt, fitted, W, H));
    if (poly.some((p) => !p)) continue;
    assert.ok(
      !pointInPolygon({ x, y }, poly),
      "test point must sit outside every dark body face"
    );
  }
  // The point really is ~15px from the nearest sticker: within the 20px touch
  // margin but beyond the 0.2*longest-edge floor (~10.4px).
  let nearest = Infinity;
  for (const t of targets) {
    nearest = Math.min(nearest, distToPolygonEdges({ x, y }, t.polygon));
  }
  assert.ok(nearest > 12 && nearest < 18, `nearest sticker is ~15px away, got ${nearest}`);
  assert.ok(
    hitTestSticker(cube, cam, W, H, x, y, null, 20),
    "15px from a sticker: margin 20 must reach it"
  );
  assert.strictEqual(
    hitTestSticker(cube, cam, W, H, x, y, null, 0),
    null,
    "15px from a sticker: margin 0 (floor ~10.4px) must not reach it"
  );
});

test("hitTestSticker margin returns null at the canvas corners", () => {
  // Corners are far background; even with a margin they must miss so drags
  // started there orbit the camera.
  const cube = createSolvedCube();
  const cam = buildCamera();
  const sizes = [[390, 760], [844, 390], [1280, 800], [400, 400]];
  for (const [w, h] of sizes) {
    const corners = [
      [0, 0],
      [w - 1, 0],
      [0, h - 1],
      [w - 1, h - 1],
    ];
    for (const [x, y] of corners) {
      assert.strictEqual(
        hitTestSticker(cube, cam, w, h, x, y, null, 20),
        null,
        `corner (${x},${y}) at ${w}x${h} must miss`
      );
    }
  }
});

// ---------- Sticker drag vs orbit (main.js) ----------

// A screen point guaranteed to sit on a visible sticker: the centroid of the
// nearest hit target of the game's current state.
function stickerPoint(game) {
  const targets = buildHitTargets(
    game.state.cube,
    game.state.camera,
    game.state.width,
    game.state.height,
    game.state.activeTurn
  );
  const t = targets[0];
  let cx = 0;
  let cy = 0;
  for (const p of t.polygon) {
    cx += p.x;
    cy += p.y;
  }
  return { x: cx / t.polygon.length, y: cy / t.polygon.length, target: t };
}

test("pointerdown on a sticker starts a sticker drag, not an orbit", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const yaw0 = game.state.camera.yaw;
  const pitch0 = game.state.camera.pitch;
  const pt = stickerPoint(game);

  // Press on the sticker, then drag well past the 12px threshold.
  canvas._listeners.pointerdown(fakePointerEvent(pt.x, pt.y, 0));
  win._listeners.pointermove(fakePointerEvent(pt.x + 80, pt.y + 40, 0));

  assert.strictEqual(game.state.camera.yaw, yaw0, "sticker drag does not orbit yaw");
  assert.strictEqual(
    game.state.camera.pitch,
    pitch0,
    "sticker drag does not orbit pitch"
  );
});

test("hover tracks the sticker under the cursor and clears on background", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const pt = stickerPoint(game);

  assert.strictEqual(game.state.hover, null, "no hover initially");

  // Move onto a sticker: hover is set and the scene redraws with the highlight.
  const clears0 = canvas._ctx.clearRects;
  win._listeners.pointermove(fakePointerEvent(pt.x, pt.y, 0));
  assert.ok(game.state.hover, "hover set on a sticker");
  assert.strictEqual(game.state.hover.cubie, pt.target.cubie);
  assert.deepStrictEqual(game.state.hover.normal, pt.target.normal);
  assert.ok(canvas._ctx.clearRects > clears0, "hover change redraws");

  // Move onto the background: hover clears and redraws again.
  win._listeners.pointermove(fakePointerEvent(50, 50, 0));
  assert.strictEqual(game.state.hover, null, "hover clears on background");
});

// ---------- resolveDragToMove (AGENTS.md section 3 / Milestone 3) ----------

// Resolve a drag on a sticker to a move, projecting the sticker face's two
// tangent axes to screen space with the renderer's screenDir() first.
function dragMove(camera, cubiePos, normal, dx, dy) {
  const axes = tangentAxesOf(normal);
  const screen = axes.map((a) => {
    const v = { x: 0, y: 0, z: 0 };
    v[a] = 1;
    return screenDir(v, camera);
  });
  return resolveDragToMove(cubiePos, normal, screen[0], screen[1], dx, dy);
}

test("resolveDragToMove: front face drags map to E and M slices", () => {
  const cam = buildCamera({ yaw: 0, pitch: 0 });
  const n = { x: 0, y: 0, z: 1 };
  const pos = { x: 0, y: 0, z: 1 };
  assert.strictEqual(dragMove(cam, pos, n, 100, 0), "E", "right drag -> E");
  assert.strictEqual(dragMove(cam, pos, n, 0, 100), "M", "down drag -> M");
  assert.strictEqual(dragMove(cam, pos, n, -100, 0), "E'", "left drag -> E'");
  assert.strictEqual(dragMove(cam, pos, n, 0, -100), "M'", "up drag -> M'");
});

test("resolveDragToMove: default camera front, right and up faces", () => {
  const cam = buildCamera(); // yaw -0.65, pitch 0.45: sees front/right/up.
  assert.strictEqual(dragMove(cam, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 }, 100, 0), "E");
  assert.strictEqual(dragMove(cam, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 }, 0, 100), "M");
  assert.strictEqual(dragMove(cam, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 100, 0), "E");
  assert.strictEqual(dragMove(cam, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 0, 100), "S");
  assert.strictEqual(dragMove(cam, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 100, 0), "S");
  assert.strictEqual(dragMove(cam, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 0, 100), "M");
});

test("resolveDragToMove: grabbing the top layer yields U moves", () => {
  const cam = buildCamera({ yaw: 0, pitch: 0 });
  const n = { x: 0, y: 0, z: 1 };
  const pos = { x: 0, y: 1, z: 1 }; // front-face cubie in the y = 1 layer.
  assert.strictEqual(dragMove(cam, pos, n, 100, 0), "U'", "right drag -> U'");
  assert.strictEqual(dragMove(cam, pos, n, -100, 0), "U", "left drag -> U");
});

test("resolveDragToMove: opposite drags invert and the layer matches the cubie", () => {
  const cams = [
    buildCamera(),
    buildCamera({ yaw: 0, pitch: 0 }),
    buildCamera({ yaw: 1.2, pitch: 0.3 }),
    buildCamera({ yaw: -1.2, pitch: -0.5 }),
  ];
  const faces = [
    { pos: { x: 0, y: 0, z: 1 }, n: { x: 0, y: 0, z: 1 } },
    { pos: { x: 0, y: 0, z: -1 }, n: { x: 0, y: 0, z: -1 } },
    { pos: { x: 1, y: 0, z: 0 }, n: { x: 1, y: 0, z: 0 } },
    { pos: { x: -1, y: 0, z: 0 }, n: { x: -1, y: 0, z: 0 } },
    { pos: { x: 0, y: 1, z: 0 }, n: { x: 0, y: 1, z: 0 } },
    { pos: { x: 0, y: -1, z: 0 }, n: { x: 0, y: -1, z: 0 } },
  ];
  const dirs = [[100, 0], [0, 100], [-100, 0], [0, -100]];
  for (const cam of cams) {
    const camDir = cameraDirection(cam);
    for (const f of faces) {
      // Only test faces tilted toward the camera. An edge-on face (normal
      // perpendicular to the view direction) has a tangent that projects to a
      // point, which is ambiguous and cannot be grabbed in the real game.
      const facing = f.n.x * camDir.x + f.n.y * camDir.y + f.n.z * camDir.z;
      if (facing <= 0) continue;
      for (const [dx, dy] of dirs) {
        const m = dragMove(cam, f.pos, f.n, dx, dy);
        const inv = dragMove(cam, f.pos, f.n, -dx, -dy);
        assert.strictEqual(inv, invertMove(m), "opposite drag inverts " + m);
        // The move's rotation axis is perpendicular to the sticker normal and
        // its layer equals the grabbed cubie's coordinate on that axis.
        const def = MOVE_DEFS[m.replace("'", "")];
        assert.strictEqual(f.pos[def.axis], def.layer, "layer matches cubie for " + m);
      }
    }
  }
});

test("dragging a sticker past the threshold queues the resolved move", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const pt = stickerPoint(game);
  assert.strictEqual(game.state.activeTurn, null, "no move animating before the drag");
  assert.strictEqual(game.state.moveQueue.length, 0, "queue empty before the drag");

  // Press on the sticker, then drag well past the 12px threshold.
  const dx = 60;
  const dy = 30;
  canvas._listeners.pointerdown(fakePointerEvent(pt.x, pt.y, 0));
  win._listeners.pointermove(fakePointerEvent(pt.x + dx, pt.y + dy, 0));

  // The drag resolved into a move that is now animating (pump moved it from
  // the queue into the active turn), and it matches resolveDragToMove.
  assert.ok(game.state.activeTurn, "a move started animating");
  assert.strictEqual(game.state.moveQueue.length, 0, "queue drained into the active turn");
  const expected = dragMove(game.state.camera, pt.target.cubie.pos, pt.target.normal, dx, dy);
  assert.strictEqual(game.state.activeTurn.move, expected, "queued move matches the drag");
});

// ---------- Touch and multi-pointer controls (main.js) ----------

// Shorthands for dispatching touch pointer events at the canvas/window.
function touchDown(canvas, id, x, y) {
  canvas._listeners.pointerdown(
    fakePointerEvent(x, y, { pointerId: id, pointerType: "touch" })
  );
}
function touchMove(win, id, x, y) {
  win._listeners.pointermove(
    fakePointerEvent(x, y, { pointerId: id, pointerType: "touch" })
  );
}
function touchUp(win, id) {
  win._listeners.pointerup(fakePointerEvent(0, 0, { pointerId: id, pointerType: "touch" }));
}
function touchCancel(win, id) {
  win._listeners.pointercancel(
    fakePointerEvent(0, 0, { pointerId: id, pointerType: "touch" })
  );
}

test("pointerdown captures the pointer on the canvas when supported", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  canvas._listeners.pointerdown(fakePointerEvent(100, 100, { pointerId: 7 }));
  assert.ok(
    canvas._captured.includes(7),
    "setPointerCapture is called with the pointerId"
  );
});

test("pointercancel ends a sticker drag without queueing a move", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const pt = stickerPoint(game);

  touchDown(canvas, 1, pt.x, pt.y);
  // A small move stays below the 12px threshold, so nothing is queued yet.
  touchMove(win, 1, pt.x + 5, pt.y + 3);
  touchCancel(win, 1);

  // The canceled finger keeps moving: no move is ever queued, and the drag is
  // gone (a canceled drag never turns a layer).
  touchMove(win, 1, pt.x + 80, pt.y + 40);
  assert.strictEqual(game.state.activeTurn, null, "cancel never turns a layer");
  assert.strictEqual(game.state.moveQueue.length, 0, "no move queued on cancel");
});

test("pointercancel ends an orbit drag too", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);

  touchDown(canvas, 1, 100, 100);
  touchMove(win, 1, 130, 100);
  const yawAfter = game.state.camera.yaw;
  touchCancel(win, 1);
  touchMove(win, 1, 200, 100);
  assert.strictEqual(game.state.camera.yaw, yawAfter, "orbit stopped by cancel");
});

test("second finger down cancels a sticker drag", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const yaw0 = game.state.camera.yaw;
  const pt = stickerPoint(game);

  touchDown(canvas, 1, pt.x, pt.y);
  touchDown(canvas, 2, 50, 50);

  // Dragging the first finger well past the threshold must not turn a layer:
  // the sticker drag was canceled, and the two-finger gesture orbits instead.
  touchMove(win, 1, pt.x + 80, pt.y + 40);
  assert.strictEqual(game.state.activeTurn, null, "no move queued after cancel");
  assert.strictEqual(game.state.moveQueue.length, 0, "queue stays empty");
  assert.ok(
    game.state.camera.yaw !== yaw0,
    "the two-finger midpoint orbit took over"
  );
});

test("two fingers orbit by their midpoint and pinch zooms within bounds", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const { minDistance, maxDistance } = CONFIG.CAMERA;
  const d0 = game.state.camera.distance;
  const yaw0 = game.state.camera.yaw;
  const pitch0 = game.state.camera.pitch;

  touchDown(canvas, 1, 300, 300);
  touchDown(canvas, 2, 500, 300);

  // Spread symmetrically: the midpoint stays put, so only the zoom changes.
  touchMove(win, 1, 250, 300);
  touchMove(win, 2, 550, 300);
  assert.ok(game.state.camera.distance < d0, "spreading fingers zooms in");
  assert.ok(game.state.camera.distance >= minDistance, "zoom stays in bounds");
  assert.strictEqual(game.state.camera.yaw, yaw0, "symmetric spread does not orbit");

  // Pinch back together: the distance grows and pins at maxDistance.
  touchMove(win, 1, 350, 300);
  touchMove(win, 2, 450, 300);
  assert.strictEqual(game.state.camera.distance, maxDistance, "pinch pins at maxDistance");

  // Slide both fingers right: the midpoint orbits, the spread (and zoom) hold.
  touchMove(win, 1, 410, 300);
  touchMove(win, 2, 510, 300);
  assert.ok(
    Math.abs(game.state.camera.yaw - (yaw0 + 60 * ORBIT_SPEED)) < 1e-9,
    "midpoint movement orbits"
  );
  assert.strictEqual(game.state.camera.pitch, pitch0, "horizontal slide does not tilt");
  assert.strictEqual(game.state.camera.distance, maxDistance, "zoom unchanged while sliding");

  // Spread far: the zoom pins at minDistance.
  touchMove(win, 1, 100, 300);
  touchMove(win, 2, 700, 300);
  assert.strictEqual(game.state.camera.distance, minDistance, "spread pins at minDistance");
});

test("after one finger lifts the other is ignored until all pointers are up", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const yaw0 = game.state.camera.yaw;

  touchDown(canvas, 1, 300, 300);
  touchDown(canvas, 2, 500, 300);
  touchUp(win, 2); // lift the second finger; the first is now ignored

  touchMove(win, 1, 400, 300);
  touchMove(win, 1, 500, 200);
  assert.strictEqual(game.state.camera.yaw, yaw0, "remaining finger does not orbit");

  touchUp(win, 1); // all up: single-pointer input works again
  touchDown(canvas, 1, 100, 100);
  touchMove(win, 1, 160, 100);
  assert.ok(
    Math.abs(game.state.camera.yaw - (yaw0 + 60 * ORBIT_SPEED)) < 1e-9,
    "single-finger orbit works after the gesture ends"
  );
});

test("hover highlight only follows mouse pointers, never touch", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const pt = stickerPoint(game);

  // Touch move over a sticker: no hover, no redraw.
  const clears0 = canvas._ctx.clearRects;
  touchMove(win, 1, pt.x, pt.y);
  assert.strictEqual(game.state.hover, null, "touch does not hover");
  assert.strictEqual(canvas._ctx.clearRects, clears0, "no redraw for touch hover");

  // Mouse move: hover appears.
  win._listeners.pointermove(fakePointerEvent(pt.x, pt.y, { pointerId: 1 }));
  assert.ok(game.state.hover, "mouse hovers");

  // A touch press clears the stale hover.
  touchDown(canvas, 2, pt.x, pt.y);
  assert.strictEqual(game.state.hover, null, "touch clears hover");
  touchUp(win, 2);
});

test("pointerdown, keydown and button clicks unlock audio", () => {
  const win = makeFakeWindowWithRaf();
  const { canvas, hud, audio: fakeAudio } = makeGame(win);
  fakeAudio._calls.length = 0;

  // A pointer press on the canvas unlocks audio, sticker hit or not.
  canvas._listeners.pointerdown(fakePointerEvent(400, 300, { pointerType: "mouse" }));
  assert.ok(fakeAudio._calls.includes("unlock"), "pointerdown unlocks audio");
  win._listeners.pointerup(fakePointerEvent(400, 300, { pointerType: "mouse" }));

  // Any key press unlocks audio, even keys the game itself ignores.
  fakeAudio._calls.length = 0;
  win._listeners.keydown(fakeKeyEvent("Escape"));
  assert.ok(fakeAudio._calls.includes("unlock"), "keydown unlocks audio");

  // Every HUD button unlocks audio when clicked.
  const buttonIds = [
    "btn-scramble", "btn-reset", "btn-undo", "btn-redo", "btn-mute",
    "btn-modal-scramble", "btn-modal-close", "btn-help", "btn-help-close",
    "btn-mini-toggle", "btn-mini-close",
  ];
  for (const id of buttonIds) {
    fakeAudio._calls.length = 0;
    hud[id].click();
    assert.ok(fakeAudio._calls.includes("unlock"), id + " click unlocks audio");
  }
});

// ---------- keyboard controls (Milestone 3) ----------

// A fake keydown event. `key` is the KeyboardEvent.key string; `shiftKey`
// marks a primed move.
function fakeKeyEvent(key, opts) {
  const o = opts || {};
  return {
    key,
    shiftKey: !!o.shiftKey,
    ctrlKey: !!o.ctrlKey,
    altKey: !!o.altKey,
    metaKey: !!o.metaKey,
    repeat: !!o.repeat,
    preventDefault() {},
  };
}

test("keyboard face keys queue the matching move, Shift primes it", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  const keys = win._listeners.keydown;
  assert.ok(keys, "a keydown listener is registered");

  // Plain keys turn the face clockwise.
  keys(fakeKeyEvent("u"));
  assert.strictEqual(game.state.activeTurn.move, "U");
  win._raf(0);
  win._raf(200); // finish U

  keys(fakeKeyEvent("r"));
  assert.strictEqual(game.state.activeTurn.move, "R");
  win._raf(400);
  win._raf(600);

  // Shift + key primes the move.
  keys(fakeKeyEvent("f", { shiftKey: true }));
  assert.strictEqual(game.state.activeTurn.move, "F'");
  win._raf(800);
  win._raf(1000);

  // Uppercase keys work the same (caps lock / shift without prime intent).
  keys(fakeKeyEvent("D"));
  assert.strictEqual(game.state.activeTurn.move, "D");
  win._raf(1200);
  win._raf(1400);

  // Non-face keys are ignored.
  keys(fakeKeyEvent("x"));
  keys(fakeKeyEvent("Escape"));
  assert.strictEqual(game.state.activeTurn, null, "unknown keys do nothing");
});

test("fast consecutive key presses execute in order without dropping inputs", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  const keys = win._listeners.keydown;

  // Press R, U, B' in quick succession while R is still animating.
  keys(fakeKeyEvent("r"));
  keys(fakeKeyEvent("u"));
  keys(fakeKeyEvent("b", { shiftKey: true }));
  assert.strictEqual(game.state.activeTurn.move, "R");
  assert.strictEqual(game.state.moveQueue.length, 2, "U and B' wait behind R");

  // Let all three finish.
  win._raf(0);
  win._raf(200);
  assert.strictEqual(game.state.activeTurn.move, "U");
  win._raf(400);
  win._raf(600);
  assert.strictEqual(game.state.activeTurn.move, "B'");
  win._raf(800);
  win._raf(1000);
  assert.strictEqual(game.state.activeTurn, null);
  assert.strictEqual(game.state.moveQueue.length, 0);

  // The cube matches the three moves applied in order.
  const expected = createSolvedCube();
  applyAlgorithm(expected, "R U B'");
  const got = game.state.cube;
  for (let i = 0; i < got.cubies.length; i++) {
    assert.deepStrictEqual(got.cubies[i].pos, expected.cubies[i].pos);
  }
});

test("keyboard: repeat, alt, meta and non-undo ctrl combos are ignored", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  const keys = win._listeners.keydown;

  // Holding a key down (auto-repeat) must not queue extra moves.
  keys(fakeKeyEvent("r"));
  assert.strictEqual(game.state.activeTurn.move, "R");
  keys(fakeKeyEvent("r", { repeat: true }));
  assert.strictEqual(game.state.moveQueue.length, 0, "repeat ignored");

  // Land R, then alt/meta combos are ignored entirely.
  win._raf(0);
  win._raf(200);
  assert.strictEqual(game.state.activeTurn, null);
  keys(fakeKeyEvent("u", { altKey: true }));
  keys(fakeKeyEvent("d", { metaKey: true }));
  assert.strictEqual(game.state.activeTurn, null, "alt/meta combos ignored");
  assert.strictEqual(game.state.moveQueue.length, 0);

  // Ctrl+Z still undoes.
  keys(fakeKeyEvent("r"));
  win._raf(220);
  win._raf(420);
  assert.strictEqual(game.state.activeTurn, null);
  keys(fakeKeyEvent("z", { ctrlKey: true }));
  assert.strictEqual(game.state.activeTurn.move, "R'", "Ctrl+Z undoes");

  // Any other Ctrl combo is a browser/OS shortcut and must not turn the cube.
  win._raf(440);
  win._raf(640);
  assert.strictEqual(game.state.activeTurn, null);
  keys(fakeKeyEvent("r", { ctrlKey: true }));
  assert.strictEqual(game.state.activeTurn, null, "Ctrl+R ignored");
  assert.strictEqual(game.state.moveQueue.length, 0);
});

test("Z undoes the last move and Y redoes it", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  const keys = win._listeners.keydown;

  // Apply R through the keyboard.
  keys(fakeKeyEvent("r"));
  win._raf(0);
  win._raf(200);
  assert.strictEqual(isSolved(game.state.cube), false, "R applied");
  assert.deepStrictEqual(game.state.history, ["R"]);

  // Z undoes it: the inverse move animates, history empties, redo fills.
  keys(fakeKeyEvent("z"));
  assert.ok(game.state.activeTurn, "undo animation started");
  assert.strictEqual(game.state.activeTurn.move, "R'", "undo runs the inverse");
  win._raf(400);
  win._raf(600);
  assert.strictEqual(isSolved(game.state.cube), true, "undo restored the solved cube");
  assert.deepStrictEqual(game.state.history, []);
  assert.deepStrictEqual(game.state.redoStack, ["R"]);

  // Y redoes it: the original move animates again.
  keys(fakeKeyEvent("y"));
  assert.ok(game.state.activeTurn);
  assert.strictEqual(game.state.activeTurn.move, "R");
  win._raf(800);
  win._raf(1000);
  assert.strictEqual(isSolved(game.state.cube), false, "redo re-applied R");
  assert.deepStrictEqual(game.state.history, ["R"]);
  assert.deepStrictEqual(game.state.redoStack, []);
});

test("a new forward move after an undo clears the redo stack", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  const keys = win._listeners.keydown;

  keys(fakeKeyEvent("r"));
  win._raf(0);
  win._raf(200);
  keys(fakeKeyEvent("u"));
  win._raf(400);
  win._raf(600);
  keys(fakeKeyEvent("z")); // undo U
  win._raf(800);
  win._raf(1000);
  assert.deepStrictEqual(game.state.redoStack, ["U"]);

  // A fresh move invalidates the redo branch.
  keys(fakeKeyEvent("f"));
  win._raf(1200);
  win._raf(1400);
  assert.deepStrictEqual(game.state.redoStack, [], "redo cleared by a new move");
  assert.deepStrictEqual(game.state.history, ["R", "F"]);
});

test("undo with an empty history and redo with an empty stack do nothing", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  const keys = win._listeners.keydown;

  keys(fakeKeyEvent("z"));
  keys(fakeKeyEvent("y"));
  assert.strictEqual(game.state.activeTurn, null, "nothing animates");
  assert.strictEqual(game.state.moveQueue.length, 0);
  assert.strictEqual(isSolved(game.state.cube), true);
});

test("undo and redo settle the animating queue before acting", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);
  const keys = win._listeners.keydown;

  keys(fakeKeyEvent("r"));
  keys(fakeKeyEvent("u")); // U waits behind R
  // R is mid-animation; U is still waiting.
  assert.strictEqual(game.state.activeTurn.move, "R", "R still animating");
  assert.strictEqual(game.state.moveQueue.length, 1, "U still waiting");

  // Z settles the queue first: R and U land instantly, then U is undone.
  keys(fakeKeyEvent("z"));
  assert.strictEqual(game.state.activeTurn.move, "U'", "undo runs after settling");
  assert.strictEqual(game.state.moveQueue.length, 0, "queue fully drained");
  assert.deepStrictEqual(game.state.history, ["R"], "R and U landed; U was undone");
  assert.deepStrictEqual(game.state.redoStack, ["U"]);

  // R and U are already applied to the cube; the pending U' has not landed.
  const mid = createSolvedCube();
  applyAlgorithm(mid, "R U");
  const got = game.state.cube;
  for (let i = 0; i < got.cubies.length; i++) {
    assert.deepStrictEqual(got.cubies[i].pos, mid.cubies[i].pos);
  }

  // Let the undo land: the cube is back to just R applied.
  win._raf(0);
  win._raf(200);
  assert.strictEqual(game.state.activeTurn, null);
  const after = createSolvedCube();
  applyAlgorithm(after, "R");
  for (let i = 0; i < got.cubies.length; i++) {
    assert.deepStrictEqual(got.cubies[i].pos, after.cubies[i].pos);
  }
  assert.deepStrictEqual(game.state.history, ["R"]);
  assert.deepStrictEqual(game.state.redoStack, ["U"]);
});

test("pointerdown settles the animating queue before hit testing", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);
  const keys = win._listeners.keydown;

  keys(fakeKeyEvent("r"));
  keys(fakeKeyEvent("u")); // U waits behind R
  assert.strictEqual(game.state.activeTurn.move, "R");

  // Clicking the background settles the queue first: R and U land instantly,
  // so hit testing (and any following drag) sees the final cube state.
  canvas._listeners.pointerdown(fakePointerEvent(5, 5, 0));
  assert.strictEqual(game.state.activeTurn, null, "queue settled by the click");
  assert.strictEqual(game.state.moveQueue.length, 0);
  const expected = createSolvedCube();
  applyAlgorithm(expected, "R U");
  const got = game.state.cube;
  for (let i = 0; i < got.cubies.length; i++) {
    assert.deepStrictEqual(got.cubies[i].pos, expected.cubies[i].pos);
  }
});

test("pointerdown does not settle the queue while a scramble plays", () => {
  const win = makeFakeWindowWithRaf();
  const { game, canvas } = makeGame(win);

  game.scramble();
  assert.strictEqual(game.state.activeTurn.kind, "scramble");
  const queuedBefore = game.state.moveQueue.length;

  // Player input must not fast-forward the scramble (see the scramble guard).
  canvas._listeners.pointerdown(fakePointerEvent(5, 5, 0));
  assert.strictEqual(game.state.activeTurn.kind, "scramble", "scramble still playing");
  assert.strictEqual(game.state.moveQueue.length, queuedBefore, "queue untouched");
});

// ---------------------------------------------------------------------------
// Milestone 4: HUD controls — move counter, solve timer, undo/redo history,
// mute toggle.
// ---------------------------------------------------------------------------

test("HUD: move counter increments per forward move, resets on scramble", () => {
  const win = makeFakeWindowWithRaf();
  const { game, hud } = makeGame(win);

  game.queueMove("R", "forward");
  win._raf(0);
  win._raf(200);
  game.queueMove("U", "forward");
  win._raf(400);
  win._raf(600);
  assert.strictEqual(game.state.moves, 2, "two forward moves counted");
  assert.strictEqual(hud["move-counter"].textContent, "2");

  game.scramble();
  assert.strictEqual(game.state.moves, 0, "scramble resets the move counter");
  win._raf(800);
  win._raf(5000);
  assert.strictEqual(game.state.moves, 0, "scramble moves are not counted");
});

test("HUD: timer arms after scramble, starts on first move, stops on solve", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);

  // Fresh game: the timer is idle.
  assert.strictEqual(game.state.timer.armed, false);
  assert.strictEqual(game.state.timer.running, false);

  // Scramble arms the timer once the queue empties. 20 moves at 0.18s each
  // need ~20 frames; run well past that.
  game.scramble();
  rafAt(win, 0);
  for (let t = 20; t <= 5000; t += 20) rafAt(win, t);
  assert.strictEqual(game.state.timer.armed, true, "timer armed after scramble");
  assert.strictEqual(game.state.timer.running, false, "not running yet");

  // The first forward move starts the timer.
  game.queueMove("R", "forward");
  rafAt(win, 5100);
  rafAt(win, 5300);
  assert.strictEqual(game.state.timer.running, true, "running after first move");

  // Undoing the move does not solve the cube (it is still scrambled), so the
  // timer keeps running.
  game.undo();
  rafAt(win, 5400);
  rafAt(win, 5600);
  assert.strictEqual(game.state.timer.running, true, "still running: cube not solved");

  // Reset to a solved cube, then one move + undo: the solve detection stops
  // the timer the instant isSolved becomes true.
  game.reset();
  rafAt(win, 5700);
  game.queueMove("R", "forward");
  rafAt(win, 5800);
  rafAt(win, 6000);
  game.undo();
  rafAt(win, 6100);
  rafAt(win, 6300);
  assert.strictEqual(isSolved(game.state.cube), true, "back to solved");
  assert.strictEqual(game.state.timer.running, false, "timer stopped on solve");
  assert.strictEqual(game.state.timer.elapsedMs >= 0, true);
});

test("HUD: clock keeps ticking while the timer runs and nothing animates", () => {
  const win = makeFakeWindowWithRaf();
  const { game, hud } = makeGame(win);

  // Scramble and let it finish so the timer is armed.
  game.scramble();
  rafAt(win, 0);
  for (let t = 20; t <= 5000; t += 20) rafAt(win, t);
  assert.strictEqual(game.state.timer.armed, true, "timer armed after scramble");

  // The first forward move starts the clock. Let it land.
  game.queueMove("R", "forward");
  rafAt(win, 5100);
  rafAt(win, 5300);
  assert.strictEqual(game.state.timer.running, true, "timer running");
  assert.strictEqual(game.state.activeTurn, null, "nothing animating");
  assert.strictEqual(game.state.moveQueue.length, 0, "queue empty");

  // With nothing animating the loop would normally stop, but the clock must
  // keep advancing. Drive frames well past the move and check the HUD text.
  // startMs was 5000, so at t=7000 the clock reads 2.00s.
  rafAt(win, 6000);
  rafAt(win, 7000);
  assert.strictEqual(
    hud["solve-timer"].textContent,
    "0:02.00",
    "clock text reflects elapsed time while running"
  );
});

test("HUD: undo/redo keeps history and redoStack consistent", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);

  game.queueMove("R", "forward");
  win._raf(0);
  win._raf(200);
  game.queueMove("U", "forward");
  win._raf(400);
  win._raf(600);
  assert.deepStrictEqual(game.state.history, ["R", "U"]);
  assert.deepStrictEqual(game.state.redoStack, []);

  game.undo();
  win._raf(800);
  win._raf(1000);
  assert.deepStrictEqual(game.state.history, ["R"], "undo pops history");
  assert.deepStrictEqual(game.state.redoStack, ["U"], "undo pushes redo");

  game.undo();
  win._raf(1200);
  win._raf(1400);
  assert.deepStrictEqual(game.state.history, []);
  assert.deepStrictEqual(game.state.redoStack, ["U", "R"]);

  game.redo();
  win._raf(1600);
  win._raf(1800);
  assert.deepStrictEqual(game.state.history, ["R"]);
  assert.deepStrictEqual(game.state.redoStack, ["U"]);

  // A new forward move clears the redo stack.
  game.queueMove("F", "forward");
  win._raf(2000);
  win._raf(2200);
  assert.deepStrictEqual(game.state.history, ["R", "F"]);
  assert.deepStrictEqual(game.state.redoStack, [], "forward clears redo");
});

test("HUD: reset returns to solved state with empty history and idle timer", () => {
  const win = makeFakeWindowWithRaf();
  const { game } = makeGame(win);

  game.queueMove("R", "forward");
  win._raf(0);
  win._raf(200);
  game.scramble();
  win._raf(400);
  win._raf(5000);

  game.reset();
  win._raf(5200);
  assert.strictEqual(isSolved(game.state.cube), true, "reset returns to solved");
  assert.deepStrictEqual(game.state.history, []);
  assert.deepStrictEqual(game.state.redoStack, []);
  assert.strictEqual(game.state.moves, 0);
  assert.strictEqual(game.state.timer.armed, false);
  assert.strictEqual(game.state.timer.running, false);
});

test("HUD: mute button and M key toggle mute state", () => {
  const win = makeFakeWindowWithRaf();
  const { game, hud } = makeGame(win);

  assert.strictEqual(game.state.muted, false, "starts unmuted");
  assert.strictEqual(hud["btn-mute"].textContent, "Sound: On");

  hud["btn-mute"]._listeners.click();
  assert.strictEqual(game.state.muted, true, "button click mutes");
  assert.strictEqual(hud["btn-mute"].textContent, "Sound: Off");

  win._listeners.keydown(fakeKeyEvent("m"));
  assert.strictEqual(game.state.muted, false, "M key unmutes");
  assert.strictEqual(hud["btn-mute"].textContent, "Sound: On");
});

test("audio: turn, scramble and solve sounds fire at the right moments", () => {
  const win = makeFakeWindowWithRaf();
  const { game, audio: fakeAudio } = makeGame(win);

  // A forward move lands with a click.
  game.queueMove("R", "forward");
  rafAt(win, 0);
  rafAt(win, 200);
  assert.ok(fakeAudio._calls.includes("turn"), "turn click played");

  // Scramble plays its cascade.
  fakeAudio._calls.length = 0;
  game.scramble();
  assert.ok(fakeAudio._calls.includes("scramble"), "scramble cascade played");
  // Capture the scramble (activeTurn holds the first move, moveQueue the rest)
  // so the inverse can be replayed as a timed solve below.
  const scrambleMoves = [
    game.state.activeTurn.move,
    ...game.state.moveQueue.map((q) => q.move),
  ];
  rafAt(win, 400);
  for (let t = 420; t <= 5000; t += 20) rafAt(win, t);
  assert.strictEqual(game.state.timer.armed, true, "timer armed after scramble");

  // Solving the cube plays the victory chord — but only for a timed solve.
  // Replay the inverse scramble as forward moves: the first one starts the
  // clock and the last one lands the cube solved while it runs.
  fakeAudio._calls.length = 0;
  const inverseMoves = cubeMath.invertAlgorithm(scrambleMoves.join(" ")).split(" ");
  for (const move of inverseMoves) game.queueMove(move, "forward");
  let guard = 0;
  while ((game.state.activeTurn || game.state.moveQueue.length > 0) && guard < 500) {
    guard++;
    rafAt(win, 5000 + guard * 20);
  }
  assert.strictEqual(isSolved(game.state.cube), true, "solved by inverse scramble");
  assert.ok(fakeAudio._calls.includes("solve"), "solve chord played");
});

test("audio: setMuted/isMuted round-trip and persist to localStorage", () => {
  // Fake localStorage to verify persistence without a browser.
  const store = {};
  const fakeLocalStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
    setItem(key, value) { store[key] = String(value); },
  };
  // The audio module reads the global `localStorage`; swap it in for the test.
  const savedLocalStorage = global.localStorage;
  global.localStorage = fakeLocalStorage;
  try {
    audio.setMuted(true);
    assert.strictEqual(audio.isMuted(), true, "muted after setMuted(true)");
    assert.strictEqual(store["chronocube_muted"], "1", "persisted as 1");
    audio.setMuted(false);
    assert.strictEqual(audio.isMuted(), false, "unmuted after setMuted(false)");
    assert.strictEqual(store["chronocube_muted"], "0", "persisted as 0");
  } finally {
    if (savedLocalStorage === undefined) {
      delete global.localStorage;
    } else {
      global.localStorage = savedLocalStorage;
    }
  }
});

test("audio: playTurn and friends are safe with no AudioContext (Node)", () => {
  // In Node there is no AudioContext; every sound method must be a no-op
  // rather than throw.
  audio.setMuted(false);
  audio.playTurn();
  audio.playScramble(5);
  audio.playSolve();
  audio.init({});
  assert.strictEqual(audio.isMuted(), false);
});

// ---------- Audio unlock (iOS requires a direct user gesture) ----------

// A fresh copy of the audio module: the shared instance caches its
// AudioContext and mute flag at module level, so unlock tests need an
// isolated instance that starts with no context.
function freshAudio() {
  const path = require.resolve("../src/audio.js");
  delete require.cache[path];
  return require(path);
}

test("audio: unlock() creates and resumes the AudioContext when unmuted", () => {
  const fresh = freshAudio();
  let constructed = 0;
  let resumed = 0;
  class FakeAudioContext {
    constructor() {
      constructed++;
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
    }
    resume() {
      resumed++;
      this.state = "running";
    }
  }
  const saved = global.AudioContext;
  global.AudioContext = FakeAudioContext;
  try {
    fresh.unlock();
    assert.strictEqual(constructed, 1, "unlock created an AudioContext");
    assert.strictEqual(resumed, 1, "unlock resumed the suspended context");

    // A second unlock reuses the running context: no new construction and
    // no resume call.
    fresh.unlock();
    assert.strictEqual(constructed, 1, "unlock reuses the existing context");
    assert.strictEqual(resumed, 1, "no resume once the context is running");
  } finally {
    if (saved === undefined) delete global.AudioContext;
    else global.AudioContext = saved;
  }
});

test("audio: unlock() is a no-op while muted", () => {
  const fresh = freshAudio();
  let constructed = 0;
  class FakeAudioContext {
    constructor() {
      constructed++;
      this.state = "suspended";
    }
    resume() {}
  }
  const saved = global.AudioContext;
  global.AudioContext = FakeAudioContext;
  try {
    fresh.setMuted(true);
    fresh.unlock();
    assert.strictEqual(constructed, 0, "no context created while muted");

    fresh.setMuted(false);
    fresh.unlock();
    assert.strictEqual(constructed, 1, "context created after unmuting");
  } finally {
    if (saved === undefined) delete global.AudioContext;
    else global.AudioContext = saved;
  }
});

// ---------- Milestone 5: 2D net mini-map + help popover ----------

test("netCellFor maps every sticker to a unique in-range net cell", () => {
  const cube = createSolvedCube();
  const seen = new Set();
  let count = 0;
  for (const cubie of cube.cubies) {
    for (const s of cubie.stickers) {
      const c = renderer.netCellFor(cubie.pos, s.normal);
      assert.ok(c.col >= 0 && c.col < 12 && c.row >= 0 && c.row < 9, "cell in range");
      const key = c.col + "," + c.row;
      assert.ok(!seen.has(key), "two stickers share cell " + key);
      seen.add(key);
      count++;
    }
  }
  assert.strictEqual(count, 54, "54 stickers total");
  // Spot-check the canonical cells of the unfolded cross.
  assert.deepStrictEqual(
    renderer.netCellFor({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }),
    { col: 4, row: 1 },
    "U center sits above the F center"
  );
  assert.deepStrictEqual(
    renderer.netCellFor({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 }),
    { col: 4, row: 4 },
    "F center is the cross middle"
  );
  assert.deepStrictEqual(
    renderer.netCellFor({ x: 0, y: -1, z: 0 }, { x: 0, y: -1, z: 0 }),
    { col: 4, row: 7 },
    "D center sits below the F center"
  );
});

test("drawNet paints 54 cell backgrounds and 54 stickers", () => {
  const cube = createSolvedCube();
  const ctx = makeFakeCtx();
  renderer.drawNet(ctx, cube, 240, 164, 8);
  assert.strictEqual(ctx.clearRects, 1, "one clear per net draw");
  assert.strictEqual(ctx.fillRects, 54, "one dark cell per sticker");
  assert.strictEqual(ctx.fills, 54, "one sticker fill per sticker");
  // The last mark is a shaded face color, never the plain body color.
  assert.notStrictEqual(ctx.lastFillStyle, CONFIG.BODY_COLOR);
  // A scrambled cube draws the same number of marks.
  applyAlgorithm(cube, "R U F'");
  const ctx2 = makeFakeCtx();
  renderer.drawNet(ctx2, cube, 240, 164, 8);
  assert.strictEqual(ctx2.fillRects, 54);
  assert.strictEqual(ctx2.fills, 54);
});

test("mini-map toggles show/hide and redraw the net on landed moves", () => {
  const win = makeFakeWindowWithRaf();
  const { game, hud, miniCanvas } = makeGame(win);
  assert.strictEqual(hud["mini-map"].hidden, true, "starts hidden");
  hud["btn-mini-toggle"].click();
  assert.strictEqual(hud["mini-map"].hidden, false, "toggle shows the panel");
  assert.strictEqual(miniCanvas._ctx.fillRects, 54, "54 cell backgrounds");
  assert.strictEqual(miniCanvas._ctx.fills, 54, "54 stickers");
  // A landed move redraws the net while the panel is open.
  game.queueMove("R");
  rafAt(win, 0);
  rafAt(win, 200);
  assert.strictEqual(miniCanvas._ctx.fillRects, 108, "redrawn after the move");
  // While hidden, landed moves do not redraw.
  hud["btn-mini-toggle"].click();
  assert.strictEqual(hud["mini-map"].hidden, true);
  game.queueMove("R'");
  rafAt(win, 300);
  rafAt(win, 500);
  assert.strictEqual(miniCanvas._ctx.fillRects, 108, "no redraw while hidden");
  // The close button hides it as well.
  hud["btn-mini-toggle"].click();
  assert.strictEqual(hud["mini-map"].hidden, false);
  hud["btn-mini-close"].click();
  assert.strictEqual(hud["mini-map"].hidden, true);
});

test("help popover toggles open and closed", () => {
  const win = makeFakeWindowWithRaf();
  const { hud } = makeGame(win);
  assert.strictEqual(hud["help-popover"].hidden, true, "starts hidden");
  hud["btn-help"].click();
  assert.strictEqual(hud["help-popover"].hidden, false, "opens");
  hud["btn-help"].click();
  assert.strictEqual(hud["help-popover"].hidden, true, "closes on second click");
  hud["btn-help"].click();
  hud["btn-help-close"].click();
  assert.strictEqual(hud["help-popover"].hidden, true, "close button hides it");
});

// ---------------------------------------------------------------------------
// Milestone 5: solve modal, best time and the end-to-end solve flow.
// ---------------------------------------------------------------------------

test("solved popup, celebration and sound only fire when the timer was running", () => {
  const win = makeFakeWindowWithRaf();
  const { game, hud, audio: fakeAudio } = makeGame(win);

  // No scramble: the timer never arms or runs, so landing back on solved is
  // not a timed solve and must not celebrate.
  game.queueMove("R", "forward");
  rafAt(win, 0);
  rafAt(win, 200);
  assert.strictEqual(isSolved(game.state.cube), false, "R applied");
  game.undo();
  rafAt(win, 400);
  rafAt(win, 600);
  assert.strictEqual(isSolved(game.state.cube), true, "undo restored the solved cube");
  assert.strictEqual(game.state.timer.running, false, "timer never ran");
  assert.ok(!fakeAudio._calls.includes("solve"), "no solve chord without a timed run");
  assert.strictEqual(hud["solve-modal"].hidden, true, "no solved modal without a timed run");
  assert.strictEqual(game.state.particles.length, 0, "no celebration particles");
  assert.strictEqual(game.state.pulse, null, "no celebration pulse");
});

test("solve modal: shows stats after a timed solve and hides on the next move", () => {
  const win = makeFakeWindowWithRaf();
  const { game, hud } = makeGame(win);

  game.scramble();
  // Capture the scramble right away: activeTurn holds the first move and
  // moveQueue holds the rest. state.history stays empty by design (Undo must
  // not undo the scramble), so it cannot be used to read the scramble.
  const scrambleMoves = [
    game.state.activeTurn.move,
    ...game.state.moveQueue.map((q) => q.move),
  ];
  assert.strictEqual(scrambleMoves.length, 20, "20-move scramble captured");

  // One steadily increasing clock drives every animation frame; it is never
  // restarted at 0.
  let t = 0;
  const step = () => {
    t += 20;
    rafAt(win, t);
  };
  // Let the scramble finish.
  for (; t <= 5000; ) step();
  assert.strictEqual(hud["solve-modal"].hidden, true, "modal hidden while scrambling");

  // Solve with timed forward moves so the timer runs and the modal has stats:
  // replay the inverse of the scramble. queueMove takes one move at a time.
  const inverseMoves = cubeMath.invertAlgorithm(scrambleMoves.join(" ")).split(" ");
  for (const move of inverseMoves) game.queueMove(move, "forward");
  // Run frames until every queued move has landed.
  let guard = 0;
  while ((game.state.activeTurn || game.state.moveQueue.length > 0) && guard < 500) {
    step();
    guard++;
  }
  assert.strictEqual(isSolved(game.state.cube), true, "cube solved again");
  assert.strictEqual(hud["solve-modal"].hidden, false, "modal shown after solve");
  assert.ok(hud["modal-time"].textContent.length > 0, "modal time filled");
  assert.ok(Number(hud["modal-moves"].textContent) > 0, "modal moves filled");
  assert.ok(Number(hud["modal-tps"].textContent) >= 0, "modal tps filled");

  // A new forward move dismisses the modal.
  game.queueMove("U", "forward");
  step();
  assert.strictEqual(hud["solve-modal"].hidden, true, "modal hidden on new move");
});

test("best time: persists to localStorage and shows the badge on a new best", () => {
  const store = {};
  const fakeLocalStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
    setItem(key, value) { store[key] = String(value); },
  };
  const savedLocalStorage = global.localStorage;
  global.localStorage = fakeLocalStorage;
  try {
    const win = makeFakeWindowWithRaf();
    const { game, hud } = makeGame(win);

    // First timed solve: no previous best, so the badge shows. Capture the
    // scramble from activeTurn + moveQueue (history stays empty by design).
    game.scramble();
    const scrambleMoves = [
      game.state.activeTurn.move,
      ...game.state.moveQueue.map((q) => q.move),
    ];
    // One steadily increasing clock; never restarted at 0.
    let t = 0;
    const step = () => {
      t += 20;
      rafAt(win, t);
    };
    for (; t <= 5000; ) step();
    // Solve by replaying the inverse of the scramble as forward moves.
    const inverseMoves = cubeMath.invertAlgorithm(scrambleMoves.join(" ")).split(" ");
    for (const move of inverseMoves) game.queueMove(move, "forward");
    let guard = 0;
    while ((game.state.activeTurn || game.state.moveQueue.length > 0) && guard < 500) {
      step();
      guard++;
    }
    assert.strictEqual(hud["solve-modal"].hidden, false, "modal shown");
    assert.strictEqual(hud["modal-badge"].hidden, false, "new-best badge shown");
    assert.ok(store["chronocube_best_time"], "best time persisted");

    // Reload the module state by creating a fresh game with the same store:
    // the first solve now has a previous best, so the badge stays hidden
    // unless the new time beats it. The second solve replays the same
    // 20-move pattern on its own steadily increasing clock, so its time is
    // not faster than the stored best and the badge stays hidden.
    const win2 = makeFakeWindowWithRaf();
    const { game: game2, hud: hud2 } = makeGame(win2);
    game2.scramble();
    const scrambleMoves2 = [
      game2.state.activeTurn.move,
      ...game2.state.moveQueue.map((q) => q.move),
    ];
    let t2 = 0;
    const step2 = () => {
      t2 += 20;
      rafAt(win2, t2);
    };
    for (; t2 <= 5000; ) step2();
    const inverseMoves2 = cubeMath.invertAlgorithm(scrambleMoves2.join(" ")).split(" ");
    for (const move of inverseMoves2) game2.queueMove(move, "forward");
    let guard2 = 0;
    while ((game2.state.activeTurn || game2.state.moveQueue.length > 0) && guard2 < 500) {
      step2();
      guard2++;
    }
    assert.strictEqual(hud2["solve-modal"].hidden, false, "modal shown again");
    assert.strictEqual(hud2["modal-badge"].hidden, true, "no badge when not a new best");
  } finally {
    if (savedLocalStorage === undefined) delete global.localStorage;
    else global.localStorage = savedLocalStorage;
  }
});

test("end-to-end: scramble then apply the inverse scramble solves and records a best time", () => {
  const store = {};
  const fakeLocalStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
    setItem(key, value) { store[key] = String(value); },
  };
  const savedLocalStorage = global.localStorage;
  global.localStorage = fakeLocalStorage;
  try {
    const win = makeFakeWindowWithRaf();
    const { game, hud } = makeGame(win);

    game.scramble();
    // Capture the scramble right away: activeTurn holds the first move and
    // moveQueue holds the rest. state.history stays empty by design (Undo must
    // not undo the scramble), so it cannot be used to read the scramble.
    const scrambleMoves = [
      game.state.activeTurn.move,
      ...game.state.moveQueue.map((q) => q.move),
    ];
    assert.strictEqual(scrambleMoves.length, 20, "20-move scramble");

    // One steadily increasing clock drives every animation frame; it is never
    // restarted at 0.
    let t = 0;
    const step = () => {
      t += 20;
      rafAt(win, t);
    };
    // Let the scramble finish.
    for (; t <= 5000; ) step();
    assert.strictEqual(isSolved(game.state.cube), false, "scrambled");

    // Solve by replaying the inverse of the scramble as forward moves.
    const inverseMoves = cubeMath.invertAlgorithm(scrambleMoves.join(" ")).split(" ");
    for (const move of inverseMoves) game.queueMove(move, "forward");
    let guard = 0;
    while ((game.state.activeTurn || game.state.moveQueue.length > 0) && guard < 500) {
      step();
      guard++;
    }
    assert.strictEqual(isSolved(game.state.cube), true, "solved by inverse scramble");
    assert.strictEqual(hud["solve-modal"].hidden, false, "modal shown after solve");
    assert.ok(store["chronocube_best_time"], "best time recorded");

    // Undoing everything after the solve does not re-trigger the modal.
    game.undo();
    step();
    step();
    assert.strictEqual(hud["solve-modal"].hidden, false, "modal stays visible");
  } finally {
    if (savedLocalStorage === undefined) delete global.localStorage;
    else global.localStorage = savedLocalStorage;
  }
});

// ---------- Mobile layout (style.css + index.html, text assertions) ----------

const fs = require("fs");
const path = require("path");
const CSS = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
const HTML = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

// Extract the body of a @media block by brace matching, so assertions can
// check what the narrow-screen rules actually contain.
function mediaBlock(query) {
  const idx = CSS.indexOf(query);
  assert.ok(idx !== -1, "stylesheet contains " + query);
  const open = CSS.indexOf("{", idx);
  let depth = 0;
  for (let i = open; i < CSS.length; i++) {
    if (CSS[i] === "{") depth++;
    else if (CSS[i] === "}") {
      depth--;
      if (depth === 0) return CSS.slice(open + 1, i);
    }
  }
  throw new Error("unbalanced braces after " + query);
}

test("mobile: narrow screens hide the title and keep the stats at the top", () => {
  const mobile = mediaBlock("@media (max-width: 640px)");
  assert.ok(
    /#game-title\s*{[^}]*display:\s*none/.test(mobile),
    "the game title is hidden on narrow screens"
  );
  // The stats (#hud-center) must not be hidden anywhere in the mobile block.
  assert.ok(
    !/#hud-center\s*{[^}]*display:\s*none/.test(mobile),
    "move counter and timer stay visible at the top"
  );
});

test("mobile: the bottom button bar fits 360px with 44px touch targets", () => {
  const mobile = mediaBlock("@media (max-width: 640px)");
  // The action buttons move to a fixed bottom bar laid out in equal columns
  // (3 x 2 rows fits a 360px-wide screen without overflow).
  assert.ok(
    /#hud-right\s*{[^}]*position:\s*fixed/.test(mobile) &&
      /#hud-right\s*{[^}]*bottom:\s*0/.test(mobile),
    "the button group becomes a fixed bottom bar"
  );
  assert.ok(
    /#hud-right\s*{[^}]*grid-template-columns:\s*repeat\(3,\s*1fr\)/.test(mobile),
    "the bar uses three equal columns so it fits 360px"
  );
  assert.ok(
    /min-height:\s*44px/.test(mobile),
    "bar buttons are at least 44px tall"
  );
});

test("mobile: Net toggle, mini-map and help popover stay inside the screen", () => {
  const mobile = mediaBlock("@media (max-width: 640px)");
  // The Net toggle and mini-map are repositioned above the bottom bar,
  // clear of the home-indicator safe area.
  assert.ok(
    /\.mini-map-toggle\s*{[^}]*bottom:/.test(mobile),
    "the Net toggle sits above the bottom bar"
  );
  assert.ok(
    /\.mini-map\s*{[^}]*bottom:/.test(mobile),
    "the mini-map sits above the bottom bar"
  );
  assert.ok(
    /env\(safe-area-inset-bottom\)/.test(mobile),
    "bottom offsets respect the safe area"
  );
  // The help popover is width-constrained and scrollable so it never
  // overflows a narrow screen.
  assert.ok(
    /\.popover\s*{[^}]*(max-width|left:)[^}]*}/.test(mobile),
    "the help popover is constrained to the screen width"
  );
  assert.ok(
    /\.popover\s*{[^}]*overflow-y:\s*auto/.test(mobile),
    "the help popover scrolls when taller than the screen"
  );
});

test("mobile: dvh height with 100% fallback, viewport-fit, touch-action and touch help", () => {
  // 100dvh must come after the 100% fallback so old browsers keep working.
  const h100 = CSS.indexOf("height: 100%;");
  const hdvh = CSS.indexOf("height: 100dvh;");
  assert.ok(h100 !== -1, "a 100% height fallback exists");
  assert.ok(hdvh !== -1, "a 100dvh height exists");
  assert.ok(h100 < hdvh, "the 100% fallback is declared before 100dvh");
  // viewport-fit=cover lets the page extend into the safe areas.
  assert.ok(
    /viewport[^>]*viewport-fit=cover/.test(HTML),
    "the viewport meta uses viewport-fit=cover"
  );
  // Buttons must not trigger double-tap zoom on touch screens.
  assert.ok(
    /\.hud-btn\s*{[^}]*touch-action:\s*manipulation/.test(CSS),
    "HUD buttons use touch-action: manipulation"
  );
  // The help popover documents the touch controls.
  assert.ok(
    /touch/i.test(HTML) && /pinch/i.test(HTML),
    "the help text mentions touch and pinch controls"
  );
});

// ---------- Summary ----------

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length > 0) {
  console.error("Failed tests:\n  " + failures.join("\n  "));
  process.exitCode = 1;
} else {
  console.log("ALL TESTS PASSED");
}
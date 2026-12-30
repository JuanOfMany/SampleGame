// tests/run-tests.js — ChronoCube 3D test suite.
// Uses only Node.js built-in `assert`. Run with: node tests/run-tests.js
"use strict";

const assert = require("assert");
const cubeMath = require("../src/cube-math.js");
const {
  createSolvedCube,
  applyMove,
  applyAlgorithm,
  isSolved,
  generateScramble,
  invertAlgorithm,
  invertMove,
  cloneCube,
  MOVE_DEFS,
  MOVE_BASES,
} = cubeMath;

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

// ---------- Summary ----------

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length > 0) {
  console.error("Failed tests:\n  " + failures.join("\n  "));
  process.exitCode = 1;
} else {
  console.log("ALL TESTS PASSED");
}
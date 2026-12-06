// Rubik's Cube solver — Kociemba two-phase, written from scratch for
// make.fun rubiks-cube-solver-01-run-20261206.
// Reads /input/i001..i010/cube.txt (54-letter Kociemba facelet strings),
// writes /output/<id>/solution.txt for each.
// Deterministic: fixed move order, fixed node budgets, no clock/env reads.
// Node 22, erasable TS only (this file is plain JavaScript).
import * as fs from "node:fs";
import * as path from "node:path";

const FACES = "URFDLB";
// Face turns as cubie permutations / orientation deltas (the problem's own
// move definitions, faces U R F D L B).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];
const MOVE_NAME = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) MOVE_NAME.push(FACES[f] + ["", "2", "'"][p]);
// Phase-2 moves: U,U2,U',D,D2,D',R2,L2,F2,B2
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const OPP = [3, 4, 5, 0, 1, 2]; // opposite face of face f

// ---------- cubie cube ----------
function identityCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
function quarter(c, face) {
  const m = BASIC[face];
  const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
  for (let to = 0; to < 8; to++) { const from = m.cp[to]; ncp[to] = c.cp[from]; nco[to] = (c.co[from] + m.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const from = m.ep[to]; nep[to] = c.ep[from]; neo[to] = (c.eo[from] + m.eo[to]) % 2; }
  c.cp = ncp; c.co = nco; c.ep = nep; c.eo = neo;
}
function turn(c, m) {
  const face = (m / 3) | 0, reps = (m % 3) + 1;
  for (let k = 0; k < reps; k++) quarter(c, face);
}
function applyMoves(c, moves) { for (let i = 0; i < moves.length; i++) turn(c, moves[i]); }
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// Facelet -> cubie (Kociemba order, faces U,R,F,D,L,B).
const fIdx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fIdx("U", 9), fIdx("R", 1), fIdx("F", 3)], [fIdx("U", 7), fIdx("F", 1), fIdx("L", 3)],
  [fIdx("U", 1), fIdx("L", 1), fIdx("B", 3)], [fIdx("U", 3), fIdx("B", 1), fIdx("R", 3)],
  [fIdx("D", 3), fIdx("F", 9), fIdx("R", 7)], [fIdx("D", 1), fIdx("L", 9), fIdx("F", 7)],
  [fIdx("D", 7), fIdx("B", 9), fIdx("L", 7)], [fIdx("D", 9), fIdx("R", 9), fIdx("B", 7)],
];
const EDGE_FACELET = [
  [fIdx("U", 6), fIdx("R", 2)], [fIdx("U", 8), fIdx("F", 2)], [fIdx("U", 4), fIdx("L", 2)], [fIdx("U", 2), fIdx("B", 2)],
  [fIdx("D", 6), fIdx("R", 8)], [fIdx("D", 2), fIdx("F", 8)], [fIdx("D", 4), fIdx("L", 8)], [fIdx("D", 8), fIdx("B", 8)],
  [fIdx("F", 6), fIdx("R", 4)], [fIdx("F", 4), fIdx("L", 6)], [fIdx("B", 6), fIdx("L", 4)], [fIdx("B", 4), fIdx("R", 6)],
];
const CORNER_COLOR = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
const EDGE_COLOR = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];
function fromFacelets(s) {
  if (typeof s !== "string" || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = identityCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== "U" && s[CORNER_FACELET[i][ori]] !== "D") ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

// ---------- coordinates ----------
function twistOf(c) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function twistToCo(t) {
  const co = new Array(8).fill(0); let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3; return co;
}
function flipOf(c) { let f = 0; for (let i = 0; i < 11; i++) f = (f << 1) | c.eo[i]; return f; }
function flipToEo(f) {
  const eo = new Array(12).fill(0); let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f & 1; s += eo[i]; f >>= 1; }
  eo[11] = s % 2; return eo;
}
const C = [];
for (let n = 0; n <= 12; n++) { C[n] = []; for (let k = 0; k <= 4; k++) C[n][k] = k === 0 ? 1 : n < k ? 0 : n === k ? 1 : C[n - 1][k - 1] + C[n - 1][k]; }
function sliceOf(c) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  // q_j = 11 - pos[3-j]: slice = 0 exactly when the slice edges sit in
  // their home slots 8,9,10,11 (the UD slice), i.e. the cube is in G1.
  return C[11 - pos[3]][1] + C[11 - pos[2]][2] + C[11 - pos[1]][3] + C[11 - pos[0]][4];
}
function sliceToEp(s) {
  const q = new Array(4); let rem = s;
  for (let j = 3; j >= 0; j--) {
    let p = j;
    while (C[p + 1][j + 1] <= rem) p++;
    q[j] = p; rem -= C[p][j + 1];
  }
  const pos = [11 - q[3], 11 - q[2], 11 - q[1], 11 - q[0]];
  const ep = new Array(12); let si = 0, oi = 0;
  for (let i = 0; i < 12; i++) {
    if (si < 4 && pos[si] === i) { ep[i] = 8 + si; si++; } else { ep[i] = oi; oi++; }
  }
  return ep;
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function permIndex(p) {
  const n = p.length; let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}
function permFromIndex(idx, n) {
  const avail = []; for (let i = 0; i < n; i++) avail.push(i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) { const f = FACT[n - 1 - i]; const q = (idx / f) | 0; idx -= q * f; p[i] = avail.splice(q, 1)[0]; }
  return p;
}
function cornerPermOf(c) { return permIndex(c.cp); }
function udEdgePermOf(c) { return permIndex(c.ep.slice(0, 8)); }
function slicePermOf(c) { return permIndex(c.ep.slice(8, 12).map((e) => e - 8)); }

// ---------- move tables (derived from the cubie model above) ----------
function buildTwistMove() {
  const t = new Uint16Array(2187 * 18);
  for (let v = 0; v < 2187; v++) {
    const co = twistToCo(v);
    for (let m = 0; m < 18; m++) {
      const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: co.slice(), ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
      turn(c, m); t[v * 18 + m] = twistOf(c);
    }
  }
  return t;
}
function buildFlipMove() {
  const t = new Uint16Array(2048 * 18);
  for (let v = 0; v < 2048; v++) {
    const eo = flipToEo(v);
    for (let m = 0; m < 18; m++) {
      const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: eo.slice() };
      turn(c, m); t[v * 18 + m] = flipOf(c);
    }
  }
  return t;
}
function buildSliceMove() {
  const t = new Uint16Array(495 * 18);
  for (let v = 0; v < 495; v++) {
    const ep = sliceToEp(v);
    for (let m = 0; m < 18; m++) {
      const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: ep.slice(), eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
      turn(c, m); t[v * 18 + m] = sliceOf(c);
    }
  }
  return t;
}
function buildCornerPermMove() {
  const t = new Uint16Array(40320 * 10);
  for (let v = 0; v < 40320; v++) {
    const cp = permFromIndex(v, 8);
    for (let k = 0; k < 10; k++) {
      const c = { cp: cp.slice(), co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
      turn(c, G1_MOVES[k]); t[v * 10 + k] = cornerPermOf(c);
    }
  }
  return t;
}
function buildUdEdgePermMove() {
  const t = new Uint16Array(40320 * 10);
  for (let v = 0; v < 40320; v++) {
    const p = permFromIndex(v, 8);
    const ep = p.concat([8, 9, 10, 11]);
    for (let k = 0; k < 10; k++) {
      const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: ep.slice(), eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
      turn(c, G1_MOVES[k]); t[v * 10 + k] = udEdgePermOf(c);
    }
  }
  return t;
}
function buildSlicePermMove() {
  const t = new Uint8Array(24 * 10);
  for (let v = 0; v < 24; v++) {
    const p = permFromIndex(v, 4);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(p.map((e) => e + 8));
    for (let k = 0; k < 10; k++) {
      const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: ep.slice(), eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
      turn(c, G1_MOVES[k]); t[v * 10 + k] = slicePermOf(c);
    }
  }
  return t;
}
// BFS over joint (a,b) coordinates; index a*sizeB+b. Exact joint distance.
function buildJoint(moveA, moveB, sizeA, sizeB, nMoves) {
  const N = sizeA * sizeB;
  const dist = new Int8Array(N).fill(-1);
  dist[0] = 0;
  const q = new Int32Array(N); let qh = 0, qt = 0; q[qt++] = 0;
  while (qh < qt) {
    const v = q[qh++]; const a = (v / sizeB) | 0, b = v % sizeB; const d = dist[v];
    for (let m = 0; m < nMoves; m++) {
      const w = moveA[a * nMoves + m] * sizeB + moveB[b * nMoves + m];
      if (dist[w] < 0) { dist[w] = d + 1; q[qt++] = w; }
    }
  }
  return dist;
}

let TWIST_M, FLIP_M, SLICE_M, CP_M, EP_M, SP_M;
let CPSP_P, EPSP_P, TWSL_P, FLSL_P;
function buildTables() {
  TWIST_M = buildTwistMove(); FLIP_M = buildFlipMove(); SLICE_M = buildSliceMove();
  CP_M = buildCornerPermMove(); EP_M = buildUdEdgePermMove(); SP_M = buildSlicePermMove();
  CPSP_P = buildJoint(CP_M, SP_M, 40320, 24, 10);
  EPSP_P = buildJoint(EP_M, SP_M, 40320, 24, 10);
  TWSL_P = buildJoint(TWIST_M, SLICE_M, 2187, 495, 18);
  FLSL_P = buildJoint(FLIP_M, SLICE_M, 2048, 495, 18);
}

// ---------- search (fixed node budgets, deterministic) ----------
let nodesUsed = 0;      // nodes used for the current cube
let nodeDeadline = 0;   // abort when nodesUsed reaches this (attempt or cube cap)
let aborted = false;    // set when a deadline was hit
let cubeNodeLimit = 12000000;

function h1(tw, fl, sl) {
  const a = TWSL_P[tw * 495 + sl], b = FLSL_P[fl * 495 + sl];
  return a > b ? a : b;
}
function h2(cp, ep, sp) {
  const a = CPSP_P[cp * 24 + sp], b = EPSP_P[ep * 24 + sp];
  return a > b ? a : b;
}

const ORDER_FWD = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const ORDER_REV = [17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const ORDER_POW = [1, 4, 7, 10, 13, 16, 0, 3, 6, 9, 12, 15, 2, 5, 8, 11, 14, 17];

// Phase-1 DFS. onFound(path) -> true to stop enumeration.
function dfs1(tw, fl, sl, depth, prevFace, path, onFound, order) {
  if (aborted) return true;
  nodesUsed++;
  if (nodesUsed >= nodeDeadline) { aborted = true; return true; }
  const h = h1(tw, fl, sl);
  if (h > depth) return false;
  if (depth === 0) return h === 0 ? onFound(path) : false;
  for (let oi = 0; oi < 18; oi++) {
    const m = order[oi];
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (OPP[face] === prevFace && face < prevFace) continue;
    path.push(m);
    if (dfs1(TWIST_M[tw * 18 + m], FLIP_M[fl * 18 + m], SLICE_M[sl * 18 + m], depth - 1, face, path, onFound, order)) return true;
    path.pop();
  }
  return false;
}

// Phase-2 fixed-depth DFS: first path (of length <= depth) reaching solved.
// Returns the move list (move numbers) or null.
function dfs2(cp, ep, sp, depth, prevFace, path) {
  if (aborted) return null;
  nodesUsed++;
  if (nodesUsed >= nodeDeadline) { aborted = true; return null; }
  const h = h2(cp, ep, sp);
  if (h === 0) return path.slice();
  if (depth === 0 || h > depth) return null;
  for (let k = 0; k < 10; k++) {
    const mv = G1_MOVES[k]; const face = (mv / 3) | 0;
    if (face === prevFace) continue;
    if (OPP[face] === prevFace && face < prevFace) continue;
    path.push(mv);
    const r = dfs2(CP_M[cp * 10 + k], EP_M[ep * 10 + k], SP_M[sp * 10 + k], depth - 1, face, path);
    if (r !== null) return r;
    path.pop();
    if (aborted) return null;
  }
  return null;
}

// Run one attempt with its own node cap (relative to current nodesUsed).
// Returns { kind: "found", moves } | { kind: "none" } | { kind: "capped" } | { kind: "global" }.
function attempt(fn, cap) {
  const start = nodesUsed;
  nodeDeadline = Math.min(start + cap, cubeNodeLimit);
  aborted = false;
  const r = fn();
  if (aborted) {
    if (nodesUsed >= cubeNodeLimit) return { kind: "global" };
    return { kind: "capped" };
  }
  if (r === null || r === false) return { kind: "none" };
  return { kind: "found", moves: r };
}

function solveCube(start) {
  nodesUsed = 0; aborted = false;
  if (isSolved(start)) return [];
  const tw0 = twistOf(start), fl0 = flipOf(start), sl0 = sliceOf(start);
  // Minimal phase-1 depth (cheap with the joint heuristic).
  let d1min = -1;
  for (let d = h1(tw0, fl0, sl0); d <= 12; d++) {
    const r = attempt(() => {
      let found = false;
      dfs1(tw0, fl0, sl0, d, -1, [], () => { found = true; return true; }, ORDER_FWD);
      return found || null;
    }, 500000);
    if (r.kind === "found") { d1min = d; break; }
    if (r.kind === "global") return null;
  }
  if (d1min < 0) return null;

  let best = null; let bestLen = Infinity;
  const tryLeaf = (p1, g1, cap) => {
    const d1 = p1.length;
    if (d1 >= bestLen) return;
    const cp = cornerPermOf(g1), ep = udEdgePermOf(g1), sp = slicePermOf(g1);
    if (d1 + h2(cp, ep, sp) >= bestLen) return;
    const maxD2 = best === null ? 14 : bestLen - 1 - d1;
    if (maxD2 < 0) return;
    const r = attempt(() => dfs2(cp, ep, sp, maxD2, -1, []), cap);
    if (r.kind === "found") {
      // Ratchet this leaf: a fixed-depth DFS returns the first solution
      // at or under the bound, not the leaf's shortest, so retry it at
      // strictly tighter bounds. Worth doing for leaves that already
      // beat the best, and for near misses (within 2) that may beat it
      // once ratcheted down.
      let cur = r.moves;
      if (d1 + cur.length < bestLen || d1 + cur.length <= bestLen + 2) {
        for (;;) {
          const d2 = cur.length - 1;
          if (d2 < 0) break;
          const r2 = attempt(() => dfs2(cp, ep, sp, d2, -1, []), cap);
          if (r2.kind === "found" && r2.moves.length < cur.length) {
            cur = r2.moves;
            if (d1 + cur.length < bestLen) {
              bestLen = d1 + cur.length;
              best = p1.concat(cur);
            }
          } else break;
        }
      }
      if (d1 + cur.length < bestLen) {
        bestLen = d1 + cur.length;
        best = p1.concat(cur);
      }
    }
  };

  // Enumerate phase-1 leaves at a given depth (up to maxLeaves, node-capped).
  const enumerate = (depth, maxLeaves, cap, order) => {
    const leaves = [];
    attempt(() => {
      dfs1(tw0, fl0, sl0, depth, -1, [], (p) => {
        leaves.push(p.slice());
        return leaves.length >= maxLeaves;
      }, order || ORDER_FWD);
      return true;
    }, cap);
    return leaves;
  };

  // Initial best: first leaves at d1min, phase-2 up to 14 moves.
  for (const p1 of enumerate(d1min, 80, 1000000)) {
    const g1 = cloneCube(start); applyMoves(g1, p1);
    tryLeaf(p1, g1, 600000);
    if (nodesUsed >= cubeNodeLimit) break;
    if (best !== null && bestLen <= d1min + 11) break;
  }
  // Improvement: more leaves at d1min, then d1min+1, then d1min+2, then a
  // decorrelated set from the reversed move order.
  if (nodesUsed < cubeNodeLimit) {
    const depths = [[d1min, 250, 1500000, ORDER_FWD], [d1min + 1, 250, 1500000, ORDER_FWD], [d1min + 2, 150, 1200000, ORDER_FWD], [d1min, 150, 1200000, ORDER_REV], [d1min + 1, 150, 1200000, ORDER_REV], [d1min, 150, 1200000, ORDER_POW], [d1min + 1, 150, 1200000, ORDER_POW]];
    for (const [d, n, cap, ord] of depths) {
      if (nodesUsed >= cubeNodeLimit) break;
      if (best !== null && d >= bestLen) break;
      for (const p1 of enumerate(d, n, cap, ord)) {
        const g1 = cloneCube(start); applyMoves(g1, p1);
        tryLeaf(p1, g1, 500000);
        if (nodesUsed >= cubeNodeLimit) break;
      }
    }
  }
  // Escalation if nothing found yet: wider phase-2 on the first leaf.
  if (best === null && nodesUsed < cubeNodeLimit) {
    const leaves = enumerate(d1min, 5, 400000);
    for (const p1 of leaves) {
      const g1 = cloneCube(start); applyMoves(g1, p1);
      const cp = cornerPermOf(g1), ep = udEdgePermOf(g1), sp = slicePermOf(g1);
      const r = attempt(() => dfs2(cp, ep, sp, 18, -1, []), 2000000);
      if (r.kind === "found") { best = p1.concat(r.moves); bestLen = best.length; break; }
      if (nodesUsed >= cubeNodeLimit) break;
    }
  }
  return best;
}

function solveOne(start) {
  let sol = solveCube(start);
  if (sol === null) { cubeNodeLimit = 12000000; sol = solveCube(start); }
  return sol;
}

// ---------- main ----------
// The harness stages the /input and /output mounts: under the process
// driver they arrive as MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR, under
// docker they are the real /input and /output. Same paths on both
// executions, so this is not a source of variation.
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
function main() {
  buildTables();
  let ids = ["i001", "i002", "i003", "i004", "i005", "i006", "i007", "i008", "i009", "i010"];
  try {
    const listed = fs.readdirSync(INPUT_DIR).filter((n) => /^i\d{3}$/.test(n)).sort();
    if (listed.length > 0) ids = listed;
  } catch { /* keep default list */ }
  for (const id of ids) {
    const cubePath = path.join(INPUT_DIR, id, "cube.txt");
    let sol = [];
    try {
      const text = fs.readFileSync(cubePath, "utf8").trim();
      const cube = fromFacelets(text);
      if (cube !== null) {
        cubeNodeLimit = 12000000;
        const moves = solveOne(cube);
        if (moves !== null) {
          const check = cloneCube(cube); applyMoves(check, moves);
          if (isSolved(check)) sol = moves;
        }
      }
    } catch { /* leave sol empty rather than crash the whole run */ }
    const outDir = path.join(OUTPUT_DIR, id);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "solution.txt"), sol.map((m) => MOVE_NAME[m]).join(" "), "utf8");
  }
}
main();

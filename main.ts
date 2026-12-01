// Rubik's Cube solver for make.fun (rubiks-cube-solver-01-run-20261129).
// Herbert Kociemba's two-phase algorithm, written from scratch in this session:
// phase 1 reaches the subgroup <U, D, R2, F2, L2, B2> (edges and corners
// oriented, E-slice edges in the E-slice), phase 2 solves inside it. The
// search keeps looking after its first solution for shorter ones, within a
// fixed node budget per cube, so the answer is deterministic: it counts
// nodes, never the clock. Node 22, standard library only, no network.
//
// Run: node main.ts  (reads /input/<id>/cube.txt, writes /output/<id>/solution.txt)
// Local: MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cube model
// Faces U R F D L B. Corners URF UFL ULB UBR DFR DLF DBL DRB (0..7), edges
// UR UF UL UB DR DF DL DB FR FL BL BR (0..11). A move number is face*3+power:
// power 0 a quarter turn, 1 a half turn, 2 a counter-quarter turn.

const FACES = 'URFDLB';
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// The six face turns as cubie permutations and orientation changes. For a
// destination position `to`, the cubie comes from BASIC[f].cp[to] (corners)
// or BASIC[f].ep[to] (edges) and gains BASIC[f].co[to] / BASIC[f].eo[to].
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Kociemba's facelet string: 54 letters, faces U R F D L B, nine facelets
// each, read row by row as the face is seen from outside (U up for R, F, L,
// B; F at the bottom of U's picture and at the top of D's). The solved cube
// is UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB.
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** The cube a facelet string names, as {cp, co, ep, eo}, or null when it names no cube. */
function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Int8Array(8), co = new Int8Array(8), ep = new Int8Array(12), eo = new Int8Array(12);
  const seenC = new Set(), seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  // Round-trip check: the cubie form must reproduce the facelet string.
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + co[i]) % 3]] = CORNER_COLOR[cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + eo[i]) % 2]] = EDGE_COLOR[ep[i]][n];
  if (out.join('') !== s) return null;
  return { cp, co, ep, eo };
}

/** Applies move numbers to a cubie cube (mutates and returns it). */
function applyMoves(cube, moves) {
  for (const m of moves) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) {
      const ncp = new Int8Array(8), nco = new Int8Array(8), nep = new Int8Array(12), neo = new Int8Array(12);
      for (let to = 0; to < 8; to++) { const fr = face.cp[to]; ncp[to] = cube.cp[fr]; nco[to] = (cube.co[fr] + face.co[to]) % 3; }
      for (let to = 0; to < 12; to++) { const fr = face.ep[to]; nep[to] = cube.ep[fr]; neo[to] = (cube.eo[fr] + face.eo[to]) % 2; }
      cube.cp = ncp; cube.co = nco; cube.ep = nep; cube.eo = neo;
    }
  }
  return cube;
}

function isSolved(cube) {
  for (let i = 0; i < 8; i++) if (cube.cp[i] !== i || cube.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (cube.ep[i] !== i || cube.eo[i] !== 0) return false;
  return true;
}

// ---------------------------------------------------------------- coordinates
// Kociemba's coordinates. twist (0..2186): the 7 free corner orientations,
// base 3; the 8th follows from the orientation sum. flip (0..2047): the 11
// free edge orientations, base 2. The permutation coordinates index a subset
// of cubies by (which positions hold them, in what order): URFtoDLF corners
// 0..5 (20160), URtoDF edges 0..5 (20160), URtoUL edges 0..2 (1320), UBtoDF
// edges 3..5 (1320), FRtoBR edges 8..11 (11880, from the end). FRtoBR's
// index is slicePos*24 + slicePerm, where slicePos (0..494) says which four
// positions hold the E-slice edges and slicePerm (0..23) their order; after
// phase 1 the slice edges sit in the slice, which is slicePos 0, so the
// index is just the permutation, 0..23.

const fact = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const rotL = (a, l, r) => { const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; };
const rotR = (a, l, r) => { const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; };

// Scratch cube for building the move tables (reused, never allocated in the loop).
const SC = { cp: new Int8Array(8), co: new Int8Array(8), ep: new Int8Array(12), eo: new Int8Array(12) };
const TC = new Int8Array(8), TO = new Int8Array(8), TE = new Int8Array(12), TF = new Int8Array(12);
function cornerMul(m) {
  for (let to = 0; to < 8; to++) { const fr = m.cp[to]; TC[to] = SC.cp[fr]; TO[to] = (SC.co[fr] + m.co[to]) % 3; }
  SC.cp.set(TC); SC.co.set(TO);
}
function edgeMul(m) {
  for (let to = 0; to < 12; to++) { const fr = m.ep[to]; TE[to] = SC.ep[fr]; TF[to] = (SC.eo[fr] + m.eo[to]) % 2; }
  SC.ep.set(TE); SC.eo.set(TF);
}

/** A permutation coordinate: {set(index), get(), corners} over SC's cp or ep. */
function permCoord(corners, start, end, fromEnd) {
  const maxOur = end - start;
  const maxB = fact(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const our = new Int8Array(maxOur + 1);
  const perm = () => (corners ? SC.cp : SC.ep);
  return {
    corners,
    set(index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) { rotR(our, 0, j); k--; }
      }
      const p = perm();
      for (let i = 0; i <= maxAll; i++) p[i] = -1;
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = cnk(maxAll - j, x + 1);
          if (a >= c) { p[j] = our[maxOur - x]; a -= c; x--; }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = cnk(j, x + 1);
          if (a >= c) { p[j] = our[x]; a -= c; x--; }
        }
      }
    },
    get() {
      const p = perm();
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0, b = 0, x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= p[j] && p[j] <= end) { a += cnk(maxAll - j, x + 1); our[maxOur - x] = p[j]; x++; }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= p[j] && p[j] <= end) { a += cnk(j, x + 1); our[x] = p[j]; x++; }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) { rotL(our, 0, j); k++; }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const twistCoord = {
  corners: true,
  set(idx) {
    let p = 0;
    for (let i = 6; i >= 0; i--) { const o = idx % 3; idx = (idx / 3) | 0; SC.co[i] = o; p += o; }
    SC.co[7] = (3 - (p % 3)) % 3;
  },
  get() { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + SC.co[i]; return v; },
};
const flipCoord = {
  corners: false,
  set(idx) {
    let p = 0;
    for (let i = 10; i >= 0; i--) { const o = idx % 2; idx = (idx / 2) | 0; SC.eo[i] = o; p += o; }
    SC.eo[11] = (2 - (p % 2)) % 2;
  },
  get() { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + SC.eo[i]; return v; },
};
const URFtoDLF = permCoord(true, 0, 5, false);
const URtoDF = permCoord(false, 0, 5, false);
const URtoUL = permCoord(false, 0, 2, false);
const UBtoDF = permCoord(false, 3, 5, false);
const FRtoBR = permCoord(false, 8, 11, true);

// ---------------------------------------------------------------- move tables
// table[coord * 18 + move]: the coordinate after applying that move (move =
// face*3+power). Built by setting the coordinate on the scratch cube, turning
// each face three times (recording after each quarter turn), and turning once
// more to restore it.

function buildMoveTable(coord, size) {
  const table = new Int32Array(size * 18);
  const mul = coord.corners ? cornerMul : edgeMul;
  for (let i = 0; i < size; i++) {
    coord.set(i);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) { mul(BASIC[f]); table[i * 18 + f * 3 + p] = coord.get(); }
      mul(BASIC[f]);
    }
  }
  return table;
}

const N_TWIST = 2187, N_FLIP = 2048, N_FRtoBR = 11880, N_SLICE1 = 495, N_SLICE2 = 24;
const N_URFtoDLF = 20160, N_URtoDF = 20160, N_PARITY = 2;
let MT = null; // move tables, built once
function initMoveTables() {
  if (MT) return MT;
  MT = {
    twist: buildMoveTable(twistCoord, N_TWIST),
    flip: buildMoveTable(flipCoord, N_FLIP),
    frtobr: buildMoveTable(FRtoBR, N_FRtoBR),
    urftodlf: buildMoveTable(URFtoDLF, N_URFtoDLF),
    urtodf: buildMoveTable(URtoDF, N_URtoDF),
    urtoul: buildMoveTable(URtoUL, 1320),
    ubtodf: buildMoveTable(UBtoDF, 1320),
  };
  // merge[x][y]: the URtoDF index of the cube whose UR/UF/UL edges sit as
  // URtoUL index x says and whose UB/DR/DF edges sit as UBtoDF index y says.
  // Only valid after phase 1, when those six edges all sit in U/D positions.
  MT.merge = new Int32Array(336 * 336);
  const a = { ep: new Int8Array(12) }, b = { ep: new Int8Array(12) };
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      // set URtoUL on a, UBtoDF on b (each coordinate's own scratch `our`,
      // so the two sets do not disturb each other; emulate by swapping SC.ep)
      const save = SC.ep;
      SC.ep = a.ep; URtoUL.set(x);
      SC.ep = b.ep; UBtoDF.set(y);
      SC.ep = save;
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { v = -1; break; }
          b.ep[i] = a.ep[i];
        }
      }
      if (v === -1) { MT.merge[x * 336 + y] = -1; continue; }
      const save2 = SC.ep;
      SC.ep = b.ep;
      MT.merge[x * 336 + y] = URtoDF.get();
      SC.ep = save2;
    }
  }
  return MT;
}

// ---------------------------------------------------------------- pruning tables
// BFS distances (admissible heuristics) over pairs of coordinates. sliceFlip
// and sliceTwist guide phase 1; sliceURtoDFParity and sliceURFtoDLFParity
// guide phase 2 (their "slice" is the FRtoBR index, 0..23 once phase 1 has
// put the E-slice edges in the slice). Built once with a queue, in order.

let PT = null;
function buildPruning(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i];
    for (let k = 0; k < moves.length; k++) {
      const j = next(i, moves[k]);
      if (table[j] === 255) { table[j] = d + 1; queue[tail++] = j; }
    }
  }
  return table;
}
function initPruningTables() {
  if (PT) return PT;
  const { twist, flip, frtobr, urftodlf, urtodf } = MT;
  const ALL = Array.from({ length: 18 }, (_, m) => m);
  const sliceAfter = (slice, m) => ((frtobr[(slice * 24) * 18 + m] / 24) | 0);
  PT = {
    sliceFlip: buildPruning(N_FLIP * N_SLICE1, ALL, (i, m) => {
      const slice = i % N_SLICE1, f = (i / N_SLICE1) | 0;
      return flip[f * 18 + m] * N_SLICE1 + sliceAfter(slice, m);
    }),
    sliceTwist: buildPruning(N_TWIST * N_SLICE1, ALL, (i, m) => {
      const slice = i % N_SLICE1, t = (i / N_SLICE1) | 0;
      return twist[t * 18 + m] * N_SLICE1 + sliceAfter(slice, m);
    }),
    sliceURtoDFParity: buildPruning(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
      const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
      return (urtodf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + (parity ^ (m % 3 === 1 ? 0 : 1));
    }),
    sliceURFtoDLFParity: buildPruning(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
      const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
      return (urftodlf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + (parity ^ (m % 3 === 1 ? 0 : 1));
    }),
  };
  return PT;
}

// ---------------------------------------------------------------- search
/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
/** Moves allowed after a move of face `last` (6 = none): no face twice in a row, opposite faces only in the order U D, R L, F B. */
function nextMoves(last, moves) {
  const out = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
  }
  return out;
}
const ALL18 = Array.from({ length: 18 }, (_, m) => m);
const NEXT1 = Array.from({ length: 7 }, (_, last) => nextMoves(last, ALL18));
const NEXT2 = Array.from({ length: 7 }, (_, last) => nextMoves(last, MOVES2));

// Search budget: fixed node counts per cube, never the clock, so two runs
// write the same bytes. TARGET_LEN stops a cube's search once a solution
// that short is found (further search rarely pays for its nodes). The budget
// was picked by measurement on the practice set: 3M nodes/cube scores
// ~634k, 50M scores 670,078, 100M scores ~675,640 but takes 37 s/run,
// too close to the 60 s wall on a possibly slower grader.
const NODES_PER_CUBE = 50000000;
const TARGET_LEN = 18;
const MAX_LEN = 22;

const cornerParity = (cp) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cp[j] > cp[i]) s++;
  return s % 2;
};

/**
 * The shortest solution of `cube` the search finds within `nodes` search
 * nodes (or the first one, with `first`). {moves, nodes}; moves is null when
 * none fits MAX_LEN moves.
 */
function solveCube(cube, nodes, targetLen, first = false) {
  const { twist, flip, frtobr, urftodlf, urtodf, urtoul, ubtodf, merge } = MT;
  const { sliceFlip, sliceTwist, sliceURtoDFParity, sliceURFtoDLFParity } = PT;
  // Initial coordinates, read off the cube directly.
  let flipI = 0; for (let i = 0; i < 11; i++) flipI = 2 * flipI + cube.eo[i];
  let twistI = 0; for (let i = 0; i < 7; i++) twistI = 3 * twistI + cube.co[i];
  const frtobrI = (() => { const save = SC.ep; SC.ep = cube.ep; const v = FRtoBR.get(); SC.ep = save; return v; })();
  const slice0 = (frtobrI / 24) | 0;
  const parity0 = cornerParity(cube.cp);
  const urftodlf0 = (() => { const save = SC.cp; SC.cp = cube.cp; const v = URFtoDLF.get(); SC.cp = save; return v; })();
  const urtoul0 = (() => { const save = SC.ep; SC.ep = cube.ep; const v = URtoUL.get(); SC.ep = save; return v; })();
  const ubtodf0 = (() => { const save = SC.ep; SC.ep = cube.ep; const v = UBtoDF.get(); SC.ep = save; return v; })();

  const path = new Int8Array(64);
  let best = null;
  let bestLen = MAX_LEN + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (fl, tw, sl) => Math.max(sliceFlip[fl * N_SLICE1 + sl], sliceTwist[tw * N_SLICE1 + sl]);
  const dist2 = (ud, uf, fr, pa) =>
    Math.max(sliceURtoDFParity[(ud * N_SLICE2 + fr) * 2 + pa], sliceURFtoDLFParity[(uf * N_SLICE2 + fr) * 2 + pa]);

  function phase2(depth, togo, ud, uf, fr, pa, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(ud, uf, fr, pa) === 0;
    if (dist2(ud, uf, fr, pa) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, urtodf[ud * 18 + m], urftodlf[uf * 18 + m], frtobr[fr * 18 + m], pa ^ (m % 3 === 1 ? 0 : 1), (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let uf = urftodlf0, fr = frtobrI, pa = parity0, uu = urtoul0, ub = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      uf = urftodlf[uf * 18 + m];
      fr = frtobr[fr * 18 + m];
      pa = pa ^ (m % 3 === 1 ? 0 : 1);
      uu = urtoul[uu * 18 + m];
      ub = ubtodf[ub * 18 + m];
    }
    const ud = merge[uu * 336 + ub];
    if (ud < 0) return;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(ud, uf, fr, pa);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, ud, uf, fr, pa, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first || bestLen <= targetLen) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, fl, tw, sl, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(fl, tw, sl) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(fl, tw, sl) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, flip[fl * 18 + m], twist[tw * 18 + m], (frtobr[(sl * 24) * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flipI, twistI, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// ---------------------------------------------------------------- driver
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
initMoveTables();
initPruningTables();
for (const id of readdirSync(I).sort()) {
  if (id.startsWith('.')) continue; // skip hidden files dropped into /input
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (!cube) throw new Error(`${id}/cube.txt names no cube`);
  let { moves } = solveCube(cube, NODES_PER_CUBE, TARGET_LEN);
  if (!moves) moves = solveCube(cube, Infinity, MAX_LEN, true).moves ?? [];
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}

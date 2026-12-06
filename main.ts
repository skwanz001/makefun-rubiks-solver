// main.ts — pemecah Rubik's Cube untuk rubiks-cube-solver-01-run-20261206.
//
// Gagasan, dengan kata-kata saya sendiri: kerjakan dalam dua fase. Fase satu
// mengarahkan kubus ke keluarga "irisan tengah": semua corner dan edge
// orientasinya benar, dan keempat edge irisan tengah kembali ke irisan tengah.
// Di dalam keluarga itu hanya sepuluh gerakan yang dibutuhkan (putaran
// seperempat U dan D, putaran setengah di semua sisi), dan sisa kubus
// dibereskan oleh fase dua yang pendek. Pencarian: enumerasi fase satu sekali
// saja, kumpulkan tiap daun yang masuk keluarga fase dua, urutkan menurut
// batas bawah totalnya, lalu jalankan fase dua dari daun yang paling
// menjanjikan. Kedua fase dipandu tabel jarak eksak yang dibangun saat
// start-up (breadth-first dari keadaan solved). Pencarian dibatasi jumlah
// node yang tetap, bukan oleh jam, sehingga dua eksekusi mencetak byte yang
// sama. Program tidak membaca jam atau jaringan; ia hanya membaca direktori
// input/output yang ditentukan kit (atau default /input dan /output).
//
// Satu file, JavaScript polos (tanpa sintaks TypeScript), Node 22.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ------------------------------------------------------------------ kubus
// Urutan sisi: U, R, F, D, L, B. Corner: URF, UFL, ULB, UBR, DFR, DLF, DBL,
// DRB (0..7). Edge: UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR (0..11).
// Sebuah keadaan kubus: cp/co untuk corner, ep/eo untuk edge. co[i] = 0..2,
// eo[i] = 0..1. Keadaan solved: semua permutasi identitas, semua orientasi 0.

const FACES = 'URFDLB';

// Enam putaran seperempat. TURN[f] menjelaskan ke mana tiap cubie pergi:
// cubie yang kini duduk di posisi p berasal dari posisi TURN[f].cp[p] (corner)
// atau TURN[f].ep[p] (edge), dan ia membawa putaran orientasi TURN[f].co[p]
// atau TURN[f].eo[p]. Arahnya searah jarum jam bila sisinya dilihat dari luar.
const TURN = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Nomor gerakan: sisi * 3 + pangkat (0 seperempat, 1 setengah, 2 seperempat lawan arah).
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// Menerapkan satu putaran seperempat sisi f ke keadaan s (in-place, menulis ke t).
function quarterInto(s, f, t) {
  const tr = TURN[f];
  for (let p = 0; p < 8; p++) {
    t.cp[p] = s.cp[tr.cp[p]];
    t.co[p] = (s.co[tr.cp[p]] + tr.co[p]) % 3;
  }
  for (let p = 0; p < 12; p++) {
    t.ep[p] = s.ep[tr.ep[p]];
    t.eo[p] = (s.eo[tr.ep[p]] + tr.eo[p]) % 2;
  }
}

// Menerapkan gerakan m (0..17) ke keadaan s, menulis hasilnya ke t.
function applyMoveInto(s, m, t) {
  const f = (m / 3) | 0;
  const times = (m % 3) + 1;
  // Putaran pertama masuk ke t, putaran berikutnya bolak-balik lewat s2.
  quarterInto(s, f, t);
  if (times > 1) {
    const s2 = { cp: new Array(8), co: new Array(8), ep: new Array(12), eo: new Array(12) };
    quarterInto(t, f, s2);
    if (times > 2) quarterInto(s2, f, t);
    else { for (let i = 0; i < 8; i++) { t.cp[i] = s2.cp[i]; t.co[i] = s2.co[i]; } for (let i = 0; i < 12; i++) { t.ep[i] = s2.ep[i]; t.eo[i] = s2.eo[i]; } }
  }
}

function solvedState() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
           ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

function isSolved(s) {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}

// ------------------------------------------------------------------ facelet
// Posisi facelet tiap corner dan edge dalam string 54 huruf (urutan Kociemba
// U, R, F, D, L, B; tiap sisi dibaca baris demi baris). Angka dihitung dari
// offset sisi (9 huruf per sisi) ditambah nomor facelet 1..9.
const CORNER_SPOT = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_SPOT = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_NAME = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_NAME = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Mengubah string facelet 54 huruf menjadi keadaan kubus, atau null bila
// string itu bukan kubus yang mungkin. Corner dikenali dari tiga hurufnya
// (diputar sehingga huruf U/D di depan); orientasinya posisi huruf U/D itu.
function parseFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const st = solvedState();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    const spot = CORNER_SPOT[i];
    let ori = 0;
    while (ori < 3 && s[spot[ori]] !== 'U' && s[spot[ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const word = s[spot[ori]] + s[spot[(ori + 1) % 3]] + s[spot[(ori + 2) % 3]];
    const j = CORNER_NAME.indexOf(word);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    st.cp[i] = j;
    st.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_SPOT[i][0]];
    const b = s[EDGE_SPOT[i][1]];
    let j = EDGE_NAME.indexOf(a + b);
    let o = 0;
    if (j < 0) {
      j = EDGE_NAME.indexOf(b + a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    st.ep[i] = j;
    st.eo[i] = o;
  }
  return st;
}

// Kebalikan parseFacelets: keadaan kubus menjadi string facelet (untuk tes).
function toFacelets(s) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_SPOT[i][(n + s.co[i]) % 3]] = CORNER_NAME[s.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_SPOT[i][(n + s.eo[i]) % 2]] = EDGE_NAME[s.ep[i]][n];
  }
  return out.join('');
}

// ------------------------------------------------------------------ koordinat
// Tiap koordinat merangkum satu aspek kubus menjadi satu bilangan, sehingga
// jaraknya ke solved bisa ditabelkan. Twist (orientasi corner, 3^7 = 2187),
// flip (orientasi edge, 2^11 = 2048), slice (kombinasi 4 slot irisan tengah
// di antara 12 slot edge, C(12,4) = 495), cornerPerm (permutasi 8 corner,
// 8! = 40320), edgePerm (permutasi 8 edge U/D, 8! = 40320), slicePerm
// (permutasi 4 edge tengah, 4! = 24).

const CNK = (n, k) => {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
};
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function twistOf(co) {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + co[i];
  return v;
}
function setTwist(co, v) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = v % 3; v = (v / 3) | 0; sum += co[i]; }
  co[7] = (3 - (sum % 3)) % 3;
}
function flipOf(eo) {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + eo[i];
  return v;
}
function setFlip(eo, v) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = v % 2; v = (v / 2) | 0; sum += eo[i]; }
  eo[11] = (2 - (sum % 2)) % 2;
}
// Kombinasi: slot-slot yang ditempati edge tengah (8..11), diurutkan menaik
// s0<s1<s2<s3, diranking lewat cerminnya r_i = 11 - s_{3-i} sehingga kubus
// solved (slot 8,9,10,11 -> cermin 0,1,2,3) bernilai 0:
// rank = C(r0,1)+C(r1,2)+C(r2,3)+C(r3,4).
function sliceOf(ep) {
  const slots = [];
  for (let p = 0; p < 12; p++) if (ep[p] >= 8) slots.push(p);
  const r0 = 11 - slots[3], r1 = 11 - slots[2], r2 = 11 - slots[1], r3 = 11 - slots[0];
  return CNK(r0, 1) + CNK(r1, 2) + CNK(r2, 3) + CNK(r3, 4);
}
function setSlice(ep, v) {
  const r = [];
  for (let k = 4; k >= 1; k--) {
    let s = k - 1;
    while (CNK(s + 1, k) <= v) s++;
    r.unshift(s);
    v -= CNK(s, k);
  }
  const slots = [11 - r[3], 11 - r[2], 11 - r[1], 11 - r[0]];
  const inSlice = new Set(slots);
  let mid = 8;
  let ud = 0;
  for (let p = 0; p < 12; p++) ep[p] = inSlice.has(p) ? mid++ : ud++;
}
// Kode Lehmer: permutasi menjadi bilangan 0..n!-1.
function permCode(arr, n) {
  let v = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (arr[j] < arr[i]) c++;
    v += c * FACT[n - 1 - i];
  }
  return v;
}
function permDecode(v, n, out) {
  const rest = [];
  for (let i = 0; i < n; i++) rest.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (v / f) | 0;
    out[i] = rest[q];
    rest.splice(q, 1);
    v %= f;
  }
}
function cornerPermOf(cp) { return permCode(cp, 8); }
function setCornerPerm(cp, v) { permDecode(v, 8, cp); }
// Hanya bermakna di dalam keluarga fase dua (edge U/D di slot U/D).
function edgePermOf(ep) { return permCode(ep.slice(0, 8), 8); }
function setEdgePerm(ep, v) {
  permDecode(v, 8, ep);
  for (let p = 8; p < 12; p++) ep[p] = p;
}
function slicePermOf(ep) {
  const a = [ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8];
  return permCode(a, 4);
}
function setSlicePerm(ep, v) {
  for (let p = 0; p < 8; p++) ep[p] = p;
  const a = [0, 0, 0, 0];
  permDecode(v, 4, a);
  for (let p = 0; p < 4; p++) ep[8 + p] = a[p] + 8;
}

// ------------------------------------------------------------------ tabel
// Tabel gerakan: koordinat setelah tiap gerakan. Tabel pruning: jarak eksak
// (dalam gerakan) dari tiap nilai koordinat gabungan ke solved, dihitung
// breadth-first dari solved. Semua tabel dibangun sekali saat start-up.

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_CPERM = 40320;
const N_EPERM = 40320;
const N_SPERM = 24;

// Gerakan fase dua: U, U2, U', R2, F2, D, D2, D', L2, B2.
const P2MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const P2FACE = P2MOVES.map((m) => (m / 3) | 0);

// Gerakan yang boleh mengikuti gerakan terakhir bersisi `last` (6 = awal):
// sisi yang sama tidak boleh, dan sisi berlawanan hanya boleh dalam urutan
// U->D, R->L, F->B (U D sama dengan D U, jadi satu urutan saja dicari).
function allowedAfter(last, moves) {
  const out = [];
  for (const m of moves) {
    const f = (m / 3) | 0;
    if (f === last) continue;
    if (last < 6 && last >= 3 && f === last - 3) continue;
    out.push(m);
  }
  return out;
}
const ALL18 = Array.from({ length: 18 }, (_, m) => m);
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last <= 6; last++) {
  NEXT1.push(allowedAfter(last, ALL18));
  // Fase dua menyimpan indeks ke P2MOVES (0..9), bukan nomor gerakan.
  NEXT2.push(allowedAfter(last, P2MOVES).map((m) => P2MOVES.indexOf(m)));
}

let twistMove, flipMove, sliceMove, cpermMove, epermMove, spermMove;
let pruneFlipSlice, pruneTwistSlice, pruneCornerSlice, pruneEdgeSlice;

// Membangun tabel gerakan satu koordinat: untuk tiap nilai, buat kubus yang
// koordinat itu bernilai tersebut (sisanya identitas), putar, baca lagi.
function buildMoveTable(size, setFn, getFn, moves) {
  const table = new Int32Array(size * moves.length);
  const a = solvedState();
  const b = solvedState();
  for (let v = 0; v < size; v++) {
    for (let j = 0; j < moves.length; j++) {
      setFn(a, v);
      const m = moves[j];
      const f = (m / 3) | 0;
      const times = (m % 3) + 1;
      let cur = a;
      let nxt = b;
      for (let k = 0; k < times; k++) {
        quarterInto(cur, f, nxt);
        const tmp = cur; cur = nxt; nxt = tmp;
      }
      table[v * moves.length + j] = getFn(cur);
    }
  }
  return table;
}

// Breadth-first dari solved atas satu ruang gabungan; next(idx, j) memberi
// indeks tetangga lewat gerakan ke-j. 255 = belum tercapai (tak boleh ada).
function buildPruneTable(size, next) {
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  dist[0] = 0;
  queue[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    for (let j = 0; j < next.moves; j++) {
      const nxt = next.fn(cur, j);
      if (dist[nxt] === 255) {
        dist[nxt] = d + 1;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

function buildTables() {
  twistMove = buildMoveTable(N_TWIST, (s, v) => setTwist(s.co, v), (s) => twistOf(s.co), ALL18);
  flipMove = buildMoveTable(N_FLIP, (s, v) => setFlip(s.eo, v), (s) => flipOf(s.eo), ALL18);
  sliceMove = buildMoveTable(N_SLICE, (s, v) => setSlice(s.ep, v), (s) => sliceOf(s.ep), ALL18);
  cpermMove = buildMoveTable(N_CPERM, (s, v) => setCornerPerm(s.cp, v), (s) => cornerPermOf(s.cp), P2MOVES);
  epermMove = buildMoveTable(N_EPERM, (s, v) => setEdgePerm(s.ep, v), (s) => edgePermOf(s.ep), P2MOVES);
  spermMove = buildMoveTable(N_SPERM, (s, v) => setSlicePerm(s.ep, v), (s) => slicePermOf(s.ep), P2MOVES);

  pruneFlipSlice = buildPruneTable(N_SLICE * N_FLIP, {
    moves: 18,
    fn: (idx, j) => {
      const sl = (idx / N_FLIP) | 0;
      const fl = idx % N_FLIP;
      return sliceMove[sl * 18 + j] * N_FLIP + flipMove[fl * 18 + j];
    },
  });
  pruneTwistSlice = buildPruneTable(N_SLICE * N_TWIST, {
    moves: 18,
    fn: (idx, j) => {
      const sl = (idx / N_TWIST) | 0;
      const tw = idx % N_TWIST;
      return sliceMove[sl * 18 + j] * N_TWIST + twistMove[tw * 18 + j];
    },
  });
  pruneCornerSlice = buildPruneTable(N_SPERM * N_CPERM, {
    moves: P2MOVES.length,
    fn: (idx, j) => {
      const sp = (idx / N_CPERM) | 0;
      const cp = idx % N_CPERM;
      return spermMove[sp * 10 + j] * N_CPERM + cpermMove[cp * 10 + j];
    },
  });
  pruneEdgeSlice = buildPruneTable(N_SPERM * N_EPERM, {
    moves: P2MOVES.length,
    fn: (idx, j) => {
      const sp = (idx / N_EPERM) | 0;
      const ep = idx % N_EPERM;
      return spermMove[sp * 10 + j] * N_EPERM + epermMove[ep * 10 + j];
    },
  });
}

// ------------------------------------------------------------------ pencarian
// Anggaran node per kubus: tetap, dihitung bukan diukur jam, supaya dua
// eksekusi menghasilkan byte yang sama.
//
// Strategi, dalam dua langkah. Langkah satu: enumerasi fase satu sekali saja
// (kedalaman d1 naik dari batas bawah sampai 11), dan kumpulkan tiap daun
// yang masuk keluarga fase dua beserta batas bawah fase duanya (d2min dari
// tabel jarak). Langkah dua: urutkan daun-daun itu menurut batas bawah total
// (d1 + d2min), lalu jalankan fase dua dari daun yang paling menjanjikan,
// dengan kedalaman menaik, sampai totalnya tidak lagi bisa mengalahkan solusi
// terbaik yang sudah ketemu. Daun yang menjanjikan hanya segelintir, dan
// fase dua di kedalaman kecil itu murah; enumerasi fase satu yang mahal hanya
// dibayar sekali, bukan sekali per panjang total. Kalau anggaran habis di
// tengah jalan, solusi terbaik yang sudah ketemu tetap dipakai.
const NODE_BUDGET_PER_CUBE = 6000000;
const MAX_ACCEPT_LEN = 22;
const MAX_D1 = 11;
// Bagian anggaran untuk enumerasi fase satu; sisanya untuk fase dua.
const ENUM_FRACTION = 0.6;

function solveCube(start, nodeBudget) {
  const tw0 = twistOf(start.co);
  const fl0 = flipOf(start.eo);
  const sl0 = sliceOf(start.ep);

  let best = null;
  let bestLen = MAX_ACCEPT_LEN + 1;
  let nodes = 0;
  let cap = nodeBudget;
  let stop = false;
  const path = new Int8Array(32);

  // Keadaan corner/edge per kedalaman fase satu, supaya koordinat fase dua
  // di ujung daun bisa dihitung tanpa mengulang dari awal.
  const cpAt = [];
  const epAt = [];
  for (let d = 0; d <= 24; d++) {
    cpAt.push(new Int8Array(8));
    epAt.push(new Int8Array(12));
  }
  for (let i = 0; i < 8; i++) cpAt[0][i] = start.cp[i];
  for (let i = 0; i < 12; i++) epAt[0][i] = start.ep[i];

  const h1 = (tw, fl, sl) => Math.max(pruneFlipSlice[sl * N_FLIP + fl], pruneTwistSlice[sl * N_TWIST + tw]);
  const h2 = (cp, ep, sp) => Math.max(pruneCornerSlice[sp * N_CPERM + cp], pruneEdgeSlice[sp * N_EPERM + ep]);

  // Fase dua sampai kedalaman TEPAT togo (dengan pemangkasan tabel jarak).
  function phase2(depth, togo, cp, ep, sp, last) {
    if (++nodes > cap) { stop = true; return false; }
    if (togo === 0) return h2(cp, ep, sp) === 0;
    if (h2(cp, ep, sp) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const j = next[k];
      path[depth] = P2MOVES[j];
      if (phase2(depth + 1, togo - 1, cpermMove[cp * 10 + j], epermMove[ep * 10 + j], spermMove[sp * 10 + j], P2FACE[j])) return true;
      if (stop) return false;
    }
    return false;
  }

  // Langkah satu: kumpulkan daun-daun keluarga fase dua.
  const leaves = [];
  function collectLeaves(depth, togo, tw, fl, sl, last) {
    if (++nodes > cap) { stop = true; return; }
    if (togo === 0) {
      if (h1(tw, fl, sl) !== 0) return;
      if (depth > 0) {
        const lm = path[depth - 1];
        const lf = (lm / 3) | 0;
        if (lf === 0 || lf === 3 || lm % 3 === 1) return;
      }
      const cp = cornerPermOf(Array.from(cpAt[depth]));
      const ep = edgePermOf(Array.from(epAt[depth]));
      const sp = slicePermOf(Array.from(epAt[depth]));
      leaves.push({ d1: depth, d2min: h2(cp, ep, sp), cp, ep, sp, moves: Array.from(path.subarray(0, depth)) });
      return;
    }
    if (h1(tw, fl, sl) > togo) return;
    const next = NEXT1[last];
    const cpPrev = cpAt[depth];
    const epPrev = epAt[depth];
    const cpNxt = cpAt[depth + 1];
    const epNxt = epAt[depth + 1];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const f = (m / 3) | 0;
      const times = (m % 3) + 1;
      for (let p = 0; p < 8; p++) cpNxt[p] = cpPrev[TURN[f].cp[p]];
      for (let p = 0; p < 12; p++) epNxt[p] = epPrev[TURN[f].ep[p]];
      if (times > 1) {
        const cpTmp = cpAt[depth + 2];
        const epTmp = epAt[depth + 2];
        for (let t = 1; t < times; t++) {
          for (let p = 0; p < 8; p++) cpTmp[p] = cpNxt[TURN[f].cp[p]];
          for (let p = 0; p < 12; p++) epTmp[p] = epNxt[TURN[f].ep[p]];
          for (let p = 0; p < 8; p++) cpNxt[p] = cpTmp[p];
          for (let p = 0; p < 12; p++) epNxt[p] = epTmp[p];
        }
      }
      path[depth] = m;
      collectLeaves(depth + 1, togo - 1, twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], f);
      if (stop) return;
    }
  }

  const LB = h1(tw0, fl0, sl0);
  cap = Math.floor(nodeBudget * ENUM_FRACTION);
  for (let d1 = LB; d1 <= MAX_D1 && !stop; d1++) {
    collectLeaves(0, d1, tw0, fl0, sl0, 6);
  }
  // Langkah dua: fase dua dari daun yang paling menjanjikan.
  stop = false;
  cap = nodeBudget;
  leaves.sort((a, b) => (a.d1 + a.d2min) - (b.d1 + b.d2min));
  for (const leaf of leaves) {
    if (leaf.d1 + leaf.d2min >= bestLen) break;
    if (stop) break;
    for (let i = 0; i < leaf.d1; i++) path[i] = leaf.moves[i];
    const last = leaf.d1 === 0 ? 6 : (leaf.moves[leaf.d1 - 1] / 3) | 0;
    for (let d2 = leaf.d2min; leaf.d1 + d2 < bestLen; d2++) {
      if (phase2(leaf.d1, d2, leaf.cp, leaf.ep, leaf.sp, last)) {
        best = Array.from(path.subarray(0, leaf.d1 + d2));
        bestLen = leaf.d1 + d2;
        break;
      }
      if (stop) break;
    }
  }
  // Cadangan: bila belum ada solusi sama sekali (daun tidak ketemu atau
  // anggaran habis), cari solusi pertama apa saja dengan branch-and-bound
  // memakai sisa anggaran.
  if (best === null) {
    stop = false;
    cap = nodeBudget;
    const tryBounded = (d1) => {
      const cp = cornerPermOf(Array.from(cpAt[d1]));
      const ep = edgePermOf(Array.from(epAt[d1]));
      const sp = slicePermOf(Array.from(epAt[d1]));
      const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
      const d2min = h2(cp, ep, sp);
      for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
        if (phase2(d1, d2, cp, ep, sp, last)) {
          best = Array.from(path.subarray(0, d1 + d2));
          bestLen = d1 + d2;
          return true;
        }
        if (stop) return false;
      }
      return false;
    };
    const bounded = (depth, togo, tw, fl, sl, last) => {
      if (++nodes > cap) { stop = true; return; }
      if (togo === 0) {
        if (h1(tw, fl, sl) !== 0) return;
        if (depth > 0) {
          const lm = path[depth - 1];
          const lf = (lm / 3) | 0;
          if (lf === 0 || lf === 3 || lm % 3 === 1) return;
        }
        tryBounded(depth);
        return;
      }
      if (h1(tw, fl, sl) > togo) return;
      const next = NEXT1[last];
      const cpPrev = cpAt[depth];
      const epPrev = epAt[depth];
      const cpNxt = cpAt[depth + 1];
      const epNxt = epAt[depth + 1];
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        const f = (m / 3) | 0;
        const times = (m % 3) + 1;
        for (let p = 0; p < 8; p++) cpNxt[p] = cpPrev[TURN[f].cp[p]];
        for (let p = 0; p < 12; p++) epNxt[p] = epPrev[TURN[f].ep[p]];
        if (times > 1) {
          const cpTmp = cpAt[depth + 2];
          const epTmp = epAt[depth + 2];
          for (let t = 1; t < times; t++) {
            for (let p = 0; p < 8; p++) cpTmp[p] = cpNxt[TURN[f].cp[p]];
            for (let p = 0; p < 12; p++) epTmp[p] = epNxt[TURN[f].ep[p]];
            for (let p = 0; p < 8; p++) cpNxt[p] = cpTmp[p];
            for (let p = 0; p < 12; p++) epNxt[p] = epTmp[p];
          }
        }
        path[depth] = m;
        bounded(depth + 1, togo - 1, twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], f);
        if (stop || best !== null) return;
      }
    };
    for (let d1 = 0; d1 < bestLen && !stop && best === null; d1++) {
      bounded(0, d1, tw0, fl0, sl0, 6);
    }
  }
  return { moves: best, nodes };
}

// ------------------------------------------------------------------ driver
const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

buildTables();
for (const id of readdirSync(IN_DIR).sort()) {
  const cube = parseFacelets(readFileSync(join(IN_DIR, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const { moves } = solveCube(cube, NODE_BUDGET_PER_CUBE);
  let text = '\n';
  if (moves !== null) {
    // Periksa sendiri sebelum menulis: putar solusinya, harus solved.
    const st = { cp: cube.cp.slice(), co: cube.co.slice(), ep: cube.ep.slice(), eo: cube.eo.slice() };
    const buf = solvedState();
    for (const m of moves) {
      applyMoveInto(st, m, buf);
      st.cp = buf.cp.slice(); st.co = buf.co.slice(); st.ep = buf.ep.slice(); st.eo = buf.eo.slice();
    }
    if (isSolved(st)) text = moves.map(moveName).join(' ') + '\n';
  }
  mkdirSync(join(OUT_DIR, id), { recursive: true });
  writeFileSync(join(OUT_DIR, id, 'solution.txt'), text);
}

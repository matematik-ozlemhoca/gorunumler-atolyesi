'use strict';

/* ------------------------------------------------------------------
   Görünümler Atölyesi
   Koordinatlar: i -> x (sağa), j -> y (arkaya doğru), k -> z (yukarı).
   Önden bakan kişi -y tarafında durur, +y yönüne bakar.
------------------------------------------------------------------- */

const N = 6;          // ızgara genişliği/derinliği
const H = 6;          // en fazla yükseklik
const COLORS = ['#ef6f5e', '#2bb3a3', '#f2b33d', '#8b7fd6', '#4a90d9'];
const INK = '#1f2a44';
const SOLID_COLOR = '#4a90d9';
const SOLID_R = 2.2;
const VIEWS = ['plan', 'front', 'right', 'left'];

const CAMS = {
  free:  { a: -0.62, t: 0.62 },
  front: { a: 0, t: 0 },
  top:   { a: 0, t: Math.PI / 2 },
  right: { a: -Math.PI / 2, t: 0 },
  left:  { a: Math.PI / 2, t: 0 },
};

const key = (i, j, k) => i + ',' + j + ',' + k;
const parse = (s) => s.split(',').map(Number);

const state = {
  mode: 'build',
  tool: 'add',
  color: COLORS[0],
  maps: { build: new Map(), practice: new Map() },
  history: { build: [], practice: [] },
  cuboid: { w: 3, d: 2, h: 2 },
  solid: { type: 'prism', n: 6, h: 3, rot: 0, alpha: 0.6 },
  cam: { ...CAMS.free },
  hidden: { plan: false, front: false, right: false, left: false },
  targets: { practice: null, draw: null },
  drawn: { plan: new Set(), front: new Set(), right: new Set(), left: new Set() },
  reveal: false,
  score: { practice: 0, draw: 0 },
  hover: null,
  lastSig: '',
};

const editable = () => state.mode === 'build' || state.mode === 'practice';

/* ---------------- hazır yapılar ---------------- */

function range(a, b) { const r = []; for (let x = a; x <= b; x++) r.push(x); return r; }
function box(i0, i1, j0, j1, k0, k1) {
  const out = [];
  for (const i of range(i0, i1)) for (const j of range(j0, j1)) for (const k of range(k0, k1)) out.push([i, j, k]);
  return out;
}

const PRESETS = [
  { name: 'L şekli', cubes: [[1, 2, 0], [2, 2, 0], [3, 2, 0], [1, 3, 0], [1, 4, 0], [1, 2, 1]] },
  { name: 'T şekli', cubes: [[1, 3, 0], [2, 3, 0], [3, 3, 0], [2, 2, 0], [2, 1, 0], [2, 3, 1]] },
  { name: 'Artı', cubes: [[2, 2, 0], [1, 2, 0], [3, 2, 0], [2, 1, 0], [2, 3, 0], [2, 2, 1]] },
  { name: 'Merdiven', cubes: [...box(1, 1, 2, 3, 0, 3), ...box(2, 2, 2, 3, 0, 2), ...box(3, 3, 2, 3, 0, 1), ...box(4, 4, 2, 3, 0, 0)] },
  { name: 'Köşe', cubes: [[1, 1, 0], [2, 1, 0], [3, 1, 0], [1, 2, 0], [1, 3, 0], [1, 1, 1], [1, 1, 2]] },
  { name: 'Köprü', cubes: [...box(1, 1, 2, 2, 0, 1), ...box(4, 4, 2, 2, 0, 1), ...box(1, 4, 2, 2, 2, 2)] },
  { name: 'Tünel', cubes: [...box(1, 1, 1, 3, 0, 0), ...box(3, 3, 1, 3, 0, 0), ...box(1, 3, 1, 3, 1, 1)] },
  { name: 'Kule', cubes: [...box(2, 3, 2, 3, 0, 0), ...box(2, 3, 2, 2, 1, 1), [2, 2, 2], [2, 2, 3]] },
  { name: 'Basamaklı piramit', cubes: [...box(1, 3, 1, 3, 0, 0), ...box(2, 3, 2, 3, 1, 1), [3, 3, 2]] },
  { name: 'Kale', cubes: [
    ...box(1, 4, 1, 4, 0, 0).filter(([i, j]) => i === 1 || i === 4 || j === 1 || j === 4),
    [1, 1, 1], [4, 1, 1], [1, 4, 1], [4, 4, 1],
  ] },
];

function loadPreset(p) {
  pushHistory();
  const m = state.maps.build;
  m.clear();
  for (const [i, j, k] of p.cubes) m.set(key(i, j, k), COLORS[k % COLORS.length]);
  clearMarks();
  renderAll();
}

// Başlangıç yapısı
[[2, 2, 0], [3, 2, 0], [2, 3, 0], [1, 3, 0], [2, 3, 1], [3, 2, 1]].forEach(([i, j, k], n) =>
  state.maps.build.set(key(i, j, k), COLORS[n % 2 === 0 ? 0 : 1]));

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------------- yardımcılar ---------------- */

function fitCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, r.width), h = Math.max(1, r.height);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f >= 1) {
    const m = f - 1;
    r += (255 - r) * m; g += (255 - g) * m; b += (255 - b) * m;
  } else {
    r *= f; g *= f; b *= f;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function pointInPoly(x, y, pts) {
  let inside = false;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const [xi, yi] = pts[a], [xj, yj] = pts[b];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function currentCubes() {
  if (state.mode === 'cuboid') {
    const { w, d, h } = state.cuboid;
    const m = new Map();
    const i0 = Math.floor((N - w) / 2), j0 = Math.floor((N - d) / 2);
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) for (let k = 0; k < h; k++)
      m.set(key(i0 + i, j0 + j, k), '#f2b33d');
    return m;
  }
  if (state.mode === 'draw') return state.targets.draw || new Map();
  if (state.mode === 'solid') return new Map();
  return state.maps[state.mode];
}

/* ---------------- prizma / piramit geometrisi ---------------- */

const NAMES = { 3: 'Üçgen', 4: 'Kare', 5: 'Beşgen', 6: 'Altıgen', 7: 'Yedigen', 8: 'Sekizgen', 9: 'Dokuzgen', 10: 'Ongen', 11: 'Onbirgen', 12: 'Onikigen' };

function solidGeometry() {
  const { type, n, h, rot } = state.solid;
  const base = [];
  for (let i = 0; i < n; i++) {
    const th = (rot * Math.PI) / 180 - Math.PI / 2 + Math.PI / n + (2 * Math.PI * i) / n;
    base.push([SOLID_R * Math.cos(th), SOLID_R * Math.sin(th), 0]);
  }
  const verts = [...base];
  const faces = [];
  faces.push([...range(0, n - 1)].reverse());
  if (type === 'prism') {
    base.forEach(([x, y]) => verts.push([x, y, h]));
    faces.push(range(n, 2 * n - 1));
    for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]);
  } else {
    verts.push([0, 0, h]);
    for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n]);
  }
  const centroid = [0, 0, type === 'prism' ? h / 2 : h / 4];
  const F = faces.map((idx) => {
    // Newell normali
    let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
    for (let a = 0; a < idx.length; a++) {
      const p = verts[idx[a]], q = verts[idx[(a + 1) % idx.length]];
      nx += (p[1] - q[1]) * (p[2] + q[2]);
      ny += (p[2] - q[2]) * (p[0] + q[0]);
      nz += (p[0] - q[0]) * (p[1] + q[1]);
      cx += p[0]; cy += p[1]; cz += p[2];
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    let nrm = [nx / len, ny / len, nz / len];
    const c = [cx / idx.length - centroid[0], cy / idx.length - centroid[1], cz / idx.length - centroid[2]];
    if (dot3(nrm, c) < 0) { nrm = nrm.map((v) => -v); idx = [...idx].reverse(); }
    return { idx, n: nrm };
  });
  const edgeMap = new Map();
  F.forEach((f, fi) => f.idx.forEach((a, t) => {
    const b = f.idx[(t + 1) % f.idx.length];
    const k = Math.min(a, b) + '-' + Math.max(a, b);
    if (!edgeMap.has(k)) edgeMap.set(k, { a, b, faces: [] });
    edgeMap.get(k).faces.push(fi);
  }));
  return { verts, faces: F, edges: [...edgeMap.values()] };
}

/* ---------------- 3B sahne ---------------- */

const scene = $('#scene');
const proj = { cx: 0, cy: 0, s: 1 };
let polys = [];

function project(x, y, z) {
  const { a, t } = state.cam;
  const X = x - N / 2, Y = y - N / 2, Z = z - 1.2;
  const ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(t), st = Math.sin(t);
  const xr = X * ca - Y * sa, yr = X * sa + Y * ca;
  return [proj.cx + xr * proj.s, proj.cy - (Z * ct + yr * st) * proj.s, yr * ct - Z * st];
}

function faceVisible(n) {
  const { a, t } = state.cam;
  const nyr = n[0] * Math.sin(a) + n[1] * Math.cos(a);
  return nyr * Math.cos(t) - n[2] * Math.sin(t) < -1e-6;
}

const FACES = [
  { n: [0, 0, 1],  c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], f: 1.18 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], f: 0.55 },
  { n: [1, 0, 0],  c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], f: 0.72 },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], f: 0.72 },
  { n: [0, 1, 0],  c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], f: 0.9 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], f: 0.9 },
];

function fillPoly(ctx, pts, fill, stroke, lw = 1.2) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p][0], pts[p][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function drawFloorMarker(ctx, x0, y0, dx, dy, label) {
  const L = 1.0, W = 0.32;
  const px = -dy, py = dx;
  const tip = [x0 + dx * L, y0 + dy * L];
  const pts = [
    [x0 + px * W * 0.45, y0 + py * W * 0.45],
    [x0 + dx * L * 0.55 + px * W * 0.45, y0 + dy * L * 0.55 + py * W * 0.45],
    [x0 + dx * L * 0.55 + px * W, y0 + dy * L * 0.55 + py * W],
    tip,
    [x0 + dx * L * 0.55 - px * W, y0 + dy * L * 0.55 - py * W],
    [x0 + dx * L * 0.55 - px * W * 0.45, y0 + dy * L * 0.55 - py * W * 0.45],
    [x0 - px * W * 0.45, y0 - py * W * 0.45],
  ].map(([x, y]) => project(x, y, 0));
  fillPoly(ctx, pts, 'rgba(31,42,68,0.85)', null);
  const lp = project(x0 + dx * (L + 0.45), y0 + dy * (L + 0.45), 0);
  ctx.fillStyle = INK;
  ctx.font = '800 14px Nunito, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lp[0], lp[1]);
}

// sahnenin arka planında silik imza
function drawWatermark(ctx, w, h) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.42);
  ctx.fillStyle = 'rgba(31,42,68,0.07)';
  ctx.font = `800 ${Math.max(18, Math.min(w, h) / 13)}px Nunito, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const step = Math.max(70, Math.min(w, h) / 4);
  for (let y = -2; y <= 2; y++) ctx.fillText('matematik_ozlemhoca', (y % 2) * step * 0.6, y * step);
  ctx.restore();
}

function render3D() {
  const { ctx, w, h } = fitCanvas(scene);
  drawWatermark(ctx, w, h);
  proj.s = Math.min(w, h) / 11.2;
  proj.cx = w / 2;
  proj.cy = h / 2 + proj.s * 0.3;
  polys = [];

  const { t } = state.cam;

  // zemin ızgarası
  if (t > 0.02) {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const pts = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => project(x, y, 0));
      const hov = state.hover && state.hover.type === 'floor' && state.hover.i === i && state.hover.j === j;
      fillPoly(ctx, pts, (i + j) % 2 ? '#f3ede2' : '#f8f4ec', '#d8cfbf', 1);
      polys.push({ type: 'floor', i, j, pts });
      if (hov && state.tool === 'add' && editable()) fillPoly(ctx, pts, 'rgba(43,179,163,0.25)', null);
    }
    drawFloorMarker(ctx, N / 2, -0.25, 0, -1, 'ÖN');
    drawFloorMarker(ctx, N + 0.25, N / 2, 1, 0, 'SAĞ');
    drawFloorMarker(ctx, -0.25, N / 2, -1, 0, 'SOL');
  } else {
    const a = project(-0.5, N / 2, 0), b = project(N + 0.5, N / 2, 0);
    const c = project(N / 2, -0.5, 0), d = project(N / 2, N + 0.5, 0);
    ctx.strokeStyle = '#cfc4af'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
  }

  if (state.mode === 'solid') { renderSolid3D(ctx); return; }

  const cubes = currentCubes();

  // küpler: uzaktan yakına
  const list = [...cubes.entries()].map(([s, color]) => {
    const [i, j, k] = parse(s);
    return { i, j, k, color, d: project(i + 0.5, j + 0.5, k + 0.5)[2] };
  });
  list.sort((p, q) => q.d - p.d);

  const removeHover = state.tool === 'remove' && state.hover && state.hover.type === 'face' && editable()
    ? key(...state.hover.cell) : null;

  for (const c of list) {
    const isDel = removeHover === key(c.i, c.j, c.k);
    for (const F of FACES) {
      const nb = key(c.i + F.n[0], c.j + F.n[1], c.k + F.n[2]);
      if (cubes.has(nb) || !faceVisible(F.n)) continue;
      const pts = F.c.map(([x, y, z]) => project(c.i + x, c.j + y, c.k + z));
      const base = isDel ? '#d64545' : c.color;
      fillPoly(ctx, pts, shade(base, F.f), shade(base, 0.45), 1.3);
      polys.push({ type: 'face', cell: [c.i, c.j, c.k], n: F.n, pts });
    }
  }

  // ekleme önizlemesi (hayalet küp)
  const g = ghostCell();
  if (g) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    for (const F of FACES) {
      if (!faceVisible(F.n)) continue;
      const pts = F.c.map(([x, y, z]) => project(g[0] + x, g[1] + y, g[2] + z));
      fillPoly(ctx, pts, hexA(state.color, 0.28), shade(state.color, 0.6), 1.4);
    }
    ctx.restore();
  }
}

function renderSolid3D(ctx) {
  const g = solidGeometry();
  const { alpha } = state.solid;
  const P = g.verts.map(([x, y, z]) => project(x + N / 2, y + N / 2, z));
  const vis = g.faces.map((f) => faceVisible(f.n));
  const tone = (n) => 0.82 + 0.3 * n[2] - 0.12 * n[0];

  ctx.save();
  if (alpha < 0.999) {
    ctx.globalAlpha = alpha * 0.55;
    g.faces.forEach((f, fi) => { if (!vis[fi]) fillPoly(ctx, f.idx.map((i) => P[i]), shade(SOLID_COLOR, 0.7), null); });
    ctx.globalAlpha = 1;
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(31,42,68,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (const e of g.edges) {
      if (e.faces.some((fi) => vis[fi])) continue;
      ctx.moveTo(P[e.a][0], P[e.a][1]); ctx.lineTo(P[e.b][0], P[e.b][1]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.globalAlpha = alpha;
  g.faces.forEach((f, fi) => { if (vis[fi]) fillPoly(ctx, f.idx.map((i) => P[i]), shade(SOLID_COLOR, tone(f.n)), null); });
  ctx.globalAlpha = 1;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const e of g.edges) {
    if (!e.faces.some((fi) => vis[fi])) continue;
    ctx.moveTo(P[e.a][0], P[e.a][1]); ctx.lineTo(P[e.b][0], P[e.b][1]);
  }
  ctx.stroke();
  ctx.restore();
}

function inBounds(i, j, k) {
  return i >= 0 && j >= 0 && k >= 0 && i < N && j < N && k < H;
}

function targetCellFrom(hit) {
  if (!hit) return null;
  const cubes = currentCubes();
  let c;
  if (hit.type === 'floor') c = [hit.i, hit.j, 0];
  else c = [hit.cell[0] + hit.n[0], hit.cell[1] + hit.n[1], hit.cell[2] + hit.n[2]];
  if (!inBounds(...c) || cubes.has(key(...c))) return null;
  return c;
}

function ghostCell() {
  if (!editable() || state.tool !== 'add' || !state.hover || drag) return null;
  return targetCellFrom(state.hover);
}

function hitTest(x, y) {
  for (let p = polys.length - 1; p >= 0; p--) {
    if (pointInPoly(x, y, polys[p].pts)) return polys[p];
  }
  return null;
}

/* ---------------- sahne etkileşimi ---------------- */

let drag = null;
let lastPointer = [0, 0];

function localXY(e) {
  const r = scene.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

scene.addEventListener('pointerdown', (e) => {
  const [x, y] = localXY(e);
  lastPointer = [x, y];
  drag = { x, y, a0: state.cam.a, t0: state.cam.t, moved: false };
  scene.setPointerCapture(e.pointerId);
});

scene.addEventListener('pointermove', (e) => {
  const [x, y] = localXY(e);
  lastPointer = [x, y];
  if (drag) {
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
      scene.classList.add('dragging');
      state.hover = null;
    }
    if (drag.moved) {
      cancelAnimationFrame(animId);
      state.cam.a = drag.a0 - dx * 0.011;
      state.cam.t = Math.min(Math.PI / 2, Math.max(0, drag.t0 + dy * 0.009));
      render3D();
    }
    return;
  }
  const hit = editable() ? hitTest(x, y) : null;
  const sig = (h) => JSON.stringify(h && { t: h.type, i: h.i, j: h.j, c: h.cell, n: h.n });
  const changed = sig(hit) !== sig(state.hover);
  state.hover = hit;
  scene.classList.toggle('pointing', !!hit && (state.tool === 'add' || hit.type === 'face'));
  if (changed) render3D();
});

function endDrag(e) {
  if (!drag) return;
  const wasClick = !drag.moved;
  drag = null;
  scene.classList.remove('dragging');
  if (wasClick && e.type === 'pointerup') {
    const [x, y] = localXY(e);
    handleClick(hitTest(x, y));
  }
}
scene.addEventListener('pointerup', endDrag);
scene.addEventListener('pointercancel', endDrag);
scene.addEventListener('pointerleave', () => { if (!drag && state.hover) { state.hover = null; render3D(); } });

function pushHistory() {
  if (!editable()) return;
  const h = state.history[state.mode];
  h.push(new Map(state.maps[state.mode]));
  if (h.length > 100) h.shift();
}

function handleClick(hit) {
  if (!editable() || !hit) return;
  const cubes = state.maps[state.mode];
  if (state.tool === 'add') {
    const c = targetCellFrom(hit);
    if (!c) return;
    pushHistory();
    cubes.set(key(...c), state.color);
  } else {
    if (hit.type !== 'face') return;
    pushHistory();
    cubes.delete(key(...hit.cell));
  }
  clearMarks();
  render3D();
  state.hover = hitTest(...lastPointer);
  renderAll();
}

function undo() {
  if (!editable()) return;
  const h = state.history[state.mode];
  if (!h.length) return;
  state.maps[state.mode] = h.pop();
  clearMarks();
  renderAll();
}

function clearAll() {
  if (!editable() || !state.maps[state.mode].size) return;
  pushHistory();
  state.maps[state.mode].clear();
  clearMarks();
  renderAll();
}

/* ---------------- kamera animasyonu ---------------- */

let animId = 0;
function animateCam(target) {
  const a0 = state.cam.a, t0 = state.cam.t;
  const da = ((((target.a - a0 + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const start = performance.now(), dur = 550;
  cancelAnimationFrame(animId);
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur);
    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    state.cam.a = a0 + da * e;
    state.cam.t = t0 + (target.t - t0) * e;
    render3D();
    if (p < 1) animId = requestAnimationFrame(step);
  };
  animId = requestAnimationFrame(step);
}

/* ---------------- 2B görünümler ---------------- */

// cols x rows matris; val = o yönde en önde görünen küpün derinliği, col = rengi
function viewMatrix(cubes, which) {
  const cols = N, rows = which === 'plan' ? N : H;
  const val = Array.from({ length: cols }, () => Array(rows).fill(null));
  const col = Array.from({ length: cols }, () => Array(rows).fill(null));
  for (const [s, color] of cubes) {
    const [i, j, k] = parse(s);
    let c, r, v, better;
    if (which === 'plan') { c = i; r = j; v = k; better = (o) => v > o; }
    else if (which === 'front') { c = i; r = k; v = j; better = (o) => v < o; }
    else if (which === 'right') { c = j; r = k; v = i; better = (o) => v > o; }
    else { c = N - 1 - j; r = k; v = i; better = (o) => v < o; }
    if (val[c][r] === null || better(val[c][r])) { val[c][r] = v; col[c][r] = color; }
  }
  return { cols, rows, val, col };
}

// Öğrencinin boyadığı kareler
function drawnMatrix(which) {
  const cols = N, rows = which === 'plan' ? N : H;
  const val = Array.from({ length: cols }, () => Array(rows).fill(null));
  const col = Array.from({ length: cols }, () => Array(rows).fill(null));
  for (const s of state.drawn[which]) {
    const [c, r] = s.split(',').map(Number);
    val[c][r] = 0; col[c][r] = COLORS[0];
  }
  return { cols, rows, val, col };
}

function viewSignature(M) {
  let c0 = Infinity, c1 = -1, r0 = Infinity, r1 = -1;
  for (let c = 0; c < M.cols; c++) for (let r = 0; r < M.rows; r++) {
    if (M.val[c][r] !== null) { c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }
  }
  if (c1 < 0) return 'empty';
  let s = `${c1 - c0}x${r1 - r0}:`;
  for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) s += M.val[c][r] === null ? '.' : '#';
  return s;
}

function gridGeometry(w, h, cols, rows, pad) {
  const cs = Math.min((w - 2 * pad) / cols, (h - 2 * pad) / rows);
  const ox = (w - cs * cols) / 2, oy = (h + cs * rows) / 2;
  return { cs, ox, oy, cols, rows, X: (c) => ox + c * cs, Y: (r) => oy - r * cs };
}

function drawPaper(ctx, G, ground) {
  ctx.strokeStyle = '#cdc4b4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 0; c <= G.cols; c++) { ctx.moveTo(G.X(c), G.Y(0)); ctx.lineTo(G.X(c), G.Y(G.rows)); }
  for (let r = 0; r <= G.rows; r++) { ctx.moveTo(G.X(0), G.Y(r)); ctx.lineTo(G.X(G.cols), G.Y(r)); }
  ctx.stroke();
  if (ground) {
    ctx.strokeStyle = '#b9ad97';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(G.X(0) - 6, G.Y(0)); ctx.lineTo(G.X(G.cols) + 6, G.Y(0)); ctx.stroke();
  }
}

function drawView(canvas, M, opts = {}) {
  const { ctx, w, h } = fitCanvas(canvas);
  const G = gridGeometry(w, h, M.cols, M.rows, opts.labels ? 34 : 18);
  const { X, Y, cs } = G;
  canvas._geo = G;
  drawPaper(ctx, G, opts.ground);

  const v = (c, r) => (c < 0 || r < 0 || c >= M.cols || r >= M.rows) ? null : M.val[c][r];
  let any = false;
  for (let c = 0; c < M.cols; c++) for (let r = 0; r < M.rows; r++) {
    if (v(c, r) === null) continue;
    any = true;
    ctx.fillStyle = shade(M.col[c][r], opts.tone || 1);
    ctx.fillRect(X(c), Y(r + 1), cs, cs);
  }

  if (!any) {
    if (opts.empty === '') return;
    ctx.fillStyle = '#a39a8a';
    ctx.font = '700 14px Nunito, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.empty || 'Henüz küp yok', w / 2, h / 2);
    return;
  }

  // her dolu kare kendi çerçevesiyle
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.5, cs * 0.04);
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  for (let c = 0; c < M.cols; c++) for (let r = 0; r < M.rows; r++) {
    if (v(c, r) !== null) ctx.rect(X(c), Y(r + 1), cs, cs);
  }
  ctx.stroke();

  if (opts.labels) {
    let c0 = Infinity, c1 = -1, r0 = Infinity, r1 = -1;
    for (let c = 0; c < M.cols; c++) for (let r = 0; r < M.rows; r++) if (v(c, r) !== null) {
      c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
    }
    ctx.fillStyle = INK;
    ctx.font = '800 13px Nunito, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${c1 - c0 + 1} birim`, (X(c0) + X(c1 + 1)) / 2, Y(r0) + 6);
    ctx.save();
    ctx.translate(X(c0) - 8, (Y(r0) + Y(r1 + 1)) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${r1 - r0 + 1} birim`, 0, 0);
    ctx.restore();
  }
}

// Prizma / piramit görünümleri: görünen ayrıtlar düz, görünmeyenler kesik çizgi
const SOLID_VIEWS = {
  plan:  { toV: [0, 0, 1],  map: (p) => [p[0], p[1] + 3] },
  front: { toV: [0, -1, 0], map: (p) => [p[0], p[2]] },
  right: { toV: [1, 0, 0],  map: (p) => [p[1], p[2]] },
  left:  { toV: [-1, 0, 0], map: (p) => [-p[1], p[2]] },
};

function drawSolidView(canvas, which, g) {
  const { ctx, w, h } = fitCanvas(canvas);
  const G = gridGeometry(w, h, N, H, 18);
  canvas._geo = null;
  drawPaper(ctx, G, which !== 'plan');
  const V = SOLID_VIEWS[which];
  const P = g.verts.map((p) => { const [u, v] = V.map(p); return [G.X(u + 3), G.Y(v)]; });
  const d = g.faces.map((f) => dot3(f.n, V.toV));

  g.faces.forEach((f, fi) => {
    if (d[fi] > 1e-6) fillPoly(ctx, f.idx.map((i) => P[i]), shade(SOLID_COLOR, 1.25 + 0.35 * (1 - d[fi])), null);
  });

  const seg = (e) => Math.hypot(P[e.a][0] - P[e.b][0], P[e.a][1] - P[e.b][1]) > 0.5;
  ctx.lineCap = 'round';
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#7b8194';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const e of g.edges) {
    if (!seg(e) || e.faces.some((fi) => d[fi] > 1e-6)) continue;
    ctx.moveTo(P[e.a][0], P[e.a][1]); ctx.lineTo(P[e.b][0], P[e.b][1]);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, G.cs * 0.05);
  ctx.beginPath();
  for (const e of g.edges) {
    if (!seg(e) || !e.faces.some((fi) => d[fi] > 1e-6)) continue;
    ctx.moveTo(P[e.a][0], P[e.a][1]); ctx.lineTo(P[e.b][0], P[e.b][1]);
  }
  ctx.stroke();
}

const viewCards = {
  plan: $('[data-view="plan"]'),
  front: $('[data-view="front"]'),
  right: $('[data-view="right"]'),
  left: $('[data-view="left"]'),
};

function renderViews() {
  const mode = state.mode;
  const solid = mode === 'solid' ? solidGeometry() : null;
  const badge = mode === 'practice' ? 'HEDEF' : mode === 'draw' ? (state.reveal ? 'CEVAP' : 'ÇİZ') : null;
  $('.views').classList.toggle('is-draw', mode === 'draw' && !state.reveal);

  for (const which of VIEWS) {
    const card = viewCards[which];
    const body = $('.view-body', card);
    const canvas = $('canvas', card);
    card.classList.toggle('is-hidden', state.hidden[which]);
    let tag = $('.badge', body);
    if (!tag) { tag = document.createElement('span'); tag.className = 'badge'; body.appendChild(tag); }
    tag.textContent = badge || '';
    tag.hidden = !badge;
    tag.classList.toggle('answer', badge === 'CEVAP');

    if (solid) { drawSolidView(canvas, which, solid); continue; }

    const tone = which === 'plan' ? 1.12 : which === 'front' ? 1 : 0.9;
    if (mode === 'draw' && !state.reveal) {
      drawView(canvas, drawnMatrix(which), { ground: which !== 'plan', empty: '' });
      continue;
    }
    const src = mode === 'practice' ? (state.targets.practice || new Map())
      : mode === 'draw' ? (state.targets.draw || new Map())
      : currentCubes();
    drawView(canvas, viewMatrix(src, which), { labels: mode === 'cuboid', ground: which !== 'plan', tone });
  }
}

/* ---------------- görünüm boyama (Görünümü Çiz) ---------------- */

let paint = null;
Object.entries(viewCards).forEach(([which, card]) => {
  const cv = $('canvas', card);
  const cellAt = (e) => {
    const G = cv._geo;
    if (!G) return null;
    const r = cv.getBoundingClientRect();
    const c = Math.floor((e.clientX - r.left - G.ox) / G.cs);
    const rr = Math.floor((G.oy - (e.clientY - r.top)) / G.cs);
    if (c < 0 || rr < 0 || c >= G.cols || rr >= G.rows) return null;
    return c + ',' + rr;
  };
  const apply = (cell) => {
    const set = state.drawn[which];
    if (paint.on === set.has(cell)) return false;
    if (paint.on) set.add(cell); else set.delete(cell);
    return true;
  };
  cv.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'draw' || state.reveal) return;
    const cell = cellAt(e);
    if (!cell) return;
    paint = { which, on: !state.drawn[which].has(cell) };
    cv.setPointerCapture(e.pointerId);
    card.classList.remove('ok', 'bad');
    apply(cell);
    renderViews();
    renderInfo();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!paint || paint.which !== which) return;
    const cell = cellAt(e);
    if (cell && apply(cell)) { renderViews(); renderInfo(); }
  });
  const stop = () => { paint = null; };
  cv.addEventListener('pointerup', stop);
  cv.addEventListener('pointercancel', stop);
});

/* ---------------- bilgi kartı ---------------- */

function renderInfo() {
  const info = $('#info');
  const n = currentCubes().size;
  if (state.mode === 'build') {
    info.innerHTML = `
      <h3>Küplerle yapı</h3>
      <p>Zemine ya da bir küpün yüzüne tıklayarak küp ekle ya da yukarıdan hazır bir yapı seç. Yapı değiştikçe görünümler kendiliğinden çizilir.</p>
      <ul>
        <li><b>Üstten:</b> yapıya tepeden bakınca</li>
        <li><b>Önden:</b> “ÖN” okunun olduğu yerden bakınca</li>
        <li><b>Sağdan / Soldan:</b> “SAĞ” ve “SOL” oklarının olduğu yerden bakınca</li>
      </ul>
      <span class="stat">Küp sayısı: ${n}</span>`;
  } else if (state.mode === 'cuboid') {
    const { w, d, h } = state.cuboid;
    info.innerHTML = `
      <h3>Dikdörtgenler prizması</h3>
      <p>Kaydırıcılarla ölçüleri değiştir. Her görünüm bir dikdörtgendir; hangi iki ölçüyü gösterdiğine dikkat et.</p>
      <ul>
        <li>Üstten: genişlik × derinlik</li>
        <li>Önden: genişlik × yükseklik</li>
        <li>Sağdan ve soldan: derinlik × yükseklik</li>
      </ul>
      <span class="stat">Hacim: ${w} × ${d} × ${h} = ${w * d * h} birimküp</span>`;
  } else if (state.mode === 'solid') {
    const { type, n: k } = state.solid;
    const prism = type === 'prism';
    const V = prism ? 2 * k : k + 1, E = prism ? 3 * k : 2 * k, F = prism ? k + 2 : k + 1;
    info.innerHTML = `
      <h3>${NAMES[k]} ${prism ? 'prizma' : 'piramit'}</h3>
      <p>Taban kenar sayısını, yüksekliği ve dönüşü değiştir. Görünümlerde <b>düz çizgiler</b> görünen ayrıtları, <b>kesik çizgiler</b> arkada kalan ayrıtları gösterir.</p>
      <ul>
        <li>Köşe: ${V}</li>
        <li>Ayrıt: ${E}</li>
        <li>Yüz: ${F}</li>
        <li>Köşe − Ayrıt + Yüz = ${V - E + F}</li>
      </ul>`;
  } else if (state.mode === 'practice') {
    info.innerHTML = `
      <h3>Yapıyı kur</h3>
      <p>“Hedef” etiketli görünümler gizli bir yapıya ait. Bu dört görünümü veren bir yapı kur, sonra <b>Kontrol et</b>'e bas.</p>
      <p>Birden fazla doğru yapı olabilir. Önemli olan dört görünümün de tutması.</p>
      <span class="stat">Senin yapın: ${n} küp</span>`;
  } else {
    const painted = VIEWS.reduce((s, v) => s + state.drawn[v].size, 0);
    info.innerHTML = `
      <h3>Görünümü çiz</h3>
      <p>Yapıyı sürükleyerek her yönden incele. Sonra her ızgarada, o yönden bakınca görünen karelere tıklayarak boya. Basılı tutup sürükleyerek birden fazla kare boyayabilirsin; boyalı kareye tıklarsan silinir.</p>
      <span class="stat">Boyanan kare: ${painted}</span>`;
  }
}

/* ---------------- alıştırmalar ---------------- */

function makeTarget(level) {
  const cfg = {
    easy: { size: 2, cols: [2, 4], hmax: 2 },
    mid:  { size: 3, cols: [3, 6], hmax: 3 },
    hard: { size: 4, cols: [5, 9], hmax: 3 },
  }[level];
  for (let tries = 0; tries < 200; tries++) {
    const want = cfg.cols[0] + Math.floor(Math.random() * (cfg.cols[1] - cfg.cols[0] + 1));
    const cells = new Set([Math.floor(Math.random() * cfg.size) + ',' + Math.floor(Math.random() * cfg.size)]);
    while (cells.size < want && cells.size < cfg.size * cfg.size) {
      const arr = [...cells];
      const [a, b] = arr[Math.floor(Math.random() * arr.length)].split(',').map(Number);
      const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(Math.random() * 4)];
      const na = a + dir[0], nb = b + dir[1];
      if (na >= 0 && nb >= 0 && na < cfg.size && nb < cfg.size) cells.add(na + ',' + nb);
    }
    const m = new Map();
    const off = Math.floor((N - cfg.size) / 2);
    for (const s of cells) {
      const [a, b] = s.split(',').map(Number);
      const hgt = 1 + Math.floor(Math.pow(Math.random(), 1.6) * cfg.hmax);
      for (let k = 0; k < hgt; k++) m.set(key(off + a, off + b, k), '#2bb3a3');
    }
    if (m.size < 3) continue;
    const sig = VIEWS.map((w) => viewSignature(viewMatrix(m, w))).join('|');
    if (sig === state.lastSig) continue;
    state.lastSig = sig;
    return m;
  }
  return null;
}

function newTask() {
  const level = $('#difficulty').value;
  if (state.mode === 'practice') {
    state.targets.practice = makeTarget(level);
    state.maps.practice.clear();
    state.history.practice = [];
  } else if (state.mode === 'draw') {
    state.targets.draw = makeTarget(level);
    VIEWS.forEach((v) => state.drawn[v].clear());
    setReveal(false);
    animateCam(CAMS.free);
  }
  clearMarks();
  renderAll();
}

function checkTask() {
  let mine, target;
  if (state.mode === 'practice') {
    target = state.targets.practice;
    if (!state.maps.practice.size) { flash('Önce birkaç küp yerleştir.', 'bad'); return; }
    mine = (w) => viewSignature(viewMatrix(state.maps.practice, w));
  } else {
    target = state.targets.draw;
    if (state.reveal) { flash('Önce cevabı gizle, sonra kendi çizimini kontrol et.', 'bad'); return; }
    if (VIEWS.every((v) => !state.drawn[v].size)) { flash('Önce görünümleri boya.', 'bad'); return; }
    mine = (w) => viewSignature(drawnMatrix(w));
  }
  if (!target) return;
  let allOk = true;
  for (const which of VIEWS) {
    const ok = mine(which) === viewSignature(viewMatrix(target, which));
    viewCards[which].classList.toggle('ok', ok);
    viewCards[which].classList.toggle('bad', !ok);
    allOk = allOk && ok;
  }
  if (allOk) {
    state.score[state.mode]++;
    $('#score').textContent = state.score[state.mode];
    flash('Harika! Dört görünüm de doğru.', 'ok');
  } else {
    flash('Kırmızı çerçeveli görünümler henüz tutmuyor.', 'bad');
  }
}

function setReveal(on) {
  state.reveal = on;
  $('#reveal').textContent = on ? 'Cevabı gizle' : 'Cevabı göster';
  clearMarks();
  renderViews();
}

function clearMarks() {
  for (const c of Object.values(viewCards)) c.classList.remove('ok', 'bad');
}

let flashTimer = 0;
function flash(msg, kind) {
  const el = $('#feedback');
  el.textContent = msg;
  el.className = 'feedback show ' + kind;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.className = 'feedback'; }, 2600);
}

/* ---------------- arayüz ---------------- */

function renderHint() {
  const hint = $('#hint');
  const m = state.mode;
  if (m === 'cuboid' || m === 'solid') hint.textContent = 'Ayarları yukarıdan değiştir. Döndürmek için sürükle.';
  else if (m === 'draw') hint.textContent = 'Yapıyı sürükleyerek incele, görünümleri sağdaki ızgaralara boya.';
  else if (state.tool === 'add') hint.textContent = 'Zemine ya da bir küpün yüzüne tıklayarak küp ekle. Döndürmek için sürükle.';
  else hint.textContent = 'Silmek istediğin küpe tıkla. Döndürmek için sürükle.';
}

function renderAll() {
  render3D();
  renderViews();
  renderInfo();
  renderHint();
}

function setMode(mode) {
  state.mode = mode;
  state.hover = null;
  $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
  $$('.toolbar').forEach((tb) => { tb.hidden = !tb.dataset.for.split(' ').includes(mode); });
  $('#preset').hidden = mode !== 'build';
  $('#reveal').hidden = mode !== 'draw';
  if (mode === 'practice' || mode === 'draw') {
    $('#score').textContent = state.score[mode];
    if (!state.targets[mode]) state.targets[mode] = makeTarget($('#difficulty').value);
  }
  if (mode === 'draw' && state.reveal) setReveal(false);
  clearMarks();
  renderAll();
}

function setTool(tool) {
  state.tool = tool;
  $$('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
  renderHint();
  render3D();
}

// renk seçici
const sw = $('.swatches');
COLORS.forEach((c, n) => {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.style.background = c;
  b.title = ['Mercan', 'Turkuaz', 'Hardal', 'Lavanta', 'Mavi'][n];
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-pressed', String(n === 0));
  b.addEventListener('click', () => {
    state.color = c;
    $$('.swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (state.tool !== 'add') setTool('add');
  });
  sw.appendChild(b);
});

// hazır yapılar
const presetSel = $('#preset');
PRESETS.forEach((p, i) => {
  const o = document.createElement('option');
  o.value = String(i);
  o.textContent = p.name;
  presetSel.appendChild(o);
});
presetSel.addEventListener('change', () => {
  if (presetSel.value === '') return;
  loadPreset(PRESETS[+presetSel.value]);
  presetSel.value = '';
});

$$('.tab').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));
$$('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
$('#undo').addEventListener('click', undo);
$('#clear').addEventListener('click', clearAll);
$('#newTask').addEventListener('click', newTask);
$('#check').addEventListener('click', checkTask);
$('#reveal').addEventListener('click', () => setReveal(!state.reveal));
$('#difficulty').addEventListener('change', newTask);

$$('[data-dim]').forEach((inp) => inp.addEventListener('input', () => {
  state.cuboid[inp.dataset.dim] = +inp.value;
  inp.nextElementSibling.textContent = inp.value;
  renderAll();
}));

// prizma / piramit kontrolleri
$$('[data-solid]').forEach((b) => b.addEventListener('click', () => {
  state.solid.type = b.dataset.solid;
  $$('[data-solid]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  renderAll();
}));
function setSides(n) {
  state.solid.n = Math.max(3, Math.min(12, n));
  $('#nOut').textContent = state.solid.n;
  renderAll();
}
$('#nMinus').addEventListener('click', () => setSides(state.solid.n - 1));
$('#nPlus').addEventListener('click', () => setSides(state.solid.n + 1));
$$('[data-solid-prop]').forEach((inp) => inp.addEventListener('input', () => {
  const p = inp.dataset.solidProp;
  state.solid[p] = +inp.value;
  inp.nextElementSibling.textContent = p === 'rot' ? inp.value + '°' : p === 'alpha' ? '%' + Math.round(inp.value * 100) : inp.value;
  renderAll();
}));

$$('[data-cam]').forEach((b) => b.addEventListener('click', () => animateCam(CAMS[b.dataset.cam])));

function toggleView(which) {
  state.hidden[which] = !state.hidden[which];
  $(`[data-toggle="${which}"]`).textContent = state.hidden[which] ? 'Göster' : 'Gizle';
  renderViews();
}
$$('[data-toggle]').forEach((b) => b.addEventListener('click', () => toggleView(b.dataset.toggle)));
Object.entries(viewCards).forEach(([which, card]) =>
  $('.cover', card).addEventListener('click', () => toggleView(which)));

// tam ekran (akıllı tahta)
$('#fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (err) {
    flash('Tam ekran bu tarayıcıda açılamadı.', 'bad');
  }
});
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement;
  document.body.classList.toggle('present', on);
  $('#fullscreen').textContent = on ? '✕ Tam ekrandan çık' : '⛶ Tam ekran';
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
});

let resizeRaf = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(renderAll);
}).observe(document.body);

setMode('build');

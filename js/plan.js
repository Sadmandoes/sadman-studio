import { S, emit, on, checkpoint, getItem, pose, setTransform, addItem, makeItem } from './state.js';
import { DEFS, itemSize } from './catalog.js';
import { DEG, camFov, hexA, kelvinHex, fmtLen, normAng } from './util.js';

const LAYER = { set: 1, props: 2, grip: 3, light: 4, cast: 5, camera: 6 };
const view = { ox: 0, oy: 0, s: 22 };
let cv, ctx, W = 0, H = 0, dpr = 1, dirty = true;
let drag = null;        // active pointer interaction
let hover = null;       // world point under mouse
let wallChain = null;   // {x,y} last point while drawing walls
let measure = null;     // {x1,y1,x2,y2}
let spaceDown = false;

export const planView = view;
export const markPlanDirty = () => (dirty = true);
const toS = (x, y) => [view.ox + x * view.s, view.oy + y * view.s];
const toW = (sx, sy) => [(sx - view.ox) / view.s, (sy - view.oy) / view.s];

export function centerWorld() { return toW(W / 2, H / 2); }

export function initPlan(canvas) {
  cv = canvas; ctx = cv.getContext('2d');
  new ResizeObserver(resize).observe(cv.parentElement);
  resize();
  view.ox = W / 2; view.oy = H / 2;
  cv.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  cv.addEventListener('dblclick', onDbl);
  cv.addEventListener('wheel', onWheel, { passive: false });
  cv.addEventListener('contextmenu', (e) => { e.preventDefault(); if (wallChain) finishWalls(); });
  cv.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  cv.addEventListener('drop', (e) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('text/x-sadman');
    if (!type || !DEFS[type]) return;
    const r = cv.getBoundingClientRect();
    const [x, y] = toW(e.clientX - r.left, e.clientY - r.top);
    placeNew(type, x, y);
  });
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !isTyping()) spaceDown = true; });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') spaceDown = false; });
  on(() => (dirty = true));
  const loop = () => { if (dirty) { dirty = false; draw(); } requestAnimationFrame(loop); };
  loop();
}
const isTyping = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);

function resize() {
  const p = cv.parentElement;
  dpr = window.devicePixelRatio || 1;
  const nw = p.clientWidth, nh = p.clientHeight;
  if (!nw || !nh) return; // hidden (e.g. another mobile tab is showing)
  if (W) { view.ox += (nw - W) / 2; view.oy += (nh - H) / 2; }
  W = nw; H = nh;
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  dirty = true;
  if (pendingFit) fitView();
}

export function placeNew(type, x, y) {
  const extra = {};
  if (type === 'camera' || DEFS[type].light === 'spot') {
    // face the nearest actor if there is one
    const cast = S.scene.items.filter((i) => DEFS[i.type].cat === 'cast');
    if (cast.length) {
      let best = null, bd = 1e9;
      for (const c of cast) { const p = pose(c), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
      if (best && bd > 1) extra.rot = normAng(Math.atan2(best.x - x, -(best.y - y)) / DEG);
    }
  }
  const snapped = snapToWall(type, x, y);
  if (snapped) Object.assign(extra, snapped), (x = snapped.x), (y = snapped.y);
  addItem(type, round(x, 0.25), round(y, 0.25), extra);
}
const round = (v, g) => Math.round(v / g) * g;

/** Nearest spot to (x, y) where an item of this type doesn't sit on top of another one. */
export function freeSpot(type, x, y) {
  const d = DEFS[type];
  if (d.flat || d.snapWall || d.cat === 'props') return [x, y];
  const [w, h] = d.size ? d.size({ type, p: d.defaults }) : [1, 1];
  const r = Math.max(w, h) / 2;
  const others = S.scene.items.filter((i) => i.x1 == null && !['label', 'rug'].includes(i.type) && !DEFS[i.type].flat).map((i) => {
    const p = pose(i), [iw, ih] = itemSize(i); return [p.x, p.y, Math.max(iw, ih) / 2];
  });
  const free = (cx, cy) => others.every(([ox, oy, or]) => Math.hypot(cx - ox, cy - oy) >= r + or + 0.3);
  if (free(x, y)) return [x, y];
  for (let ring = 1; ring < 25; ring++) {
    const rad = ring * 1.5, n = Math.max(6, Math.round(rad * 2.5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + ring;
      const cx = x + Math.cos(a) * rad, cy = y + Math.sin(a) * rad;
      if (free(cx, cy)) return [cx, cy];
    }
  }
  return [x, y];
}

/* ------------------------------------------------------------------ */
/* Fit / zoom                                                          */
/* ------------------------------------------------------------------ */
let pendingFit = false;
export function fitView() {
  if (W < 120 || H < 120) { pendingFit = true; return; } // not laid out yet: fit once it is
  pendingFit = false;
  const b = bounds();
  if (!b) { view.s = 22; view.ox = W / 2; view.oy = H / 2; dirty = true; return; }
  const pad = 60;
  const s = Math.min((W - pad * 2) / Math.max(4, b.x2 - b.x1), (H - pad * 2) / Math.max(4, b.y2 - b.y1));
  view.s = Math.max(4, Math.min(80, s));
  view.ox = W / 2 - ((b.x1 + b.x2) / 2) * view.s;
  view.oy = H / 2 - ((b.y1 + b.y2) / 2) * view.s;
  dirty = true;
}
export function zoomBy(f) { zoomAt(W / 2, H / 2, f); }
function zoomAt(sx, sy, f) {
  const [wx, wy] = toW(sx, sy);
  view.s = Math.max(3, Math.min(160, view.s * f));
  view.ox = sx - wx * view.s; view.oy = sy - wy * view.s;
  dirty = true;
}
function bounds() {
  let b = null;
  const add = (x, y) => { if (!b) b = { x1: x, y1: y, x2: x, y2: y }; else { b.x1 = Math.min(b.x1, x); b.y1 = Math.min(b.y1, y); b.x2 = Math.max(b.x2, x); b.y2 = Math.max(b.y2, y); } };
  for (const it of S.scene.items) {
    if (it.x1 != null) { add(it.x1, it.y1); add(it.x2, it.y2); continue; }
    const p = pose(it), [w, d] = itemSize(it), r = Math.max(w, d) / 2;
    add(p.x - r, p.y - r); add(p.x + r, p.y + r);
  }
  return b;
}

/* ------------------------------------------------------------------ */
/* Hit testing                                                         */
/* ------------------------------------------------------------------ */
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / L; t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx, cy = y1 + t * dy;
  return { d: Math.hypot(px - cx, py - cy), t, cx, cy };
}
function hitItem(it, x, y) {
  if (it.type === 'wall') return segDist(x, y, it.x1, it.y1, it.x2, it.y2).d < it.p.thick / 2 + 4 / view.s;
  if (it.type === 'dim') return segDist(x, y, it.x1, it.y1, it.x2, it.y2).d < 6 / view.s;
  if (it.type === 'label') {
    const w = it.p.text.length * it.p.size * 0.55, h = it.p.size * 1.1;
    return Math.abs(x - it.x) < w / 2 + 0.3 && Math.abs(y - it.y) < h / 2 + 0.2;
  }
  const p = pose(it), [w, d] = itemSize(it);
  const a = -p.rot * DEG, dx = x - p.x, dy = y - p.y;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  const pad = (touch ? 9 : 3) / view.s;
  return Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= d / 2 + pad;
}
function drawOrder() {
  const arr = [...S.scene.items];
  const rank = (it) => {
    if (it.type === 'rug') return 0;
    if (it.type === 'wall') return 0.5;
    if (it.type === 'door' || it.type === 'window') return 0.7;
    if (it.type === 'label' || it.type === 'dim') return 9;
    return LAYER[DEFS[it.type].cat] ?? 2;
  };
  return arr.sort((a, b) => rank(a) - rank(b));
}
function pick(x, y) {
  const arr = drawOrder().reverse();
  // prefer small things over big ones when overlapping (e.g. props on tables)
  const hits = arr.filter((it) => hitItem(it, x, y));
  return hits[0] || null;
}
function rotHandle(it) {
  const p = pose(it), [, d] = itemSize(it);
  const r = d / 2 + (touch ? 40 : 22) / view.s;
  return [p.x + Math.sin(p.rot * DEG) * r, p.y - Math.cos(p.rot * DEG) * r];
}

/* ------------------------------------------------------------------ */
/* Snapping                                                            */
/* ------------------------------------------------------------------ */
function snapToWall(type, x, y) {
  if (!DEFS[type]?.snapWall) return null;
  let best = null;
  for (const w of S.scene.items) {
    if (w.type !== 'wall') continue;
    const r = segDist(x, y, w.x1, w.y1, w.x2, w.y2);
    if (r.d < 1.5 && (!best || r.d < best.d)) best = { ...r, w };
  }
  if (!best) return null;
  const rot = normAng(Math.atan2(best.w.y2 - best.w.y1, best.w.x2 - best.w.x1) / DEG);
  return { x: best.cx, y: best.cy, rot };
}
function snapPoint(x, y, from, shift) {
  // endpoints first
  const tol = 10 / view.s;
  for (const w of S.scene.items) {
    if (w.type !== 'wall') continue;
    for (const [px, py] of [[w.x1, w.y1], [w.x2, w.y2]]) if (Math.hypot(px - x, py - y) < tol) return [px, py];
  }
  if (from && shift) {
    const a = Math.atan2(y - from.y, x - from.x), L = Math.hypot(x - from.x, y - from.y);
    const sa = Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
    return [round(from.x + Math.cos(sa) * L, 0.25), round(from.y + Math.sin(sa) * L, 0.25)];
  }
  return [round(x, 0.5), round(y, 0.5)];
}

/* ------------------------------------------------------------------ */
/* Pointer                                                             */
/* ------------------------------------------------------------------ */
function evPos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

let touch = false;
const HR = () => (touch ? 22 : 9);
const pointers = new Map();
function startPinch() {
  const [a, b] = [...pointers.values()];
  if (drag?.moved) emit('change');
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  drag = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: view.s, wx: (mx - view.ox) / view.s, wy: (my - view.oy) / view.s };
}
function onDown(e) {
  touch = e.pointerType === 'touch' || e.pointerType === 'pen';
  try { cv.setPointerCapture(e.pointerId); } catch { /* pointer not capturable */ }
  const [px0, py0] = evPos(e);
  pointers.set(e.pointerId, { x: px0, y: py0 });
  if (pointers.size === 2) { if (wallChain && S.tool === 'wall') { /* keep chain */ } startPinch(); return; }
  if (pointers.size > 2) return;
  const [sx, sy] = evPos(e), [x, y] = toW(sx, sy);
  if (e.button === 1 || e.button === 2 || spaceDown) {
    if (e.button === 2) return;
    drag = { mode: 'pan', sx, sy, ox: view.ox, oy: view.oy }; return;
  }
  if (S.tool === 'wall') {
    const [px, py] = snapPoint(x, y, wallChain, e.shiftKey);
    if (wallChain) {
      if (Math.hypot(px - wallChain.x, py - wallChain.y) > 0.2) {
        checkpoint();
        const w = makeItem('wall', 0, 0, { x1: wallChain.x, y1: wallChain.y, x2: px, y2: py });
        delete w.x; delete w.y; delete w.rot; delete w.keys;
        S.scene.items.push(w);
        emit('change');
      }
    }
    wallChain = { x: px, y: py };
    dirty = true; return;
  }
  if (S.tool === 'measure') {
    const [px, py] = snapPoint(x, y, null, false);
    measure = { x1: px, y1: py, x2: px, y2: py };
    drag = { mode: 'measure' }; return;
  }
  if (S.tool === 'label') {
    const text = prompt('Label text', 'Label');
    if (text) addItem('label', round(x, 0.25), round(y, 0.25), { p: { text, size: 1, color: '#f2e6c9' } });
    setTool('select'); return;
  }
  // select tool
  const sel = getItem(S.sel);
  if (sel && sel.type !== 'wall' && sel.type !== 'dim' && sel.type !== 'label') {
    const [hx, hy] = rotHandle(sel);
    if (Math.hypot(hx - x, hy - y) < HR() / view.s) { drag = { mode: 'rot', it: sel, snap: JSON.stringify(S.scene), moved: false }; return; }
  }
  if (sel && (sel.type === 'wall' || sel.type === 'dim')) {
    for (const end of [1, 2]) {
      if (Math.hypot(sel['x' + end] - x, sel['y' + end] - y) < HR() / view.s) { drag = { mode: 'end', it: sel, end, snap: JSON.stringify(S.scene), moved: false }; return; }
    }
  }
  const hit = pick(x, y);
  if (hit) {
    if (S.sel !== hit.id) { S.sel = hit.id; if (hit.type === 'camera') S.scene.settings.activeCam = hit.id; emit('select'); }
    const p = hit.x1 != null ? { x: hit.x1, y: hit.y1 } : pose(hit);
    drag = { mode: 'move', it: hit, dx: x - p.x, dy: y - p.y, wx: x, wy: y, snap: JSON.stringify(S.scene), moved: false, sx, sy };
    if (e.altKey && hit.x1 == null) { // alt-drag duplicates
      drag.alt = true;
    }
  } else {
    if (S.sel) { S.sel = ''; emit('select'); }
    drag = { mode: 'pan', sx, sy, ox: view.ox, oy: view.oy };
  }
}

function onMove(e) {
  if (!cv) return;
  const [sx, sy] = evPos(e), [x, y] = toW(sx, sy);
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: sx, y: sy });
  if (drag?.mode === 'pinch') {
    if (pointers.size < 2) return;
    const [a, b] = [...pointers.values()];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    view.s = Math.max(3, Math.min(160, drag.s0 * Math.hypot(a.x - b.x, a.y - b.y) / drag.d0));
    view.ox = mx - drag.wx * view.s; view.oy = my - drag.wy * view.s;
    dirty = true; return;
  }
  if (drag && pointers.size && !pointers.has(e.pointerId)) return;
  hover = { x, y, shift: e.shiftKey };
  if (S.tool === 'wall' && wallChain) dirty = true;
  if (!drag) { updateCursor(x, y); return; }
  const d = drag;
  if (d.mode === 'pan') { view.ox = d.ox + sx - d.sx; view.oy = d.oy + sy - d.sy; dirty = true; return; }
  if (d.mode === 'measure') { const [px, py] = snapPoint(x, y, measure, e.shiftKey); measure.x2 = px; measure.y2 = py; dirty = true; return; }
  if (d.mode === 'rot') {
    const p = pose(d.it);
    let a = normAng(Math.atan2(x - p.x, -(y - p.y)) / DEG);
    a = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a);
    if (!d.moved) { checkpoint(d.snap); d.moved = true; }
    setTransform(d.it, { rot: a });
    emit('move'); return;
  }
  if (d.mode === 'end') {
    let [px, py] = d.it.type === 'wall' ? snapPoint(x, y, { x: d.it['x' + (3 - d.end)], y: d.it['y' + (3 - d.end)] }, e.shiftKey) : [round(x, 0.25), round(y, 0.25)];
    if (!d.moved) { checkpoint(d.snap); d.moved = true; }
    d.it['x' + d.end] = px; d.it['y' + d.end] = py;
    emit('move'); return;
  }
  if (d.mode === 'move') {
    if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) < 3) return;
    if (!d.moved) {
      checkpoint(d.snap); d.moved = true;
      if (d.alt) {
        const c = structuredClone(d.it); c.id = Math.random().toString(36).slice(2, 10);
        S.scene.items.push(c); d.it = c; S.sel = c.id; emit('change');
      }
    }
    const it = d.it;
    const g = e.shiftKey ? 1 : 0.05;
    if (it.x1 != null) {
      const nx = round(x - d.dx, e.shiftKey ? 0.5 : 0.05), ny = round(y - d.dy, e.shiftKey ? 0.5 : 0.05);
      const ddx = nx - it.x1, ddy = ny - it.y1;
      it.x1 += ddx; it.x2 += ddx; it.y1 += ddy; it.y2 += ddy;
    } else {
      let nx = round(x - d.dx, g), ny = round(y - d.dy, g);
      const sw = snapToWall(it.type, nx, ny);
      if (sw) setTransform(it, sw); else setTransform(it, { x: nx, y: ny });
    }
    emit('move');
  }
}
function onUp(e) {
  pointers.delete(e.pointerId);
  if (drag?.mode === 'pinch') { if (!pointers.size) drag = null; return; }
  if (!drag) return;
  if (drag.mode === 'measure' && measure) {
    if (Math.hypot(measure.x2 - measure.x1, measure.y2 - measure.y1) > 0.3) {
      checkpoint();
      const m = makeItem('dim', 0, 0, { ...measure }); delete m.x; delete m.y; delete m.rot; delete m.keys;
      S.scene.items.push(m); emit('change');
    }
    measure = null;
  }
  if (drag.moved) emit('change');
  drag = null; dirty = true;
}
function onDbl(e) {
  if (S.tool === 'wall') { finishWalls(); return; }
  if (S.tool !== 'select') return;
  const [sx, sy] = evPos(e), [x, y] = toW(sx, sy);
  const hit = pick(x, y);
  if (hit && hit.type === 'label') {
    const t = prompt('Label text', hit.p.text);
    if (t != null) { checkpoint(); hit.p.text = t; emit('change'); }
  }
}
export function finishWalls() { wallChain = null; dirty = true; }
function onWheel(e) {
  e.preventDefault();
  const [sx, sy] = evPos(e);
  if (e.ctrlKey || Math.abs(e.deltaY) > 0) zoomAt(sx, sy, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
}
function updateCursor(x, y) {
  if (spaceDown) { cv.style.cursor = 'grab'; return; }
  if (S.tool !== 'select') { cv.style.cursor = 'crosshair'; return; }
  const sel = getItem(S.sel);
  if (sel && sel.x1 == null && sel.type !== 'label') {
    const [hx, hy] = rotHandle(sel);
    if (Math.hypot(hx - x, hy - y) < 9 / view.s) { cv.style.cursor = 'alias'; return; }
  }
  cv.style.cursor = pick(x, y) ? 'move' : 'default';
}
export function setTool(t) {
  S.tool = t; wallChain = null; measure = null;
  emit('tool'); dirty = true;
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */
export function draw(target) {
  const c = target || ctx;
  const w = target ? target.canvas.width : W * dpr, h = target ? target.canvas.height : H * dpr;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#141519'; c.fillRect(0, 0, w, h);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawGrid(c);

  const order = drawOrder();
  const st = S.scene.settings;
  // rugs + floors
  for (const it of order) if (it.type === 'rug') drawItem(c, it);
  // camera cones & light beams
  for (const it of order) {
    if (it.hidden) continue;
    if (it.type === 'camera') drawCone(c, it, it.id === st.activeCam);
    if (DEFS[it.type].light === 'spot') drawBeam(c, it);
  }
  for (const it of order) if (it.type === 'wall') drawWall(c, it);
  drawWallJoints(c);
  for (const it of order) if (!['rug', 'wall', 'label', 'dim'].includes(it.type)) drawItem(c, it);
  drawPaths(c);
  drawLine180(c);
  for (const it of order) if (it.type === 'dim') drawDim(c, it.x1, it.y1, it.x2, it.y2, it.id === S.sel);
  for (const it of order) if (it.type === 'label') drawLabel(c, it);
  for (const it of order) if (DEFS[it.type].tag && !it.hidden) drawTag(c, it);
  drawSelection(c);
  // previews
  if (S.tool === 'wall' && wallChain && hover) {
    const [px, py] = snapPoint(hover.x, hover.y, wallChain, hover.shift);
    const [a, b] = toS(wallChain.x, wallChain.y), [cx, cy] = toS(px, py);
    c.strokeStyle = hexA('#e8b04a', 0.9); c.lineWidth = Math.max(3, 0.45 * view.s); c.lineCap = 'round';
    c.beginPath(); c.moveTo(a, b); c.lineTo(cx, cy); c.stroke(); c.lineCap = 'butt';
    drawDim(c, wallChain.x, wallChain.y, px, py, true, 14);
  }
  if (S.tool === 'wall' && hover && !wallChain) {
    const [px, py] = snapPoint(hover.x, hover.y, null, false); const [a, b] = toS(px, py);
    c.fillStyle = '#e8b04a'; c.beginPath(); c.arc(a, b, 4, 0, 7); c.fill();
  }
  if (measure) drawDim(c, measure.x1, measure.y1, measure.x2, measure.y2, true);
}

function drawGrid(c) {
  const s = view.s;
  const [x0, y0] = toW(0, 0), [x1, y1] = toW(W, H);
  const step = s < 6 ? 10 : s < 14 ? 5 : 1;
  c.lineWidth = 1;
  for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
    const major = Math.round(x) % 10 === 0;
    c.strokeStyle = major ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.035)';
    const sx = Math.round(view.ox + x * s) + 0.5; c.beginPath(); c.moveTo(sx, 0); c.lineTo(sx, H); c.stroke();
  }
  for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
    const major = Math.round(y) % 10 === 0;
    c.strokeStyle = major ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.035)';
    const sy = Math.round(view.oy + y * s) + 0.5; c.beginPath(); c.moveTo(0, sy); c.lineTo(W, sy); c.stroke();
  }
}
function withItem(c, it, fn) {
  const p = pose(it), [sx, sy] = toS(p.x, p.y);
  c.save(); c.translate(sx, sy); c.rotate(p.rot * DEG); c.scale(view.s, view.s);
  fn(p); c.restore();
}
function drawItem(c, it) {
  const d = DEFS[it.type];
  if (!d.plan) return;
  c.globalAlpha = it.hidden ? 0.25 : 1;
  withItem(c, it, () => d.plan(c, it, view.s));
  c.globalAlpha = 1;
}
function drawWall(c, it) {
  const [a, b] = toS(it.x1, it.y1), [x2, y2] = toS(it.x2, it.y2);
  c.globalAlpha = it.hidden ? 0.3 : 1;
  c.lineCap = 'square';
  c.strokeStyle = '#08090b'; c.lineWidth = it.p.thick * view.s + 2;
  c.beginPath(); c.moveTo(a, b); c.lineTo(x2, y2); c.stroke();
  c.strokeStyle = it.p.color; c.lineWidth = Math.max(1.5, it.p.thick * view.s);
  c.beginPath(); c.moveTo(a, b); c.lineTo(x2, y2); c.stroke();
  c.lineCap = 'butt'; c.globalAlpha = 1;
}
function drawWallJoints() {}
function drawCone(c, it, active) {
  const p = pose(it), fov = camFov(it.p, p.focal);
  const L = 70, [sx, sy] = toS(p.x, p.y);
  const a1 = p.rot * DEG - fov.h / 2, a2 = p.rot * DEG + fov.h / 2;
  const col = it.p.color;
  const g = c.createRadialGradient(sx, sy, 0, sx, sy, L * view.s * 0.5);
  g.addColorStop(0, hexA(col, active ? 0.3 : 0.16)); g.addColorStop(1, hexA(col, 0));
  c.fillStyle = g;
  c.beginPath(); c.moveTo(sx, sy);
  c.lineTo(sx + Math.sin(a1) * L * view.s, sy - Math.cos(a1) * L * view.s);
  c.lineTo(sx + Math.sin(a2) * L * view.s, sy - Math.cos(a2) * L * view.s);
  c.closePath(); c.fill();
  c.strokeStyle = hexA(col, active ? 0.8 : 0.4); c.lineWidth = active ? 1.4 : 1;
  c.setLineDash(active ? [] : [5, 5]);
  for (const a of [a1, a2]) { c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + Math.sin(a) * L * view.s, sy - Math.cos(a) * L * view.s); c.stroke(); }
  c.setLineDash([]);
}
function drawBeam(c, it) {
  const p = pose(it), [sx, sy] = toS(p.x, p.y);
  const tl = Math.max(5, -it.p.tilt) * DEG;
  const L = Math.min(30, it.p.h / Math.tan(tl) + 4) * (0.4 + it.p.intensity / 160);
  const half = Math.min(it.p.beam, 160) / 2 * DEG, col = kelvinHex(it.p.kelvin);
  const g = c.createRadialGradient(sx, sy, 0, sx, sy, L * view.s);
  g.addColorStop(0, hexA(col, 0.04 + it.p.intensity / 600)); g.addColorStop(1, hexA(col, 0));
  c.fillStyle = g;
  c.beginPath(); c.moveTo(sx, sy);
  c.arc(sx, sy, L * view.s, p.rot * DEG - half - Math.PI / 2, p.rot * DEG + half - Math.PI / 2);
  c.closePath(); c.fill();
}
function drawTag(c, it) {
  const p = pose(it), [, d] = itemSize(it), [sx, sy] = toS(p.x, p.y);
  const isCam = it.type === 'camera';
  let txt = it.name;
  if (isCam) txt = `${it.name} · ${Math.round(p.focal ?? it.p.focal)}mm`;
  c.font = `600 ${isCam ? 11 : 10.5}px Inter, system-ui, sans-serif`;
  const tw = c.measureText(txt).width;
  const ty = sy + Math.max(14, (d / 2) * view.s + 12);
  c.fillStyle = 'rgba(10,10,12,.78)';
  c.beginPath(); c.roundRect(sx - tw / 2 - 6, ty - 8, tw + 12, 16, 8); c.fill();
  if (isCam) { c.strokeStyle = it.p.color; c.lineWidth = 1.2; c.stroke(); }
  c.fillStyle = isCam ? '#fff' : '#e9e6df'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(txt, sx, ty + 0.5);
}
function drawLabel(c, it) {
  const [sx, sy] = toS(it.x, it.y);
  c.font = `600 ${Math.max(9, it.p.size * view.s)}px "Space Grotesk", Inter, sans-serif`;
  c.fillStyle = it.p.color; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.globalAlpha = it.hidden ? 0.3 : 1;
  c.fillText(it.p.text, sx, sy); c.globalAlpha = 1;
}
function drawDim(c, x1, y1, x2, y2, hi, off = 0) {
  const [a, b] = toS(x1, y1), [e, f] = toS(x2, y2);
  const L = Math.hypot(x2 - x1, y2 - y1);
  const col = hi ? '#e8b04a' : '#cfd3da';
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(a, b); c.lineTo(e, f); c.stroke();
  const ang = Math.atan2(f - b, e - a), nx = -Math.sin(ang) * 5, ny = Math.cos(ang) * 5;
  for (const [px, py] of [[a, b], [e, f]]) { c.beginPath(); c.moveTo(px - nx, py - ny); c.lineTo(px + nx, py + ny); c.stroke(); }
  const txt = fmtLen(L, S.scene.settings.unit);
  c.font = '600 11px Inter, sans-serif';
  const tw = c.measureText(txt).width, mx = (a + e) / 2 - Math.sin(ang) * off, my = (b + f) / 2 + Math.cos(ang) * off;
  c.fillStyle = 'rgba(12,12,14,.9)'; c.beginPath(); c.roundRect(mx - tw / 2 - 5, my - 8, tw + 10, 16, 4); c.fill();
  c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, mx, my + 0.5);
}
function drawPaths(c) {
  for (const it of S.scene.items) {
    if (!it.keys || it.keys.length < 2) continue;
    const sel = it.id === S.sel;
    const col = it.type === 'camera' ? it.p.color : DEFS[it.type].cat === 'cast' ? it.p.color : '#e8b04a';
    c.strokeStyle = hexA(col.startsWith('#') ? col : '#e8b04a', sel ? 0.9 : 0.4);
    c.lineWidth = sel ? 2 : 1.2; c.setLineDash([6, 4]);
    c.beginPath();
    const steps = 60, t0 = it.keys[0].t, t1 = it.keys[it.keys.length - 1].t;
    for (let i = 0; i <= steps; i++) {
      const p = pose(it, t0 + (t1 - t0) * (i / steps)), [sx, sy] = toS(p.x, p.y);
      i ? c.lineTo(sx, sy) : c.moveTo(sx, sy);
    }
    c.stroke(); c.setLineDash([]);
    for (const k of it.keys) {
      const [sx, sy] = toS(k.x, k.y);
      c.fillStyle = Math.abs(k.t - S.time) < 0.04 ? '#e8b04a' : '#1b1c20';
      c.strokeStyle = hexA(col, 0.95); c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(sx, sy - 5); c.lineTo(sx + 5, sy); c.lineTo(sx, sy + 5); c.lineTo(sx - 5, sy); c.closePath(); c.fill(); c.stroke();
    }
  }
}
function drawLine180(c) {
  const st = S.scene.settings, A = getItem(st.lineA), B = getItem(st.lineB);
  if (!A || !B || A === B) return;
  const a = pose(A), b = pose(B);
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const [p1x, p1y] = toS(a.x - ux * 200, a.y - uy * 200), [p2x, p2y] = toS(b.x + ux * 200, b.y + uy * 200);
  c.strokeStyle = 'rgba(232,176,74,.75)'; c.lineWidth = 1.5; c.setLineDash([10, 6]);
  c.beginPath(); c.moveTo(p1x, p1y); c.lineTo(p2x, p2y); c.stroke(); c.setLineDash([]);
  const [mx, my] = toS((a.x + b.x) / 2, (a.y + b.y) / 2);
  c.save(); c.translate(mx, my); let ang = Math.atan2(dy, dx); if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI; c.rotate(ang);
  c.font = '700 10px Inter, sans-serif'; c.fillStyle = '#e8b04a'; c.textAlign = 'center'; c.fillText('180° LINE', 0, -7); c.restore();
}
function drawSelection(c) {
  const it = getItem(S.sel);
  if (!it) return;
  c.strokeStyle = '#e8b04a'; c.lineWidth = 1.5;
  if (it.x1 != null) {
    for (const [x, y] of [[it.x1, it.y1], [it.x2, it.y2]]) {
      const [sx, sy] = toS(x, y); c.fillStyle = '#141519'; c.beginPath(); c.arc(sx, sy, 6, 0, 7); c.fill(); c.stroke();
    }
    if (it.type === 'wall') drawDim(c, it.x1, it.y1, it.x2, it.y2, true, 16);
    return;
  }
  if (it.type === 'label') {
    const [sx, sy] = toS(it.x, it.y), w = it.p.text.length * it.p.size * 0.55 * view.s, h = it.p.size * 1.1 * view.s;
    c.setLineDash([4, 3]); c.strokeRect(sx - w / 2 - 4, sy - h / 2 - 2, w + 8, h + 4); c.setLineDash([]); return;
  }
  const [w, d] = itemSize(it);
  withItem(c, it, () => {
    c.lineWidth = 1.5 / view.s; c.setLineDash([4 / view.s, 3 / view.s]);
    c.strokeRect(-w / 2 - 3 / view.s, -d / 2 - 3 / view.s, w + 6 / view.s, d + 6 / view.s); c.setLineDash([]);
    c.beginPath(); c.moveTo(0, -d / 2 - 3 / view.s); c.lineTo(0, -d / 2 - (touch ? 40 : 22) / view.s); c.stroke();
  });
  const [hx, hy] = rotHandle(it), [sx, sy] = toS(hx, hy);
  c.fillStyle = '#e8b04a'; c.beginPath(); c.arc(sx, sy, touch ? 9 : 5.5, 0, 7); c.fill();
  c.strokeStyle = '#141519'; c.lineWidth = 1.5; c.stroke();
}

/* ------------------------------------------------------------------ */
/* Export plan as PNG                                                  */
/* ------------------------------------------------------------------ */
export function planPNG() {
  draw();
  return cv.toDataURL('image/png');
}
/* Draw an item's plan icon into a small canvas (used by the library). */
export function drawIcon(canvas, type) {
  const d = DEFS[type], c = canvas.getContext('2d');
  const r = window.devicePixelRatio || 1, size = canvas.width;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, size, size);
  const it = { type, name: '', p: structuredClone(d.defaults) };
  const [w, h] = d.size ? d.size(it) : [1, 1];
  let reach = Math.max(w, h);
  if (type === 'door') reach = 6.5;
  if (type === 'camera') reach = 2.6;
  if (type === 'cstand') reach = 4.6;
  const s = (size * 0.78) / reach;
  c.translate(size / 2, size / 2 + (type === 'door' ? s * 1.4 : type === 'cstand' ? s * 1.0 : 0));
  c.scale(s, s);
  d.plan(c, it, s / r);
}

import { uid, lerp, angLerp } from './util.js';
import { DEFS } from './catalog.js';

const KEY = 'sadman-studio-scene-v1';

export function newScene() {
  return {
    v: 1,
    name: 'Untitled scene',
    length: 12,
    items: [],
    shots: [],
    settings: { tod: 'day', floor: 'wood', lineA: '', lineB: '', unit: 'ft', activeCam: '' },
  };
}

export const S = {
  scene: newScene(),
  sel: '',
  time: 0,
  playing: false,
  loop: true,
  tool: 'select',
  undo: [],
  redo: [],
};

const subs = new Set();
export const on = (f) => subs.add(f);
export function emit(what = 'change') {
  subs.forEach((f) => f(what));
  if (what === 'change' || what === 'move') scheduleSave();
}

let saveT;
function scheduleSave() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(S.scene)); } catch (e) { console.warn('Autosave failed', e); }
  }, 500);
}
export function loadSaved() {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return JSON.parse(s);
  } catch (e) { /* ignore */ }
  return null;
}

export function checkpoint(snap) {
  S.undo.push(snap || JSON.stringify(S.scene));
  if (S.undo.length > 150) S.undo.shift();
  S.redo.length = 0;
}
export function undo() {
  if (!S.undo.length) return false;
  S.redo.push(JSON.stringify(S.scene));
  S.scene = JSON.parse(S.undo.pop());
  fixSel(); emit('change');
  return true;
}
export function redo() {
  if (!S.redo.length) return false;
  S.undo.push(JSON.stringify(S.scene));
  S.scene = JSON.parse(S.redo.pop());
  fixSel(); emit('change');
  return true;
}
function fixSel() { if (S.sel && !getItem(S.sel)) S.sel = ''; }

export function setScene(sc) {
  const base = newScene();
  S.scene = { ...base, ...sc, settings: { ...base.settings, ...(sc.settings || {}) } };
  S.scene.items = (S.scene.items || []).filter((i) => DEFS[i.type]);
  for (const it of S.scene.items) it.p = { ...DEFS[it.type].defaults, ...(it.p || {}) };
  S.sel = ''; S.time = 0; S.playing = false;
  emit('change');
}

export const getItem = (id) => S.scene.items.find((i) => i.id === id);
export const items = (pred) => S.scene.items.filter(pred);
export const cameras = () => S.scene.items.filter((i) => i.type === 'camera');
export const castMembers = () => S.scene.items.filter((i) => DEFS[i.type].cat === 'cast');

const CAST_NAMES = {
  man: ['AYAN', 'SAMI', 'LEO', 'OMAR', 'IMRAN', 'KABIR', 'RAFI', 'DEV'],
  woman: ['NORA', 'RIA', 'ZARA', 'MILA', 'TARA', 'LINA', 'ANIKA', 'SARA'],
  child: ['TINU', 'MIMI', 'ROBI', 'PUJA', 'NIKO', 'BELA'],
};
function autoName(type) {
  const d = DEFS[type];
  const taken = new Set(S.scene.items.map((i) => i.name));
  if (d.cat === 'cast') {
    const n = (CAST_NAMES[type] || []).find((n) => !taken.has(n));
    if (n) return n;
  }
  if (type === 'camera') {
    for (let i = 0; i < 26; i++) { const n = 'Cam ' + String.fromCharCode(65 + i); if (!taken.has(n)) return n; }
  }
  for (let i = 1; ; i++) { const n = `${d.label} ${i}`; if (!taken.has(n)) return n; }
}
const CAM_COLORS = ['#e5484d', '#3e8ef7', '#30a46c', '#f5a524', '#a855f7', '#14b8a6'];

export function makeItem(type, x, y, extra = {}) {
  const d = DEFS[type];
  const it = { id: uid(), type, name: autoName(type), x, y, rot: 0, p: structuredClone(d.defaults), keys: [], ...extra };
  if (type === 'camera') it.p.color = CAM_COLORS[cameras().length % CAM_COLORS.length];
  if (extra.p) it.p = { ...structuredClone(d.defaults), ...extra.p };
  return it;
}
export function addItem(type, x, y, extra) {
  checkpoint();
  const it = makeItem(type, x, y, extra);
  S.scene.items.push(it);
  S.sel = it.id;
  if (type === 'camera' && !getItem(S.scene.settings.activeCam)) S.scene.settings.activeCam = it.id;
  emit('change');
  return it;
}
export function removeItem(id) {
  const it = getItem(id);
  if (!it) return;
  checkpoint();
  S.scene.items = S.scene.items.filter((i) => i.id !== id);
  const st = S.scene.settings;
  if (st.lineA === id) st.lineA = '';
  if (st.lineB === id) st.lineB = '';
  if (st.activeCam === id) st.activeCam = cameras()[0]?.id || '';
  if (S.sel === id) S.sel = '';
  emit('change');
}
export function duplicateItem(id) {
  const it = getItem(id);
  if (!it) return;
  checkpoint();
  const c = structuredClone(it);
  c.id = uid();
  c.name = it.type === 'wall' || it.type === 'dim' ? it.name : autoName(it.type);
  const off = 2;
  if (c.x1 != null) { c.x1 += off; c.x2 += off; c.y1 += off; c.y2 += off; }
  else { c.x += off; c.y += off; c.keys = (c.keys || []).map((k) => ({ ...k, x: k.x + off, y: k.y + off })); }
  if (c.type === 'camera') c.p.color = CAM_COLORS[cameras().length % CAM_COLORS.length];
  S.scene.items.push(c);
  S.sel = c.id;
  emit('change');
}

/* ---------------- animation ---------------- */
export function pose(it, t = S.time) {
  const k = it.keys;
  if (!k || !k.length) return { x: it.x, y: it.y, rot: it.rot, focal: it.p?.focal };
  if (t <= k[0].t) return withFocal(it, k[0]);
  if (t >= k[k.length - 1].t) return withFocal(it, k[k.length - 1]);
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (t >= a.t && t <= b.t) {
      let u = (t - a.t) / (b.t - a.t || 1);
      u = u * u * (3 - 2 * u);
      const fa = a.focal ?? it.p?.focal, fb = b.focal ?? it.p?.focal;
      return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), rot: angLerp(a.rot, b.rot, u), focal: fa != null ? lerp(fa, fb, u) : undefined };
    }
  }
  return withFocal(it, k[0]);
}
function withFocal(it, k) { return { x: k.x, y: k.y, rot: k.rot, focal: k.focal ?? it.p?.focal }; }

export function upsertKey(it, k) {
  it.keys = it.keys || [];
  const i = it.keys.findIndex((q) => Math.abs(q.t - k.t) < 0.04);
  if (i >= 0) it.keys[i] = k; else it.keys.push(k);
  it.keys.sort((a, b) => a.t - b.t);
}
export function keyNow(it) {
  const cur = pose(it);
  const k = { t: +S.time.toFixed(2), x: cur.x, y: cur.y, rot: cur.rot };
  if (it.type === 'camera') k.focal = +(cur.focal ?? it.p.focal);
  upsertKey(it, k);
}
export function setTransform(it, patch) {
  if (it.keys && it.keys.length) {
    const cur = pose(it);
    const k = { t: +S.time.toFixed(2), x: cur.x, y: cur.y, rot: cur.rot, ...patch };
    if (it.type === 'camera') k.focal = +(patch.focal ?? cur.focal ?? it.p.focal);
    upsertKey(it, k);
  } else Object.assign(it, patch);
}
export function keyAtTime(it) {
  return (it.keys || []).findIndex((k) => Math.abs(k.t - S.time) < 0.04);
}

import { S, on, emit, checkpoint, getItem, cameras, castMembers, removeItem, duplicateItem, pose, setTransform, keyNow, keyAtTime, upsertKey, undo, redo, setScene, newScene } from './state.js';
import { DEFS, CATS } from './catalog.js';
import { centerWorld, placeNew, freeSpot, setTool, fitView, zoomBy, drawIcon, planPNG, finishWalls } from './plan.js';
import { activeCam, checks, snapshot, setMode, getMode, shotFor } from './viewfinder.js';
import { TEMPLATES } from './templates.js';
import { el, fmtLen, clamp, normAng, LENSES } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function initUI() {
  buildLibrary();
  buildToolbar();
  buildTopbar();
  buildTabs();
  buildViewfinderBar();
  buildTimeline();
  bindKeys();
  buildMobile();
  on((what) => {
    if (what !== 'time') renderSelBar();
    if (what === 'change' || what === 'select') { renderDetails(); renderInventory(); renderShots(); renderCamSelect(); }
    if (what === 'move' || what === 'time') updateDetailValues();
    if (what === 'tool') renderToolbar();
    renderTimeline();
    scheduleChecks();
    $('#scene-name').value = S.scene.name;
    $('#plan-empty').classList.toggle('on', !S.scene.items.length && S.tool === 'select');
    if (what === 'time' || what === 'move') { const ac = activeCam(); $('#vf-lens').textContent = ac ? Math.round(pose(ac).focal ?? ac.p.focal) + 'mm' : '—'; }
    $('#btn-undo').disabled = !S.undo.length; $('#btn-redo').disabled = !S.redo.length;
  });
}

/* ------------------------------------------------------------------ */
/* Library                                                             */
/* ------------------------------------------------------------------ */
function buildLibrary() {
  const lib = $('#library-list');
  const open = new Set(JSON.parse(localStorage.getItem('ss-lib-open') || '["cast","camera","light"]'));
  for (const [cat, label] of CATS) {
    const types = Object.values(DEFS).filter((d) => d.cat === cat && !d.special);
    const grid = el('div', { class: 'lib-grid' });
    if (cat === 'set') grid.append(toolTile('wall', 'Draw walls', 'W'));
    for (const d of types) {
      const cv = el('canvas', { width: 112, height: 112 });
      const tile = el('button', { class: 'lib-tile', draggable: 'true', title: `Add ${d.label} — click or drag onto the plan` }, cv, el('span', {}, d.label));
      tile.addEventListener('click', () => {
        let [x, y] = centerWorld();
        const cast = castMembers();
        if (d.type === 'camera' && cast.length) {
          // step back from the most recently added actor, offset per camera so they don't stack
          const p = pose(cast[cast.length - 1]), n = cameras().length;
          const ang = [0, -35, 35, -70, 70, 180][n % 6] * Math.PI / 180;
          x = p.x + Math.sin(ang) * 9; y = p.y + Math.cos(ang) * 9;
        } else if (d.cat === 'light' && cast.length) {
          const p = pose(cast[cast.length - 1]), a = Math.random() * Math.PI * 2;
          x = p.x + Math.cos(a) * 7; y = p.y + Math.sin(a) * 7;
        } else { x += (Math.random() - 0.5) * 4; y += (Math.random() - 0.5) * 4; }
        [x, y] = freeSpot(d.type, x, y);
        placeNew(d.type, x, y);
        if (isMobile()) { setView('plan'); toast(`${d.label} added — drag it into place`); }
      });
      tile.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-sadman', d.type); e.dataTransfer.effectAllowed = 'copy'; });
      grid.append(tile);
      requestAnimationFrame(() => drawIcon(cv, d.type));
    }
    const sec = el('section', { class: 'lib-sec' + (open.has(cat) ? ' open' : '') },
      el('button', { class: 'lib-head', onclick: (e) => { const s = e.currentTarget.parentElement; s.classList.toggle('open'); s.classList.contains('open') ? open.add(cat) : open.delete(cat); localStorage.setItem('ss-lib-open', JSON.stringify([...open])); } },
        el('span', { class: 'chev' }, '›'), label, el('span', { class: 'count' }, String(types.length + (cat === 'set' ? 1 : 0)))),
      grid);
    lib.append(sec);
  }
}
function toolTile(tool, label, key) {
  const b = el('button', { class: 'lib-tile tool-tile', title: `${label} (${key})`, onclick: () => { setTool(tool); if (isMobile()) setView('plan'); } },
    el('div', { class: 'tile-ico', html: '<svg viewBox="0 0 40 40"><path d="M6 32 L6 10 L30 10 L30 24" fill="none" stroke="#e7e1d7" stroke-width="4" stroke-linecap="square"/><circle cx="30" cy="24" r="3" fill="#e8b04a"/></svg>' }),
    el('span', {}, label));
  return b;
}

/* ------------------------------------------------------------------ */
/* Plan toolbar                                                        */
/* ------------------------------------------------------------------ */
const TOOLS = [
  ['select', 'Select', 'V', 'M5 3l12 6-5 1.5L9.5 16z'],
  ['wall', 'Walls', 'W', 'M3 16V4h14v8'],
  ['measure', 'Measure', 'M', 'M2 14L14 2l4 4L6 18zM6 10l2 2M9 7l2 2M12 4l2 2'],
  ['label', 'Label', 'L', 'M4 4h12M10 4v13'],
];
function buildToolbar() {
  const tb = $('#plan-tools');
  for (const [t, label, key, path] of TOOLS) {
    tb.append(el('button', { class: 'tool', 'data-tool': t, title: `${label} (${key})`, onclick: () => setTool(t) },
      el('i', { class: 'ti', html: `<svg viewBox="0 0 20 20"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>` }),
      el('span', {}, label), el('kbd', {}, key)));
  }
  $('#zoom-in').onclick = () => zoomBy(1.25);
  $('#zoom-out').onclick = () => zoomBy(0.8);
  $('#zoom-fit').onclick = fitView;
  renderToolbar();
}
function renderToolbar() {
  $$('#plan-tools .tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === S.tool));
  const hint = { select: 'Drag to move · drag the gold dot to rotate · Alt-drag to duplicate · scroll to zoom · drag empty space to pan', wall: 'Click to place corners · Shift locks angles · double-click, Enter or right-click to finish', measure: 'Drag to measure a distance', label: 'Click where the label should go' }[S.tool];
  $('#plan-hint').textContent = hint;
}

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */
function download(name, url) { const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); }
const safeName = () => (S.scene.name || 'scene').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'scene';

function buildTopbar() {
  const nameIn = $('#scene-name');
  let snap = null;
  nameIn.addEventListener('focus', () => (snap = JSON.stringify(S.scene)));
  nameIn.addEventListener('change', () => { checkpoint(snap); S.scene.name = nameIn.value || 'Untitled scene'; emit('change'); });
  $('#logo').onclick = showWelcome;
  $('#btn-undo').onclick = undo;
  $('#btn-redo').onclick = redo;
  $('#btn-board').onclick = showStoryboard;
  $('#btn-help').onclick = showHelp;
  const menu = $('#file-menu');
  $('#btn-file').onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
  document.addEventListener('click', () => menu.classList.remove('open'));
  const actions = {
    new: () => { if (S.scene.items.length && !confirm('Start a new empty scene? Your current scene will be replaced (you can Undo).')) return; checkpoint(); setScene(newScene()); fitView(); },
    open: () => $('#file-input').click(),
    save: () => download(safeName() + '.sadman.json', URL.createObjectURL(new Blob([JSON.stringify(S.scene, null, 1)], { type: 'application/json' }))),
    png: () => download(safeName() + '-plan.png', planPNG()),
    still: () => { const c = activeCam(); if (!c) return toast('Add a camera first'); download(`${safeName()}-${c.name.replace(/\s+/g, '')}.jpg`, snapshot(c, 1920)); },
    board: showStoryboard,
    tpl_living: () => loadTemplate('living'),
    tpl_interview: () => loadTemplate('interview'),
    tpl_street: () => loadTemplate('street'),
  };
  $$('#file-menu [data-act]').forEach((b) => (b.onclick = () => { menu.classList.remove('open'); actions[b.dataset.act](); }));
  $('#file-input').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const data = JSON.parse(await f.text()); checkpoint(); setScene(data); fitView(); toast(`Opened “${S.scene.name}”`); }
    catch (err) { alert('That file could not be read as a Sadman Studio scene.'); }
    e.target.value = '';
  });
}
export function loadTemplate(key) {
  if (S.scene.items.length && !confirm('Load this template? It replaces the current scene (you can Undo).')) return;
  checkpoint();
  const tpl = TEMPLATES[key]();
  const plan = tpl._shots || [];
  delete tpl._shots;
  setScene(tpl);
  setTimeout(() => {
    fitView();
    for (const s of plan) {
      const c = getItem(s.cam); if (!c) continue;
      S.time = s.t;
      const sz = shotFor(c), p = pose(c);
      S.scene.shots.push({ id: Math.random().toString(36).slice(2, 9), cam: c.id, camName: c.name, color: c.p.color, focal: Math.round(p.focal ?? c.p.focal), aspect: c.p.aspect, size: sz ? sz[0] : '—', subject: sz ? sz[2] : '', t: s.t, note: s.note, thumb: snapshot(c, 400) });
    }
    S.time = 0;
    emit('change');
  }, 60);
  toast('Template loaded — Undo brings back what you had');
}

/* ------------------------------------------------------------------ */
/* Right tabs                                                          */
/* ------------------------------------------------------------------ */
function buildTabs() {
  $$('.tab').forEach((t) => (t.onclick = () => {
    $$('.tab').forEach((x) => x.classList.toggle('on', x === t));
    $$('.tab-page').forEach((p) => p.classList.toggle('on', p.id === t.dataset.page));
  }));
}

/* ------------------------------------------------------------------ */
/* Details panel                                                       */
/* ------------------------------------------------------------------ */
let editSnap = null;
function beginEdit() { editSnap = JSON.stringify(S.scene); }
function endEdit() { if (editSnap && editSnap !== JSON.stringify(S.scene)) checkpoint(editSnap); editSnap = null; emit('change'); }

function field(label, input, extra) { return el('label', { class: 'fld' }, el('span', { class: 'fl' }, label), input, extra || null); }
function bindInput(inp, get, set, opts = {}) {
  inp.addEventListener('focus', beginEdit);
  inp.addEventListener('pointerdown', () => { if (!editSnap) beginEdit(); });
  inp.addEventListener('input', () => { set(inp.value); emit(opts.live || 'move'); });
  inp.addEventListener('change', () => { set(inp.value); endEdit(); });
  inp._get = get;
  return inp;
}
const unit = () => S.scene.settings.unit;
const toDisp = (ft) => (unit() === 'm' ? +(ft * 0.3048).toFixed(2) : +(+ft).toFixed(2));
const fromDisp = (v) => (unit() === 'm' ? +v / 0.3048 : +v);

function renderDetails() {
  const box = $('#details');
  box.innerHTML = '';
  const it = getItem(S.sel);
  if (!it) return renderSceneDetails(box);
  const d = DEFS[it.type];
  const head = el('div', { class: 'det-head' },
    el('div', { class: 'det-type' }, d.label),
    el('input', { class: 'det-name', value: it.name, 'aria-label': 'Name' }));
  const nameIn = head.querySelector('input');
  bindInput(nameIn, () => it.name, (v) => (it.name = v || d.label), { live: 'props' });
  box.append(head);

  const grid = el('div', { class: 'fld-grid' });
  if (it.x1 == null && it.type !== 'label') {
    const px = numIn(0.1), py = numIn(0.1), pr = numIn(1);
    bindInput(px, () => toDisp(pose(it).x), (v) => setTransform(it, { x: fromDisp(v) }));
    bindInput(py, () => toDisp(pose(it).y), (v) => setTransform(it, { y: fromDisp(v) }));
    bindInput(pr, () => Math.round(pose(it).rot), (v) => setTransform(it, { rot: normAng(+v) }));
    grid.append(field('X', px, el('i', {}, unit())), field('Y', py, el('i', {}, unit())), field('Rotate', pr, el('i', {}, '°')));
  } else if (it.type === 'label') {
    const px = numIn(0.1), py = numIn(0.1);
    bindInput(px, () => toDisp(it.x), (v) => (it.x = fromDisp(v)));
    bindInput(py, () => toDisp(it.y), (v) => (it.y = fromDisp(v)));
    grid.append(field('X', px, el('i', {}, unit())), field('Y', py, el('i', {}, unit())));
  } else {
    const len = Math.hypot(it.x2 - it.x1, it.y2 - it.y1);
    const li = numIn(0.1);
    bindInput(li, () => toDisp(Math.hypot(it.x2 - it.x1, it.y2 - it.y1)), (v) => {
      const L = Math.max(0.1, fromDisp(v)), cur = Math.hypot(it.x2 - it.x1, it.y2 - it.y1) || 1;
      it.x2 = it.x1 + ((it.x2 - it.x1) / cur) * L; it.y2 = it.y1 + ((it.y2 - it.y1) / cur) * L;
    });
    grid.append(field('Length', li, el('i', {}, unit())));
    void len;
  }
  box.append(grid);

  const props = el('div', { class: 'fld-list' });
  for (const f of d.fields) props.append(propField(it, f));
  box.append(props);

  if (it.type === 'camera') {
    const sz = shotFor(it);
    box.append(el('div', { class: 'det-note' }, sz ? `Framing ${sz[2]}: ${sz[1]} (${sz[0]})` : 'No cast in frame yet'));
  }
  if (d.cat === 'cast') {
    const st = S.scene.settings;
    const inLine = st.lineA === it.id || st.lineB === it.id;
    box.append(el('button', { class: 'btn ghost wide', onclick: () => {
      checkpoint();
      if (inLine) { if (st.lineA === it.id) st.lineA = ''; if (st.lineB === it.id) st.lineB = ''; }
      else if (!st.lineA || !getItem(st.lineA)) st.lineA = it.id; else st.lineB = it.id;
      emit('change');
    } }, inLine ? 'Remove from 180° line' : 'Use for 180° line'));
  }

  const actions = el('div', { class: 'det-actions' });
  if (it.type === 'camera') actions.append(el('button', { class: 'btn', onclick: () => { S.scene.settings.activeCam = it.id; setMode('cam'); renderVfMode(); emit('select'); if (isMobile()) setView('vf'); } }, 'Look through'));
  if (d.anim) actions.append(el('button', { class: 'btn', title: 'Record position at the playhead (K)', onclick: () => { checkpoint(); keyNow(it); emit('change'); } }, '◆ Set key'));
  actions.append(
    el('button', { class: 'btn', title: 'Hide or show', onclick: () => { checkpoint(); it.hidden = !it.hidden; emit('change'); } }, it.hidden ? 'Show' : 'Hide'),
    el('button', { class: 'btn', title: 'Duplicate (Ctrl+D)', onclick: () => duplicateItem(it.id) }, 'Duplicate'),
    el('button', { class: 'btn danger', title: 'Delete (Del)', onclick: () => removeItem(it.id) }, 'Delete'),
  );
  box.append(actions);
  if (it.keys?.length) {
    box.append(el('div', { class: 'det-note' }, `${it.keys.length} key${it.keys.length > 1 ? 's' : ''} — dragging this item at a new time adds a key there.`),
      el('button', { class: 'btn ghost wide', onclick: () => { checkpoint(); const p = pose(it); it.x = p.x; it.y = p.y; it.rot = p.rot; it.keys = []; emit('change'); } }, 'Clear animation'));
  }
  updateDetailValues();
}
function numIn(step) { return el('input', { type: 'number', step }); }
function propField(it, f) {
  const cur = it.p[f.key];
  const set = (v) => {
    let val = v;
    if (f.kind === 'num') { if (v === '' || isNaN(+v)) return; val = f.len ? fromDisp(v) : +v; }
    else if (f.kind === 'range') val = +v;
    else if (f.kind === 'sel' && typeof DEFS[it.type].defaults[f.key] === 'number') val = +v;
    it.p[f.key] = val;
    if (f.key === 'focal' && it.keys?.length) setTransform(it, { focal: val });
  };
  let inp;
  if (f.kind === 'sel') {
    inp = el('select', {}, f.options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return el('option', { value: v }, l); }));
    bindInput(inp, () => (f.key === 'focal' ? String(Math.round(pose(it).focal ?? it.p.focal)) : String(it.p[f.key])), set, { live: 'props' });
    return field(f.label, inp);
  }
  if (f.kind === 'color') { inp = el('input', { type: 'color' }); bindInput(inp, () => it.p[f.key], set, { live: 'props' }); return field(f.label, inp); }
  if (f.kind === 'text') { inp = el('input', { type: 'text' }); bindInput(inp, () => it.p[f.key], set, { live: 'props' }); return field(f.label, inp); }
  if (f.kind === 'range') {
    inp = el('input', { type: 'range', min: f.min, max: f.max, step: f.step });
    const out = el('output', {}, cur + f.suffix);
    bindInput(inp, () => it.p[f.key], (v) => { set(v); out.textContent = v + f.suffix; }, { live: 'props' });
    inp._out = () => (out.textContent = it.p[f.key] + f.suffix);
    return field(f.label, inp, out);
  }
  inp = el('input', { type: 'number', step: f.len && unit() === 'm' ? 0.05 : f.step, min: f.len ? toDisp(f.min) : f.min, max: f.len ? toDisp(f.max) : f.max });
  bindInput(inp, () => (f.len ? toDisp(it.p[f.key]) : it.p[f.key]), set, { live: 'props' });
  return field(f.label, inp, f.len ? el('i', {}, unit()) : null);
}
function updateDetailValues() {
  $$('#details input, #details select').forEach((i) => {
    if (i === document.activeElement || !i._get) return;
    i.value = i._get();
    if (i._out) i._out();
  });
}
function renderSceneDetails(box) {
  const sc = S.scene, st = sc.settings;
  box.append(el('div', { class: 'det-head' }, el('div', { class: 'det-type' }, 'Scene'), el('div', { class: 'det-hint' }, 'Select anything on the plan to edit it.')));
  const name = el('input', { type: 'text' }); bindInput(name, () => sc.name, (v) => (sc.name = v || 'Untitled scene'), { live: 'props' });
  const len = el('input', { type: 'number', min: 1, max: 600, step: 1 }); bindInput(len, () => sc.length, (v) => (sc.length = clamp(+v || 12, 1, 600)), { live: 'time' });
  const tod = sel([['day', 'Day'], ['golden', 'Golden hour'], ['night', 'Night'], ['studio', 'Studio (black)']]); bindInput(tod, () => st.tod, (v) => (st.tod = v), { live: 'props' });
  const floor = sel([['wood', 'Wood'], ['concrete', 'Concrete'], ['tile', 'Tile'], ['carpet', 'Carpet'], ['grass', 'Grass'], ['asphalt', 'Asphalt'], ['black', 'Black stage']]); bindInput(floor, () => st.floor, (v) => (st.floor = v), { live: 'props' });
  const units = sel([['ft', 'Feet'], ['m', 'Metres']]); bindInput(units, () => st.unit, (v) => (st.unit = v), { live: 'props' });
  const castOpts = [['', '—'], ...castMembers().map((c) => [c.id, c.name])];
  const la = sel(castOpts), lb = sel(castOpts);
  bindInput(la, () => st.lineA, (v) => (st.lineA = v), { live: 'props' });
  bindInput(lb, () => st.lineB, (v) => (st.lineB = v), { live: 'props' });
  box.append(el('div', { class: 'fld-list' },
    field('Scene', name), field('Length', len, el('i', {}, 's')),
    el('h4', {}, 'Look'), field('Time of day', tod), field('Floor', floor), field('Units', units),
    el('h4', {}, '180° line'), field('Between', la), field('And', lb)));
  const n = sc.items.length;
  box.append(el('div', { class: 'det-note' }, n ? `${n} item${n > 1 ? 's' : ''} on the plan · ${cameras().length} camera${cameras().length === 1 ? '' : 's'} · ${sc.shots.length} shot${sc.shots.length === 1 ? '' : 's'}` : 'Empty plan — add cast, a camera and some lights from the library, or load a template from File.'));
  updateDetailValues();
}
function sel(opts) { return el('select', {}, opts.map(([v, l]) => el('option', { value: v }, l))); }

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */
function renderInventory() {
  const box = $('#inventory');
  box.innerHTML = '';
  const its = S.scene.items.filter((i) => i.type !== 'dim');
  $('#inv-count').textContent = its.length;
  if (!its.length) { box.append(el('div', { class: 'empty-note' }, 'Nothing on the plan yet.')); return; }
  const groups = {};
  for (const it of its) { const c = it.type === 'wall' || it.type === 'label' ? 'notes' : DEFS[it.type].cat; (groups[c] = groups[c] || []).push(it); }
  const names = Object.fromEntries([...CATS, ['notes', 'Walls & labels']]);
  for (const [cat, list] of Object.entries(groups)) {
    box.append(el('div', { class: 'inv-cat' }, names[cat] || cat, el('span', {}, String(list.length))));
    for (const it of list) {
      const dot = it.type === 'camera' || DEFS[it.type].cat === 'cast' ? it.p.color : null;
      box.append(el('div', { class: 'inv-row' + (it.id === S.sel ? ' on' : '') + (it.hidden ? ' hid' : ''), onclick: () => { S.sel = it.id; if (it.type === 'camera') S.scene.settings.activeCam = it.id; emit('select'); } },
        el('i', { class: 'dot', style: dot ? `background:${dot}` : '' }),
        el('span', {}, it.type === 'label' ? `“${it.p.text}”` : it.name),
        el('button', { class: 'eye', title: it.hidden ? 'Show' : 'Hide', onclick: (e) => { e.stopPropagation(); checkpoint(); it.hidden = !it.hidden; emit('change'); }, html: it.hidden ? '<svg viewBox="0 0 20 20"><path d="M3 3l14 14M8 5.5A8 8 0 0 1 18 10a9 9 0 0 1-2.5 3M12.5 14.5A8 8 0 0 1 2 10a9 9 0 0 1 3-3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' : '<svg viewBox="0 0 20 20"><path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="10" r="2.5" fill="currentColor"/></svg>' })));
    }
  }
}

/* ------------------------------------------------------------------ */
/* Viewfinder bar                                                      */
/* ------------------------------------------------------------------ */
function buildViewfinderBar() {
  $('#vf-cam').addEventListener('change', (e) => { S.scene.settings.activeCam = e.target.value; setMode('cam'); renderVfMode(); emit('select'); });
  $('#vf-mode-cam').onclick = () => { setMode('cam'); renderVfMode(); };
  $('#vf-mode-orbit').onclick = () => { setMode('orbit'); renderVfMode(); };
  $('#vf-thirds').onclick = (e) => { $('.vf-thirds').classList.toggle('on'); e.currentTarget.classList.toggle('on'); };
  $('#vf-shot').onclick = addShot;
  const stepLens = (dir) => {
    const c = activeCam(); if (!c) return toast('Add a camera first');
    const cur = Math.round(pose(c).focal ?? c.p.focal);
    const next = dir > 0 ? LENSES.find((l) => l > cur) : [...LENSES].reverse().find((l) => l < cur);
    if (!next) return;
    checkpoint(); c.p.focal = next; if (c.keys?.length) setTransform(c, { focal: next });
    emit('change');
  };
  $('#vf-lens-down').onclick = () => stepLens(-1);
  $('#vf-lens-up').onclick = () => stepLens(1);
  $('#vf-full').onclick = () => document.body.classList.toggle('vf-full');
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('vf-full'); });
  renderVfMode();
}
function renderVfMode() {
  $('#vf-mode-cam').classList.toggle('on', getMode() === 'cam');
  $('#vf-mode-orbit').classList.toggle('on', getMode() === 'orbit');
}
function renderCamSelect() {
  const s = $('#vf-cam'), cams = cameras(), ac = activeCam();
  s.innerHTML = '';
  if (!cams.length) s.append(el('option', { value: '' }, 'No cameras'));
  for (const c of cams) s.append(el('option', { value: c.id }, c.name));
  s.value = ac?.id || '';
  s.disabled = !cams.length;
  $('#vf-lens').textContent = ac ? Math.round(pose(ac).focal ?? ac.p.focal) + 'mm' : '—';
}

/* ------------------------------------------------------------------ */
/* Shots & storyboard                                                  */
/* ------------------------------------------------------------------ */
function addShot() {
  const c = activeCam();
  if (!c) return toast('Add a camera first');
  const sz = shotFor(c), p = pose(c);
  checkpoint();
  S.scene.shots.push({
    id: Math.random().toString(36).slice(2, 9), cam: c.id, camName: c.name, color: c.p.color,
    focal: Math.round(p.focal ?? c.p.focal), aspect: c.p.aspect, size: sz ? sz[0] : '—', subject: sz ? sz[2] : '',
    t: +S.time.toFixed(2), note: '', thumb: snapshot(c, 400),
  });
  emit('change');
  $$('.tab').find((t) => t.dataset.page === 'page-shots').click();
  toast(`Shot ${S.scene.shots.length} added from ${c.name}`);
}
function renderShots() {
  const box = $('#shots');
  const list = S.scene.shots;
  $('#shot-count').textContent = list.length;
  box.innerHTML = '';
  box.append(el('div', { class: 'shots-bar' },
    el('button', { class: 'btn primary', onclick: addShot }, '+ Add shot from viewfinder'),
    el('button', { class: 'btn', onclick: showStoryboard, disabled: !list.length }, 'Storyboard')));
  if (!list.length) { box.append(el('div', { class: 'empty-note' }, 'Frame a shot in the viewfinder, then add it here. Shots become your storyboard.')); return; }
  list.forEach((sh, i) => {
    const note = el('textarea', { rows: 2, placeholder: 'What happens in this shot…' }); note.value = sh.note;
    let snap; note.addEventListener('focus', () => (snap = JSON.stringify(S.scene)));
    note.addEventListener('change', () => { checkpoint(snap); sh.note = note.value; emit('props'); });
    box.append(el('div', { class: 'shot' },
      el('div', { class: 'shot-thumb', onclick: () => { S.time = sh.t; if (getItem(sh.cam)) { S.scene.settings.activeCam = sh.cam; setMode('cam'); renderVfMode(); } emit('select'); } },
        el('img', { src: sh.thumb, alt: `Shot ${i + 1}` }), el('b', {}, String(i + 1))),
      el('div', { class: 'shot-body' },
        el('div', { class: 'shot-meta' }, el('span', { class: 'chip', style: `--c:${sh.color}` }, sh.camName), el('span', {}, `${sh.focal}mm`), el('span', {}, sh.size), sh.subject ? el('span', { class: 'muted' }, sh.subject) : null, el('span', { class: 'muted' }, `@ ${sh.t.toFixed(1)}s`)),
        note,
        el('div', { class: 'shot-actions' },
          el('button', { title: 'Move up', disabled: i === 0, onclick: () => moveShot(i, -1) }, '↑'),
          el('button', { title: 'Move down', disabled: i === list.length - 1, onclick: () => moveShot(i, 1) }, '↓'),
          el('button', { title: 'Re-capture from this camera now', onclick: () => { const c = getItem(sh.cam); if (!c) return toast('That camera was deleted'); checkpoint(); sh.thumb = snapshot(c, 400); const sz = shotFor(c); sh.size = sz ? sz[0] : '—'; sh.subject = sz ? sz[2] : ''; sh.focal = Math.round(pose(c).focal ?? c.p.focal); sh.t = +S.time.toFixed(2); emit('change'); } }, '⟳'),
          el('button', { title: 'Delete shot', class: 'danger', onclick: () => { checkpoint(); list.splice(i, 1); emit('change'); } }, '✕')))));
  });
}
function moveShot(i, d) { const l = S.scene.shots; checkpoint(); [l[i], l[i + d]] = [l[i + d], l[i]]; emit('change'); }

function modal(title, body, cls = '') {
  const m = el('div', { class: 'modal-back', onclick: (e) => { if (e.target === m) m.remove(); } },
    el('div', { class: 'modal ' + cls },
      el('div', { class: 'modal-head' }, el('h2', {}, title), el('button', { class: 'x', onclick: () => m.remove(), 'aria-label': 'Close' }, '✕')),
      body));
  document.body.append(m);
  const esc = (e) => { if (e.key === 'Escape') { m.remove(); window.removeEventListener('keydown', esc); } };
  window.addEventListener('keydown', esc);
  return m;
}
function showStoryboard() {
  const shots = S.scene.shots;
  if (!shots.length) return toast('No shots yet — add some from the viewfinder');
  const grid = el('div', { class: 'board' }, shots.map((sh, i) => el('figure', {},
    el('div', { class: 'board-img' }, el('img', { src: sh.thumb }), el('b', {}, String(i + 1))),
    el('figcaption', {}, el('div', { class: 'board-meta' }, `${sh.camName} · ${sh.focal}mm · ${sh.size}${sh.subject ? ' · ' + sh.subject : ''}`), el('div', {}, sh.note || ' ')))));
  const body = el('div', { class: 'board-wrap' },
    el('div', { class: 'board-title' }, el('div', {}, el('small', {}, 'SADMAN STUDIO · STORYBOARD'), el('h3', {}, S.scene.name)), el('div', { class: 'muted' }, `${shots.length} shots · ${new Date().toLocaleDateString()}`)),
    grid);
  const m = modal('Storyboard', el('div', {}, el('div', { class: 'modal-tools' }, el('button', { class: 'btn primary', onclick: () => { document.body.classList.add('printing-board'); window.print(); setTimeout(() => document.body.classList.remove('printing-board'), 500); } }, 'Print / Save as PDF')), body), 'wide board-modal');
  m.classList.add('board-back');
}

/* ------------------------------------------------------------------ */
/* Checks                                                              */
/* ------------------------------------------------------------------ */
let checkT;
function scheduleChecks() { clearTimeout(checkT); checkT = setTimeout(renderChecks, 150); }
function renderChecks() {
  const list = checks();
  const box = $('#checks');
  const issues = list.filter((c) => c.lvl === 'warn' || c.lvl === 'bad');
  const badge = $('#check-count');
  badge.textContent = issues.length; badge.classList.toggle('alert', issues.length > 0);
  box.innerHTML = '';
  if (!list.length) { box.append(el('div', { class: 'empty-note' }, cameras().length ? 'No problems found.' : 'Add a camera to run frame checks. Pick two cast members in Scene details to watch the 180° line.')); return; }
  const icon = { bad: '⛔', warn: '⚠', info: 'ℹ', ok: '✓' };
  for (const c of list) box.append(el('div', { class: 'check ' + c.lvl, onclick: () => { if (c.id) { S.sel = c.id; S.scene.settings.activeCam = c.id; emit('select'); } } }, el('span', { class: 'ci' }, icon[c.lvl]), el('span', {}, c.text)));
}

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */
let keyDrag = null;
function buildTimeline() {
  $('#tl-play').onclick = togglePlay;
  $('#tl-key').onclick = () => { const it = getItem(S.sel); if (!it || !DEFS[it.type].anim) return toast('Select an actor, camera or car to set a key'); checkpoint(); keyNow(it); emit('change'); };
  $('#tl-delkey').onclick = () => { const it = getItem(S.sel); if (!it) return; const i = keyAtTime(it); if (i < 0) return toast('No key at the playhead for this item'); checkpoint(); const p = pose(it); it.keys.splice(i, 1); if (!it.keys.length) { it.x = p.x; it.y = p.y; it.rot = p.rot; } emit('change'); };
  const loop = $('#tl-loop'); loop.checked = S.loop; loop.onchange = () => (S.loop = loop.checked);
  const len = $('#tl-len');
  let snap; len.addEventListener('focus', () => (snap = JSON.stringify(S.scene)));
  len.addEventListener('change', () => { checkpoint(snap); S.scene.length = clamp(+len.value || 12, 1, 600); emit('change'); });
  new ResizeObserver(() => renderTimeline()).observe($('#tl-ruler'));
  const area = $('#tl-area');
  const scrub = (e) => { const r = $('#tl-ruler').getBoundingClientRect(); S.time = clamp(((e.clientX - r.left) / r.width) * S.scene.length, 0, S.scene.length); emit('time'); };
  area.addEventListener('pointerdown', (e) => {
    if (e.target.classList.contains('kd')) return;
    scrub(e);
    const mv = (ev) => scrub(ev), up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  window.addEventListener('pointermove', (e) => {
    if (!keyDrag) return;
    const r = $('#tl-ruler').getBoundingClientRect();
    const t = +clamp(((e.clientX - r.left) / r.width) * S.scene.length, 0, S.scene.length).toFixed(2);
    if (!keyDrag.moved) { checkpoint(keyDrag.snap); keyDrag.moved = true; }
    keyDrag.k.t = t; keyDrag.it.keys.sort((a, b) => a.t - b.t); S.time = t; emit('time');
  });
  window.addEventListener('pointerup', () => { if (keyDrag?.moved) emit('change'); keyDrag = null; });
}
export function togglePlay() {
  S.playing = !S.playing;
  if (S.playing && S.time >= S.scene.length - 0.01) S.time = 0;
  emit('time');
}
function renderTimeline() {
  $('#tl-play').textContent = S.playing ? 'Pause' : 'Play';
  $('#tl-play').classList.toggle('on', S.playing);
  $('#tl-time').textContent = S.time.toFixed(1) + 's';
  const len = $('#tl-len'); if (document.activeElement !== len) len.value = S.scene.length;
  const L = S.scene.length;
  const ruler = $('#tl-ruler');
  const rw = ruler.clientWidth || 300;
  const step = [1, 2, 5, 10, 15, 30, 60, 120].find((st) => rw / (L / st) >= 34) || 120;
  const sig = L + ':' + step;
  if (ruler.dataset.sig !== sig) {
    ruler.dataset.sig = sig; ruler.innerHTML = '';
    for (let t = 0; t <= L + 1e-6; t += step) ruler.append(el('span', { style: `left:${(t / L) * 100}%` }, t + 's'));
  }
  const rows = $('#tl-rows');
  const anim = S.scene.items.filter((i) => DEFS[i.type].anim);
  // rebuild rows only when their content changed (not on every playback frame)
  const rsig = JSON.stringify([L, S.sel, anim.map((i) => [i.id, i.name, i.p.color, i.keys])]);
  if (rows.dataset.sig !== rsig) {
    rows.dataset.sig = rsig;
    rows.innerHTML = '';
    if (!anim.length) rows.append(el('div', { class: 'tl-empty' }, 'Add an actor, camera or car to animate it. Move it, press ◆ Set key, move the playhead, move it again.'));
    for (const it of anim) {
      const col = it.p.color || '#e8b04a';
      const row = el('div', { class: 'tl-row' + (it.id === S.sel ? ' on' : '') },
        el('div', { class: 'tl-name', onclick: () => { S.sel = it.id; emit('select'); } }, el('i', { class: 'dot', style: `background:${col}` }), it.name));
      const track = el('div', { class: 'tl-track' });
      const ks = it.keys || [];
      if (ks.length > 1) track.append(el('div', { class: 'tl-span', style: `left:${(ks[0].t / L) * 100}%;width:${((ks[ks.length - 1].t - ks[0].t) / L) * 100}%;background:${col}` }));
      for (const k of ks) {
        const kd = el('div', { class: 'kd', style: `left:${(k.t / L) * 100}%;--c:${col}`, title: `${k.t.toFixed(2)}s — drag to retime` });
        kd._t = () => k.t;
        kd.addEventListener('pointerdown', (e) => { e.stopPropagation(); S.sel = it.id; S.time = k.t; keyDrag = { it, k, snap: JSON.stringify(S.scene), moved: false }; emit('select'); });
        track.append(kd);
      }
      row.append(track);
      rows.append(row);
    }
  }
  rows.querySelectorAll('.kd').forEach((kd) => kd.classList.toggle('cur', Math.abs(kd._t() - S.time) < 0.04));
  $('#tl-head').style.left = `calc(var(--tl-name) + (100% - var(--tl-name) - 8px) * ${S.time / L})`;
}

/* ------------------------------------------------------------------ */
/* Keyboard                                                            */
/* ------------------------------------------------------------------ */
function bindKeys() {
  window.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { if (e.key === 'Escape') document.activeElement.blur(); return; }
    if (document.querySelector('.modal-back')) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    const it = getItem(S.sel);
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && k === 'd') { e.preventDefault(); if (it) duplicateItem(it.id); return; }
    if (mod && k === 's') { e.preventDefault(); $('[data-act=save]').click(); return; }
    if (mod) return;
    if (k === 'v') setTool('select');
    else if (k === 'w') setTool('wall');
    else if (k === 'm') setTool('measure');
    else if (k === 'l') setTool('label');
    else if (k === 'f') fitView();
    else if (k === ' ') { e.preventDefault(); togglePlay(); }
    else if (k === 'k' && it && DEFS[it.type].anim) { checkpoint(); keyNow(it); emit('change'); }
    else if (k === 'enter' || k === 'escape') { finishWalls(); if (k === 'escape') { if (S.tool !== 'select') setTool('select'); else if (S.sel) { S.sel = ''; emit('select'); } } }
    else if ((k === 'delete' || k === 'backspace') && it) { e.preventDefault(); removeItem(it.id); }
    else if ((k === 'q' || k === 'e') && it && it.x1 == null && it.type !== 'label') { checkpoint(); setTransform(it, { rot: normAng(pose(it).rot + (k === 'q' ? -15 : 15)) }); emit('change'); }
    else if (k.startsWith('arrow') && it) {
      e.preventDefault();
      const st = e.shiftKey ? 1 : 0.25, dx = k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0, dy = k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0;
      checkpoint();
      if (it.x1 != null) { it.x1 += dx; it.x2 += dx; it.y1 += dy; it.y2 += dy; }
      else if (it.type === 'label') { it.x += dx; it.y += dy; }
      else { const p = pose(it); setTransform(it, { x: p.x + dx, y: p.y + dy }); }
      emit('change');
    } else if (k === '[') document.body.classList.toggle('no-lib');
    else if (k === '?') showHelp();
  });
}

/* ------------------------------------------------------------------ */
/* Welcome / help / toast                                              */
/* ------------------------------------------------------------------ */
export function showWelcome() {
  const card = (title, sub, fn, tag) => el('button', { class: 'wcard', onclick: () => { m.remove(); fn(); } }, tag ? el('small', {}, tag) : null, el('strong', {}, title), el('span', {}, sub));
  const body = el('div', { class: 'welcome' },
    el('p', { class: 'lead' }, 'Plan your shoot before you get to set. Block actors, place cameras and lights on an overhead plan, look through every lens in 3D, animate the move and turn it all into a shot list and storyboard.'),
    el('div', { class: 'wgrid' },
      card('Living room', 'A two-hander on a sofa. Three cameras, key and fill, a walk-in.', () => loadTemplate('living'), 'TEMPLATE'),
      card('Interview', 'Two chairs, A and B cams, two keys and a backlight.', () => loadTemplate('interview'), 'TEMPLATE'),
      card('Street scene', 'A car arrives, a meeting on the pavement, a tracking shot.', () => loadTemplate('street'), 'TEMPLATE'),
      card('Blank plan', 'Start from nothing and draw your own space.', () => { if (S.scene.items.length) { checkpoint(); setScene(newScene()); } setTool('wall'); }, 'EMPTY')),
    el('ol', { class: 'steps' },
      el('li', {}, el('b', {}, 'Build the space'), ' — draw walls (W) and drop furniture from the library.'),
      el('li', {}, el('b', {}, 'Block it'), ' — place cast, cameras and lights; drag the gold dot to rotate.'),
      el('li', {}, el('b', {}, 'Look through'), ' — the viewfinder shows each lens, sensor and aspect in 3D.'),
      el('li', {}, el('b', {}, 'Move it'), ' — set keys (K) on the timeline to animate actors, dollies and zooms.'),
      el('li', {}, el('b', {}, 'Shoot list'), ' — add shots, write notes, print the storyboard.')),
    el('p', { class: 'fine' }, 'Everything stays in your browser and autosaves. Use File → Save scene to keep a copy or share it.'));
  const m = modal('Welcome to Sadman Studio', body, 'welcome-modal');
  localStorage.setItem('ss-welcomed', '1');
}
function showHelp() {
  const rows = [['V', 'Select / move'], ['W', 'Draw walls'], ['M', 'Measure'], ['L', 'Text label'], ['Drag gold dot', 'Rotate (Shift = 15° steps)'], ['Q / E', 'Rotate 15°'], ['Arrows', 'Nudge (Shift = 1 ft)'], ['Alt + drag', 'Duplicate while moving'], ['Ctrl + D', 'Duplicate'], ['Del', 'Delete'], ['Ctrl + Z / Ctrl + Y', 'Undo / redo'], ['Space', 'Play / pause'], ['K', 'Set key on selected'], ['F', 'Fit plan to view'], ['[', 'Hide / show the library'], ['Scroll', 'Zoom the plan'], ['Space + drag / middle-drag', 'Pan the plan'], ['Ctrl + S', 'Save scene file']];
  modal('Keyboard shortcuts', el('div', { class: 'help' }, el('table', {}, rows.map(([k, v]) => el('tr', {}, el('td', {}, el('kbd', {}, k)), el('td', {}, v))))), 'help-modal');
}
let toastT;
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
}

/* ------------------------------------------------------------------ */
/* Mobile                                                              */
/* ------------------------------------------------------------------ */
const mq = window.matchMedia('(max-width: 860px)');
export const isMobile = () => mq.matches;
export function setView(v) {
  document.body.dataset.mview = v;
  $$('.mnav button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (v === 'plan') requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}
function buildEmpty() {
  $$('#plan-empty [data-pe]').forEach((b) => (b.onclick = () => {
    const k = b.dataset.pe;
    if (TEMPLATES[k]) loadTemplate(k);
    else if (k === 'walls') setTool('wall');
    else if (k === 'actor') { const [x, y] = centerWorld(); placeNew('man', x, y); }
  }));
}
function buildMobile() {
  buildEmpty();
  document.body.dataset.mview = 'plan';
  $$('.mnav button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
  mq.addEventListener('change', () => { setView('plan'); setTimeout(fitView, 80); });
  window.matchMedia('(orientation: landscape)').addEventListener('change', () => setTimeout(fitView, 200));
}
function renderSelBar() {
  const bar = $('#sel-bar');
  if (!bar) return;
  bar.innerHTML = '';
  if (S.tool === 'wall') {
    bar.append(el('span', { class: 'sb-name' }, 'Tap to place wall corners'),
      el('button', { class: 'btn primary sm', onclick: () => { finishWalls(); setTool('select'); } }, 'Done'));
    bar.classList.add('on'); return;
  }
  if (S.tool === 'measure') {
    bar.append(el('span', { class: 'sb-name' }, 'Drag to measure'), el('button', { class: 'btn sm', onclick: () => setTool('select') }, 'Done'));
    bar.classList.add('on'); return;
  }
  const it = getItem(S.sel);
  bar.classList.toggle('on', !!it);
  if (!it) return;
  const rot = (d) => () => { checkpoint(); setTransform(it, { rot: normAng(pose(it).rot + d) }); emit('change'); };
  const canRot = it.x1 == null && it.type !== 'label';
  bar.append(el('span', { class: 'sb-name' }, it.type === 'label' ? it.p.text : it.name),
    el('div', { class: 'sb-btns' }, [
    canRot ? el('button', { class: 'btn icon sm', title: 'Rotate left 15°', onclick: rot(-15) }, '⟲') : null,
    canRot ? el('button', { class: 'btn icon sm', title: 'Rotate right 15°', onclick: rot(15) }, '⟳') : null,
    it.type === 'camera' ? el('button', { class: 'btn sm', onclick: () => { S.scene.settings.activeCam = it.id; setMode('cam'); renderVfMode(); emit('select'); setView('vf'); } }, 'View') : null,
    DEFS[it.type].anim ? el('button', { class: 'btn sm', title: 'Set a key at the playhead', onclick: () => { checkpoint(); keyNow(it); emit('change'); toast(`Key set for ${it.name} at ${S.time.toFixed(1)}s`); } }, '◆ Key') : null,
    el('button', { class: 'btn sm', onclick: () => { setView('info'); $$('.tab')[0].click(); } }, 'Edit'),
    el('button', { class: 'btn icon sm', title: 'Duplicate', onclick: () => duplicateItem(it.id) }, '⧉'),
    el('button', { class: 'btn icon sm danger', title: 'Delete', onclick: () => removeItem(it.id) }, '✕')].filter(Boolean)));
}

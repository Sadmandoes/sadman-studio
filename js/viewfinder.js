import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { S, on, getItem, pose, cameras } from './state.js';
import { DEFS, mat, unitBox, itemSize } from './catalog.js';
import { DEG, camFov, shotName } from './util.js';

let renderer, scene, host, canvasWrap, hud, thirds, floor, hemi, sun;
let camView, orbitCam, controls;
let dirty = true, mode = 'cam';
const objs = new Map(); // id -> {group, sig}

const TOD = {
  day: { bg: '#a9c4dc', sky: '#e6efff', ground: '#6b5a48', hemi: 1.1, sun: 1.6, sunCol: '#fff4e0', exp: 1.0 },
  golden: { bg: '#e7a978', sky: '#ffd6a6', ground: '#5a4636', hemi: 0.75, sun: 1.4, sunCol: '#ffb36b', exp: 1.0 },
  night: { bg: '#0a0f1e', sky: '#33447a', ground: '#0d0d10', hemi: 0.12, sun: 0.0, sunCol: '#8aa0ff', exp: 1.15 },
  studio: { bg: '#0d0d10', sky: '#ffffff', ground: '#222', hemi: 0.3, sun: 0.0, sunCol: '#fff', exp: 1.0 },
};
const FLOORS = { wood: '#8a6a4a', concrete: '#8e8e8e', carpet: '#6f6a62', tile: '#d9d4ca', grass: '#4f7a3a', black: '#1b1b1d', asphalt: '#3a3b3e' };

export function initViewfinder(el) {
  host = el;
  canvasWrap = el.querySelector('.vf-canvas');
  hud = el.querySelector('.vf-hud');
  thirds = el.querySelector('.vf-thirds');
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasWrap.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  hemi = new THREE.HemisphereLight('#fff', '#444', 1);
  scene.add(hemi);
  sun = new THREE.DirectionalLight('#fff', 1);
  sun.position.set(-40, 60, -25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 200 });
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const tex = woodTexture();
  floor.userData.wood = tex;

  camView = new THREE.PerspectiveCamera(40, 1.78, 0.2, 800);
  camView.rotation.order = 'YXZ';
  orbitCam = new THREE.PerspectiveCamera(45, 1.5, 0.5, 1000);
  orbitCam.position.set(30, 40, 40);
  controls = new OrbitControls(orbitCam, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.addEventListener('change', () => (dirty = true));
  controls.enabled = false;

  new ResizeObserver(() => (dirty = true)).observe(host);
  on(() => (dirty = true));
  const loop = () => {
    if (mode === 'orbit') controls.update();
    if (dirty) { dirty = false; render(); }
    requestAnimationFrame(loop);
  };
  loop();
}

function woodTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const base = ['#86643f', '#8f6c46', '#7c5b39', '#946f48', '#80603d'];
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 4; j++) {
      g.fillStyle = base[(i * 3 + j * 2) % base.length];
      const off = (i % 2) * 64;
      g.fillRect(i * 64, j * 128 - off, 64, 128); g.fillRect(i * 64, j * 128 - off + 512, 64, 128);
    }
  }
  g.globalAlpha = 0.18;
  for (let k = 0; k < 400; k++) { g.strokeStyle = Math.random() > 0.5 ? '#3d2a18' : '#b38a5e'; g.beginPath(); const x = Math.random() * 512; g.moveTo(x, Math.random() * 512); g.lineTo(x + (Math.random() - 0.5) * 3, Math.random() * 512); g.stroke(); }
  g.globalAlpha = 1; g.strokeStyle = 'rgba(30,20,10,.55)'; g.lineWidth = 2;
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 512); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(400 / 4, 400 / 4); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function setMode(m) {
  mode = m; controls.enabled = m === 'orbit';
  if (m === 'orbit') {
    // frame the whole set
    const b = new THREE.Box3();
    for (const { group } of objs.values()) b.expandByObject(group);
    if (!b.isEmpty()) {
      const c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length();
      controls.target.copy(c); orbitCam.position.set(c.x + r * 0.55, Math.max(12, r * 0.7), c.z + r * 0.75);
    }
  }
  dirty = true;
}
export const getMode = () => mode;

function disposeGroup(g) {
  g.traverse((o) => { if (o.isMesh && o.geometry !== unitBox) o.geometry.dispose(); if (o.isLight && o.shadow?.map) o.shadow.map.dispose(); });
}

function build(it) {
  const d = DEFS[it.type];
  if (it.type === 'wall') {
    const g = new THREE.Group();
    const dx = it.x2 - it.x1, dz = it.y2 - it.y1, L = Math.hypot(dx, dz);
    const m = new THREE.Mesh(unitBox, mat(it.p.color, { rough: 0.9 }));
    m.scale.set(L + it.p.thick, it.p.h, it.p.thick);
    m.position.set((it.x1 + it.x2) / 2, it.p.h / 2, (it.y1 + it.y2) / 2);
    m.rotation.y = -Math.atan2(dz, dx);
    g.add(m);
    const base = new THREE.Mesh(unitBox, mat('#f5f2ec'));
    base.scale.set(L + it.p.thick + 0.04, 0.4, it.p.thick + 0.06); base.position.set(m.position.x, 0.2, m.position.z); base.rotation.y = m.rotation.y;
    g.add(base);
    return g;
  }
  if (!d.mesh) return null;
  return d.mesh(it);
}

function sync() {
  const seen = new Set();
  const st = S.scene.settings, tod = TOD[st.tod] || TOD.day;
  let shadowSpots = 0;
  for (const it of S.scene.items) {
    if (it.type === 'label' || it.type === 'dim') continue;
    seen.add(it.id);
    const sig = JSON.stringify([it.type, it.p, it.x1, it.y1, it.x2, it.y2]);
    let o = objs.get(it.id);
    if (!o || o.sig !== sig) {
      if (o) { scene.remove(o.group); disposeGroup(o.group); }
      const g = build(it);
      if (!g) continue;
      const isLight = DEFS[it.type].cat === 'light';
      g.traverse((m) => { if (m.isMesh) { m.castShadow = !isLight && it.type !== 'rug' && it.type !== 'window'; m.receiveShadow = true; } });
      g.userData.id = it.id;
      scene.add(g);
      o = { group: g, sig };
      objs.set(it.id, o);
    }
    if (it.type !== 'wall') {
      const p = pose(it);
      o.group.position.set(p.x, 0, p.y);
      o.group.rotation.y = -p.rot * DEG;
    }
    o.group.visible = !it.hidden;
    o.group.traverse((l) => {
      if (l.isSpotLight) {
        const on = !it.hidden && shadowSpots < 6;
        l.castShadow = on; if (on) shadowSpots++;
        l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.camera.near = 0.5; l.shadow.camera.far = 120;
      }
    });
  }
  for (const [id, o] of objs) if (!seen.has(id)) { scene.remove(o.group); disposeGroup(o.group); objs.delete(id); }

  scene.background = new THREE.Color(tod.bg);
  hemi.color.set(tod.sky); hemi.groundColor.set(tod.ground); hemi.intensity = tod.hemi;
  sun.color.set(tod.sunCol); sun.intensity = tod.sun; sun.visible = tod.sun > 0;
  if (st.tod === 'golden') sun.position.set(-70, 18, -30); else sun.position.set(-40, 60, -25);
  renderer.toneMappingExposure = tod.exp;
  const fm = floor.material;
  if (st.floor === 'wood') { fm.map = floor.userData.wood; fm.color.set('#ffffff'); }
  else { fm.map = null; fm.color.set(FLOORS[st.floor] || '#8e8e8e'); }
  fm.needsUpdate = true;
}

export function activeCam() {
  let c = getItem(S.scene.settings.activeCam);
  if (!c || c.type !== 'camera') c = cameras()[0];
  return c || null;
}

function placeCam(cam3, it, aspectOverride) {
  const p = pose(it), f = camFov(it.p, p.focal);
  cam3.fov = f.v / DEG; cam3.aspect = aspectOverride || f.aspect;
  cam3.position.set(p.x, it.p.h, p.y);
  cam3.rotation.set(it.p.tilt * DEG, -p.rot * DEG, 0, 'YXZ');
  cam3.updateProjectionMatrix(); cam3.updateMatrixWorld();
  return f;
}

function render() {
  sync();
  const W = host.clientWidth, H = host.clientHeight;
  if (!W || !H) return;
  const it = activeCam();
  host.classList.toggle('empty', !it && mode === 'cam');
  let cw = W, ch = H, f = null;
  if (mode === 'cam' && it) {
    f = camFov(it.p, pose(it).focal);
    if (W / H > f.aspect) { ch = H; cw = Math.round(H * f.aspect); } else { cw = W; ch = Math.round(W / f.aspect); }
  }
  renderer.setSize(cw, ch, false);
  const cnv = renderer.domElement;
  cnv.style.width = cw + 'px'; cnv.style.height = ch + 'px';
  canvasWrap.style.width = cw + 'px'; canvasWrap.style.height = ch + 'px';
  if (mode === 'cam') {
    if (!it) { renderer.clear(); hud.innerHTML = ''; return; }
    const g = objs.get(it.id)?.group; const was = g?.visible;
    if (g) g.visible = false;
    placeCam(camView, it);
    renderer.render(scene, camView);
    if (g) g.visible = was;
    const sz = shotFor(it);
    const p = pose(it);
    hud.innerHTML = `<span class="hud-cam" style="--c:${it.p.color}">${it.name}</span>
      <span>${Math.round(p.focal ?? it.p.focal)}mm</span><span>${aspectLabel(it.p.aspect)}</span>
      <span class="hud-r">${sz ? `<b>${sz[0]}</b> ${sz[1]}` : 'No cast in frame'}</span>`;
    thirds.style.width = cw + 'px'; thirds.style.height = ch + 'px';
  } else {
    orbitCam.aspect = cw / ch; orbitCam.updateProjectionMatrix();
    renderer.render(scene, orbitCam);
    hud.innerHTML = `<span class="hud-cam" style="--c:#e8b04a">Set overview</span><span>drag to orbit · scroll to zoom · right-drag to pan</span>`;
  }
}
const aspectLabel = (a) => ({ '1.78': '16:9', '2.39': '2.39:1', '1.85': '1.85:1', '2.00': '2:1', '1.33': '4:3', '1.00': '1:1', '0.5625': '9:16' }[a] || a);

/* -------------------- frame analysis -------------------- */
const tmpCam = new THREE.PerspectiveCamera();
tmpCam.rotation.order = 'YXZ';
const frustum = new THREE.Frustum(), mtx = new THREE.Matrix4(), v3 = new THREE.Vector3();

function frustumOf(it) {
  placeCam(tmpCam, it);
  tmpCam.far = 400; tmpCam.updateProjectionMatrix();
  mtx.multiplyMatrices(tmpCam.projectionMatrix, tmpCam.matrixWorldInverse);
  frustum.setFromProjectionMatrix(mtx);
  return frustum;
}
function inFrame(it, x, y, z) {
  v3.set(x, y, z);
  return frustum.containsPoint(v3);
}
/** shot size from the nearest visible cast member */
export function shotFor(camIt) {
  const fr = frustumOf(camIt), f = camFov(camIt.p, pose(camIt).focal);
  const cp = pose(camIt);
  let best = null;
  for (const c of S.scene.items) {
    if (DEFS[c.type].cat !== 'cast' || c.hidden) continue;
    const p = pose(c), sit = c.p.pose === 'sit';
    const headY = sit ? 1.55 + 2.4 * (c.p.h / 5.9) : c.p.h * 0.93;
    const chest = headY - 1.2 * (c.p.h / 5.9);
    if (!inFrame(c, p.x, headY, p.y) && !inFrame(c, p.x, chest, p.y)) continue;
    const d = Math.hypot(p.x - cp.x, p.y - cp.y, headY - camIt.p.h);
    if (!best || d < best.d) best = { d, c };
  }
  if (!best) return null;
  const frameH = 2 * best.d * Math.tan(f.v / 2);
  return [...shotName(frameH), best.c.name];
}
export function checks() {
  const out = [];
  const cams = cameras();
  const st = S.scene.settings, A = getItem(st.lineA), B = getItem(st.lineB);
  for (const cam of cams) {
    frustumOf(cam);
    const cp = pose(cam);
    let castSeen = 0;
    for (const it of S.scene.items) {
      if (it.id === cam.id || it.hidden) continue;
      const d = DEFS[it.type];
      if (!d || d.special) continue;
      const p = pose(it);
      if (d.cat === 'cast') { const hy = it.p.h * 0.85; if (inFrame(it, p.x, hy, p.y) || inFrame(it, p.x, hy * 0.6, p.y)) castSeen++; continue; }
      if ((d.cat === 'light' && it.type !== 'practical') || d.cat === 'grip' || it.type === 'camera' || it.type === 'dolly' || it.type === 'slider') {
        const h = it.p.h ?? 3;
        const pts = [[p.x, h * 0.95, p.y], [p.x, h * 0.5, p.y], [p.x, 0.3, p.y]];
        if (pts.some((q) => inFrame(it, ...q))) {
          const dist = Math.hypot(p.x - cp.x, p.y - cp.y);
          out.push({ lvl: 'warn', cam: cam.name, text: `${it.name} is in ${cam.name}'s frame (${dist.toFixed(0)} ft away)`, id: cam.id });
        }
      }
    }
    if (!castSeen && S.scene.items.some((i) => DEFS[i.type].cat === 'cast')) out.push({ lvl: 'info', cam: cam.name, text: `${cam.name} has no cast in frame`, id: cam.id });
  }
  if (A && B && A !== B && cams.length) {
    const a = pose(A), b = pose(B);
    const side = (c) => { const p = pose(c); return Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)); };
    const sides = cams.map((c) => [c, side(c)]);
    const pos = sides.filter((s) => s[1] > 0), neg = sides.filter((s) => s[1] < 0);
    if (pos.length && neg.length) {
      const minority = pos.length < neg.length ? pos : neg.length < pos.length ? neg : neg;
      for (const [c] of minority) out.push({ lvl: 'bad', cam: c.name, text: `${c.name} crosses the 180° line between ${A.name} and ${B.name}`, id: c.id });
    } else out.push({ lvl: 'ok', text: `All cameras respect the 180° line (${A.name} ↔ ${B.name})` });
  }
  return out;
}

/** Render a still from the given camera, returned as a JPEG data URL. */
export function snapshot(camIt, width = 480) {
  const f = placeCam(camView, camIt);
  const w = width, h = Math.round(width / f.aspect);
  const prev = new THREE.Vector2(); renderer.getSize(prev);
  const pr = renderer.getPixelRatio();
  sync();
  const g = objs.get(camIt.id)?.group; const was = g?.visible; if (g) g.visible = false;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.render(scene, camView);
  const url = renderer.domElement.toDataURL('image/jpeg', width > 800 ? 0.92 : 0.8);
  if (g) g.visible = was;
  renderer.setPixelRatio(pr);
  renderer.setSize(prev.x, prev.y, false);
  dirty = true;
  return url;
}
export const markVfDirty = () => (dirty = true);

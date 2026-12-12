import * as THREE from 'three';
import { DEG, kelvinHex, LENSES, SENSORS, ASPECTS } from './util.js';

/* ------------------------------------------------------------------ */
/* Field helpers                                                       */
/* ------------------------------------------------------------------ */
const F = {
  num: (key, label, min, max, step = 0.1, len = false) => ({ key, label, kind: 'num', min, max, step, len }),
  range: (key, label, min, max, step = 1, suffix = '') => ({ key, label, kind: 'range', min, max, step, suffix }),
  sel: (key, label, options) => ({ key, label, kind: 'sel', options }),
  color: (key = 'color', label = 'Color') => ({ key, label, kind: 'color' }),
  text: (key, label) => ({ key, label, kind: 'text' }),
};

/* ------------------------------------------------------------------ */
/* 2D helpers (plan units are feet, origin at item centre, -y = front) */
/* ------------------------------------------------------------------ */
const OUT = 'rgba(0,0,0,.6)';
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
}
function fs(ctx, fill, stroke, lw) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
function line(ctx, x1, y1, x2, y2, col, lw) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
}
function tripod2d(ctx, r, lw, col = '#9aa0aa') {
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2) / 3 + Math.PI / 2;
    line(ctx, 0, 0, Math.cos(a) * r, Math.sin(a) * r, col, lw * 1.4);
  }
}

/* ------------------------------------------------------------------ */
/* 3D helpers (units are feet, origin on floor, -z = front)            */
/* ------------------------------------------------------------------ */
const matCache = new Map();
export function mat(color, o = {}) {
  const k = JSON.stringify([color, o]);
  if (!matCache.has(k)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0 });
    if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei ?? 1; }
    if (o.opacity != null && o.opacity < 1) { m.transparent = true; m.opacity = o.opacity; m.depthWrite = false; }
    if (o.side) m.side = THREE.DoubleSide;
    matCache.set(k, m);
  }
  return matCache.get(k);
}
export const unitBox = new THREE.BoxGeometry(1, 1, 1);
function box(g, w, h, d, color, x = 0, y = 0, z = 0, o) {
  const m = new THREE.Mesh(unitBox, mat(color, o));
  m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m;
}
function cyl(g, rt, rb, h, color, x = 0, y = 0, z = 0, o, seg = 18) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, o));
  m.position.set(x, y, z); g.add(m); return m;
}
function sph(g, r, color, x = 0, y = 0, z = 0, o) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 16), mat(color, o));
  m.position.set(x, y, z); g.add(m); return m;
}
const UP = new THREE.Vector3(0, 1, 0);
function rod(g, a, b, r, color) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 8), mat(color, { metal: 0.4, rough: 0.5 }));
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, B.clone().sub(A).normalize());
  g.add(m); return m;
}
function tripod3d(g, top, spread, color = '#2a2c31') {
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2) / 3 + Math.PI / 2;
    rod(g, [0, top, 0], [Math.cos(a) * spread, 0, Math.sin(a) * spread], 0.035, color);
  }
}

/* ------------------------------------------------------------------ */
/* Cast                                                                */
/* ------------------------------------------------------------------ */
function planPerson(ctx, it, z) {
  const s = it.p.h / 5.9, lw = 1.2 / z;
  if (it.p.pose === 'sit') {
    rr(ctx, -0.5 * s, -1.45 * s, 0.38 * s, 1.1 * s, 0.15 * s); fs(ctx, '#3a3e48', OUT, lw);
    rr(ctx, 0.12 * s, -1.45 * s, 0.38 * s, 1.1 * s, 0.15 * s); fs(ctx, '#3a3e48', OUT, lw);
  }
  ctx.beginPath(); ctx.ellipse(0, 0, 0.9 * s, 0.42 * s, 0, 0, Math.PI * 2); fs(ctx, it.p.color, OUT, lw);
  ctx.beginPath(); ctx.moveTo(-0.13 * s, -0.36 * s); ctx.lineTo(0, -0.66 * s); ctx.lineTo(0.13 * s, -0.36 * s); ctx.closePath();
  fs(ctx, it.p.skin, OUT, lw);
  circ(ctx, 0, -0.02 * s, 0.38 * s); fs(ctx, it.p.skin, OUT, lw);
  circ(ctx, 0, 0.06 * s, 0.3 * s); fs(ctx, it.p.hair || '#1d1a17');
}
function meshPerson(it) {
  const g = new THREE.Group();
  const s = it.p.h / 5.9, c = it.p.color, skin = it.p.skin, legC = '#2c3038';
  const sit = it.p.pose === 'sit';
  const hip = sit ? 1.55 : 2.9 * s;
  if (!sit) {
    cyl(g, 0.2 * s, 0.15 * s, hip, legC, -0.26 * s, hip / 2, 0);
    cyl(g, 0.2 * s, 0.15 * s, hip, legC, 0.26 * s, hip / 2, 0);
    box(g, 0.3 * s, 0.18 * s, 0.6 * s, '#15161a', -0.26 * s, 0.09 * s, -0.12 * s);
    box(g, 0.3 * s, 0.18 * s, 0.6 * s, '#15161a', 0.26 * s, 0.09 * s, -0.12 * s);
  } else {
    for (const sx of [-0.26, 0.26]) {
      box(g, 0.38 * s, 0.38 * s, 1.55 * s, legC, sx * s, hip, -0.65 * s);
      cyl(g, 0.17 * s, 0.14 * s, hip, legC, sx * s, hip / 2, -1.35 * s);
      box(g, 0.3 * s, 0.18 * s, 0.6 * s, '#15161a', sx * s, 0.09, -1.5 * s);
    }
  }
  const tH = 2.0 * s;
  cyl(g, 0.56 * s, 0.44 * s, tH, c, 0, hip + tH / 2, 0);
  const sh = sph(g, 0.56 * s, c, 0, hip + tH - 0.05 * s, 0); sh.scale.set(1, 0.45, 0.75);
  for (const sx of [-1, 1]) {
    const arm = cyl(g, 0.15 * s, 0.12 * s, 2.0 * s, c, sx * 0.7 * s, hip + tH - 1.0 * s, sit ? -0.25 * s : 0);
    arm.rotation.z = sx * 0.06;
    if (sit) arm.rotation.x = 0.35;
    sph(g, 0.13 * s, skin, sx * 0.74 * s, hip + tH - 2.05 * s, sit ? -0.6 * s : 0);
  }
  cyl(g, 0.15 * s, 0.17 * s, 0.25 * s, skin, 0, hip + tH + 0.08 * s, 0);
  const headY = hip + tH + 0.57 * s;
  const head = sph(g, 0.4 * s, skin, 0, headY, 0); head.scale.set(0.92, 1.08, 1);
  const hair = sph(g, 0.42 * s, it.p.hair || '#1d1a17', 0, headY + 0.07 * s, 0.05 * s); hair.scale.set(0.95, 1.0, 1.0);
  hair.geometry = new THREE.SphereGeometry(0.42 * s, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
  hair.rotation.x = 0.5;
  box(g, 0.1 * s, 0.16 * s, 0.14 * s, skin, 0, headY - 0.04 * s, -0.4 * s);
  for (const sx of [-1, 1]) sph(g, 0.045 * s, '#141210', sx * 0.14 * s, headY + 0.08 * s, -0.36 * s);
  return g;
}
const castFields = [
  F.sel('pose', 'Pose', [['stand', 'Standing'], ['sit', 'Sitting']]),
  F.num('h', 'Height', 2.5, 7.5, 0.1, true),
  F.color('color', 'Wardrobe'),
  F.color('skin', 'Skin'),
  F.color('hair', 'Hair'),
];
function castDef(type, label, h, color, skin, hair) {
  return {
    type, cat: 'cast', label, anim: true, tag: true,
    size: (it) => [1.8 * it.p.h / 5.9, 1.0 * it.p.h / 5.9],
    defaults: { h, color, skin, hair, pose: 'stand' },
    fields: castFields, plan: planPerson, mesh: meshPerson,
  };
}

/* ------------------------------------------------------------------ */
/* Camera gear                                                         */
/* ------------------------------------------------------------------ */
const cameraDef = {
  type: 'camera', cat: 'camera', label: 'Camera', anim: true, tag: true,
  size: () => [1.1, 1.8],
  defaults: { color: '#e5484d', focal: 35, sensor: 's35', aspect: '2.39', h: 5, tilt: 0 },
  fields: [
    F.sel('focal', 'Lens (mm)', LENSES.map((l) => [l, l + ' mm'])),
    F.sel('sensor', 'Sensor', Object.entries(SENSORS).map(([k, v]) => [k, v.label])),
    F.sel('aspect', 'Aspect ratio', ASPECTS),
    F.num('h', 'Lens height', 0.5, 16, 0.1, true),
    F.range('tilt', 'Tilt', -70, 60, 1, '°'),
    F.color('color', 'Tag color'),
  ],
  plan(ctx, it, z) {
    const lw = 1.2 / z;
    tripod2d(ctx, 1.0, lw);
    rr(ctx, -0.42, -0.5, 0.84, 1.15, 0.12); fs(ctx, '#1b1c21', it.p.color, lw * 1.8);
    rr(ctx, -0.24, -1.05, 0.48, 0.6, 0.06); fs(ctx, '#30333b', it.p.color, lw * 1.2);
    rr(ctx, -0.34, -1.2, 0.68, 0.16, 0.04); fs(ctx, '#111', OUT, lw);
  },
  mesh(it) {
    const g = new THREE.Group();
    const h = it.p.h;
    tripod3d(g, Math.max(0.3, h - 0.45), Math.min(1.3, 0.35 + h * 0.18));
    const head = new THREE.Group(); head.position.y = h; head.rotation.x = it.p.tilt * DEG; head.name = 'head';
    box(head, 0.55, 0.62, 1.05, '#1e2025', 0, 0.02, 0.15, { rough: 0.5 });
    box(head, 0.57, 0.08, 0.6, it.p.color, 0, 0.36, 0.15);
    const lens = cyl(head, 0.19, 0.2, 0.62, '#0d0d10', 0, 0, -0.62, { rough: 0.3 }); lens.rotation.x = Math.PI / 2;
    box(head, 0.7, 0.55, 0.08, '#141518', 0, 0, -0.98);
    box(head, 0.18, 0.18, 0.4, '#26282e', -0.38, 0.15, 0.45);
    g.add(head);
    rod(g, [0, h - 0.5, 0], [0, h - 0.25, 0], 0.08, '#2a2c31');
    return g;
  },
};
function trackPlan(gauge, sleeper) {
  return (ctx, it, z) => {
    const L = it.p.len, lw = 1.2 / z;
    for (let y = -L / 2 + 0.5; y < L / 2; y += sleeper) { rr(ctx, -gauge / 2 - 0.15, y - 0.08, gauge + 0.3, 0.16, 0.02); fs(ctx, '#5b4636'); }
    line(ctx, -gauge / 2, -L / 2, -gauge / 2, L / 2, '#c9ccd2', lw * 2.2);
    line(ctx, gauge / 2, -L / 2, gauge / 2, L / 2, '#c9ccd2', lw * 2.2);
  };
}
const dollyDef = {
  type: 'dolly', cat: 'camera', label: 'Dolly track', size: (it) => [2.3, it.p.len],
  defaults: { len: 12 }, fields: [F.num('len', 'Length', 2, 80, 0.5, true)],
  plan: trackPlan(1.9, 1),
  mesh(it) {
    const g = new THREE.Group(), L = it.p.len;
    for (let z = -L / 2 + 0.5; z < L / 2; z += 1) box(g, 2.3, 0.12, 0.3, '#5b4636', 0, 0.06, z);
    for (const x of [-0.95, 0.95]) { const r = cyl(g, 0.06, 0.06, L, '#b9bcc2', x, 0.2, 0, { metal: 0.8, rough: 0.3 }, 10); r.rotation.x = Math.PI / 2; }
    return g;
  },
};
const sliderDef = {
  type: 'slider', cat: 'camera', label: 'Slider', size: (it) => [0.6, it.p.len],
  defaults: { len: 4, h: 3 }, fields: [F.num('len', 'Length', 1, 8, 0.5, true), F.num('h', 'Height', 0.3, 6, 0.1, true)],
  plan: trackPlan(0.35, 99),
  mesh(it) {
    const g = new THREE.Group(), L = it.p.len, h = it.p.h;
    for (const x of [-0.17, 0.17]) { const r = cyl(g, 0.04, 0.04, L, '#b9bcc2', x, h, 0, { metal: 0.8, rough: 0.3 }, 8); r.rotation.x = Math.PI / 2; }
    for (const z of [-L / 2 + 0.2, L / 2 - 0.2]) { const s = new THREE.Group(); s.position.z = z; tripod3d(s, h, 0.7); g.add(s); }
    return g;
  },
};

/* ------------------------------------------------------------------ */
/* Lighting                                                            */
/* ------------------------------------------------------------------ */
function lightFields(kind) {
  return [
    F.range('intensity', 'Intensity', 0, 100, 1, '%'),
    F.range('kelvin', 'Color temp', 2000, 9000, 100, 'K'),
    ...(kind === 'spot' ? [F.range('beam', 'Beam angle', 10, 130, 1, '°')] : []),
    F.num('h', 'Height', 0.5, 18, 0.1, true),
    ...(kind === 'spot' ? [F.range('tilt', 'Tilt', -89, 40, 1, '°')] : []),
  ];
}
function spotLight(group, it, y, fwd = 0.5) {
  const col = kelvinHex(it.p.kelvin);
  const L = new THREE.SpotLight(col, it.p.intensity * 4, 0, Math.min(it.p.beam, 170) / 2 * DEG, 0.6, 2);
  const tl = it.p.tilt * DEG;
  L.position.set(0, y + Math.sin(tl) * fwd, -Math.cos(tl) * fwd);
  const t = new THREE.Object3D(); t.position.set(0, y + Math.sin(tl) * 10, -Math.cos(tl) * 10);
  group.add(t); L.target = t; L.userData.spot = true;
  group.add(L);
}
function glow(it) { return { emissive: kelvinHex(it.p.kelvin), ei: 0.2 + (it.p.intensity / 100) * 2.5 }; }
function standed(g, h) { tripod3d(g, Math.min(2.2, h * 0.4), 1.0); rod(g, [0, 0.4, 0], [0, h, 0], 0.05, '#2a2c31'); }

const fresnelDef = {
  type: 'fresnel', cat: 'light', label: 'Fresnel', light: 'spot', tag: true, size: () => [1.6, 1.6],
  defaults: { intensity: 75, kelvin: 3200, beam: 35, h: 7, tilt: -18 }, fields: lightFields('spot'),
  plan(ctx, it, z) {
    const lw = 1.2 / z; tripod2d(ctx, 0.9, lw);
    rr(ctx, -0.42, -0.55, 0.84, 1.0, 0.2); fs(ctx, '#2a2c32', OUT, lw);
    rr(ctx, -0.38, -0.7, 0.76, 0.22, 0.08); fs(ctx, kelvinHex(it.p.kelvin), OUT, lw);
  },
  mesh(it) {
    const g = new THREE.Group(), h = it.p.h; standed(g, h - 0.2);
    const head = new THREE.Group(); head.position.y = h; head.rotation.x = it.p.tilt * DEG; g.add(head);
    const b = cyl(head, 0.42, 0.42, 0.9, '#25272c', 0, 0, 0.1); b.rotation.x = Math.PI / 2;
    const f = cyl(head, 0.36, 0.36, 0.04, '#fff', 0, 0, -0.37, glow(it)); f.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) box(head, 0.03, 0.75, 0.55, '#1a1b1f', sx * 0.48, 0, -0.55);
    spotLight(g, it, h);
    return g;
  },
};
const ledDef = {
  type: 'led', cat: 'light', label: 'LED panel', light: 'spot', tag: true, size: () => [1.6, 1.4],
  defaults: { intensity: 65, kelvin: 5600, beam: 70, h: 6.5, tilt: -12 }, fields: lightFields('spot'),
  plan(ctx, it, z) {
    const lw = 1.2 / z; tripod2d(ctx, 0.9, lw);
    rr(ctx, -0.75, -0.35, 1.5, 0.3, 0.05); fs(ctx, '#2a2c32', OUT, lw);
    rr(ctx, -0.7, -0.42, 1.4, 0.1, 0.03); fs(ctx, kelvinHex(it.p.kelvin));
  },
  mesh(it) {
    const g = new THREE.Group(), h = it.p.h; standed(g, h - 0.6);
    const head = new THREE.Group(); head.position.y = h; head.rotation.x = it.p.tilt * DEG; g.add(head);
    box(head, 1.4, 1.4, 0.2, '#23252a', 0, 0, 0.05);
    box(head, 1.25, 1.25, 0.02, '#fff', 0, 0, -0.06, glow(it));
    spotLight(g, it, h, 0.2);
    return g;
  },
};
const softboxDef = {
  type: 'softbox', cat: 'light', label: 'Softbox', light: 'spot', tag: true, size: () => [3, 1.6],
  defaults: { intensity: 60, kelvin: 5600, beam: 110, h: 6.5, tilt: -10 }, fields: lightFields('spot'),
  plan(ctx, it, z) {
    const lw = 1.2 / z; tripod2d(ctx, 0.9, lw);
    ctx.beginPath(); ctx.moveTo(-1.5, -0.5); ctx.lineTo(1.5, -0.5); ctx.lineTo(0.3, 0.5); ctx.lineTo(-0.3, 0.5); ctx.closePath();
    fs(ctx, '#2a2c32', OUT, lw);
    rr(ctx, -1.5, -0.62, 3, 0.14, 0.03); fs(ctx, '#f4f1ea', OUT, lw);
  },
  mesh(it) {
    const g = new THREE.Group(), h = it.p.h; standed(g, h - 0.5);
    const head = new THREE.Group(); head.position.y = h; head.rotation.x = it.p.tilt * DEG; g.add(head);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 1.5, 1.2, 4, 1, true), mat('#1e1f23', { side: true }));
    cone.rotation.x = -Math.PI / 2; cone.rotation.y = Math.PI / 4; cone.position.z = 0.1; cone.scale.set(1, 1, 0.75); head.add(cone);
    box(head, 2.9, 2.0, 0.03, '#ffffff', 0, 0, -0.5, glow(it));
    spotLight(g, it, h, 0.7);
    return g;
  },
};
function pointLight(g, it, y, k = 0.6) {
  const L = new THREE.PointLight(kelvinHex(it.p.kelvin), it.p.intensity * k, 0, 2);
  L.position.set(0, y, 0); g.add(L);
}
const practicalDef = {
  type: 'practical', cat: 'light', label: 'Floor lamp', light: 'point', tag: true, size: () => [1.5, 1.5],
  defaults: { intensity: 40, kelvin: 2700, h: 5 }, fields: lightFields('point'),
  plan(ctx, it, z) {
    const lw = 1.2 / z; circ(ctx, 0, 0, 0.7); fs(ctx, '#e9dcc3', OUT, lw);
    circ(ctx, 0, 0, 0.22); fs(ctx, kelvinHex(it.p.kelvin), OUT, lw);
  },
  mesh(it) {
    const g = new THREE.Group(), h = it.p.h;
    cyl(g, 0.45, 0.5, 0.08, '#2a2a2a', 0, 0.04, 0);
    rod(g, [0, 0, 0], [0, h - 0.4, 0], 0.035, '#8a7a5e');
    cyl(g, 0.38, 0.7, 0.9, '#efe2c8', 0, h, 0, { emissive: kelvinHex(it.p.kelvin), ei: 0.15 + it.p.intensity / 100, side: true }, 24).material.side = THREE.DoubleSide;
    pointLight(g, it, h - 0.1, 0.5);
    return g;
  },
};
const chinaDef = {
  type: 'china', cat: 'light', label: 'China ball', light: 'point', tag: true, size: () => [2, 2],
  defaults: { intensity: 60, kelvin: 3200, h: 8 }, fields: lightFields('point'),
  plan(ctx, it, z) {
    const lw = 1.2 / z; circ(ctx, 0, 0, 1); fs(ctx, '#f7f1e3', OUT, lw);
    ctx.setLineDash([0.2, 0.2]); circ(ctx, 0, 0, 0.6); fs(ctx, null, 'rgba(0,0,0,.3)', lw); ctx.setLineDash([]);
  },
  mesh(it) {
    const g = new THREE.Group(), h = it.p.h;
    sph(g, 1, '#fffaf0', 0, h, 0, { emissive: kelvinHex(it.p.kelvin), ei: 0.3 + it.p.intensity / 70 });
    rod(g, [0, h + 1, 0], [0, h + 3, 0], 0.02, '#222');
    pointLight(g, it, h, 0.8);
    return g;
  },
};

/* ------------------------------------------------------------------ */
/* Grip                                                                */
/* ------------------------------------------------------------------ */
const cstandDef = {
  type: 'cstand', cat: 'grip', label: 'C-stand', size: () => [2, 2],
  defaults: { h: 7 }, fields: [F.num('h', 'Height', 3, 11, 0.1, true)],
  plan(ctx, it, z) {
    const lw = 1.2 / z; tripod2d(ctx, 1, lw, '#c0c4cc');
    line(ctx, 0, 0, 0, -2.2, '#c0c4cc', lw * 1.6); circ(ctx, 0, 0, 0.14); fs(ctx, '#ddd');
  },
  mesh(it) {
    const g = new THREE.Group(), h = it.p.h;
    tripod3d(g, 1.2, 1.0, '#9a9da4'); rod(g, [0, 0.3, 0], [0, h, 0], 0.045, '#b6b9c0');
    rod(g, [0, h - 0.3, 0.6], [0, h - 0.3, -2.4], 0.03, '#b6b9c0');
    return g;
  },
};
function flagDef(type, label, matKey) {
  return {
    type, cat: 'grip', label, size: (it) => [it.p.w, 0.4],
    defaults: { w: 4, h: 5, mat: matKey },
    fields: [
      F.sel('mat', 'Material', [['black', 'Black flag'], ['white', 'White bounce'], ['silver', 'Silver reflector'], ['diff', 'Diffusion']]),
      F.num('w', 'Width', 1, 12, 0.5, true), F.num('h', 'Centre height', 1, 12, 0.1, true),
    ],
    plan(ctx, it, z) {
      const lw = 1.2 / z, c = { black: '#0b0b0c', white: '#f3f3f0', silver: '#c4c8cf', diff: 'rgba(240,240,240,.55)' }[it.p.mat];
      rr(ctx, -it.p.w / 2, -0.12, it.p.w, 0.24, 0.04); fs(ctx, c, '#9aa0aa', lw);
    },
    mesh(it) {
      const g = new THREE.Group(), h = it.p.h, w = it.p.w;
      const o = { black: ['#0b0b0c', {}], white: ['#f5f5f2', {}], silver: ['#cfd3da', { metal: 0.7, rough: 0.25 }], diff: ['#ffffff', { opacity: 0.45, side: true }] }[it.p.mat];
      box(g, w, w, 0.04, o[0], 0, h, 0, o[1]);
      const st = new THREE.Group(); st.position.set(w / 2 + 0.3, 0, 0.3); tripod3d(st, 1.2, 0.9, '#9a9da4');
      rod(st, [0, 0.3, 0], [0, h, 0], 0.04, '#b6b9c0'); g.add(st);
      return g;
    },
  };
}
const appleDef = {
  type: 'applebox', cat: 'grip', label: 'Apple box', size: () => [1.67, 1],
  defaults: { stack: 1 }, fields: [F.range('stack', 'Stack', 1, 4, 1)],
  plan(ctx, it, z) { rr(ctx, -0.83, -0.5, 1.67, 1, 0.05); fs(ctx, '#c49a62', OUT, 1.2 / z); rr(ctx, -0.5, -0.2, 1, 0.4, 0.1); fs(ctx, '#8f6b3e'); },
  mesh(it) { const g = new THREE.Group(); for (let i = 0; i < it.p.stack; i++) box(g, 1.67, 0.66, 1, '#c49a62', 0, 0.33 + i * 0.67, 0); return g; },
};

/* ------------------------------------------------------------------ */
/* Set & furniture                                                     */
/* ------------------------------------------------------------------ */
const wood = '#8b6b4a';
const doorDef = {
  type: 'door', cat: 'set', label: 'Door', snapWall: true, size: () => [3, 0.6],
  defaults: { color: '#6f4a2e' }, fields: [F.color('color', 'Door color')],
  plan(ctx, it, z) {
    const lw = 1.2 / z;
    ctx.fillStyle = '#16171b'; ctx.fillRect(-1.5, -0.3, 3, 0.6);
    line(ctx, -1.5, -0.3, -1.5, 0.3, '#cfd2d8', lw * 2); line(ctx, 1.5, -0.3, 1.5, 0.3, '#cfd2d8', lw * 2);
    line(ctx, -1.5, -0.3, -1.5, -3.2, it.p.color, lw * 3);
    ctx.beginPath(); ctx.arc(-1.5, -0.3, 2.9, -Math.PI / 2, 0); ctx.setLineDash([0.25, 0.2]);
    ctx.strokeStyle = 'rgba(220,220,230,.45)'; ctx.lineWidth = lw; ctx.stroke(); ctx.setLineDash([]);
  },
  mesh(it) {
    const g = new THREE.Group();
    box(g, 3.3, 7.25, 0.56, '#e9e4dc', 0, 3.62, 0);
    box(g, 2.9, 7, 0.6, it.p.color, 0, 3.5, 0);
    sph(g, 0.09, '#d4b16a', 1.15, 3.4, -0.33, { metal: 0.9, rough: 0.3 });
    return g;
  },
};
const windowDef = {
  type: 'window', cat: 'set', label: 'Window', snapWall: true, size: (it) => [it.p.w, 0.6],
  defaults: { w: 4, sill: 3, wh: 4 },
  fields: [F.num('w', 'Width', 1, 16, 0.5, true), F.num('sill', 'Sill height', 0, 8, 0.1, true), F.num('wh', 'Window height', 1, 10, 0.1, true)],
  plan(ctx, it, z) {
    const lw = 1.2 / z, w = it.p.w;
    ctx.fillStyle = '#16171b'; ctx.fillRect(-w / 2, -0.3, w, 0.6);
    rr(ctx, -w / 2, -0.12, w, 0.24, 0.02); fs(ctx, '#9fd3f5', '#e8ecf2', lw);
  },
  mesh(it) {
    const g = new THREE.Group(), w = it.p.w, s = it.p.sill, h = it.p.wh;
    box(g, w, h, 0.5, '#bfe3ff', 0, s + h / 2, 0, { emissive: '#cfe9ff', ei: 0.9 });
    box(g, w + 0.3, 0.2, 0.62, '#f2f2f0', 0, s, 0); box(g, w + 0.3, 0.2, 0.62, '#f2f2f0', 0, s + h, 0);
    box(g, 0.15, h, 0.6, '#f2f2f0', -w / 2, s + h / 2, 0); box(g, 0.15, h, 0.6, '#f2f2f0', w / 2, s + h / 2, 0);
    box(g, 0.08, h, 0.58, '#f2f2f0', 0, s + h / 2, 0);
    return g;
  },
};
function sizedPlan(fill, inner) {
  return (ctx, it, z) => {
    const [w, d] = DEFS[it.type].size(it), lw = 1.2 / z;
    rr(ctx, -w / 2, -d / 2, w, d, 0.15); fs(ctx, it.p.color || fill, OUT, lw);
    if (inner) inner(ctx, it, z, w, d);
  };
}
const tableDef = {
  type: 'table', cat: 'set', label: 'Table', size: (it) => [it.p.w, it.p.d],
  defaults: { w: 5, d: 3, h: 2.5, color: wood },
  fields: [F.num('w', 'Width', 1, 20, 0.5, true), F.num('d', 'Depth', 1, 10, 0.5, true), F.num('h', 'Height', 1, 4, 0.1, true), F.color()],
  plan: sizedPlan(wood, (ctx, it, z, w, d) => { rr(ctx, -w / 2 + 0.2, -d / 2 + 0.2, w - 0.4, d - 0.4, 0.1); fs(ctx, null, 'rgba(255,255,255,.12)', 1 / z); }),
  mesh(it) {
    const g = new THREE.Group(), { w, d, h, color } = it.p;
    box(g, w, 0.15, d, color, 0, h - 0.075, 0, { rough: 0.6 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.18, h - 0.15, 0.18, color, sx * (w / 2 - 0.25), (h - 0.15) / 2, sz * (d / 2 - 0.25));
    return g;
  },
};
const roundDef = {
  type: 'roundtable', cat: 'set', label: 'Round table', size: (it) => [it.p.dia, it.p.dia],
  defaults: { dia: 3.5, h: 2.5, color: wood },
  fields: [F.num('dia', 'Diameter', 1, 10, 0.5, true), F.num('h', 'Height', 1, 4, 0.1, true), F.color()],
  plan(ctx, it, z) { circ(ctx, 0, 0, it.p.dia / 2); fs(ctx, it.p.color, OUT, 1.2 / z); circ(ctx, 0, 0, it.p.dia / 2 - 0.25); fs(ctx, null, 'rgba(255,255,255,.12)', 1 / z); },
  mesh(it) {
    const g = new THREE.Group(), { dia, h, color } = it.p;
    cyl(g, dia / 2, dia / 2, 0.12, color, 0, h - 0.06, 0, { rough: 0.6 }, 32);
    cyl(g, 0.12, 0.12, h, color, 0, h / 2, 0); cyl(g, 0.8, 0.9, 0.1, color, 0, 0.05, 0);
    return g;
  },
};
const chairDef = {
  type: 'chair', cat: 'set', label: 'Chair', size: () => [1.6, 1.7],
  defaults: { color: '#5d4a3a' }, fields: [F.color()],
  plan(ctx, it, z) { const lw = 1.2 / z; rr(ctx, -0.8, -0.8, 1.6, 1.5, 0.2); fs(ctx, it.p.color, OUT, lw); rr(ctx, -0.8, 0.55, 1.6, 0.3, 0.1); fs(ctx, '#2b2119', OUT, lw); },
  mesh(it) {
    const g = new THREE.Group(), c = it.p.color;
    box(g, 1.5, 0.18, 1.5, c, 0, 1.45, -0.05);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.12, 1.4, 0.12, '#2b2119', sx * 0.65, 0.7, sz * 0.62 - 0.05);
    box(g, 1.5, 1.6, 0.15, c, 0, 2.35, 0.7);
    return g;
  },
};
const sofaDef = {
  type: 'sofa', cat: 'set', label: 'Sofa', size: (it) => [it.p.w, 3],
  defaults: { w: 7, color: '#4a5a6a' }, fields: [F.num('w', 'Width', 3, 14, 0.5, true), F.color()],
  plan(ctx, it, z) {
    const lw = 1.2 / z, w = it.p.w;
    rr(ctx, -w / 2, -1.5, w, 3, 0.3); fs(ctx, it.p.color, OUT, lw);
    rr(ctx, -w / 2, 0.7, w, 0.8, 0.2); fs(ctx, 'rgba(0,0,0,.25)');
    rr(ctx, -w / 2, -1.5, 0.7, 3, 0.2); fs(ctx, 'rgba(0,0,0,.18)'); rr(ctx, w / 2 - 0.7, -1.5, 0.7, 3, 0.2); fs(ctx, 'rgba(0,0,0,.18)');
  },
  mesh(it) {
    const g = new THREE.Group(), w = it.p.w, c = it.p.color;
    box(g, w, 1.0, 3, c, 0, 0.6, 0); box(g, w - 1.4, 0.35, 2.2, c, 0, 1.25, -0.3);
    box(g, w, 1.7, 0.8, c, 0, 1.45, 1.1); box(g, 0.7, 1.2, 3, c, -w / 2 + 0.35, 1.2, 0); box(g, 0.7, 1.2, 3, c, w / 2 - 0.35, 1.2, 0);
    return g;
  },
};
const bedDef = {
  type: 'bed', cat: 'set', label: 'Bed', size: () => [5, 6.8],
  defaults: { color: '#d9d4cc' }, fields: [F.color('color', 'Duvet')],
  plan(ctx, it, z) {
    const lw = 1.2 / z; rr(ctx, -2.5, -3.4, 5, 6.8, 0.2); fs(ctx, it.p.color, OUT, lw);
    rr(ctx, -2.5, 3.0, 5, 0.4, 0.1); fs(ctx, '#5a4030'); rr(ctx, -2.2, 2.0, 1.9, 0.8, 0.3); fs(ctx, '#fff', OUT, lw); rr(ctx, 0.3, 2.0, 1.9, 0.8, 0.3); fs(ctx, '#fff', OUT, lw);
  },
  mesh(it) {
    const g = new THREE.Group();
    box(g, 5, 1.0, 6.6, '#5a4030', 0, 0.5, 0); box(g, 4.9, 0.6, 6.4, it.p.color, 0, 1.3, -0.05);
    box(g, 5, 3.2, 0.3, '#5a4030', 0, 1.6, 3.3);
    box(g, 1.9, 0.4, 0.9, '#ffffff', -1.1, 1.75, 2.5); box(g, 1.9, 0.4, 0.9, '#ffffff', 1.1, 1.75, 2.5);
    return g;
  },
};
const deskDef = {
  type: 'desk', cat: 'set', label: 'Desk', size: () => [5, 2.5],
  defaults: { color: '#3a3f47' }, fields: [F.color()],
  plan: sizedPlan('#3a3f47', (ctx, it, z) => { rr(ctx, -0.8, 0.2, 1.6, 0.25, 0.03); fs(ctx, '#111'); }),
  mesh(it) {
    const g = new THREE.Group(), c = it.p.color;
    box(g, 5, 0.12, 2.5, c, 0, 2.44, 0); box(g, 1.4, 2.38, 2.3, c, 1.7, 1.19, 0); box(g, 0.1, 2.38, 2.3, c, -2.4, 1.19, 0);
    box(g, 1.6, 0.95, 0.08, '#111', 0, 3.2, 0.7); box(g, 0.1, 0.4, 0.1, '#111', 0, 2.7, 0.75);
    return g;
  },
};
const counterDef = {
  type: 'counter', cat: 'set', label: 'Kitchen counter', size: (it) => [it.p.w, 2],
  defaults: { w: 8, color: '#e8e3da' }, fields: [F.num('w', 'Length', 2, 24, 0.5, true), F.color('color', 'Cabinets')],
  plan: sizedPlan('#e8e3da', (ctx, it, z, w) => { rr(ctx, -0.9, -0.6, 1.8, 1.1, 0.15); fs(ctx, '#9aa0a8', OUT, 1 / z); }),
  mesh(it) {
    const g = new THREE.Group(), w = it.p.w;
    box(g, w, 2.8, 1.9, it.p.color, 0, 1.4, 0.05); box(g, w + 0.1, 0.15, 2.1, '#2d2f33', 0, 2.95, 0, { rough: 0.3 });
    box(g, 1.8, 0.05, 1.2, '#9aa0a8', 0, 3.03, -0.1, { metal: 0.8, rough: 0.3 });
    for (let x = -w / 2 + 1; x < w / 2; x += 2) box(g, 0.05, 2.4, 0.02, '#c9c3b8', x, 1.4, -0.91);
    return g;
  },
};
const shelfDef = {
  type: 'bookshelf', cat: 'set', label: 'Bookshelf', size: () => [3, 1.2],
  defaults: { color: '#6b4f36' }, fields: [F.color()],
  plan: sizedPlan('#6b4f36', (ctx, it, z) => { for (let x = -1.3; x < 1.3; x += 0.25) { ctx.fillStyle = ['#a33', '#36a', '#da3', '#3a6', '#888'][Math.round((x + 2) * 4) % 5]; ctx.fillRect(x, -0.45, 0.18, 0.5); } }),
  mesh(it) {
    const g = new THREE.Group(), c = it.p.color, cols = ['#9c2f2f', '#2f5d9c', '#c9a23a', '#3a8a5c', '#7a7a7a', '#5b3a7a'];
    box(g, 3, 6, 0.1, c, 0, 3, 0.55); box(g, 0.1, 6, 1.2, c, -1.45, 3, 0); box(g, 0.1, 6, 1.2, c, 1.45, 3, 0);
    for (let s = 0; s < 5; s++) {
      box(g, 3, 0.1, 1.2, c, 0, 0.05 + s * 1.45, 0);
      if (s < 4) for (let i = 0, x = -1.3; x < 1.25; i++) { const bw = 0.12 + ((i * 7 + s * 3) % 4) * 0.04; box(g, bw, 0.9 + ((i + s) % 3) * 0.12, 0.9, cols[(i + s * 2) % 6], x + bw / 2, 0.55 + s * 1.45 + ((i + s) % 3) * 0.06, -0.05); x += bw + 0.02; }
    }
    return g;
  },
};
const tvDef = {
  type: 'tv', cat: 'set', label: 'TV console', size: () => [5, 1.5],
  defaults: { color: '#2c2c30' }, fields: [F.color('color', 'Console')],
  plan: sizedPlan('#2c2c30', (ctx, it, z) => { rr(ctx, -2, 0.1, 4, 0.18, 0.03); fs(ctx, '#050505', '#555', 1 / z); }),
  mesh(it) {
    const g = new THREE.Group();
    box(g, 5, 1.6, 1.5, it.p.color, 0, 0.8, 0); box(g, 4, 2.3, 0.1, '#050506', 0, 3.0, 0.3, { rough: 0.2 });
    box(g, 3.85, 2.15, 0.02, '#14243a', 0, 3.0, 0.24, { emissive: '#1a2f50', ei: 0.4 });
    return g;
  },
};
const fridgeDef = {
  type: 'fridge', cat: 'set', label: 'Fridge', size: () => [3, 2.6],
  defaults: { color: '#cfd3d8' }, fields: [F.color()],
  plan: sizedPlan('#cfd3d8', (ctx, it, z) => line(ctx, 0, -1.3, 0, -0.9, '#555', 2 / z)),
  mesh(it) {
    const g = new THREE.Group(); box(g, 3, 6, 2.6, it.p.color, 0, 3, 0, { metal: 0.5, rough: 0.35 });
    box(g, 0.02, 6, 0.02, '#888', 0, 3, -1.31); box(g, 0.08, 1.5, 0.12, '#999', -0.2, 3.6, -1.36); box(g, 0.08, 1.5, 0.12, '#999', 0.2, 3.6, -1.36);
    return g;
  },
};
const rugDef = {
  type: 'rug', cat: 'set', label: 'Rug', flat: true, size: (it) => [it.p.w, it.p.d],
  defaults: { w: 8, d: 5, color: '#7a3b3b' }, fields: [F.num('w', 'Width', 2, 20, 0.5, true), F.num('d', 'Depth', 2, 20, 0.5, true), F.color()],
  plan(ctx, it, z) {
    const { w, d } = it.p; rr(ctx, -w / 2, -d / 2, w, d, 0.1); fs(ctx, it.p.color);
    rr(ctx, -w / 2 + 0.4, -d / 2 + 0.4, w - 0.8, d - 0.8, 0.05); fs(ctx, null, 'rgba(255,230,190,.35)', 2.5 / z);
  },
  mesh(it) { const g = new THREE.Group(); box(g, it.p.w, 0.04, it.p.d, it.p.color, 0, 0.02, 0, { rough: 1 }); return g; },
};
const plantDef = {
  type: 'plant', cat: 'set', label: 'Plant', size: () => [1.8, 1.8],
  defaults: { h: 4 }, fields: [F.num('h', 'Height', 1, 9, 0.1, true)],
  plan(ctx, it, z) {
    for (let i = 0; i < 7; i++) { const a = i * 0.9; circ(ctx, Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.5); fs(ctx, i % 2 ? '#3f7d3a' : '#4f9446'); }
    circ(ctx, 0, 0, 0.35); fs(ctx, '#8a5a3a');
  },
  mesh(it) {
    const g = new THREE.Group(), h = it.p.h;
    cyl(g, 0.55, 0.42, 1.1, '#b86b45', 0, 0.55, 0);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.2 + (i % 3) * 0.2; const s = sph(g, 0.55 - (i % 3) * 0.08, i % 2 ? '#3f7d3a' : '#4f9446', Math.cos(a) * r, 1.4 + (h - 1.6) * (i / 9), Math.sin(a) * r); s.scale.y = 1.3; }
    return g;
  },
};
const blockDef = {
  type: 'block', cat: 'set', label: 'Block / riser', size: (it) => [it.p.w, it.p.d],
  defaults: { w: 4, d: 4, h: 1, color: '#7d7f86' },
  fields: [F.num('w', 'Width', 0.5, 40, 0.5, true), F.num('d', 'Depth', 0.5, 40, 0.5, true), F.num('h', 'Height', 0.1, 20, 0.1, true), F.color()],
  plan: sizedPlan('#7d7f86'),
  mesh(it) { const g = new THREE.Group(); box(g, it.p.w, it.p.h, it.p.d, it.p.color, 0, it.p.h / 2, 0); return g; },
};
const carDef = {
  type: 'car', cat: 'set', label: 'Car', anim: true, tag: true, size: () => [6.2, 15],
  defaults: { color: '#9b1c2c' }, fields: [F.color('color', 'Paint')],
  plan(ctx, it, z) {
    const lw = 1.2 / z;
    rr(ctx, -3.1, -7.5, 6.2, 15, 1.4); fs(ctx, it.p.color, OUT, lw);
    rr(ctx, -2.5, -3.6, 5, 7.6, 0.8); fs(ctx, 'rgba(0,0,0,.35)');
    rr(ctx, -2.4, -3.4, 4.8, 1.6, 0.5); fs(ctx, '#8fb7cf'); rr(ctx, -2.3, 2.5, 4.6, 1.2, 0.4); fs(ctx, '#8fb7cf');
    rr(ctx, -2.8, -7.4, 1.2, 0.35, 0.1); fs(ctx, '#fff6c8'); rr(ctx, 1.6, -7.4, 1.2, 0.35, 0.1); fs(ctx, '#fff6c8');
  },
  mesh(it) {
    const g = new THREE.Group(), c = it.p.color, o = { metal: 0.6, rough: 0.35 };
    box(g, 6.2, 1.9, 15, c, 0, 1.85, 0, o);
    box(g, 5.4, 1.6, 7.4, '#20262c', 0, 3.6, 0.3, { rough: 0.15, metal: 0.3 });
    box(g, 5.0, 0.12, 7.0, c, 0, 4.45, 0.3, o);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = cyl(g, 1.15, 1.15, 0.8, '#111', sx * 2.85, 1.15, sz * 4.8, {}, 20); w.rotation.z = Math.PI / 2; }
    box(g, 1.1, 0.4, 0.1, '#fff6c8', -2.3, 2.1, -7.51, { emissive: '#fff6c8', ei: 0.8 }); box(g, 1.1, 0.4, 0.1, '#fff6c8', 2.3, 2.1, -7.51, { emissive: '#fff6c8', ei: 0.8 });
    box(g, 1.1, 0.35, 0.1, '#c11', -2.3, 2.2, 7.51, { emissive: '#f22', ei: 0.6 }); box(g, 1.1, 0.35, 0.1, '#c11', 2.3, 2.2, 7.51, { emissive: '#f22', ei: 0.6 });
    return g;
  },
};

/* ------------------------------------------------------------------ */
/* Props (sit on a surface at a given elevation)                       */
/* ------------------------------------------------------------------ */
const elevField = F.num('elev', 'Elevation', 0, 8, 0.1, true);
const laptopDef = {
  type: 'laptop', cat: 'props', label: 'Laptop', size: () => [1.2, 0.9],
  defaults: { elev: 2.5 }, fields: [elevField],
  plan(ctx, it, z) { rr(ctx, -0.6, -0.4, 1.2, 0.8, 0.05); fs(ctx, '#9da3ab', OUT, 1 / z); rr(ctx, -0.6, 0.3, 1.2, 0.12, 0.03); fs(ctx, '#333'); },
  mesh(it) {
    const g = new THREE.Group(), e = it.p.elev;
    box(g, 1.15, 0.05, 0.8, '#9da3ab', 0, e + 0.03, 0, { metal: 0.6, rough: 0.4 });
    const s = box(g, 1.15, 0.78, 0.04, '#2a2d33', 0, e + 0.42, 0.42); s.rotation.x = -0.25;
    return g;
  },
};
const mugDef = {
  type: 'mug', cat: 'props', label: 'Mug', size: () => [0.4, 0.4],
  defaults: { elev: 2.5, color: '#e8e1d4' }, fields: [elevField, F.color()],
  plan(ctx, it, z) { circ(ctx, 0, 0, 0.18); fs(ctx, it.p.color, OUT, 1 / z); },
  mesh(it) { const g = new THREE.Group(); cyl(g, 0.15, 0.14, 0.35, it.p.color, 0, it.p.elev + 0.18, 0); return g; },
};
const bottleDef = {
  type: 'bottle', cat: 'props', label: 'Bottle', size: () => [0.35, 0.35],
  defaults: { elev: 2.5, color: '#2f6b3a' }, fields: [elevField, F.color()],
  plan(ctx, it, z) { circ(ctx, 0, 0, 0.14); fs(ctx, it.p.color, OUT, 1 / z); },
  mesh(it) {
    const g = new THREE.Group(), e = it.p.elev;
    cyl(g, 0.13, 0.13, 0.75, it.p.color, 0, e + 0.38, 0, { rough: 0.15, opacity: 0.85 });
    cyl(g, 0.05, 0.12, 0.3, it.p.color, 0, e + 0.9, 0, { rough: 0.15, opacity: 0.85 });
    return g;
  },
};
const booksDef = {
  type: 'books', cat: 'props', label: 'Book stack', size: () => [0.9, 0.7],
  defaults: { elev: 2.5 }, fields: [elevField],
  plan(ctx, it, z) { rr(ctx, -0.45, -0.32, 0.9, 0.64, 0.03); fs(ctx, '#2f5d9c', OUT, 1 / z); },
  mesh(it) {
    const g = new THREE.Group(), e = it.p.elev, cols = ['#9c2f2f', '#2f5d9c', '#c9a23a', '#3a8a5c'];
    for (let i = 0; i < 4; i++) { const b = box(g, 0.85 - i * 0.05, 0.12, 0.62, cols[i], 0, e + 0.06 + i * 0.12, 0); b.rotation.y = (i % 2 ? 1 : -1) * 0.08; }
    return g;
  },
};
const suitcaseDef = {
  type: 'suitcase', cat: 'props', label: 'Suitcase', size: () => [1.5, 0.8],
  defaults: { elev: 0, color: '#2b3a4a' }, fields: [elevField, F.color()],
  plan(ctx, it, z) { rr(ctx, -0.75, -0.4, 1.5, 0.8, 0.12); fs(ctx, it.p.color, OUT, 1 / z); },
  mesh(it) { const g = new THREE.Group(), e = it.p.elev; box(g, 1.5, 2.2, 0.8, it.p.color, 0, e + 1.1, 0); box(g, 0.5, 0.08, 0.15, '#111', 0, e + 2.25, 0); return g; },
};

/* ------------------------------------------------------------------ */
/* Special: walls, labels, dimensions (drawn by plan.js)               */
/* ------------------------------------------------------------------ */
const wallDef = {
  type: 'wall', cat: 'set', label: 'Wall', special: true,
  defaults: { thick: 0.45, h: 9, color: '#e7e1d7' },
  fields: [F.num('thick', 'Thickness', 0.1, 3, 0.05, true), F.num('h', 'Height', 1, 30, 0.5, true), F.color('color', 'Paint')],
};
const labelDef = {
  type: 'label', cat: 'notes', label: 'Text label', special: true,
  defaults: { text: 'Label', size: 1, color: '#f2e6c9' },
  fields: [F.text('text', 'Text'), F.num('size', 'Size', 0.3, 6, 0.1), F.color()],
};
const dimDef = { type: 'dim', cat: 'notes', label: 'Measurement', special: true, defaults: {}, fields: [] };

/* ------------------------------------------------------------------ */
export const DEFS = {};
[
  castDef('man', 'Man', 5.9, '#3d6fd8', '#c99a6e', '#1d1a17'),
  castDef('woman', 'Woman', 5.5, '#c2477a', '#e0b48e', '#3b2416'),
  castDef('child', 'Child', 4.0, '#e0a43a', '#b98458', '#2a1d14'),
  cameraDef, dollyDef, sliderDef,
  fresnelDef, ledDef, softboxDef, practicalDef, chinaDef,
  cstandDef, flagDef('flag', 'Flag', 'black'), flagDef('bounce', 'Bounce', 'white'), appleDef,
  doorDef, windowDef, tableDef, roundDef, chairDef, sofaDef, bedDef, deskDef, counterDef, shelfDef, tvDef, fridgeDef, rugDef, plantDef, blockDef, carDef,
  laptopDef, mugDef, bottleDef, booksDef, suitcaseDef,
  wallDef, labelDef, dimDef,
].forEach((d) => (DEFS[d.type] = d));

export const CATS = [
  ['cast', 'Cast'],
  ['camera', 'Camera'],
  ['light', 'Lighting'],
  ['grip', 'Grip'],
  ['set', 'Set & furniture'],
  ['props', 'Props'],
];

export function itemSize(it) {
  const d = DEFS[it.type];
  return d && d.size ? d.size(it) : [1, 1];
}

export const DEG = Math.PI / 180;
export const uid = () => Math.random().toString(36).slice(2, 10);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function angLerp(a, b, t) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * t;
}
export const normAng = (a) => ((a % 360) + 360) % 360;

export function kelvinRGB(k) {
  const t = k / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  return [r, g, b].map((v) => clamp(Math.round(v), 0, 255));
}
export function kelvinHex(k) {
  return '#' + kelvinRGB(k).map((v) => v.toString(16).padStart(2, '0')).join('');
}
export function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export const SENSORS = {
  ff: { label: 'Full Frame', w: 36, h: 24 },
  s35: { label: 'Super 35', w: 24.89, h: 18.66 },
  apsc: { label: 'APS-C', w: 23.5, h: 15.6 },
  mft: { label: 'Micro 4/3', w: 17.3, h: 13 },
  s16: { label: 'Super 16', w: 12.52, h: 7.41 },
};
export const ASPECTS = [
  ['1.78', '16:9'],
  ['2.39', '2.39:1 Scope'],
  ['1.85', '1.85:1 Flat'],
  ['2.00', '2:1'],
  ['1.33', '4:3'],
  ['1.00', '1:1'],
  ['0.5625', '9:16 Vertical'],
];
export const LENSES = [12, 14, 16, 18, 21, 24, 28, 32, 35, 40, 50, 65, 75, 85, 100, 135, 200];

export function camFov(p, focal) {
  const s = SENSORS[p.sensor] || SENSORS.s35;
  const f = focal || p.focal;
  const aspect = parseFloat(p.aspect) || 1.78;
  const h = 2 * Math.atan(s.w / (2 * f));
  const v = 2 * Math.atan(Math.tan(h / 2) / aspect);
  return { h, v, aspect };
}

export function shotName(frameH) {
  if (frameH < 0.9) return ['ECU', 'Extreme close-up'];
  if (frameH < 1.7) return ['CU', 'Close-up'];
  if (frameH < 2.7) return ['MCU', 'Medium close-up'];
  if (frameH < 4.0) return ['MS', 'Medium shot'];
  if (frameH < 6.5) return ['MWS', 'Medium wide'];
  if (frameH < 13) return ['WS', 'Wide shot'];
  return ['EWS', 'Extreme wide'];
}

export function fmtLen(ft, unit) {
  if (unit === 'm') return (ft * 0.3048).toFixed(2) + ' m';
  const f = Math.floor(ft + 1e-6);
  const i = Math.round((ft - f) * 12);
  return i === 12 ? `${f + 1}′` : i ? `${f}′ ${i}″` : `${f}′`;
}
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}

import { DEFS } from './catalog.js';
import { uid } from './util.js';
import { newScene } from './state.js';

function mk(list) {
  const items = [];
  const add = (type, name, x, y, rot = 0, p = {}, extra = {}) => {
    const it = { id: uid(), type, name, x, y, rot, p: { ...structuredClone(DEFS[type].defaults), ...p }, keys: [], ...extra };
    items.push(it); return it;
  };
  const wall = (pts, p = {}) => {
    for (let i = 0; i < pts.length - 1; i++) {
      items.push({ id: uid(), type: 'wall', name: 'Wall', x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1], p: { ...DEFS.wall.defaults, ...p } });
    }
  };
  list(add, wall);
  return items;
}
const keys = (...k) => k.map(([t, x, y, rot, focal]) => (focal ? { t, x, y, rot, focal } : { t, x, y, rot }));

export const TEMPLATES = {
  living() {
    const sc = newScene();
    sc.name = 'Living room — the visit';
    sc.length = 10;
    let nora, ayan, a, b, c;
    sc.items = mk((add, wall) => {
      wall([[-10, -8], [10, -8], [10, 8], [-10, 8], [-10, -8]]);
      add('window', 'Window 1', 2, -8, 0, { w: 6 });
      add('door', 'Door 1', 10, 4, 90);
      add('rug', 'Rug 1', 0, -2.4, 0, { w: 10, d: 6.5, color: '#6e3a35' });
      add('sofa', 'Sofa 1', 0, -6.2, 180, { color: '#4b5d6e' });
      add('table', 'Coffee table', 0, -2.9, 0, { w: 4, d: 2, h: 1.5, color: '#6b4c32' });
      add('mug', 'Mug 1', 0.6, -2.9, 0, { elev: 1.5 });
      add('books', 'Book stack 1', -0.9, -3.0, 20, { elev: 1.5 });
      add('bookshelf', 'Bookshelf 1', -9.15, 1.5, 90);
      add('bookshelf', 'Bookshelf 2', -9.15, -2, 90);
      add('plant', 'Plant 1', -8.4, -6.4, 0, { h: 5 });
      add('tv', 'TV console', 0, 7.0, 0);
      add('practical', 'Floor lamp', 8, -6.4, 0, { intensity: 45 });
      nora = add('woman', 'NORA', -1.6, -6.0, 180, { pose: 'sit', color: '#b8435f' });
      ayan = add('man', 'AYAN', 8.5, 4, 270, { color: '#355f9e' });
      ayan.keys = keys([0, 8.5, 4, 270], [2.5, 4.8, 1.0, 300], [5.5, 2.2, -4.0, 298], [10, 2.2, -4.0, 298]);
      a = add('camera', 'Cam A', 6, 6, 331, { focal: 24, color: '#e5484d' });
      b = add('camera', 'Cam B', 3.4, -1.1, 315, { focal: 50, h: 5.0, tilt: -7, color: '#3e8ef7' });
      c = add('camera', 'Cam C', -2.5, -2.0, 67, { focal: 50, h: 5.4, color: '#30a46c' });
      add('fresnel', 'Key', -6, 0, 36, { h: 8, tilt: -28, intensity: 80 });
      add('softbox', 'Fill', 7, -3.5, 286, { intensity: 35, tilt: -12 });
      add('label', 'Label', 0, 10.2, 0, { text: 'LIVING ROOM', size: 1.1 });
    });
    sc.settings = { ...sc.settings, tod: 'day', floor: 'wood', lineA: nora.id, lineB: ayan.id, activeCam: a.id };
    sc._shots = [
      { cam: a.id, t: 0, note: 'WIDE — Ayan lets himself in. Nora doesn’t look up.' },
      { cam: c.id, t: 5.5, note: 'Ayan stops by the sofa. “You kept it.”' },
      { cam: b.id, t: 6, note: 'Over Ayan onto Nora — she finally looks at him.' },
    ];
    return sc;
  },
  interview() {
    const sc = newScene();
    sc.name = 'Interview — two-camera setup';
    sc.length = 6;
    let host, guest, a, b;
    sc.items = mk((add) => {
      add('rug', 'Rug 1', 0, 0, 0, { w: 12, d: 8, color: '#3b3f4a' });
      add('chair', 'Chair host', -3, 0, 90, { color: '#6b4a34' });
      add('chair', 'Chair guest', 3, 0, 270, { color: '#6b4a34' });
      add('roundtable', 'Side table', 0, -1.2, 0, { dia: 1.6, h: 1.9, color: '#2b2b2f' });
      add('mug', 'Mug 1', 0.2, -1.2, 0, { elev: 1.9 });
      add('bookshelf', 'Bookshelf 1', -2, -7, 0);
      add('bookshelf', 'Bookshelf 2', 1.2, -7, 0);
      add('plant', 'Plant 1', 4.5, -6.5, 0, { h: 6 });
      add('practical', 'Practical', -5.5, -6, 0, { intensity: 50, h: 5.2 });
      host = add('man', 'HOST', -3, 0, 90, { pose: 'sit', color: '#2d3b55' });
      guest = add('woman', 'GUEST', 3, 0, 270, { pose: 'sit', color: '#9a3d2e' });
      a = add('camera', 'Cam A', -1.2, 3.4, 53, { focal: 50, h: 4.2, aspect: '1.78', sensor: 'ff', color: '#e5484d' });
      b = add('camera', 'Cam B', 1.2, 3.4, 307, { focal: 50, h: 4.2, aspect: '1.78', sensor: 'ff', color: '#3e8ef7' });
      add('led', 'Key guest', 1.2, -4.2, 160, { intensity: 70, h: 6, tilt: -15 });
      add('led', 'Key host', -1.2, -4.2, 200, { intensity: 70, h: 6, tilt: -15 });
      add('fresnel', 'Back light', 6.5, 4.5, 323, { intensity: 55, h: 8, tilt: -30, kelvin: 4300 });
      add('flag', 'Flag 1', 5.2, 1.6, 300, { h: 6 });
    });
    sc.settings = { ...sc.settings, tod: 'studio', floor: 'black', lineA: host.id, lineB: guest.id, activeCam: a.id };
    sc._shots = [
      { cam: a.id, t: 0, note: 'Guest single — eyeline just left of lens.' },
      { cam: b.id, t: 0, note: 'Host single — questions and reactions.' },
    ];
    return sc;
  },
  street() {
    const sc = newScene();
    sc.name = 'Street — the pickup';
    sc.length = 8;
    let ria, ayan, a, b;
    sc.items = mk((add) => {
      add('block', 'Pavement', 0, 11, 0, { w: 90, d: 8, h: 0.5, color: '#a9a7a2' });
      add('block', 'Far pavement', 0, -13, 0, { w: 90, d: 6, h: 0.5, color: '#a9a7a2' });
      add('block', 'Building 1', -24, 22, 0, { w: 22, d: 12, h: 26, color: '#8c5a46' });
      add('block', 'Building 2', 0, 21, 0, { w: 24, d: 10, h: 34, color: '#c8b89e' });
      add('block', 'Building 3', 24, 22, 0, { w: 22, d: 12, h: 22, color: '#5d6a73' });
      add('block', 'Building 4', -10, -22, 0, { w: 40, d: 12, h: 30, color: '#6e6258' });
      add('block', 'Building 5', 26, -22, 0, { w: 28, d: 12, h: 18, color: '#9a8a74' });
      add('door', 'Door 1', 0, 16, 0);
      add('window', 'Window 1', -6, 16, 0, { w: 5, sill: 3.5 });
      add('window', 'Window 2', 6, 16, 0, { w: 5, sill: 3.5 });
      for (const x of [-30, -12, 12, 30]) add('plant', 'Tree', x, 8.5, 0, { h: 11 });
      const car = add('car', 'Taxi', -40, 3.5, 90, { color: '#d9a21b' });
      car.keys = keys([0, -40, 3.5, 90], [4, -4, 3.5, 90], [8, -4, 3.5, 90]);
      ria = add('woman', 'RIA', 3, 9.5, 270, { color: '#2f6b5a' });
      ayan = add('man', 'AYAN', 22, 11, 270, { color: '#7a3b2a' });
      ayan.keys = keys([0, 22, 11, 270], [6, 6, 10, 270], [8, 6, 10, 250]);
      add('dolly', 'Track', -6, -5, 90, { len: 24 });
      a = add('camera', 'Cam A', -14, -5, 125, { focal: 32, h: 5, color: '#e5484d' });
      a.keys = keys([0, -14, -5, 125, 32], [6, 0, -5, 166, 40], [8, 2, -5, 170, 50]);
      b = add('camera', 'Cam B', 17, 6, 256, { focal: 85, h: 5.5, color: '#3e8ef7' });
      add('label', 'Label', 24, -1, 0, { text: 'MAIN STREET', size: 1.6, color: '#d8d2c4' });
    });
    sc.settings = { ...sc.settings, tod: 'golden', floor: 'asphalt', lineA: ria.id, lineB: ayan.id, activeCam: a.id };
    sc._shots = [
      { cam: a.id, t: 2, note: 'Track with the taxi as it pulls in — Ria waits.' },
      { cam: b.id, t: 6, note: 'Long lens on Ria — Ayan steps into frame.' },
      { cam: a.id, t: 8, note: 'End of the track, push to a two-shot as the taxi idles.' },
    ];
    return sc;
  },
};

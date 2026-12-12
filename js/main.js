import { S, emit, loadSaved, setScene } from './state.js';
import { initPlan, fitView } from './plan.js';
import { initViewfinder } from './viewfinder.js';
import { initUI, showWelcome } from './ui.js';

initPlan(document.getElementById('plan'));
initViewfinder(document.getElementById('vf'));
initUI();

const saved = loadSaved();
if (saved) setScene(saved); else emit('change');
setTimeout(fitView, 50);
if (!localStorage.getItem('ss-welcomed')) showWelcome();

let last = performance.now();
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (S.playing) {
    S.time += dt;
    if (S.time >= S.scene.length) {
      if (S.loop) S.time = 0;
      else { S.time = S.scene.length; S.playing = false; }
    }
    emit('time');
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// Offline support / installable app (only on a real host, not file://)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

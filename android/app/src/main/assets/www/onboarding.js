// First-run onboarding: welcome → connect over USB debugging → pick the accent colour → done.
// Shown once (localStorage 'pb-onboarded'); open the panel with ?onboarding to see it again.
import { applyAccent, haptic, online, tp, transport, D } from './main.js';

const SEEN = 'pb-onboarded';
const SWATCHES = [
  ['molten', '#FF5900'], ['ember', '#FFB347'], ['lava', '#FF3B2F'], ['moss', '#9CCB1F'], ['ash', '#C9C4BD'],
  ['sky', '#3B9EFF'], ['iris', '#8B6CFF'], ['rose', '#FF4D8D'], ['mint', '#2DD4A7'], ['gold', '#F5C518'],
];
const get = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
const el = (tag, cls, ...kids) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k != null) e.append(k);
  return e;
};
const txt = (s) => document.createTextNode(tp(s));

function start() {
  if (document.getElementById('onboarding')) return;
  const root = el('div', 'ob');
  root.id = 'onboarding';
  root.dir = 'ltr'; root.lang = 'en'; // English copy: keeps punctuation and swatch order right on an RTL panel
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  const card = el('div', 'ob-card');
  const dots = el('div', 'ob-dots');
  const body = el('div', 'ob-body');
  const foot = el('div', 'ob-foot');
  card.append(body, foot, dots);
  root.append(card);
  document.body.append(root);

  let step = 0, poll = 0;
  const finish = () => { clearInterval(poll); set(SEEN, '1'); root.remove(); };
  const btn = (label, cls, fn) => { const b = el('button', 'ob-btn ' + cls, txt(label)); b.type = 'button'; b.addEventListener('click', () => { haptic(); fn(); }); return b; };
  const mark = () => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 256 256'); s.setAttribute('class', 'ob-mark');
    s.innerHTML = '<path fill="currentColor" fill-rule="evenodd" d="M56 24h144a32 32 0 0 1 32 32v12a32 32 0 0 1-32 32H56a32 32 0 0 1-32-32V56a32 32 0 0 1 32-32zM210 62a16 16 0 1 0-32 0 16 16 0 1 0 32 0z"/><path fill="currentColor" d="M56 116h24a32 32 0 0 1 32 32v52a32 32 0 0 1-32 32H56a32 32 0 0 1-32-32v-52a32 32 0 0 1 32-32z"/><path fill="var(--accent-blue)" fill-rule="evenodd" d="M234 178a54 54 0 1 0-108 0 54 54 0 1 0 108 0zM201 178a21 21 0 1 0-42 0 21 21 0 1 0 42 0z"/>';
    return s;
  };
  const heading = (title, sub) => [el('h1', 'ob-title', txt(title)), el('p', 'ob-sub', txt(sub))];

  const steps = [
    () => ({
      body: [mark(), ...heading('Welcome to perch', 'Turn this tablet into a live desk panel for your computer: usage, music, focus timer and shortcuts. Setup takes a minute.')],
      foot: [btn('Get started', 'main', next)],
    }),
    () => {
      const status = el('div', 'ob-status');
      const paint = () => {
        const on = online === true;
        status.className = 'ob-status' + (on ? ' on' : '');
        status.replaceChildren(el('i', 'ob-dot'), document.createTextNode(on ? `${tp('Connected')} · ${D.state?.host || 'PC'}${transport() === 'usb' ? ', USB' : ''}` : tp('Waiting for your computer…')));
      };
      paint(); clearInterval(poll); poll = setInterval(paint, 1000);
      const list = el('ol', 'ob-steps');
      ['Start the perch agent on your computer.', 'Plug this tablet into it with a USB cable.', 'On the tablet open Settings → Developer options and turn on USB debugging.', 'Tap Allow when the tablet asks to trust the computer.'].forEach((s) => list.append(el('li', null, txt(s))));
      return {
        body: [...heading('Connect your computer', 'Plug in over USB with debugging on. It also works over Wi-Fi later.'), list, status],
        foot: [btn('Skip for now', 'ghost', next), btn('Continue', 'main', next)],
      };
    },
    () => {
      const wrap = el('div', 'ob-swatches');
      const cur = get('pb-accent') || 'molten';
      SWATCHES.forEach(([id, hex]) => {
        const b = el('button', 'ob-sw' + (id === cur ? ' on' : '')); b.type = 'button'; b.style.setProperty('--sw', hex); b.setAttribute('aria-label', id);
        b.addEventListener('click', () => { haptic(); set('pb-accent', id); applyAccent(); wrap.querySelectorAll('.ob-sw').forEach((x) => x.classList.toggle('on', x === b)); });
        wrap.append(b);
      });
      return {
        body: [...heading('Pick your colour', 'It tints buttons, charts and bars across the panel.'), wrap, el('p', 'ob-note', txt('You can change it any time in Settings.'))],
        foot: [btn('Continue', 'main', next)],
      };
    },
    () => ({
      body: [mark(), ...heading('You are all set', 'Swipe between pages, and long-press a card to rearrange it.')],
      foot: [btn('Open the panel', 'main', finish)],
    }),
  ];
  function next() { step = Math.min(steps.length - 1, step + 1); render(); }
  function render() {
    clearInterval(poll);
    const s = steps[step]();
    body.replaceChildren(...s.body);
    foot.replaceChildren(...s.foot);
    dots.replaceChildren(...steps.map((_, i) => el('i', i === step ? 'on' : '')));
  }
  render();
}

if (!get(SEEN) || /[?&]onboarding\b/.test(location.search)) setTimeout(start, 600);

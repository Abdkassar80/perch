// First-run onboarding: welcome → connect over USB debugging → pick the accent colour → done.
// Shown once (localStorage 'pb-onboarded'); open the panel with ?onboarding to see it again.
import { applyAccent, haptic, online, tp, transport, D } from './main.js';

const SEEN = 'pb-onboarded';
const SWATCHES = [
  ['iris', '#A18BFF', '#6D4BE8'],
  ['rose', '#FF6FA8', '#D62F78'],
  ['mint', '#4FE3B8', '#0E9F78'],
  ['sky', '#5CB0FF', '#1F7FE0'],
  ['molten', '#FF5900', '#FF5900'],
  ['ember', '#FFB347', '#FF7A1F'],
  ['lava', '#FF3B2F', '#FF3B2F'],
  ['moss', '#9CCB1F', '#739912'],
  ['ash', '#C9C4BD', '#808080'],
  ['gold', '#FFD43B', '#B88600'],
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
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'obTitle');

  const mark = () => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 256 256');
    s.setAttribute('class', 'ob-mark');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML =
      '<path class="ob-mark-tile" fill-rule="evenodd" d="M56 24h144a32 32 0 0 1 32 32v12a32 32 0 0 1-32 32H56a32 32 0 0 1-32-32V56a32 32 0 0 1 32-32zM210 62a16 16 0 1 0-32 0 16 16 0 1 0 32 0z"/>' +
      '<path class="ob-mark-tile" d="M56 116h24a32 32 0 0 1 32 32v52a32 32 0 0 1-32 32H56a32 32 0 0 1-32-32v-52a32 32 0 0 1 32-32z"/>' +
      '<path class="ob-mark-ring" fill-rule="evenodd" d="M234 178a54 54 0 1 0-108 0 54 54 0 1 0 108 0zM201 178a21 21 0 1 0-42 0 21 21 0 1 0 42 0z"/>';
    return s;
  };

  const stepLabel = el('div', 'ob-step-label');
  const hero = el('aside', 'ob-hero', mark(), stepLabel);
  const body = el('div', 'ob-body');
  const dots = el('div', 'ob-dots');
  const actions = el('div', 'ob-actions');
  const foot = el('div', 'ob-foot', dots, actions);
  const main = el('div', 'ob-main', body, foot);
  const card = el('div', 'ob-card', hero, main);
  root.append(card);
  document.body.append(root);

  const syncHero = (id) => {
    const match = SWATCHES.find(([k]) => k === id);
    const customHex = id === 'custom' ? get('pb-accent-hex') : null;
    const heroHex = match ? match[2] : (/^#[0-9a-f]{6}$/i.test(customHex || '') ? customHex : '#6D4BE8');
    root.style.setProperty('--ob-hero', heroHex);
  };
  syncHero(get('pb-accent') || 'iris');

  let step = 0, poll = 0;
  const finish = () => { clearInterval(poll); set(SEEN, '1'); root.remove(); };
  const btn = (label, cls, fn) => {
    const b = el('button', 'ob-btn ' + cls, txt(label));
    b.type = 'button';
    b.addEventListener('click', () => { haptic(); fn(); });
    return b;
  };
  const heading = (title, sub) => {
    const h1 = el('h1', 'ob-title', txt(title));
    h1.id = 'obTitle';
    return [h1, el('p', 'ob-sub', txt(sub))];
  };

  const steps = [
    () => ({
      body: [...heading('Welcome to perch', 'Your old phone or tablet becomes a live panel next to your computer: system, AI limits, tasks and shortcuts.')],
      actions: [btn('Get started', 'main', next)],
    }),
    () => {
      const status = el('div', 'ob-status');
      const paint = () => {
        const on = online === true;
        status.className = 'ob-status' + (on ? ' on' : '');
        const link = transport() === 'usb' ? ', USB' : '';
        const host = D.state?.host ? ' · \u2068' + D.state.host + link + '\u2069' : link;
        status.replaceChildren(
          el('i', 'ob-dot'),
          document.createTextNode(on ? `${tp('Connected')}${host}` : tp('Waiting for your computer…')),
        );
      };
      paint(); clearInterval(poll); poll = setInterval(paint, 1000);
      const list = el('ol', 'ob-steps');
      [
        'Start the perch agent on your computer.',
        'Plug this device into it with a USB cable.',
        'Turn on USB debugging in Developer options.',
        'Tap Allow when it asks to trust the computer.',
      ].forEach((s) => list.append(el('li', null, txt(s))));
      return {
        body: [...heading('Connect your computer', 'Plug in with a USB cable. Wi-Fi works later too.'), list, status],
        actions: [btn('Back', 'ghost', back), btn('Skip for now', 'ghost ob-skip', next), btn('Continue', 'main', next)],
      };
    },
    () => {
      const wrap = el('div', 'ob-swatches');
      wrap.dir = 'ltr';
      wrap.setAttribute('role', 'group');
      wrap.setAttribute('aria-label', tp('Pick your colour'));
      const cur = get('pb-accent') || 'iris';
      SWATCHES.forEach(([id, hex]) => {
        const b = el('button', 'ob-sw' + (id === cur ? ' on' : ''));
        b.type = 'button';
        b.style.setProperty('--sw', hex);
        b.setAttribute('aria-label', id);
        b.setAttribute('aria-pressed', String(id === cur));
        b.addEventListener('click', () => {
          haptic();
          set('pb-accent', id);
          applyAccent();
          syncHero(id);
          wrap.querySelectorAll('.ob-sw').forEach((x) => {
            const on = x === b;
            x.classList.toggle('on', on);
            x.setAttribute('aria-pressed', String(on));
          });
        });
        wrap.append(b);
      });
      return {
        body: [...heading('Pick your colour', 'It tints buttons, charts and bars across the panel.'), wrap, el('p', 'ob-note', txt('You can change it any time in Settings.'))],
        actions: [btn('Back', 'ghost', back), btn('Continue', 'main', next)],
      };
    },
    () => ({
      body: [...heading("You're all set", 'Swipe between pages. Long-press a card to move it.')],
      actions: [btn('Back', 'ghost', back), btn('Open the panel', 'main', finish)],
    }),
  ];

  function back() { step = Math.max(0, step - 1); render(); }
  function next() { step = Math.min(steps.length - 1, step + 1); render(); }
  function render() {
    clearInterval(poll);
    const s = steps[step]();
    stepLabel.textContent = `${step + 1} / ${steps.length}`;
    body.replaceChildren(...s.body);
    actions.replaceChildren(...s.actions);
    dots.replaceChildren(...steps.map((_, i) => el('i', i === step ? 'on' : '')));
  }
  render();

  const initialWelcome = tp('Welcome to perch');
  window.PerchI18n?.ensureLocale?.(window.PerchI18n.getPref()).then(() => {
    if (tp('Welcome to perch') !== initialWelcome && document.getElementById('onboarding')) render();
  }).catch(() => {});
}

if (!get(SEEN) || /[?&]onboarding\b/.test(location.search)) setTimeout(start, 600);

import { $, LOCALE, cfg, h, idle, ringSvg, safeFetch, sizeCanvas, store, updateRingSvg } from '../main.js';

// ---------------------------------------------------------------- more widgets: helpers
export const inflight = {};
/** fetch() + JSON with a localStorage cache; returns stale data when offline. */
export function cached(key, url, maxAgeMs) {
  const c = store.get('nc:' + key, null);
  if (c && Date.now() - c.at < maxAgeMs) return Promise.resolve(c.data);
  if (inflight[key]) return inflight[key];
  const ctl = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => { ctl.abort(); reject(new Error('timeout')); }, 10_000);
  });
  const request = safeFetch(url, { signal: ctl.signal })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  inflight[key] = Promise.race([request, deadline])
    .then((data) => { store.set('nc:' + key, { at: Date.now(), data }); return data; })
    .catch((e) => { if (c) return c.data; throw e; })
    .finally(() => { clearTimeout(timer); delete inflight[key]; });
  return inflight[key];
}

/** Calls load() now and then every intervalMs while the widget is on a visible page. */
export function every(intervalMs, load, retryMs = 60_000) {
  let next = 0;
  return () => {
    if (Date.now() < next) return;
    next = Date.now() + intervalMs;
    // a load that returns false failed (offline, service down): try again soon, not after the whole interval
    Promise.resolve(load()).then((ok) => { if (ok === false) next = Math.min(next, Date.now() + retryMs); }, () => {});
  };
}

export function sparkLine(canvas, data, col) {
  const cw = canvas.clientWidth;
  if (!cw || !data || data.length < 2) return;
  const ch = canvas.clientHeight;
  const sig = `${col}|${cw}|${ch}|${data.length}|${data[0]}|${data[data.length - 1]}`;
  if (canvas._lastSparkSig === sig && canvas._lastSparkData === data) return;
  canvas._lastSparkSig = sig;
  canvas._lastSparkData = data;
  const [g, w, hh, dpr] = sizeCanvas(canvas);
  g.clearRect(0, 0, w, hh);
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  g.beginPath();
  data.forEach((v, i) => { const x = (i / (data.length - 1)) * w, y = hh - 2 * dpr - ((v - min) / span) * (hh - 4 * dpr); i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.strokeStyle = col; g.lineWidth = 1.5 * dpr; g.lineJoin = 'round'; g.stroke();
}

export const fmtNum = (v) => (v == null ? '—' : v >= 1000 ? v.toLocaleString(LOCALE, { maximumFractionDigits: 0 }) : v >= 10 ? v.toFixed(2) : v.toPrecision(4));
export const pctSpan = (p) => { const e = h('span', 'chg ' + (p >= 0 ? 'up' : 'down'), `${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(2)}%`); return e; };
export const lines = (v, d) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : d).map((x) => String(x).trim()).filter(Boolean);

/** Gauge-style dial used by several widgets. */
export function dialEl() {
  const dial = h('div', 'g-dial'), val = h('div', 'g-val');
  dial.append(val);
  let svg = null;
  let hasTick = false;
  dial.set = (pct, text, unit, elapsed) => {
    const needTick = elapsed != null;
    if (!svg || needTick !== hasTick) {
      if (svg) svg.remove();
      dial.insertAdjacentHTML('afterbegin', ringSvg(pct, elapsed));
      svg = dial.firstElementChild;
      hasTick = needTick;
    } else {
      updateRingSvg(svg, pct);
      if (needTick) {
        const line = svg.querySelector('.pace');
        if (line) {
          const a = elapsed * 2 * Math.PI;
          const p = (rad) => [50 + Math.cos(a) * rad, 50 + Math.sin(a) * rad].map((v) => v.toFixed(1));
          const [x1, y1] = p(35), [x2, y2] = p(49);
          line.setAttribute('x1', x1);
          line.setAttribute('y1', y1);
          line.setAttribute('x2', x2);
          line.setAttribute('y2', y2);
        }
      }
    }
    val.replaceChildren(String(text), unit ? h('small', null, unit) : '');
  };
  return dial;
}

export function canKillAnywhere() {
  return (cfg.pages || []).some((p) => p.enabled !== false && (p.widgets || []).some((w) => w.type === 'processes' && w.options?.allowKill !== false));
}

export function reducedMotion() {
  try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  catch { return false; }
}

/** Tweens numeric text smoothly from its previous value to `target` (400ms on updates; 0 -> target on first render). */
export function tweenValue(el, target, formatFn, { duration = 400, from = undefined, initialDuration = 600 } = {}) {
  if (!el) return;
  if (el._tweenRaf) { cancelAnimationFrame(el._tweenRaf); el._tweenRaf = 0; }
  const num = Number(target);
  if (!Number.isFinite(num)) {
    el._tweenVal = undefined;
    el._tweenTarget = undefined;
    el.textContent = '—';
    return;
  }
  const hasPrev = el._tweenVal !== undefined && Number.isFinite(el._tweenVal);
  const hasFrom = from !== undefined && Number.isFinite(Number(from));
  const startVal = hasPrev ? el._tweenVal : hasFrom ? Number(from) : 0;
  const dur = (!hasPrev && !hasFrom) ? initialDuration : duration;
  const fmt = (v) => (formatFn ? formatFn(v) : String(Math.round(v)));
  if (idle() || reducedMotion() || Math.abs(num - startVal) < 1e-6) {
    el._tweenVal = num;
    el._tweenTarget = num;
    el.textContent = fmt(num);
    return;
  }
  el._tweenTarget = num;
  const start = performance.now();
  const step = (now) => {
    if (idle() || !el.isConnected) {
      el._tweenRaf = 0;
      el._tweenVal = num;
      el.textContent = fmt(num);
      return;
    }
    const p = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    const cur = startVal + (num - startVal) * eased;
    el._tweenVal = p >= 1 ? num : cur;
    el.textContent = fmt(p >= 1 ? num : cur);
    if (p < 1) el._tweenRaf = requestAnimationFrame(step);
    else el._tweenRaf = 0;
  };
  el._tweenRaf = requestAnimationFrame(step);
}

/** Counts up from 0 on first valid numeric render only; updates directly on subsequent ticks. */
export function countUpOnce(el, target, formatFn) {
  if (!el) return;
  const num = Number(target);
  if (!Number.isFinite(num)) { el.textContent = '—'; return; }
  if (el.dataset.counted === '1' || reducedMotion()) {
    el.dataset.counted = '1';
    el.textContent = formatFn ? formatFn(num) : String(Math.round(num));
    return;
  }
  el.dataset.counted = '1';
  tweenValue(el, num, formatFn, { from: 0, initialDuration: 760 });
}

const CLAUDE_SVG = '<svg class="brand-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>';
const OPENAI_SVG = '<svg class="brand-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>';
const GENERIC_AI_MARKS = {
  hermes: '<svg class="brand-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><path d="M6 6c2 2.5 10 2.5 12 0"/><path d="M8 10c1.5 2 6.5 2 8 0"/><path d="M9.5 14c1 1.3 4 1.3 5 0"/><circle cx="12" cy="4" r="1.5" fill="currentColor" stroke="none"/></svg>',
  opencode: '<svg class="brand-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3"/><circle cx="12" cy="12" r="2.5"/></svg>',
  grok: '<svg class="brand-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M7.5 16.5L16.5 7.5"/></svg>',
  cursor: '<svg class="brand-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><polygon points="12 3 20 12 12 21 4 12 12 3"/></svg>',
  generic: '<svg class="brand-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>',
};

/** Builds a circular brand mark element using the real assets in `brand/` where available. */
export function aiBrandMark(providerOrTool, cls = 'ai-mark') {
  const key = String(providerOrTool || '').split('@')[0].toLowerCase();
  const el = h('div', cls + (key ? ' is-' + key : ''));
  if (key === 'claude') {
    // the real mark, inlined with fill="currentColor": a mask of the file renders nothing, because the
    // svg in brand/ carries no fill and a black shape is a black mask (mask-mode: luminance)
    el.innerHTML = CLAUDE_SVG;
  } else if (key === 'codex' || key === 'openai') {
    el.innerHTML = OPENAI_SVG; // fill="currentColor" → the circle's --text, as before
  } else if (key === 'antigravity') {
    const img = h('img', 'brand-img');
    img.src = 'brand/antigravity.png';
    img.alt = '';
    img.draggable = false;
    el.appendChild(img);
  } else {
    el.innerHTML = GENERIC_AI_MARKS[key] || GENERIC_AI_MARKS.generic;
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Smooth monotone cubic through the points: the curve never overshoots the data it was given. */
function monotonePath(coords) {
  const n = coords.length;
  if (n < 2) return '';
  const dx = [], slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(coords[i + 1][0] - coords[i][0] || 0.0001);
    slope.push((coords[i + 1][1] - coords[i][1]) / dx[i]);
  }
  const m = new Array(n);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
    const lim = 3 * Math.min(Math.abs(slope[i - 1]), Math.abs(slope[i]));
    if (Math.abs(m[i]) > lim) m[i] = Math.sign(m[i]) * lim;
  }
  let d = `M${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = coords[i], [x1, y1] = coords[i + 1];
    d += ` C${(x0 + dx[i] / 3).toFixed(1)} ${(y0 + (m[i] * dx[i]) / 3).toFixed(1)}`
      + ` ${(x1 - dx[i] / 3).toFixed(1)} ${(y1 - (m[i + 1] * dx[i]) / 3).toFixed(1)}`
      + ` ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}

/** Updates a persistent SVG sparkline inside `wrap` (creates paths once so draw animation never replays every tick). */
export function updateSparkSvg(wrap, data, critical = false, secondaryData = null, color = null, minRange = 5) {
  if (!wrap) return;
  let svg = wrap._sparkSvg;
  if (!svg) {
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'spark-svg');
    svg.setAttribute('viewBox', '0 0 240 64');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path2 = document.createElementNS(SVG_NS, 'path');
    path2.setAttribute('class', 'spark-path-2');
    path2.setAttribute('pathLength', '100');
    path2.setAttribute('vector-effect', 'non-scaling-stroke');
    // the area under the curve: 10 % of the KPI colour (design system v2, B5.1)
    const area = document.createElementNS(SVG_NS, 'path');
    area.setAttribute('class', 'spark-area');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'spark-path');
    path.setAttribute('pathLength', '100');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    const dot = document.createElementNS(SVG_NS, 'path');
    dot.setAttribute('class', 'spark-dot');
    dot.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(area, path2, path, dot);
    wrap.replaceChildren(svg);
    wrap._sparkSvg = svg;
    wrap._sparkArea = area;
    wrap._sparkPath2 = path2;
    wrap._sparkPath = path;
    wrap._sparkDot = dot;
  }
  if (color) wrap.style.setProperty('--spark', color);
  wrap.classList.toggle('is-critical', !!critical);
  const vals = Array.isArray(data) ? data.filter((v) => v != null && Number.isFinite(Number(v))).map(Number) : [];
  const vals2 = Array.isArray(secondaryData) ? secondaryData.filter((v) => v != null && Number.isFinite(Number(v))).map(Number) : [];
  if (vals.length < 2) {
    wrap._sparkArea.setAttribute('d', '');
    wrap._sparkPath2.setAttribute('d', '');
    wrap._sparkPath.setAttribute('d', '');
    wrap._sparkDot.setAttribute('d', '');
    return;
  }
  const all = vals2.length >= 2 ? vals.concat(vals2) : vals;
  let min = Math.min(...all);
  let max = Math.max(...all);
  // a flat line must stay a flat line: every chart keeps at least `minRange` between floor and ceiling
  const span0 = max - min;
  if (span0 < minRange) {
    const mid = (min + max) / 2;
    min = Math.max(0, mid - minRange / 2);
    max = min + minRange;
  }
  const span = max - min || 1;
  const W = 240, H = 64, padY = 6, padR = 4;
  const toCoords = (arr) => arr.map((v, i) => [
    +((i / (arr.length - 1)) * (W - padR)).toFixed(1),
    +(H - padY - ((v - min) / span) * (H - padY * 2)).toFixed(1),
  ]);
  const coords = toCoords(vals);
  const last = coords[coords.length - 1];
  const d = monotonePath(coords);
  wrap._sparkPath.setAttribute('d', d);
  // close the same curve down to the baseline for the area fill
  wrap._sparkArea.setAttribute('d', `${d} L${last[0]} ${H} L${coords[0][0]} ${H} Z`);
  wrap._sparkPath2.setAttribute('d', vals2.length >= 2 ? monotonePath(toCoords(vals2)) : '');
  wrap._sparkDot.setAttribute('d', `M${last[0]} ${last[1]}h0.01`);
  if (!wrap._sparkDrawn && !reducedMotion()) {
    wrap._sparkDrawn = true;
    wrap._sparkPath.classList.add('animate-spark');
    if (vals2.length >= 2) wrap._sparkPath2.classList.add('animate-spark');
  }
}

/** Maps Open-Meteo WMO weather codes to crisp Lucide SVG icon names. */
export function wxSvgName(code, isDay = true) {
  const c = Number(code);
  if (c === 0) return isDay ? 'sun' : 'moon';
  if (c === 1 || c === 2) return 'cloud-sun';
  if (c === 3) return 'cloudy';
  if (c === 45 || c === 48) return 'cloud-fog';
  if ((c >= 51 && c <= 57)) return 'cloud-drizzle';
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'cloud-rain';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'cloud-snow';
  if (c >= 95) return 'cloud-lightning';
  return isDay ? 'cloud-sun' : 'cloudy';
}

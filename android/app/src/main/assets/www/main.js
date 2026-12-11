// perch desk panel: core, pages, navigation and data from the agent. The widgets live in widgets/*.js;
// they import what they need from here, so this module must not run code that needs them while it loads
// (the start section at the end runs after every module has loaded).
import { designGrid, gridForViewport, hasUprightLayout, landscapePlace, placeWidget, portraitLayout, uprightPlace, UPRIGHT_COLS, UPRIGHT_ROWS, widgetsOnGrid } from './grid.js';
import { W } from './registry.js';
import './appearance.js';
import { batteryReminder } from './battery-reminder.js';
import { cached } from './widgets/helpers.js';
import './widgets/basic.js';
import './widgets/stack.js';
import './widgets/time.js';
import './widgets/pc.js';
import './widgets/sky.js';
import './widgets/web.js';
import './widgets/photos.js';
import './widgets/controls.js';
import './widgets/console.js';
import './widgets/dictate.js';
import './widgets/camera.js';
import './widgets/spectrum.js';
import './widgets/steam-library.js';
import './widgets/lyrics.js';
import './widgets/prayer-times.js';
import './widgets/slack.js';

// perch desk panel. Pages are grids of widgets, designed in the agent's settings page.
// A phone is 12 × 6. A tablet keeps the 12 columns and adds rows, so the page holds more widgets.
// The panel talks to the perch agent through "/agent/*", which the Android shell proxies over USB
// (adb reverse) or Wi-Fi to the computer.

export const API = '/agent/api';
// The phone's native proxy only forwards requests that carry this header (or image GETs), so script in a sandboxed
// Custom HTML widget cannot reach the agent: adding the header to a cross-origin request needs a CORS preflight,
// which the proxy refuses. See MainActivity.fromPanel.
// A panel in a browser can stand for a device of its own (/panel/?device=monitor): the agent then gives it that device's
// pages and home page from Settings › Phones, as it does for each phone (the app sends its id itself). Same rule as the
// agent's for device ids: letters and digits, up to 32.
const DEVICE = (() => {
  try { const d = new URLSearchParams(location.search).get('device') || ''; return /^[A-Za-z0-9]{1,32}$/.test(d) ? d : ''; } catch (_) { return ''; }
})();
export const PANEL_HEADERS = { 'X-Perch-Panel': '1', ...(DEVICE ? { 'X-Perch-Device': DEVICE, 'X-Perch-Model': 'Browser' } : {}) };
export const I18n = window.PerchI18n;
export const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
/** A panel literal translated by its English text (i18n.js PANEL); English when the language has no entry. */
export const tp = (text) => (I18n && I18n.tp ? I18n.tp(text) : text);
/** tp() with {name} placeholders filled in after the lookup, so the English text with its placeholders is the key. */
export const tpv = (text, vars) => Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), tp(text));
/** A quota label or note the agent sends in English ("5-hour session", "Weekly · Opus", "Credits: 1,250"), in the panel
 *  language where it has the words; a model or group name in it stays as it is. */
export function quotaText(s) {
  if (!s || typeof s !== 'string') return s;
  const exact = tp(s);
  if (exact !== s) return exact;
  let m;
  if ((m = /^(.*?) · (.*)$/.exec(s))) return `${quotaText(m[1])}, ${m[2]}`;
  if ((m = /^(.*?) \((.*)\)$/.exec(s))) return `${quotaText(m[1])} (${m[2]})`;
  if ((m = /^(\d+(?:\.\d+)?)-hour$/.exec(s))) return tpv('{n}-hour', { n: m[1] });
  if ((m = /^(\d+)-day$/.exec(s))) return tpv('{n}-day', { n: m[1] });
  if ((m = /^Credits: (.*)$/.exec(s))) return tpv('Credits: {n}', { n: m[1] === 'unlimited' ? tp('unlimited') : m[1] });
  return s;
}
export let LOCALE = I18n ? I18n.getLocale() : 'en-GB';
export const COLS = 12;
export const ROWS = 6;
export const $ = (id) => document.getElementById(id);
// The native bridge (window.Android) is in every frame, sandboxed widgets included, so each call carries a key that only
// the panel's own frames receive (MainActivity.bridgeKey). This wrapper adds it.
const BRIDGE = ['battery', 'buzz', 'haptic', 'is24Hour', 'pcs', 'connectionSettings', 'selectPc', 'forgetPc', 'setBrightness', 'setHomeScreen', 'setOrientation',
  'setPinned', 'setVolumeKeys', 'setStandby', 'setLanguage', 'transport', 'sensors', 'version', 'canListen', 'listen', 'stopListening', 'cancelListening', 'trackpad', 'canWake', 'wakePc', 'openBridge', 'phoneMedia', 'phoneMediaArt', 'phoneMediaControl', 'phoneAudio', 'phoneVolume', 'phoneMute', 'openGitHubPullRequest', 'nextAlarm', 'openAlarms', 'setTorch'];
export const bridge = typeof Android === 'undefined' ? null : Object.fromEntries(BRIDGE.filter((m) => typeof Android[m] === 'function')
  .map((m) => [m, (...args) => Android[m](window.__perchKey || '', ...args)]));
// Live preview inside the agent's layout editor: the layout comes from the editor (unsaved), not from the agent.
export const PREVIEW = new URLSearchParams(location.search).has('preview') && window.parent !== window;

/** Used until the agent has sent its settings once (first start without a connection). */
export const FALLBACK_PAGES = [{
  id: 'home', title: 'Home', icon: '🏠', enabled: true, widgets: [
    { id: 'quotas', type: 'quotas', x: 0, y: 0, w: 8, h: 3, options: {} },
    { id: 'clock', type: 'clock', x: 8, y: 0, w: 4, h: 3, options: {} },
    { id: 'computer', type: 'computer', x: 0, y: 3, w: 5, h: 3, options: {} },
    { id: 'media', type: 'media', x: 5, y: 3, w: 7, h: 3, options: {} },
  ],
}];

export const DEFAULT_CFG = {
  weather: { city: 'Tallinn', lat: 59.437, lon: 24.745, unit: 'celsius', model: '' },
  night: { enabled: true, start: '00:30', end: '07:30', brightness: 0.02 },
  display: { showSeconds: true, idleReturnSec: 90, vibrate: true, finishToast: true, finishSound: false, approvalSound: false, finishSoundVolume: 70, volumeKeys: true, nightWhenUnreachable: false, unreachableNightDelayMin: 5, pageBar: 'dots', pageBarSide: 'bottom' },
  opencode: { alwaysCountdownSec: 10 },
  pages: FALLBACK_PAGES,
  shortcuts: [],
};

export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};

export let cfg = PREVIEW ? { ...DEFAULT_CFG, pages: [] } : { ...DEFAULT_CFG, ...store.get('cfg', {}) };
export let cfgVersion = null;
// Display choices made on this tablet (Settings > Behaviour): they sit on top of what the computer sends.
function applyLocalDisp() {
  try {
    const l = JSON.parse(localStorage.getItem('pb-disp') || '{}');
    if (l && typeof l === 'object' && Object.keys(l).length) cfg.display = { ...(cfg.display || {}), ...l };
  } catch (_) {}
}
applyLocalDisp();
export function setCfgVersion(v) { if (v != null) cfgVersion = v; }
let configRequest = 0;
let appliedConfigRequest = 0;
let writeBarrier = 0; // config reads numbered below this started before the panel's own last write
export let online = null;
export let lastTouch = Date.now();
export let lastUserTouch = 0;     // last real touch or key (rules wait a while after it)
export let wakeUntil = 0;
export let rulesPaused = null;    // unix ms until which the agent's rules are paused
export let nightOn = null;
let refreshBatteryReminder;
// AOD (#859): the night screen turned on by hand from the overview and kept until it is turned off, with a weather line.
// Only on the phone: kept in the WebView's storage, and a storage that can't be read means off.
export let aodOn = !PREVIEW && store.get('aod', false) === true;
let aodExitTimer = 0;
export let evSeq = null;          // last event seq the agent reported in a state (notifications, page switches…)
let evReplay = false;             // the agent restarted: the next poll replays the events it kept (from 0)
let evGen = 0;                    // bumped when a restart arms evReplay, so an answer already in flight cannot disarm a newer one
let stateTs = 0;                  // server ts of the newest state applied (a late response must not reset the events)
let stateTsAt = 0;                // when (on this phone's clock) the state carrying stateTs arrived
/** The computer's clock now, from the newest state's ts and the time since it arrived: an age taken against it does
 * not depend on the phone's clock being set right. Falls back to the phone's clock before the first state. */
export const agentClock = () => (stateTs && stateTsAt ? stateTs + (Date.now() - stateTsAt) : Date.now());
const evSeen = new Set();         // event seqs already handled in this agent run (the stream and a poll can repeat one)
const evMark = (s) => { evSeen.add(s); if (evSeen.size > 400) evSeen.delete(evSeen.values().next().value); };
let evQueue = [];                 // live events held while a replay is armed — the backlog must apply before them
let evDrop = 0;                   // highest seq pushed out of a full evQueue (0 = none lost) — replay covers them or retries
const evDrain = () => {           // the backlog applied: release the held events in seq order
  for (const e of evQueue.sort((a, b) => a.seq - b.seq)) if (!evSeen.has(e.seq)) { evMark(e.seq); handleEvent(e); }
  evQueue = [];
};
let evPre = null;                 // stream events before the first state of a connection — that state picks the run first
const evOffer = (e) => {          // one event from the stream or a state answer: dedupe, then hold or dispatch
  if (typeof e.seq !== 'number' || evSeen.has(e.seq)) return;
  // a replay is armed: hold it so the backlog applies first — the drain sorts held and replayed events together
  if (evReplay) {
    if (!evQueue.some((q) => q.seq === e.seq)) evQueue.push(e);
    if (evQueue.length > 100) evDrop = Math.max(evDrop, evQueue.shift().seq);
  } else { evMark(e.seq); handleEvent(e); }
};
export let pushVersion = null;

/** Latest data from the agent and the web; widgets read from here. */
export const D = { state: null, quotas: null, llamaswap: null, work: null, procs: null, push: {}, weather: null, calendar: null, notes: store.get('notes', []) };

export const HIST = 90;
export const hist = { cpu: [], gpu: [], ram: [], vram: [], down: [], up: [], ping: [], gputemp: [], cputemp: [], hotspot: [], gpupower: [], gpuclock: [], cpupower: [] };
export const pushHist = (k, v) => { const a = hist[k]; a.push(v ?? 0); if (a.length > HIST) a.shift(); };
// the agent numbers its samples (pc.seq); a state sent again for a media or volume change carries the same one and
// adds no point, so the charts move once per sample. Agents before seq send none: every state adds a point, as before
let histSeq = null;
let histRunId = null;
export let histVer = 0;

// ---------------------------------------------------------------- helpers
/** fetch() to the panel's local/USB feed proxy when the phone cannot reach an allowed public HTTPS feed directly. */
export async function safeFetch(url, opts = {}) {
  try {
    return await fetch(url, opts);
  } catch (e) {
    if (!opts.signal?.aborted && typeof url === 'string' && url.startsWith('https://')) {
      return await fetch(`${API}/proxy?url=${encodeURIComponent(url)}`, {
        ...opts,
        headers: { ...(opts.headers || {}), ...PANEL_HEADERS },
      });
    }
    throw e;
  }
}

export async function api(path, method = 'GET', timeout = 2500) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  // The deadline rejects the caller itself instead of only aborting the request. Aborting is not enough: a body
  // that started arriving can leave the read pending after the signal fires, and a caller waiting on it never
  // reaches its own finally - that is what left the approval poll switched off for good.
  const deadline = new Promise((_, fail) => setTimeout(() => fail(new Error('timeout')), timeout));
  try {
    const work = (async () => {
      // the app's bridge waits as long as this call does (X-Perch-Timeout), not its own 4 s (#720)
      const r = await fetch(API + path, { method, signal: ctl.signal, cache: 'no-store', headers: { ...PANEL_HEADERS, 'X-Perch-Timeout': String(timeout) } });
      if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
      const ct = r.headers.get('content-type') || '';
      // Awaited on purpose: the timer is cleared in finally, so returning the promise unawaited let a response that
      // sent its headers and then stalled hold the caller for good, past its own deadline.
      return ct.includes('json') ? await r.json() : await r.text();
    })();
    work.catch(() => {}); // whichever side loses the race must not surface as an unhandled rejection
    return await Promise.race([work, deadline]);
  } finally { clearTimeout(t); }
}

export const haptic = () => { try { bridge && bridge.haptic(); } catch (_) {} };
export const buzz = (p) => { try { if (bridge && !nightOn && cfg.display?.vibrate !== false) bridge.buzz(p); } catch (_) {} };
// One AudioContext for the whole panel: Chrome limits how many can be open, so a new one per chime would run out.
// It is suspended a second after the last tone, so a panel that runs all day doesn't keep an audio output open.
let chimeCtx = null, chimeIdle = 0;
/**
 * A short tone for timers, made with Web Audio so the app needs no sound file. Silent on the night screen, like
 * buzz(). volume is a percentage (10–100); finished plays a rising three-note pattern instead of two beeps.
 */
export const chime = (volume, finished = false) => {
  try {
    if (nightOn) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!chimeCtx) chimeCtx = new Ctx();
    // a context made without a tap starts suspended in a desktop browser; the phone's WebView allows playback
    if (chimeCtx.state === 'suspended') { const r = chimeCtx.resume(); if (r && r.catch) r.catch(() => {}); }
    const peak = 0.4 * Math.min(100, Math.max(10, +volume || 60)) / 100; // below 1, so two notes never clip
    const notes = finished ? [660, 880, 1100] : [880, 880];
    const t0 = chimeCtx.currentTime + 0.02;
    notes.forEach((freq, i) => {
      const at = t0 + i * 0.25, osc = chimeCtx.createOscillator(), gain = chimeCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(peak, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22); // a quick fade-out, no click at the end
      osc.connect(gain);
      gain.connect(chimeCtx.destination);
      osc.start(at);
      osc.stop(at + 0.24);
    });
    clearTimeout(chimeIdle);
    const ctx = chimeCtx;
    chimeIdle = setTimeout(() => {
      try { if (ctx.state === 'running' && ctx.suspend) { const r = ctx.suspend(); if (r && r.catch) r.catch(() => {}); } } catch (_) {}
    }, (notes.length * 0.25 + 1) * 1000);
  } catch (_) {}
};
export const transport = () => { try { return bridge ? bridge.transport() : ''; } catch (_) { return ''; } };

/** h('div', 'cls', child, 'text', [more]) */
export function h(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids.flat(3)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}

/** Built-in English text (a default widget title) marked lang="en": the panel's <html lang> follows the chosen
 *  language, and text-transform: uppercase would otherwise apply that language's case rules to English words
 *  (in Turkish "Notifications" becomes "NOTİFİCATİONS"). Titles the user typed are left as they are. */
export function en(text) {
  const e = document.createElement('span');
  // a title the panel language has a translation for is that language's text, not English
  const local = tp(text);
  if (local !== text) { e.textContent = local; return e; }
  e.lang = 'en';
  e.textContent = text;
  return e;
}

/* Interface icons: Lucide (https://lucide.dev), ISC license — a small inline set keeps the
   panel's chrome consistent across platforms and works fully offline. Icons are decorative
   (aria-hidden); the controls they sit in carry the accessible names.
   Lucide licence (ISC): Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
   All other copyright (c) for Lucide are held by Lucide Contributors 2022.
   Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby
   granted, provided that the above copyright notice and this permission notice appear in all copies. */
const ICONS = {
  x: 'M18 6 6 18M6 6l12 12',
  hourglass: 'M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2',
  wifi: 'M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.859a10 10 0 0 1 14 0M8.5 16.429a5 5 0 0 1 7 0',
  wifiOff: 'M8.5 16.5a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16.85 11.25a10 10 0 0 1 2.22 1.68M5 13a10 10 0 0 1 5.24-2.76M12 20h.01M2 2l20 20',
  warn: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01',
  check: 'M20 6 9 17l-5-5',
  err: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 8v4M12 16h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  monitor: 'M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z|M8 20h8|M12 16v4',
  'mic-off': 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v1a7 7 0 0 1-14 0v-1M12 18v4M8 22h8|M3 3l18 18',
  'headphone-off': 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3|M3 3l18 18',
  'log-out': 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4|M10 17l-5-5 5-5|M5 12h12',
  'chevron-down': 'm6 9 6 6 6-6',
  'chevron-right': 'm9 18 6-6-6-6',
  'arrow-left': 'M19 12H5|M12 19l-7-7 7-7',
  'screen-share': 'M13 3H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3|M8 21h8|M12 17v4|M17 8l5-5|M17 3h5v5',
  'screen-share-off': 'M13 3H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3|M8 21h8|M12 17v4|M22 3l-5 5|M17 3l5 5',
  'external-link': 'M15 3h6v6|M10 14L21 3|M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  play: 'M6 3l14 9-14 9V3z',
  mic: 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v1a7 7 0 0 1-14 0v-1M12 18v4M8 22h8',
  'alarm-clock': 'M4 13a8 8 0 1 0 16 0a8 8 0 1 0 -16 0|M12 9v4l2 2|M5 3 2 6|m22 6-3-3|M6.38 18.7 4 21|M17.64 18.67 20 21',
  activity: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2',
  'app-window': 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z|M10 4v4|M2 8h20|M6 4v4',
  'arrow-left-right': 'M8 3 4 7l4 4|M4 7h16|m16 21 4-4-4-4|M20 17H4',
  'arrow-up': 'm5 12 7-7 7 7|M12 19V5',
  'asterisk': 'M12 6v12|M17.196 9 6.804 15|m6.804 9 10.392 6',
  'battery': 'M4 7h12a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2z|M22 11L22 13',
  'bed': 'M2 4v16|M2 8h18a2 2 0 0 1 2 2v10|M2 17h20|M6 8v9',
  'bell': 'M10.268 21a2 2 0 0 0 3.464 0|M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
  'bell-off': 'M10.268 21a2 2 0 0 0 3.464 0|M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742|m2 2 20 20|M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05',
  'bot': 'M12 8V4H8|M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z|M2 14h2|M20 14h2|M15 13v2|M9 13v2',
  'brush': 'm9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08|M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z',
  'calculator': 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2z|M8 6L16 6|M16 14L16 18|M16 10h.01|M12 10h.01|M8 10h.01|M12 14h.01|M8 14h.01|M12 18h.01|M8 18h.01',
  'calendar': 'M8 2v4|M16 2v4|M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z|M3 10h18',
  'calendar-days': 'M8 2v4|M16 2v4|M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z|M3 10h18|M8 14h.01|M12 14h.01|M16 14h.01|M8 18h.01|M12 18h.01|M16 18h.01',
  'camera': 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z|M9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  'car': 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2|M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0|M9 17h6|M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  'cat': 'M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5Z|M8 14v.5|M16 14v.5|M11.25 16.25h1.5L12 17l-.75-.75Z',
  'chart-column': 'M3 3v16a2 2 0 0 0 2 2h16|M18 17V9|M13 17V5|M8 17v-3',
  'circle-check': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|m9 12 2 2 4-4',
  'circle-dot': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
  'circle-x': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|m15 9-6 6|m9 9 6 6',
  'clapperboard': 'M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z|m6.2 5.3 3.1 3.9|m12.4 3.4 3.1 4|M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  'clock': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|M12 6L12 12L16 14',
  'clock-10': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|M12 6L12 12L8 10',
  'cloud-drizzle': 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242|M8 19v1|M8 14v1|M16 19v1|M16 14v1|M12 21v1|M12 16v1',
  'cloud-fog': 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242|M16 17H7|M17 21H9',
  'cloud-lightning': 'M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973|m13 12-3 5h4l-3 5',
  'cloud-rain': 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242|M16 14v6|M8 14v6|M12 16v6',
  'cloud-snow': 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242|M8 15h.01|M8 19h.01|M12 17h.01|M12 21h.01|M16 15h.01|M16 19h.01',
  'cloud-sun': 'M12 2v2|m4.93 4.93 1.41 1.41|M20 12h2|m19.07 4.93-1.41 1.41|M15.947 12.65a4 4 0 0 0-5.925-4.128|M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z',
  'cloud-sun-rain': 'M12 2v2|m4.93 4.93 1.41 1.41|M20 12h2|m19.07 4.93-1.41 1.41|M15.947 12.65a4 4 0 0 0-5.925-4.128|M3 20a5 5 0 1 1 8.9-4H13a3 3 0 0 1 2 5.24|M11 20v2|M7 19v2',
  'cloudy': 'M17.5 21H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z|M22 10a3 3 0 0 0-3-3h-2.207a5.502 5.502 0 0 0-10.702.5',
  'coffee': 'M10 2v2|M14 2v2|M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1|M6 2v2',
  'coins': 'M2 8a6 6 0 1 0 12 0a6 6 0 1 0 -12 0|M18.09 10.37A6 6 0 1 1 10.34 18|M7 6h1v4|m16.71 13.88.7.71-2.82 2.82',
  'container': 'M22 7.7c0-.6-.4-1.2-.8-1.5l-6.3-3.9a1.72 1.72 0 0 0-1.7 0l-10.3 6c-.5.2-.9.8-.9 1.4v6.6c0 .5.4 1.2.8 1.5l6.3 3.9a1.72 1.72 0 0 0 1.7 0l10.3-6c.5-.3.9-1 .9-1.5Z|M10 21.9V14L2.1 9.1|m10 14 11.9-6.9|M14 19.8v-8.1|M18 17.5V9.4',
  'cpu': 'M12 20v2|M12 2v2|M17 20v2|M17 2v2|M2 12h2|M2 17h2|M2 7h2|M20 12h2|M20 17h2|M20 7h2|M7 20v2|M7 2v2|M4 4h16v16H4z|M8 8h8v8H8z',
  'door-open': 'M13 4h3a2 2 0 0 1 2 2v14|M2 20h3|M13 20h9|M10 12v.01|M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z',
  'droplet': 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z',
  'egg-fried': 'M8 12.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0|M3 8c0-3.5 2.5-6 6.5-6 5 0 4.83 3 7.5 5s5 2 5 6c0 4.5-2.5 6.5-7 6.5-2.5 0-2.5 2.5-6 2.5s-7-2-7-5.5c0-3 1.5-3 1.5-5C3.5 10 3 9 3 8Z',
  'eye': 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0|M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  'fan': 'M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z|M12 12v.01',
  'flame': 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z',
  'flask-conical': 'M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2|M6.453 15h11.094|M8.5 2h7',
  'flower-2': 'M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1|M10 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0|M12 10v12|M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5Z|M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z',
  'folder': 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
  'footprints': 'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z|M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z|M16 17h4|M4 13h4',
  'gamepad-2': 'M6 11L10 11|M8 9L8 13|M15 12L15.01 12|M18 10L18.01 10|M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z',
  'github': 'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4|M9 18c-4.51 2-5-2-7-2',
  'globe': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20|M2 12h20',
  'hand': 'M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2|M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2|M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8|M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
  'hard-drive': 'M22 12L2 12|M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z|M6 16L6.01 16|M10 16L10.01 16',
  'hash': 'M4 9L20 9|M4 15L20 15|M10 3L8 21|M16 3L14 21',
  'headphones': 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3',
  'house': 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8|M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  'image': 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z|M7 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0|m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21',
  'keyboard': 'M10 8h.01|M12 12h.01|M14 8h.01|M16 12h.01|M18 8h.01|M6 8h.01|M7 16h10|M8 12h.01|M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z',
  'laptop': 'M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16',
  'layout-grid': 'M3 3h7v7H3z|M14 3h7v7h-7z|M14 14h7v7h-7z|M3 14h7v7H3z',
  'leaf': 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z|M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12',
  'lightbulb': 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5|M9 18h6|M10 22h4',
  'lock': 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2z|M7 11V7a5 5 0 0 1 10 0v4',
  'lock-open': 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2z|M7 11V7a5 5 0 0 1 9.9-1',
  'mail': 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z|m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7',
  'mailbox': 'M22 17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.5C2 7 4 5 6.5 5H18c2.2 0 4 1.8 4 4v8Z|M15 9L18 9L18 11|M6.5 5C9 5 11 7 11 9.5V17a2 2 0 0 1-2 2|M6 10L7 10',
  'message-square': 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  'moon': 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
  'mouse': 'M12 2h0a7 7 0 0 1 7 7v6a7 7 0 0 1 -7 7h-0a7 7 0 0 1 -7 -7v-6a7 7 0 0 1 7 -7z|M12 6v4',
  'music': 'M9 18V5l12-2v13|M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0|M15 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  'newspaper': 'M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2|M18 14h-8|M15 18h-5|M10 6h8v4h-8V6Z',
  'notebook-pen': 'M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4|M2 6h4|M2 10h4|M2 14h4|M2 18h4|M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
  'package': 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z|M12 22V12|m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7|m7.5 4.27 9 5.15',
  'pen': 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
  'person-standing': 'M11 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0|m9 20 3-6 3 6|m6 8 6 2 6-2|M12 10v4',
  'phone': 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
  'plug': 'M12 22v-5|M9 8V2|M15 8V2|M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z',
  'plus': 'M5 12h14|M12 5v14',
  'minus': 'M5 12h14',
  'printer': 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2|M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6|M7 14h10a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1z',
  'radio': 'M4.9 19.1C1 15.2 1 8.8 4.9 4.9|M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5|M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0|M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5|M19.1 4.9C23 8.8 23 15.1 19.1 19',
  'radio-tower': 'M4.9 16.1C1 12.2 1 5.8 4.9 1.9|M7.8 4.7a6.14 6.14 0 0 0-.8 7.5|M10 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0|M16.2 4.8c2 2 2.26 5.11.8 7.47|M19.1 1.9a9.96 9.96 0 0 1 0 14.1|M9.5 18h5|m8 22 4-11 4 11',
  'rocket': 'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z|m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z|M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0|M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5',
  'scissors': 'M3 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0|M8.12 8.12 12 12|M20 4 8.12 15.88|M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0|M14.8 14.8 20 20',
  'scroll-text': 'M15 12h-5|M15 8h-5|M19 17V5a2 2 0 0 0-2-2H4|M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3',
  'settings': 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z|M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  'shower-head': 'm4 4 2.5 2.5|M13.5 6.5a4.95 4.95 0 0 0-7 7|M15 5 5 15|M14 17v.01|M10 16v.01|M13 13v.01|M16 10v.01|M11 20v.01|M17 14v.01|M20 11v.01',
  'signal': 'M2 20h.01|M7 20v-4|M12 20v-8|M17 20V8|M22 4v16',
  'skip-back': 'M19 20L9 12L19 4L19 20z|M5 19L5 5',
  'skip-forward': 'M5 4L15 12L5 20L5 4z|M19 5L19 19',
  'sliders-horizontal': 'M21 4L14 4|M10 4L3 4|M21 12L12 12|M8 12L3 12|M21 20L16 20|M12 20L3 20|M14 2L14 6|M8 10L8 14|M16 18L16 22',
  'smartphone': 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2z|M12 18h.01',
  'snowflake': 'M2 12L22 12|M12 2L12 22|m20 16-4-4 4-4|m4 8 4 4-4 4|m16 4-4 4-4-4|m8 20 4-4 4 4',
  'sparkles': 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z|M20 3v4|M22 5h-4|M4 17v2|M5 18H3',
  'sofa': 'M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3|M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z|M4 18v2|M20 18v2|M12 4v9',
  'sprout': 'M7 20h10|M10 20c5.5-2.5.8-6.4 3-10|M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z|M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z',
  'square': 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z',
  'star': 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z',
  'sun': 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0|M12 2v2|M12 20v2|m4.93 4.93 1.41 1.41|m17.66 17.66 1.41 1.41|M2 12h2|M20 12h2|m6.34 17.66-1.41 1.41|m19.07 4.93-1.41 1.41',
  'sunrise': 'M12 2v8|m4.93 10.93 1.41 1.41|M2 18h2|M20 18h2|m19.07 10.93-1.41 1.41|M22 22H2|m8 6 4-4 4 4|M16 18a4 4 0 0 0-8 0',
  'target': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|M6 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0|M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  'thermometer': 'M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z',
  'timer': 'M10 2L14 2|M12 14L15 11|M4 14a8 8 0 1 0 16 0a8 8 0 1 0 -16 0',
  'trending-up': 'M22 7L13.5 15.5L8.5 10.5L2 17|M16 7L22 7L22 13',
  'tv': 'M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2z|M17 2L12 7L7 2',
  'type': 'M4 7L4 4L20 4L20 7|M9 20L15 20|M12 4L12 20',
  'user': 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2|M8 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
  'vibrate': 'm2 8 2 2-2 2 2 2-2 2|m22 8-2 2 2 2-2 2 2 2|M9 5h6a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-12a1 1 0 0 1 1 -1z',
  'video': 'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5|M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z',
  'volume-2': 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z|M16 9a5 5 0 0 1 0 6|M19.364 18.364a9 9 0 0 0 0-12.728',
  'volume-x': 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z|M22 9L16 15|M16 9L22 15',
  'washing-machine': 'M3 6h3|M17 6h.01|M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2z|M7 13a5 5 0 1 0 10 0a5 5 0 1 0 -10 0|M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5',
  'wind': 'M12.8 19.6A2 2 0 1 0 14 16H2|M17.5 8a2.5 2.5 0 1 1 2 4H2|M9.8 4.4A2 2 0 1 1 11 8H2',
  'wrench': 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  'zap': 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z',
  'flag': 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z|M4 22L4 15',
  'rotate-ccw': 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8|M3 3v5h5',
  'calendar-range': 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z|M16 2v4|M3 10h18|M8 2v4|M17 14h-6|M13 18H7|M7 14h.01|M17 18h.01',
  'compass': 'm16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z|M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0',
  'fast-forward': 'M13 19L22 12L13 5L13 19z|M2 19L11 12L2 5L2 19z',
  'folder-open': 'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2',
  'folders': 'M20 17a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.9a2 2 0 0 1-1.69-.9l-.81-1.2a2 2 0 0 0-1.67-.9H8a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2Z|M2 8v11a2 2 0 0 0 2 2h14',
  'music-2': 'M4 18a4 4 0 1 0 8 0a4 4 0 1 0 -8 0|M12 18V2l7 4',
  'palette': 'M13 6.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0|M17 10.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0|M8 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0|M6 12.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0|M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z',
  'piano': 'M18.5 8c-1.4 0-2.6-.8-3.2-2A6.87 6.87 0 0 0 2 9v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-8.5C22 9.6 20.4 8 18.5 8|M2 14h20|M6 14v4|M10 14v4|M14 14v4|M18 14v4',
  'projector': 'M5 7 3 5|M9 6V3|m13 7 2-2|M6 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0|M11.83 12H20a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h2.17|M16 16h2',
  'puzzle': 'M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z',
  'shuffle': 'm18 14 4 4-4 4|m18 2 4 4-4 4|M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22|M2 6h1.972a4 4 0 0 1 3.6 2.2|M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45',
  'sliders-vertical': 'M4 21L4 14|M4 10L4 3|M12 21L12 12|M12 8L12 3|M20 21L20 16|M20 12L20 3|M2 14L6 14|M10 8L14 8|M18 16L22 16',
  'trash-2': 'M3 6h18|M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6|M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2|M10 11L10 17|M14 11L14 17',
  'umbrella': 'M22 12a10.06 10.06 1 0 0-20 0Z|M12 12v8a2 2 0 0 0 4 0|M12 2v1',
  'volume-1': 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z|M16 9a5 5 0 0 1 0 6',
};

// Lucide shapes with several elements are stored as one path per element, joined with '|'.
export function icon(name, cls = '') {
  const t = document.createElement('template');
  const paths = (ICONS[name] || '').split('|').map((d) => `<path d="${d}"/>`).join('');
  t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const s = t.content.firstElementChild;
  s.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''));
  s.dataset.icon = name;
  return s;
}

/* Emoji → Lucide icon. Saved configs (shortcut icons, Home Assistant icons, widget catalog) and
   translations still hold emoji as plain text; every place that shows one goes through emo()/rich(),
   so the panel draws the same line icons everywhere and unknown characters (a custom emoji or text) stay as typed. */
const EMOJI_ICON = { '🏠': 'house', '☀': 'sun', '🌙': 'moon', '🌤': 'cloud-sun', '⛅': 'cloud-sun', '☁': 'cloudy', '🌫': 'cloud-fog', '🌦': 'cloud-sun-rain', '🌧': 'cloud-rain', '🌨': 'cloud-snow', '❄': 'snowflake', '⛈': 'cloud-lightning', '🌡': 'thermometer', '📱': 'smartphone', '⚡': 'zap', '📹': 'video', '🎙': 'mic', '📶': 'signal', '🎛': 'sliders-horizontal', '💬': 'message-square', '🔋': 'battery', '⏭': 'skip-forward', '⏮': 'skip-back', '⏯': 'play', '🔤': 'type', '🕒': 'clock', '🎵': 'music', '📈': 'trending-up', '⏲': 'timer', '⏱': 'timer', '📊': 'chart-column', '💾': 'hard-drive', '🎮': 'gamepad-2', '✳': 'asterisk', '🤖': 'bot', '🐙': 'github', '⚙': 'settings', '🔘': 'circle-dot', '🌍': 'globe', '🌐': 'globe', '📅': 'calendar', '🍅': 'timer', '⏳': 'hourglass', '📝': 'notebook-pen', '💻': 'laptop', '📡': 'radio-tower', '📬': 'mailbox', '🕰': 'alarm-clock', '📆': 'calendar-days', '🔢': 'hash', '🫁': 'wind', '✅': 'circle-check', '🔥': 'flame', '🎯': 'target', '🔊': 'volume-2', '🌅': 'sunrise', '🍃': 'leaf', '📰': 'newspaper', '🗞': 'newspaper', '🖼': 'image', '💱': 'arrow-left-right', '🪙': 'coins', '🖥': 'monitor', '🎧': 'headphones', '🖱': 'mouse', '⌨': 'keyboard', '🖊': 'pen', '🔇': 'volume-x', '🔕': 'bell-off', '📞': 'phone', '💡': 'lightbulb', '🔌': 'plug', '🌀': 'fan', '🪟': 'app-window', '📜': 'scroll-text', '🎬': 'clapperboard', '🧑': 'user', '🧹': 'brush', '📷': 'camera', '💧': 'droplet', '🚪': 'door-open', '🏃': 'footprints', '🧍': 'person-standing', '🫧': 'cloudy', '🔒': 'lock', '📳': 'vibrate', '🔓': 'lock-open', '⚠': 'warn', '🔴': 'radio', '🕙': 'clock-10', '👀': 'eye', '❌': 'circle-x', '⏸': 'pause', '🔔': 'bell', '📧': 'mail', '🧮': 'calculator', '✂': 'scissors', '🚀': 'rocket', '🐳': 'container', '🧪': 'flask-conical', '🛠': 'wrench', '📦': 'package', '⭐': 'star', '🦊': 'cat', '📁': 'folder', '📺': 'tv', '🚿': 'shower-head', '🛋': 'sofa', '🛏': 'bed', '🍳': 'egg-fried', '☕': 'coffee', '🌱': 'sprout', '🪴': 'flower-2', '🚗': 'car', '🧺': 'washing-machine', '🖨': 'printer', '📻': 'radio', '➕': 'plus', '⬆': 'arrow-up', '◻': 'square', '👋': 'hand', '🧭': 'compass', '🗓': 'calendar-range', '🏖': 'umbrella', '🧩': 'puzzle', '🗂': 'folders', '🎚': 'sliders-vertical', '🔉': 'volume-1', '⏩': 'fast-forward', '🔀': 'shuffle', '📂': 'folder-open', '📽': 'projector', '🎶': 'music-2', '🎹': 'piano', '🎨': 'palette', '🗑': 'trash-2' };
// A mapped emoji only counts when it stands alone: not part of a longer sequence (skin tone, joined with U+200D, or a combining mark: keycap, either variation selector); a selector that is not ours to take must not be given back.
// No lookbehind for the preceding U+200D: Safari before 16.4 (iOS 15 and older iPads) rejects it and the module
// fails to load. rich() skips a match that follows U+200D instead, which is the same rule.
const EMOJI_RE = new RegExp('(' + Object.keys(EMOJI_ICON).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\uFE0F?(?![\\u{1F3FB}-\\u{1F3FF}\\u200D\\p{M}])', 'gu');
export const emojiIcon = (e) => EMOJI_ICON[String(e == null ? '' : e).replace(/\uFE0F/g, '').trim()];
/** A node for one emoji: its icon when we have one, otherwise the text as typed. */
/** Names a control that holds only an icon (the icons are aria-hidden), and gives it a tooltip. */
export function labelled(el, text) { el.setAttribute('aria-label', text); el.title = text; return el; }
export function emo(e, cls = '') { const n = emojiIcon(e); return n ? icon(n, cls) : document.createTextNode(e == null ? '' : String(e)); }
/** A text with every known emoji swapped for its inline icon (a DocumentFragment, ready for append/replaceChildren). */
export function rich(text) {
  const frag = document.createDocumentFragment(), s = String(text == null ? '' : text);
  let last = 0, m;
  EMOJI_RE.lastIndex = 0;
  while ((m = EMOJI_RE.exec(s))) {
    if (m.index > 0 && s.charCodeAt(m.index - 1) === 0x200D) {
      EMOJI_RE.lastIndex = m.index + (s.codePointAt(m.index) > 0xFFFF ? 2 : 1);
      continue;
    }
    if (m.index > last) frag.append(s.slice(last, m.index));
    frag.append(icon(EMOJI_ICON[m[1]], 'm'));
    last = m.index + m[0].length;
  }
  if (last < s.length) frag.append(s.slice(last));
  return frag;
}

export const pad = (n) => String(n).padStart(2, '0');
// Clock times follow display.hour12: false ("14:05", default), true ("2:05 PM") or "auto" (follow the phone). Pass hours 0-23.
export function hour12() {
  const pref = cfg.display?.hour12;
  if (pref === true || pref === 'true') return true;
  if (pref === 'auto') {
    try { if (bridge?.is24Hour) return !bridge.is24Hour(); } catch (_) {}
    try { return Boolean(new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12); } catch (_) {}
  }
  return false;
}
let clockPeriodLocale, clockPeriodFormatter;
export function clockPeriod(date) {
  const fallback = date.getHours() < 12 ? 'AM' : 'PM';
  try {
    if (clockPeriodLocale !== LOCALE) {
      clockPeriodFormatter = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', hour12: true });
      clockPeriodLocale = LOCALE;
    }
    return clockPeriodFormatter.formatToParts(date).find(part => part.type === 'dayPeriod')?.value || fallback;
  } catch (_) {
    return fallback;
  }
}
export const fmtClock = (H, M, period = H < 12 ? 'AM' : 'PM') => (hour12() ? `${H % 12 || 12}:${pad(M)} ${period}` : `${pad(H)}:${pad(M)}`);
const fmtNightClock = (d) => fmtClock(d.getHours(), d.getMinutes(), clockPeriod(d));
export const fmtHM = (d) => fmtClock(d.getHours(), d.getMinutes());
export const fmtTime = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + pad(m % 60) : m) + ':' + pad(s % 60); };
export function fmtRate(bps) {
  if (bps == null) return ['—', ''];
  if (bps >= 1e9) return [(bps / 1e9).toFixed(1), tp('GB/s')];
  if (bps >= 1e6) return [(bps / 1e6).toFixed(bps >= 1e8 ? 0 : 1), tp('MB/s')];
  if (bps >= 1e3) return [(bps / 1e3).toFixed(0), tp('KB/s')];
  return [Math.round(bps).toString(), tp('B/s')];
}
export const rateStr = (b) => fmtRate(b).join(' ');
export function fmtDur(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return t('time.min', { m });
  const hr = Math.floor(m / 60);
  if (hr < 24) return t('time.hMin', { h: hr, m: m % 60 });
  const d = Math.floor(hr / 24);
  return t('time.dH', { d, h: hr % 24 });
}
export function shortDur(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 1) return t('time.now');
  if (m < 60) return tpv('{m}m', { m });
  const hr = Math.floor(m / 60);
  return hr < 24 ? tpv('{h}h {m}m', { h: hr, m: m % 60 }) : tpv('{d}d', { d: Math.floor(hr / 24) });
}
export const ago = (ts) => { const d = Date.now() - ts; return d < 60_000 ? t('time.justNow') : t('time.ago', { dur: shortDur(d) }); };
export const r1 = (v) => (v == null ? '—' : (Math.round(v * 10) / 10).toString());
export const fmtMem = (mb) => (mb >= 1024 ? (mb / 1024).toFixed(1) + ' ' + tp('GB') : Math.round(mb) + ' ' + tp('MB'));
export const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const color = (c) => (c && c.startsWith('--') ? cssVar(c) : c);

export let toastTimer = 0;
export function toast(msg, kind = '', title = '', seconds = 2.6) {
  const t = $('toast');
  const ic = { ok: 'check', err: 'err', warn: 'warn' }[kind] || 'info';
  const msgSpan = h('span', null, icon(ic, 'm'), msg);
  t.replaceChildren(...(title ? [h('b', null, rich(title)), msgSpan] : [msgSpan]));
  t.className = 'toast on ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast ' + kind), Math.max(1, seconds) * 1000);
}

// ---------------------------------------------------------------- charts
export function sizeCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(c.clientWidth * dpr)), hh = Math.max(1, Math.round(c.clientHeight * dpr));
  if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
  return [c.getContext('2d'), w, hh, dpr];
}

function parseRgb(col) {
  const s = String(col || '').trim();
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) {
    return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16)];
  }
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (m) return [+m[1], +m[2], +m[3]];
  // anything else (color-mix(), hsl(), named): let the browser compute it through a 1px canvas
  try {
    const c = parseRgb.c || (parseRgb.c = document.createElement('canvas'));
    c.width = c.height = 1;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.clearRect(0, 0, 1, 1);
    x.fillStyle = '#5B9DFF';
    x.fillStyle = s;
    x.fillRect(0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  } catch (_) {}
  return [91, 157, 255];
}
const rgbaOf = (rgb, a) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
const lerpRgb = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

function traceMonotone(g, coords) {
  const n = coords.length;
  if (n < 2) return;
  if (n === 2) {
    g.moveTo(coords[0][0], coords[0][1]);
    g.lineTo(coords[1][0], coords[1][1]);
    return;
  }
  const dx = new Array(n - 1);
  const slope = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = coords[i + 1][0] - coords[i][0] || 0.0001;
    slope[i] = (coords[i + 1][1] - coords[i][1]) / dx[i];
  }
  const m = new Array(n);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (slope[i - 1] + slope[i]) / 2;
      const lim = 3 * Math.min(Math.abs(slope[i - 1]), Math.abs(slope[i]));
      if (Math.abs(m[i]) > lim) m[i] = Math.sign(m[i]) * lim;
    }
  }
  g.moveTo(coords[0][0], coords[0][1]);
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = coords[i];
    const [x1, y1] = coords[i + 1];
    const d = dx[i] / 3;
    g.bezierCurveTo(x0 + d, y0 + m[i] * d, x1 - d, y1 - m[i + 1] * d, x1, y1);
  }
}

function roundRectPath(g, x, y, w, hh, r) {
  const rad = Math.min(r, w / 2, hh / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + hh - rad);
  g.quadraticCurveTo(x + w, y + hh, x + w - rad, y + hh);
  g.lineTo(x + rad, y + hh);
  g.quadraticCurveTo(x, y + hh, x, y + hh - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

/** Draws glowing smooth monotone line charts (last 60 samples). Redraws only when signature changes. */
export function chart(canvas, series, opts = {}) {
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  if (!cw || !ch) return;
  const maxSamples = opts.maxSamples || 60;
  const theme = document.documentElement.dataset.theme || 'dark';
  const u = isPhonePortrait()
    ? (window.innerWidth / 820)
    : (window.innerHeight < 520 && window.innerWidth >= window.innerHeight
        ? (window.innerHeight / 540)
        : (Math.min(window.innerWidth / 1920, window.innerHeight / 1200) || 1));
  let sig = `${cw}|${ch}|${u.toFixed(4)}|${theme}|${cssVar('--accent-blue')}|${cssVar('--accent-alt')}|${opts.grid ? 1 : 0}|${opts.peak !== false ? 1 : 0}|${opts.seq ?? ''}`;
  for (const s of series) {
    const d = (s.data || []).slice(-maxSamples);
    let hash = d.length;
    for (let i = 0; i < d.length; i++) hash = (hash * 31 + Math.round((Number(d[i]) || 0) * 100)) | 0;
    const g0 = s.grad ? s.grad.join(',') : (s.color || '');
    sig += `|${g0}:${s.max || 1}:${hash}`;
  }
  if (canvas._lastChartSig === sig) return;
  canvas._lastChartSig = sig;

  const [g, w, hh, dpr] = sizeCanvas(canvas);
  g.clearRect(0, 0, w, hh);

  const canvasCol = cssVar('--canvas') || (theme === 'light' ? '#EEF2FB' : '#05070F');
  const gridCol = cssVar('--chart-grid') || (theme === 'light' ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.06)');
  const chipBg = cssVar('--chart-chip-bg') || (theme === 'light' ? '#FFFFFF' : '#13192D');
  const chipBorder = cssVar('--chart-chip-border') || (theme === 'light' ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.14)');
  const chipText = cssVar('--text') || (theme === 'light' ? '#0F172A' : '#F2F5FF');
  const fontFamily = cssVar('--font-sans') || 'Urbanist, sans-serif';

  const showPeak = opts.peak !== false;
  const padTop = showPeak ? Math.max(38 * u * dpr, 28 * dpr) : Math.max(12 * u * dpr, 8 * dpr);
  const padBot = Math.max(12 * u * dpr, 8 * dpr);
  const padSide = Math.max(11 * u * dpr, 8 * dpr);
  const plotW = Math.max(1, w - padSide * 2);
  const plotH = Math.max(1, hh - padTop - padBot);

  if (opts.grid !== false) {
    g.save();
    g.strokeStyle = gridCol;
    g.lineWidth = Math.max(1, Math.round(dpr));
    for (let i = 1; i <= 3; i++) {
      const y = Math.round(padTop + (plotH * i) / 4) + 0.5;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    g.restore();
  }

  const prepared = [];
  for (const s of series) {
    const raw = (s.data || []).slice(-maxSamples).map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
    if (!raw.length) continue;
    const vals = raw.length === 1 ? [raw[0], raw[0]] : raw;
    const maxVal = s.max > 0 ? s.max : 1;
    const coords = vals.map((v, i) => [
      padSide + (i / (vals.length - 1)) * plotW,
      padTop + plotH - (Math.max(0, Math.min(v, maxVal)) / maxVal) * plotH,
    ]);
    const c0Str = (s.grad ? color(s.grad[0]) : s.color) || cssVar('--accent-blue') || '#5B9DFF';
    const c1Str = (s.grad ? color(s.grad[1]) : c0Str) || c0Str;
    const rgb0 = parseRgb(c0Str);
    const rgb1 = parseRgb(c1Str);
    prepared.push({ s, vals, rawLen: raw.length, coords, rgb0, rgb1, c0Str, c1Str });
  }
  if (!prepared.length) return;

  // Draw area fills first so secondary series shading never obscures primary strokes
  for (const item of prepared) {
    const { coords, rgb0, rgb1, s } = item;
    const rgbMid = lerpRgb(rgb0, rgb1, 0.45);
    g.save();
    g.beginPath();
    traceMonotone(g, coords);
    g.lineTo(coords[coords.length - 1][0], padTop + plotH);
    g.lineTo(coords[0][0], padTop + plotH);
    g.closePath();
    const aGrad = g.createLinearGradient(0, padTop, 0, padTop + plotH);
    aGrad.addColorStop(0, rgbaOf(rgbMid, s.areaAlpha ?? 0.28));
    aGrad.addColorStop(1, rgbaOf(rgbMid, 0));
    g.fillStyle = aGrad;
    g.fill();
    g.restore();
  }

  // Draw glow under-stroke, main stroke, sample dots, and end dot
  for (const item of prepared) {
    const { s, vals, rawLen, coords, c0Str, c1Str, rgb0, rgb1 } = item;
    const hGrad = g.createLinearGradient(padSide, 0, padSide + plotW, 0);
    hGrad.addColorStop(0, c0Str);
    hGrad.addColorStop(1, c1Str);

    // 9u wide under-stroke at 22% opacity (no blur filter)
    g.save();
    g.beginPath();
    traceMonotone(g, coords);
    g.strokeStyle = hGrad;
    g.globalAlpha = s.glowAlpha ?? 0;
    g.lineWidth = Math.max(4, (s.glowU ?? 9) * u * dpr);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke();
    g.restore();

    // 3u main stroke
    g.save();
    g.beginPath();
    traceMonotone(g, coords);
    g.strokeStyle = hGrad;
    g.lineWidth = Math.max(1.5, (s.strokeU ?? 3) * u * dpr);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke();
    g.restore();

    // Small ring dots (6u outer diameter: canvas fill + 2u colored stroke) on every ~10th sample
    if (s.dots !== false && rawLen > 2) {
      g.save();
      g.fillStyle = canvasCol;
      g.lineWidth = Math.max(1.2, 2 * u * dpr);
      const dotR = Math.max(2, 2.1 * u * dpr);
      const endX = coords[coords.length - 1][0];
      for (let i = 0; i < vals.length - 1; i++) {
        const sampleNum = opts.seq != null ? (opts.seq - (vals.length - 1 - i)) : i;
        if (((sampleNum % 10) + 10) % 10 !== 0) continue;
        const [dx, dy] = coords[i];
        if (Math.abs(endX - dx) < 14 * u * dpr) continue;
        const cDot = lerpRgb(rgb0, rgb1, i / Math.max(1, vals.length - 1));
        g.beginPath();
        g.arc(dx, dy, dotR, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = rgbaOf(cDot, 1);
        g.stroke();
      }
      g.restore();
    }

    // End dot (10u diameter = 5u radius) with 20u halo (10u radius) at 25% opacity
    const [ex, ey] = coords[coords.length - 1];
    const endR = Math.max(2.5, (s.endU ?? 5) * u * dpr);
    const haloR = endR * 2;
    g.save();
    g.beginPath();
    g.arc(ex, ey, haloR, 0, Math.PI * 2);
    g.fillStyle = rgbaOf(rgb1, 0.25);
    g.fill();
    g.beginPath();
    g.arc(ex, ey, endR, 0, Math.PI * 2);
    g.fillStyle = c1Str;
    g.fill();
    g.restore();
  }

  // Peak marker tooltip chip above highest sample
  if (showPeak) {
    const target = prepared.find((p) => p.s.peak !== false) || prepared[0];
    if (target) {
      const { vals, coords, s } = target;
      let peakIdx = 0;
      for (let i = 1; i < vals.length; i++) {
        if (vals[i] >= vals[peakIdx]) peakIdx = i;
      }
      const peakVal = vals[peakIdx];
      const [pxX, pxY] = coords[peakIdx];
      const label = s.peakFmt ? s.peakFmt(peakVal) : `${Math.round(peakVal)}%`;
      const fontSize = Math.max(10 * dpr, 18 * u * dpr);
      g.save();
      g.font = `500 ${fontSize}px ${fontFamily}`;
      const textW = g.measureText(label).width;
      const chipPadX = Math.max(6 * dpr, 9 * u * dpr);
      const chipH = Math.max(16 * dpr, 24 * u * dpr);
      const chipW = textW + chipPadX * 2;
      const gap = Math.max(6 * dpr, 8 * u * dpr);
      const chipY = Math.max(2 * dpr, pxY - gap - chipH);
      const chipX = Math.max(2 * dpr, Math.min(w - chipW - 2 * dpr, pxX - chipW / 2));

      if (pxY > chipY + chipH + 2 * dpr) {
        g.beginPath();
        g.moveTo(pxX, chipY + chipH);
        g.lineTo(pxX, pxY - Math.max(3, 4 * u * dpr));
        g.strokeStyle = chipBorder;
        g.lineWidth = Math.max(1, Math.round(dpr));
        g.stroke();
      }

      roundRectPath(g, chipX, chipY, chipW, chipH, Math.min(chipH / 2, 8 * u * dpr));
      g.fillStyle = chipBg;
      g.fill();
      g.strokeStyle = chipBorder;
      g.lineWidth = Math.max(1, Math.round(dpr));
      g.stroke();

      g.fillStyle = chipText;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, chipX + chipW / 2, chipY + chipH / 2 + 0.5 * dpr);
      g.restore();
    }
  }
}

export function ringThresholdColor(pct, baseColor = 'var(--kpi)') {
  const n = Number(pct);
  if (!Number.isFinite(n) || n < 70) return baseColor;
  return n >= 90 ? 'var(--signal)' : 'var(--warning)';
}

let ringGradSeq = 0;

export function ringSvg(pct, opts) {
  const o = opts != null && typeof opts === 'object' ? opts : { elapsed: opts };
  const r = o.r ?? 42;
  const c = 2 * Math.PI * r;
  const valPct = Math.max(0, Math.min(100, Number(pct) || 0));
  const off = c * (1 - valPct / 100);
  const sw = o.strokeWidth ? ` style="stroke-width:${o.strokeWidth}${valPct <= 0 ? ';opacity:0' : ''}" vector-effect="non-scaling-stroke"` : (valPct <= 0 ? ' style="opacity:0"' : '');
  const cls = o.cls ? ` class="${o.cls}"` : '';
  let defs = '';
  let gradAttr = '';
  let glowCircle = '';
  if (o.grad) {
    const gid = `rg-${++ringGradSeq}`;
    gradAttr = ` data-grad="1" style="--ring-grad:url(#${gid})"`;
    defs = `<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="10" y1="10" x2="90" y2="90">` +
      `<stop offset="0%" style="stop-color:var(--ring-start, var(--accent-blue))"/>` +
      `<stop offset="100%" style="stop-color:var(--ring-end, var(--accent-violet))"/>` +
      `</linearGradient></defs>`;
  }
  if (o.glow) {
    const gSw = o.glowWidth
      ? ` style="stroke-width:${o.glowWidth}${valPct <= 0 ? ';opacity:0' : ''}" vector-effect="non-scaling-stroke"`
      : ` vector-effect="non-scaling-stroke"${valPct <= 0 ? ' style="opacity:0"' : ''}`;
    glowCircle = `<circle class="fg-glow" cx="50" cy="50" r="${r}"${gSw} data-c="${c.toFixed(2)}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>`;
  }
  let inner = '';
  if (o.innerPct !== undefined && o.innerPct !== null) {
    const ir = o.ir ?? (r - 12);
    const ic = 2 * Math.PI * ir;
    const ivalPct = Math.max(0, Math.min(100, Number(o.innerPct) || 0));
    const ioff = ic * (1 - ivalPct / 100);
    const ibgSw = o.innerStrokeWidth ? ` style="stroke-width:${o.innerStrokeWidth}" vector-effect="non-scaling-stroke"` : '';
    const ifgSw = o.innerStrokeWidth ? ` style="stroke-width:${o.innerStrokeWidth}${ivalPct <= 0 ? ';opacity:0' : ''}" vector-effect="non-scaling-stroke"` : (ivalPct <= 0 ? ' style="opacity:0"' : '');
    inner = `<circle class="bg-inner" cx="50" cy="50" r="${ir}"${ibgSw}/>` +
      `<circle class="fg-inner" cx="50" cy="50" r="${ir}"${ifgSw} data-c="${ic.toFixed(2)}" stroke-dasharray="${ic.toFixed(1)}" stroke-dashoffset="${ioff.toFixed(1)}"/>`;
  }
  let tick = '';
  if (o.elapsed != null) {
    const a = o.elapsed * 2 * Math.PI;
    const p = (rad) => [50 + Math.cos(a) * rad, 50 + Math.sin(a) * rad].map((v) => v.toFixed(1));
    const [x1, y1] = p(35), [x2, y2] = p(49);
    tick = `<line class="pace" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  const bgSw = o.strokeWidth ? ` style="stroke-width:${o.strokeWidth}" vector-effect="non-scaling-stroke"` : '';
  return `<svg${cls}${gradAttr} viewBox="0 0 100 100" aria-hidden="true">${defs}<circle class="bg" cx="50" cy="50" r="${r}"${bgSw}/>` +
    `${glowCircle}<circle class="fg" cx="50" cy="50" r="${r}"${sw} data-c="${c.toFixed(2)}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>${inner}${tick}</svg>`;
}

export function updateRingSvg(svg, pct, innerPct) {
  if (!svg) return;
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const fg = svg.querySelector('.fg');
  if (fg) {
    const r = Number(fg.getAttribute('r')) || 42;
    const c = Number(fg.dataset.c) || (2 * Math.PI * r);
    fg.setAttribute('stroke-dashoffset', (c * (1 - clamped / 100)).toFixed(1));
    fg.style.opacity = clamped <= 0 ? '0' : '';
  }
  const fgGlow = svg.querySelector('.fg-glow');
  if (fgGlow) {
    const r = Number(fgGlow.getAttribute('r')) || 42;
    const c = Number(fgGlow.dataset.c) || (2 * Math.PI * r);
    fgGlow.setAttribute('stroke-dashoffset', (c * (1 - clamped / 100)).toFixed(1));
    fgGlow.style.opacity = clamped <= 0 ? '0' : '';
  }
  if (innerPct !== undefined) {
    const infg = svg.querySelector('.fg-inner');
    if (infg) {
      const ir = Number(infg.getAttribute('r')) || 30;
      const ic = Number(infg.dataset.c) || (2 * Math.PI * ir);
      const iclamped = Math.max(0, Math.min(100, Number(innerPct) || 0));
      infg.setAttribute('stroke-dashoffset', (ic * (1 - iclamped / 100)).toFixed(1));
      infg.style.opacity = iclamped <= 0 ? '0' : '';
    }
  }
}

// ---------------------------------------------------------------- metrics (stat, gauge, chart widgets)
/** "Intel(R) Core(TM) i7-9750H CPU @ 2.60GHz" reads as "i7-9750H": one cleaner for every card (B5.5). */
export const cleanCpu = (n) => String(n || '')
  .replace(/\((?:R|TM)\)/gi, ' ')
  .replace(/\bintel\b|\bamd\b/gi, ' ')
  .replace(/\bcore\b/gi, ' ')
  .replace(/\bcpu\s*@.*$/gi, ' ')
  .replace(/\s+/g, ' ')
  .trim();
export const shortCpu = cleanCpu;
export const gpuOf = (s) => s?.pc?.gpu;
/** All GPUs, main one first (older agents only send pc.gpu). */
export const gpusOf = (s) => (s?.pc?.gpus?.length ? s.pc.gpus : s?.pc?.gpu ? [s.pc.gpu] : []);
export const shortGpu = (n) => (n || 'GPU').replace(/^(NVIDIA|AMD|Intel\(R\))\s+/i, '').replace(/\((TM|R)\)/gi, '').replace(/\s+/g, ' ').trim();
/**
 * The memory a GPU works with. A graphics card: its own VRAM. An integrated GPU has only a small carve-out and lives
 * on shared system memory, so dedicated + shared is what counts (Task Manager's "GPU memory").
 */
export function gpuMem(g) {
  if (!g) return null;
  if (g.integrated && g.sharedTotal) {
    return { label: 'GPU memory', used: (g.vramUsed || 0) + (g.sharedUsed || 0), total: (g.vramTotal || 0) + g.sharedTotal };
  }
  return g.vramTotal ? { label: 'VRAM', used: g.vramUsed || 0, total: g.vramTotal } : null;
}
const memText = (m) => `${r1(m.used)} / ${Math.round(m.total)} ${tp('GB')}`;
/** Board power: watts when a sensor gives them, otherwise the share of the power limit Windows reports. */
export const gpuPower = (g) => (g?.power != null ? `${Math.round(g.power)} ${tp("W")}` : g?.powerPct != null ? tpv('{n}% power', { n: Math.round(g.powerPct) }) : null);
export const netMax = () => Math.max(1, ...hist.down, ...hist.up) * 1.15;

export const METRICS = {
  cpu: { label: 'CPU', name: 'Processor', color: '--cpu', unit: '%', max: () => 100, val: (s) => s.pc?.cpu,
    // temperature and power only: the CPU's name belongs in the header, never repeated (and truncated) next to the value
    sub: (s) => [s.pc?.cpuTemp != null ? `${Math.round(s.pc.cpuTemp)}°C` : null, s.pc?.cpuPower != null ? `${Math.round(s.pc.cpuPower)} ${tp("W")}` : null].filter(Boolean).join(', '),
    title: (s) => cleanCpu(s.pc?.cpuName) },
  gpu: { label: 'GPU', name: 'Graphics', color: '--gpu', unit: '%', max: () => 100, val: (s) => gpuOf(s)?.util,
    sub: (s) => {
      const g = gpuOf(s);
      if (!g) return tp('No GPU data');
      const parts = [g.temp != null ? `${Math.round(g.temp)}°C` : null, gpuPower(g)].filter(Boolean);
      if (parts.length) return parts.join(', ');
      const mem = gpuMem(g);
      if (mem) return tpv('{mem} memory', { mem: memText(mem) }); // no sensors (Apple GPU)
      return shortGpu(g.name) || tp('Active');
    }, title: (s) => (gpuOf(s)?.name ? shortGpu(gpuOf(s).name) : '') },
  ram: { label: 'RAM', name: 'Memory', color: '--ram', unit: 'GB', max: (s) => s.pc?.ramTotalGb || 1, val: (s) => s.pc?.ramUsedGb, fmt: r1,
    pct: (s) => (s.pc ? (s.pc.ramUsedGb / s.pc.ramTotalGb) * 100 : null), sub: (s) => (s.pc && s.pc.ramTotalGb ? `${r1(s.pc.ramUsedGb)} / ${Math.round(s.pc.ramTotalGb)} ${tp('GB')}` : '') },
  vram: { label: 'VRAM', name: 'Video memory', color: '--gpu', unit: '%', max: () => 100,
    val: (s) => { const m = gpuMem(gpuOf(s)); return m ? (m.used / m.total) * 100 : null; },
    sub: (s) => { const m = gpuMem(gpuOf(s)); return m ? memText(m) : tp('No GPU data'); } },
  net: { label: 'Network', name: 'Network', color: '--net', rate: true, hist: 'down', max: netMax, val: (s) => s.pc?.netDownBps,
    sub: (s) => '↑ ' + rateStr(s.pc?.netUpBps) + (s.ping?.ms != null ? `, ${Math.round(s.ping.ms)} ms` : '') },
  down: { label: 'Download', name: 'Download', color: '--net', rate: true, max: netMax, val: (s) => s.pc?.netDownBps },
  up: { label: 'Upload', name: 'Upload', color: '--up', rate: true, max: netMax, val: (s) => s.pc?.netUpBps },
  ping: { label: 'Ping', name: 'Ping', color: '--data', unit: 'ms', max: () => Math.max(50, ...hist.ping) * 1.2, val: (s) => s.ping?.ms,
    sub: (s) => (s.ping ? tpv('avg {avg} ms · loss {loss}%', { avg: s.ping.avgMs ?? '—', loss: s.ping.lossPct }).replace(/ · /g, ', ') : '') },
  gputemp: { label: 'GPU temp', name: 'GPU temperature', color: '--accent-orange', unit: '°C', max: () => 100, hot: [75, 85], val: (s) => gpuOf(s)?.temp,
    sub: (s) => {
      const g = gpuOf(s);
      if (!g) return tp('No GPU data');
      const detail = [g.hotSpot != null ? tpv('Hot spot {n}°', { n: Math.round(g.hotSpot) }) : null,
        g.fan != null ? tpv('Fan {n}%', { n: Math.round(g.fan) }) : g.fanRpm != null ? tpv('Fan {n} rpm', { n: Math.round(g.fanRpm) }) : null,
        g.clock != null ? `${Math.round(g.clock)} MHz` : null].filter(Boolean);
      return detail.length ? detail.join(', ') : (g.temp != null ? tp('Temperature') : tp('No GPU data'));
    } },
  hotspot: { label: 'Hot spot', name: 'GPU hot spot', color: '--accent-red', unit: '°C', max: () => 110, hot: [90, 100], val: (s) => gpuOf(s)?.hotSpot,
    sub: (s) => {
      const g = gpuOf(s);
      if (g?.hotSpot == null) return tp('needs LibreHardwareMonitor');
      return [g.temp != null ? tpv('Edge {n}°', { n: Math.round(g.temp) }) : null, g.memTemp != null ? tpv('Memory {n}°', { n: Math.round(g.memTemp) }) : null].filter(Boolean).join(', ');
    } },
  gpupower: { label: 'GPU power', name: 'GPU power', color: '--accent-orange', unit: (s) => (gpuOf(s)?.power != null ? 'W' : '%'),
    max: (s) => { const g = gpuOf(s); return g?.power != null ? Math.max(g.powerLimit || 0, ...hist.gpupower, 50) : 100; },
    val: (s) => { const g = gpuOf(s); return g?.power ?? g?.powerPct; },
    sub: (s) => {
      const g = gpuOf(s);
      if (!g || (g.power == null && g.powerPct == null)) return tp('No power data');
      if (g.power != null && g.powerLimit) return tpv('of {n} W limit', { n: Math.round(g.powerLimit) });
      return g.power != null ? shortGpu(g.name) : tp('of the power limit');
    } },
  gpuclock: { label: 'GPU clock', name: 'GPU clock', color: '--accent-violet', unit: 'MHz', max: () => Math.max(1000, ...hist.gpuclock) * 1.1, val: (s) => gpuOf(s)?.clock,
    sub: (s) => { const g = gpuOf(s); return g?.memClock != null ? tpv('Memory {n} MHz', { n: Math.round(g.memClock) }) : g?.clock == null ? tp('No clock data') : ''; } },
  cputemp: { label: 'CPU temp', name: 'CPU temperature', color: '--accent-red', unit: '°C', max: () => 100, hot: [75, 85], val: (s) => s.pc?.cpuTemp,
    sub: (s) => (s.pc?.cpuTemp == null ? tp('needs LibreHardwareMonitor') : shortCpu(s.pc?.cpuName)) },
  cpupower: { label: 'CPU power', name: 'CPU power', color: '--accent-green', unit: 'W', max: () => Math.max(...hist.cpupower, 50), val: (s) => s.pc?.cpuPower,
    sub: (s) => (s.pc?.cpuPower != null ? shortCpu(s.pc?.cpuName) : s.os === 'windows' ? tp('needs LibreHardwareMonitor') : tp('No power data')) },
};

export function metricText(m, s) {
  const v = m.val(s);
  if (m.rate) return fmtRate(v);
  const unit = tp((typeof m.unit === 'function' ? m.unit(s) : m.unit) || '');
  if (v == null) return ['—', unit];
  return [m.fmt ? m.fmt(v) : String(Math.round(v)), unit];
}

// ---------------------------------------------------------------- weather (Open-Meteo, straight from the phone)
// The condition names are i18n keys: they are translated when the line is drawn, not when this table is built, so a
// language change applies without reloading the panel.
export const WX = {
  0: ['wx.clear', '☀️', '🌙'], 1: ['wx.mostlyClear', '🌤️', '🌙'], 2: ['wx.partlyCloudy', '⛅', '☁️'], 3: ['wx.overcast', '☁️', '☁️'],
  45: ['wx.fog', '🌫️'], 48: ['wx.rimeFog', '🌫️'],
  51: ['wx.lightDrizzle', '🌦️'], 53: ['wx.drizzle', '🌦️'], 55: ['wx.heavyDrizzle', '🌧️'], 56: ['wx.freezingDrizzle', '🌧️'], 57: ['wx.freezingDrizzle', '🌧️'],
  61: ['wx.lightRain', '🌦️'], 63: ['wx.rain', '🌧️'], 65: ['wx.heavyRain', '🌧️'], 66: ['wx.freezingRain', '🌧️'], 67: ['wx.freezingRain', '🌧️'],
  71: ['wx.lightSnow', '🌨️'], 73: ['wx.snow', '🌨️'], 75: ['wx.heavySnow', '❄️'], 77: ['wx.snowGrains', '🌨️'],
  80: ['wx.lightShowers', '🌦️'], 81: ['wx.showers', '🌧️'], 82: ['wx.heavyShowers', '⛈️'], 85: ['wx.snowShowers', '🌨️'], 86: ['wx.heavySnowShowers', '❄️'],
  95: ['wx.thunderstorm', '⛈️'], 96: ['wx.thunderstormHail', '⛈️'], 99: ['wx.severeHail', '⛈️'],
};
export const wxIcon = (code, day = 1) => { const x = WX[code] || [null, '🌡️']; return day === 0 && x[2] ? x[2] : x[1]; };
/** The condition in the panel's language, or an em dash for a code Open-Meteo does not list. */
export const wxText = (code) => { const x = WX[code]; return x ? t(x[0]) : '—'; };
/** A temperature from Open-Meteo (always °C) rounded in the configured unit; the raw forecast stays in °C. */
export const wxDeg = (c) => Math.round(cfg.weather?.unit === 'fahrenheit' ? c * 9 / 5 + 32 : c);

let weatherRetry = 0;
let weatherFor = ''; // the location the forecast in D.weather belongs to
let unitShown = ''; // the unit the widgets last drew: a settings change redraws the cached forecast, no new request
// the model is part of the key: another model is another forecast, fetched now rather than in up to 14 minutes
const weatherKey = () => { const { lat, lon } = cfg.weather || DEFAULT_CFG.weather; const model = wxModel(); return `v3:${lat},${lon}${model ? ':' + model : ''}`; };
// the agent passes only known model names; this guard keeps a hand-edited cached config out of the URL as well
const wxModel = () => (/^[a-z0-9_]{1,40}$/.test(cfg.weather?.model || '') ? cfg.weather.model : '');
export async function loadWeather(force = false) {
  const { lat, lon, unit } = cfg.weather || DEFAULT_CFG.weather;
  const key = weatherKey();
  const cached = store.get('wx', null);
  // a new place starts from its own cache or from "Loading…", never from the previous place's forecast
  if (D.weather && weatherFor !== key) { D.weather = null; emit('weather'); }
  if (cached && cached.key === key && !D.weather) { D.weather = cached.data; weatherFor = key; emit('weather'); }
  // buildLayout keeps the widgets when the pages did not change, so a new unit must be drawn from here
  else if (D.weather && unit !== unitShown) emit('weather');
  unitShown = unit;
  if (!force && cached && cached.key === key && Date.now() - cached.at < 14 * 60_000) return;
  // only while a page shows the weather or AOD is on (PRIVACY.md): no widget, no request with the location;
  // also wait for the first agent config when no cached config exists, so FALLBACK_PAGES never leaks default coordinates
  if (!(anyNeeds('weather') || aodWeatherWanted()) || (!PREVIEW && cfgVersion === null && !store.get('cfg', null))) return;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day' +
      '&hourly=temperature_2m,weather_code,precipitation_probability,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,daylight_duration,uv_index_max' +
      '&timezone=auto&forecast_days=7' + (wxModel() ? '&models=' + wxModel() : '');
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 8000);
    const r = await safeFetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    // an error answer (from Open-Meteo or the agent's fallback) must not be kept as the forecast for 14 minutes
    if (!data || !data.current) throw new Error('no forecast');
    if (weatherKey() !== key) return; // the place changed while this was on its way
    store.set('wx', { key, at: Date.now(), data });
    D.weather = data;
    weatherFor = key;
    emit('weather');
  } catch (_) {
    // false, not null: the widgets say "Weather unavailable" instead of "Loading…" for good, and try again soon
    if (!D.weather) { D.weather = false; emit('weather'); }
    if (!weatherRetry) weatherRetry = setTimeout(() => { weatherRetry = 0; loadWeather(); }, 2 * 60_000);
  }
}

/** The forecast as lines of text; humidity only where a widget asks for it (#977). */
export function wxLines({ humidity = false } = {}) {
  const w = D.weather;
  if (!w || !w.current) return null;
  const c = w.current, d = w.daily || {};
  const desc = wxText(c.weather_code);
  const hi = d.temperature_2m_max ? wxDeg(d.temperature_2m_max[0]) : null;
  const lo = d.temperature_2m_min ? wxDeg(d.temperature_2m_min[0]) : null;
  // Isolate signed temperatures and arrows without changing the Arabic description.
  const rtl = document.documentElement.dir === 'rtl';
  const isolate = (value) => rtl ? '\u2066' + value + '\u2069' : value;
  const apparent = wxDeg(c.apparent_temperature);
  const feelsLike = t('wx.feelsLike', { deg: apparent })
    .replace(`\u2068${apparent}\u2069°`, () => isolate(apparent + '°'));
  // nothing at all without a value (a forecast cached before the field was asked for), never "--" or NaN
  const rh = c.relative_humidity_2m;
  const wet = humidity && Number.isFinite(rh) ? ', ' + isolate(`${Math.round(rh)}%`) : '';
  const city = cfg.weather?.city || '';
  return {
    code: c.weather_code,
    isDay: c.is_day !== 0,
    icon: wxIcon(c.weather_code, c.is_day),
    temp: wxDeg(c.temperature_2m) + '°',
    desc: city ? `${desc}, ${city}` : desc,
    feelsLike,
    city,
    range: (hi != null ? isolate(`↑${hi}° ↓${lo}°`) + ', ' : '') + feelsLike + wet,
  };
}

export function wxBlock(opts = {}) {
  const e = h('div', 'wx', h('span', 'wx-icon', ''), h('span', 'wx-temp', '--°'),
    h('div', 'wx-meta', h('span', 'wx-desc', t('w.loading')), h('span', 'wx-range muted')));
  e.update = () => {
    const l = wxLines(opts);
    if (!l) {
      e.querySelector('.wx-icon').textContent = '';
      e.querySelector('.wx-temp').textContent = '--°';
      e.querySelector('.wx-range').textContent = '';
      e.querySelector('.wx-desc').textContent = D.weather === null ? t('w.loading') : t('w.weatherUnavailable');
      return;
    }
    e.querySelector('.wx-icon').replaceChildren(emo(l.icon));
    e.querySelector('.wx-temp').textContent = l.temp;
    e.querySelector('.wx-desc').textContent = l.desc;
    e.querySelector('.wx-range').textContent = l.range;
  };
  return e;
}

// ---------------------------------------------------------------- status line (clock widget)
export function phoneBattery() {
  if (!bridge) return '';
  try { const b = JSON.parse(bridge.battery()); return rich(`📱 ${b.level}%${b.plugged ? ' ⚡' : ''}`); } catch (_) { return ''; }
}

export function quotaProviders() { return D.quotas?.providers || []; }
// An extra account's card is `claude@<label>`: a widget set to `claude` shows every Claude account, or it names one.
export const quotaWanted = (want, id) => want.includes(id) || want.includes(String(id).split('@')[0]);
export const ALL_PROVIDERS = ['claude', 'codex', 'antigravity', 'grok'];
/**
 * The providers a widget shows (#351): its own Providers list, or else the shared one in Settings › AI quotas ("Tracked
 * AI services"), which is all four by default. A widget without a list (new ones, and templates) follows the shared one.
 */
export function providersFor(o = {}) {
  if (Array.isArray(o.providers)) return o.providers;
  return Array.isArray(cfg.codexBar?.providers) ? cfg.codexBar.providers : ALL_PROVIDERS;
}

export function renderStatus(el, o = {}) {
  const via = transport();
  const name = online ? (D.state?.host || 'PC') + (via === 'wifi' ? ', ' + t('status.wiFi') : via === 'usb' ? ', ' + t('status.usb') : '') : online === false ? t('panel.pcNotConnected') : t('panel.connecting');
  const kids = [h('span', 'dot ' + (online ? 'on' : online === false ? 'off' : '')), h('span', null, name)];
  const bat = phoneBattery();
  if (bat) kids.push(h('span', 'sep', ', '), h('span', null, bat));
  for (const p of quotaProviders()) {
    const l = p.limits?.[0];
    if (!l || !quotaWanted(providersFor(o), p.id)) continue;
    const s = h('span', 'qm', h('span', 'sep', ', '), p.name + ' ', h('b', null, Math.round(l.percent) + '%'));
    if (l.percent >= 85) s.style.color = 'var(--signal)';
    kids.push(s);
  }
  const waiting = (D.work?.sessions || []).filter((s) => s.status === 'waiting').length;
  if (waiting) kids.push(h('span', 'sep', ', '), h('span', 'smini', t('status.waitingCount', { n: waiting })));
  const u = D.state?.update;
  if (u) kids.push(h('span', 'sep', ', '), h('span', 'upd', rich(u.app && via !== 'usb' ? t('status.updateUsb', { version: u.latest }) : t('status.updateAvailable', { version: u.latest }))));
  el.replaceChildren(...kids);
  // Too long for the widget: batch measurements before removing trailing quota summaries.
  let excess = el.scrollWidth - (el.clientWidth + 1);
  if (excess > 0) {
    const qms = [...el.querySelectorAll('.qm')];
    const widths = qms.map((q) => q.getBoundingClientRect().width);
    for (let i = qms.length - 1; i >= 0 && excess > 0; i--) {
      excess -= widths[i];
      qms[i].remove();
    }
  }
}

// ---------------------------------------------------------------- shortcuts
export async function runShortcut(btn, id, hold = false) {
  haptic();
  btn.classList.remove('ok', 'err');
  btn.classList.add('busy');
  let ok = false;
  // hold: the agent runs the key's own long-press shortcut; the phone still sends only this key's id
  try { await api('/run/' + encodeURIComponent(id) + (hold ? '?hold=true' : ''), 'POST', 5000); ok = true; } catch (_) {}
  btn.classList.remove('busy');
  btn.classList.add(ok ? 'ok' : 'err');
  setTimeout(() => btn.classList.remove('ok', 'err'), 900);
}

const ICON_SIZES = new Set(['m', 'l', 'max']); // the agent only sends these; anything else is ignored, never a bad class token
const ICON_SIZE_CLASSES = [...ICON_SIZES].map((z) => 'k-isz-' + z);

/** The category a key belongs to: it tints the line icon's circle and picks its fallback icon. */
export function shortcutCategory(s) {
  const text = `${s?.id || ''} ${s?.label || ''} ${s?.icon || ''}`.toLowerCase();
  if (/play|pause|next|prev|music|media|song|spotify|volume|mute|sound|audio/.test(text)) return 'media';
  if (/power|lock|screen ?off|display ?off|sleep|shut ?down|restart|reboot|logout|log out|sign out/.test(text)) return 'power';
  if (/app|window|browser|chrome|edge|firefox|explorer|launch|open|desk|folder|terminal|code|discord|slack|files?|notes?|mail|steam|game/.test(text)) return 'apps';
  return 'system';
}

/** A shortcut key. The Big button's options: with `cover`, a picture the user uploaded becomes the key's background
 *  instead of the centred icon; without `label`, the key shows no name (screen readers still get it). */
export function keyButton(s, { cover = false, label = true } = {}) {
  const cat = shortcutCategory(s);
  // no emoji on a key: an emoji the panel knows becomes a line icon, anything else keeps its own glyph
  const glyphName = emojiIcon(s.icon) || (s.icon && ICONS[s.icon] ? s.icon : null)
    || ({ media: 'play', system: 'settings', apps: 'app-window', power: 'zap' })[cat];
  const iconEl = h('span', 'k-icon', emojiIcon(s.icon) || (s.icon && ICONS[s.icon]) ? icon(glyphName) : (s.icon ? rich(s.icon) : icon(glyphName)));
  const ico = h('span', 'k-ico cat-' + cat, iconEl);
  const state = h('span', 'k-state', s.toggle ? (D.state?.toggles?.[s.id] === true ? t('s.idx.on') : t('s.idx.off')) : '');
  const b = h('button', 'key' + (s.toggle ? ' toggle' : '') + (s.cycle ? ' cycle' : '') + (label ? '' : ' k-nolabel'),
    h('span', 'k-cat', tp({ media: 'Media', system: 'System', apps: 'Apps', power: 'Power' }[cat])), ico, h('span', 'k-dot'), h('span', 'k-text', h('span', 'k-label', s.label), state));
  // The agent accepts a blank label, and a filled key hides its icon, so the id keeps the button named when no text
  // is shown; visible text names it otherwise.
  const name = String(s.label || '').trim();
  if (!label || !name) b.setAttribute('aria-label', name || s.id);
  b.style.setProperty('--k', s.color || '#6b7280');
  if (ICON_SIZES.has(s.iconSize)) b.classList.add('k-isz-' + s.iconSize);
  b.dataset.id = s.id;
  b._cover = cover;
  if (s.hold) holdToRun(b, s.id);
  else if (cat === 'power') {
    // power keys ask for a second tap, so a stray touch never locks or shuts the PC
    let armTimer = 0;
    const lab = b.querySelector('.k-label');
    b.addEventListener('click', () => {
      if (!b.classList.contains('armed')) {
        haptic();
        b.classList.add('armed');
        lab.textContent = tp('Tap again');
        armTimer = setTimeout(() => { b.classList.remove('armed'); lab.textContent = s.label; }, 2500);
        return;
      }
      clearTimeout(armTimer);
      b.classList.remove('armed');
      lab.textContent = s.label;
      runShortcut(b, s.id);
    });
  } else b.addEventListener('click', () => runShortcut(b, s.id));
  // Only an upload fills the key: a program's own icon is 32 px on Windows, 64 px on macOS, and on Linux whatever logo
  // the icon theme has, none of them a picture the user chose for the button. The agent says which is which, since the
  // picture's size cannot tell (an SVG reports a default size, often 24 px from an icon set). The same goes for the
  // icon size: only an upload is sized by it, a program's own icon keeps its size.
  if (s.iconRev != null) applyShortcutIcon(b, iconEl, s.id, cover && s.iconUpload === true, s.iconUpload === true);
  return b;
}

const HOLD_MS = 500, HOLD_SLOP = 12;
/** A key with a long press: a tap runs the key, holding it for half a second runs its long-press shortcut instead (and
 *  the tap that ends the hold does nothing). Moving the finger more than a few pixels turns it into a scroll, not a hold.
 *  Only the pointer that started the press counts (a second finger, or a mouse's right button, never starts or ends one). */
function holdToRun(b, id) {
  let timer = 0, held = false, owner = null, x0 = 0, y0 = 0;
  const cancel = () => { clearTimeout(timer); timer = 0; };
  b.addEventListener('pointerdown', (e) => {
    if (owner !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    owner = e.pointerId; held = false; x0 = e.clientX; y0 = e.clientY; cancel();
    timer = setTimeout(() => { timer = 0; held = true; runShortcut(b, id, true); }, HOLD_MS);
  });
  b.addEventListener('pointermove', (e) => { if (timer && e.pointerId === owner && Math.hypot(e.clientX - x0, e.clientY - y0) > HOLD_SLOP) cancel(); });
  // the press is over when its own pointer lifts or is taken over (a scroll); `held` stays set until the click that follows
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, (e) => { if (e.pointerId === owner) { cancel(); owner = null; } });
  b.addEventListener('contextmenu', (e) => e.preventDefault()); // Android's WebView opens a menu on a long press
  b.addEventListener('click', () => { if (held) held = false; else runShortcut(b, id); });
}

/** Shows another shortcut's face on a key: a cycle key shows the key that ran last, with its icon (emoji, program icon or
 *  upload) and name; the key's own picture is taken off. Shown with the key's own shortcut it restores the key's face. */
export function setKeyFace(b, s, cover = false) {
  b.dataset.face = s.id === b.dataset.id ? '' : s.id;
  b.querySelectorAll('.k-bg, .k-shade').forEach((n) => n.remove());
  b.classList.remove('k-cover', ...ICON_SIZE_CLASSES);
  if (ICON_SIZES.has(s.iconSize)) b.classList.add('k-isz-' + s.iconSize);
  const icon = b.querySelector('.k-icon');
  icon.classList.remove('k-icon-img', 'k-icon-up');
  icon.replaceChildren(s.icon ? rich(s.icon) : '•');
  b.querySelector('.k-label').textContent = s.label;
  // a key that had no visible name is named by its id; the name follows the face
  if (b.hasAttribute('aria-label')) b.setAttribute('aria-label', String(s.label || '').trim() || s.id);
  if (s.iconRev != null) applyShortcutIcon(b, icon, s.id, cover && s.iconUpload === true, s.iconUpload === true);
}

/** `cover`: ask for the upload only and fill the key with it. `upload`: the picture the agent serves is an upload, so the
 *  key's icon size applies to it (k-icon-up); a program's own icon is not resized. */
function applyShortcutIcon(b, icon, id, cover, upload) {
  // a picture that arrives after the key changed face (a cycle key) is not the face any more: it is dropped
  const current = () => (b.dataset.face || b.dataset.id) === id;
  const url = `${API}/shortcuts/icon?id=${encodeURIComponent(id)}`;
  const img = new Image();
  if (cover) {
    // the upload only: if it was removed since the config was read, the key falls back to the centred icon (the
    // program's own, or the emoji) instead of the agent's next choice stretched across it
    img.onload = () => {
      if (!current()) return;
      img.className = 'k-bg';
      img.alt = '';
      b.prepend(img, h('span', 'k-shade'));
      b.classList.add('k-cover');
    };
    img.onerror = () => applyShortcutIcon(b, icon, id, false, false); // the upload is gone: what is served now is not one
    img.src = url + '&upload=true'; // "true", not "1": the agent binds it as a bool and answers 400 to "1"
    return;
  }
  img.onload = () => { if (!current()) return; icon.replaceChildren(img); icon.classList.add('k-icon-img'); icon.classList.toggle('k-icon-up', upload === true); };
  img.src = url;
}

// ---------------------------------------------------------------- media (shared state, any number of widgets)
export let media = null;          // last media state + the time it was received
export let volDragging = null;
export function setVolDragging(control, dragging) {
  if (dragging) volDragging = control;
  else if (volDragging === control) volDragging = null;
}
// the agent says how old the position was when it sent it (it was read up to a second before the 1 s tick sent it);
// counting from "that long before it arrived" keeps the bar from running behind. Capped: a bogus age must not jump it.
const mediaSampleAt = (m) => performance.now() - Math.min(Math.max(Number(m?.ageMs) || 0, 0), 5000);
export const mediaRate = (m) => {
  const r = Number(m?.playbackRate);
  return Number.isFinite(r) && r > 0 ? r : 1;
};
export const mediaPosMs = (m, now = performance.now()) => {
  if (!m) return 0;
  const elapsed = m.playing ? Math.max(0, now - m.at) * mediaRate(m) : 0;
  const pos = (Number(m.posMs) || 0) + elapsed;
  return m.durMs > 0 ? Math.min(m.durMs, Math.max(0, pos)) : Math.max(0, pos);
};
// The next sample of the same track is not trusted blindly: the bar is counted on the phone between samples, and each
// sample is a second old and read at a slightly different moment, so taking it as is makes the time stutter. A bar
// within 0.3 s of the sample stays as it is, up to 1.5 s off it moves 30 % of the way, and anything bigger (a seek, a
// pause, a new track, a different source) snaps.
export function mediaFrom(prev, m) {
  if (!m) return null;
  const next = { ...m, at: mediaSampleAt(m) };
  const now = performance.now();
  // just after the user moved the position bar the agent's samples still hold the old position for a moment: keep the
  // chosen one until a sample agrees with it (or the hold runs out)
  if (prev?.hold > now && prev.title === m.title && prev.app === m.app) {
    const target = mediaPosMs(prev, now);
    if (Math.abs(mediaPosMs(next, now) - target) >= 1500) {
      return mediaRate(prev) === mediaRate(next)
        ? { ...next, posMs: prev.posMs, at: prev.at, hold: prev.hold }
        : { ...next, posMs: target, at: now, hold: prev.hold };
    }
  }
  if (!prev || !prev.playing || !m.playing || prev.title !== m.title || prev.app !== m.app || prev.durMs !== m.durMs || mediaRate(prev) !== mediaRate(next)) return next;
  const shown = mediaPosMs(prev, now);
  const off = mediaPosMs(next, now) - shown;
  if (Math.abs(off) < 300) return { ...next, posMs: prev.posMs, at: prev.at };
  if (Math.abs(off) < 1500) return { ...next, posMs: shown + off * 0.3, at: now };
  return next;
}
// The phone's own music (Android's media sessions, read by the app; it never leaves the phone). It is shown only while the
// computer plays nothing, so a song on the computer always wins; its buttons then go to the phone, not the agent.
// D.state.media stays the agent's own reading: the whole of D.state is handed to Custom HTML widgets, and the phone's song must
// not reach their scripts. The widgets read the merged song from `media` (below), which is only for the panel's own code.
let agentMedia = null;   // what the agent said last
let agentAt = 0;         // when that was true (its age counted in), so it can be counted on without taking it for a new reading
let phoneMedia = null;   // what the phone plays (the app's media object, with phone: true), or null
let phoneAt = 0;         // when it arrived: its position was true then, and is counted on from there
let phoneJson = 'null';  // the last message from the phone, to tell a repeat from a change
let phoneMediaRead = false;
// the phone's song with its position counted up to now, so every state frame (each second) restates it without a jump back
const phoneNow = (both) => ({ ...phoneMedia, posMs: mediaPosMs({ ...phoneMedia, at: phoneAt }), ageMs: 0, both });
// the agent's last song counted up to now: used when the phone changed and the agent has said nothing new (not a fresh sample)
const agentNow = (both) => (agentMedia ? { ...agentMedia, posMs: mediaPosMs({ ...agentMedia, at: agentAt }), ageMs: 0, both } : null);
// While the phone has a song the widget offers a switch (computer | phone), so one can look at, or go back to, the computer even
// when it plays nothing. Without a choice the one that plays is shown (the computer's first when both play); when neither plays
// the one that was shown stays shown (Play then starts that one). A tap picks one and keeps it until the phone has no song
// left, and then the next time it has one the widget starts by itself again.
let mediaChoice = null; // 'phone' | 'mac' | null
let lastShown = 'mac';  // which side the widget showed last
export let swapOn = false;    // the switch is shown
export let swapPhone = false; // and it points at the phone's side
export const setMediaChoice = (choice) => { mediaChoice = choice === 'phone' ? 'phone' : 'mac'; setMediaState(agentMedia, false); };
/** The song the widgets show. [fresh]: [fromAgentState] is a new reading of the agent's; else the last one is counted on. */
export function effectiveMedia(fromAgentState, fresh = true) {
  if (fresh) {
    agentMedia = fromAgentState || null;
    if (agentMedia) agentAt = mediaSampleAt(agentMedia);
  }
  if (!phoneMediaRead) {
    phoneMediaRead = true;
    try { const j = bridge?.phoneMedia?.(); if (j && j !== 'null') { phoneMedia = JSON.parse(j); phoneAt = performance.now(); phoneJson = j; } } catch (_) {}
  }
  if (!phoneMedia) mediaChoice = null;
  const both = !!(phoneMedia && agentMedia);
  const computers = () => (fresh ? (both ? { ...agentMedia, both: true } : agentMedia) : agentNow(both));
  let out;
  if (phoneMedia && mediaChoice) out = mediaChoice === 'phone' ? phoneNow(true) : computers();
  else if (agentMedia?.playing) out = computers();
  else if (phoneMedia?.playing) out = phoneNow(both);
  else if (both) out = lastShown === 'phone' ? phoneNow(true) : computers(); // neither plays: what was shown stays
  else out = phoneMedia ? phoneNow(false) : computers();
  if (out) lastShown = out.phone ? 'phone' : 'mac';
  swapOn = !!phoneMedia;
  swapPhone = !!out?.phone;
  return out;
}
export const phoneMediaControl = (action, ms) => { try { return !!bridge?.phoneMediaControl?.(action, ms || 0); } catch (_) { return false; } };
// the volume row follows the song shown: the phone's own media volume for the phone's song, the computer's otherwise
// a bridge call every second the widget redraws would be wasteful: the reading is kept for a few seconds, and dropped when the panel changes it
let audioAt = -1e9, audioNow = null;
export const phoneAudio = () => {
  const now = performance.now();
  if (now - audioAt < 3000 && now >= audioAt) return audioNow;
  try { const j = bridge?.phoneAudio?.(); audioNow = j && j !== 'null' ? JSON.parse(j) : null; } catch (_) { audioNow = null; }
  audioAt = now;
  return audioNow;
};
export const phoneVolume = (percent) => { audioAt = -1e9; try { return !!bridge?.phoneVolume?.(percent); } catch (_) { return false; } };
export const phoneMute = () => { audioAt = -1e9; try { return !!bridge?.phoneMute?.(); } catch (_) { return false; } };
export const phoneMediaArt = (id) => { try { return bridge?.phoneMediaArt?.(id) || ''; } catch (_) { return ''; } };
window.onPhoneMedia = (json) => {
  const next = json && json !== 'null' ? json : 'null';
  if (phoneMediaRead && next === phoneJson) return; // the same message again (null after null, with the switch off): nothing to do
  phoneJson = next;
  try { phoneMedia = next === 'null' ? null : JSON.parse(next); } catch (_) { phoneMedia = null; }
  phoneAt = performance.now();
  phoneMediaRead = true;
  const wasPhone = !!media?.phone, wasSwap = swapOn;
  const shown = effectiveMedia(agentMedia, false);
  // the computer's song stays what is shown and nothing about the switch changed: no redraw, and no old agent sample taken for a new one
  if (!shown?.phone && !wasPhone && swapOn === wasSwap) return;
  media = mediaFrom(media, shown);
  emit('state');
};
export const setMediaState = (m, fresh = true) => {
  if (fresh && D.state) D.state.media = m || null; // the agent's own reading, never the phone's
  media = mediaFrom(media, effectiveMedia(m, fresh));
  emit('state');
};
// The state frame carries the agent's last media reading; it reads the players every second only while someone asks.
// A Now playing or Synced lyrics widget on the page on screen asks every few seconds (#523: on macOS each reading
// starts a process, so a panel that is merely on screen must not keep it reading).
let mediaAsked = 0;
async function watchMedia(now = false) {
  if (!online || idle() || nightOn || !pageOf('media')) return;
  if (!now && Date.now() - mediaAsked < 4000) return;
  mediaAsked = Date.now();
  try {
    const res = await api('/media');
    if (res && typeof res === 'object' && 'media' in res) setMediaState(res.media);
  } catch (_) {}
}
// The background glow: the accent colour (Settings › Display), or the album art's colour while music plays.
export let DEFAULT_AMBIENT = '255, 89, 0';
export let artTint = true;
export let currentArtColor = null;
export const setArtColor = (c) => { currentArtColor = c; setAmbient(c); };
export const hexToRgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const n = parseInt(m[1], 16); return `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`; };

export function averageColor(img) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx < 30 || mx - mn < 20) continue; // skip very dark / grey pixels
      r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
    }
    if (!n) return null;
    const [R, G, B] = [r / n, gg / n, b / n];
    const k = 220 / (Math.max(R, G, B) || 1); // normalise brightness
    return [R, G, B].map((v) => Math.round(Math.min(255, v * k))).join(', ');
  } catch (_) { return null; }
}
export const setAmbient = (rgb) => document.documentElement.style.setProperty('--ambient', DEFAULT_AMBIENT);

/** The empty media card. A function, not a constant: its texts are translated when the widget is built. */
export const mediaHtml = () => `
  <div class="tile-header">
    <span class="tile-title">${t('w.nowPlaying')}</span>
    <span class="m-source"><span class="m-source-icon"></span><span class="m-app-name"></span></span>
    <button class="m-swap" hidden aria-label="${t('w.mediaSwitch')}" title="${t('w.mediaSwitch')}" data-i18n-aria="w.mediaSwitch" data-i18n-title="w.mediaSwitch"><svg class="sw-pc" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v11H3zm5 13h8v2H8z"/></svg><svg class="sw-ph" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm4 17a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/></svg></button>
  </div>
  <div class="m-top">
    <div class="art-wrap"><img class="art" alt=""><div class="art-ph art-fallback"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div></div>
    <div class="m-right">
      <div class="m-text"><div class="m-title">${t('w.nothingPlaying')}</div><div class="m-artist">${t('w.playSomething')}</div></div>
      <div class="m-controls">
        <button class="m-btn ic" data-media="prev" aria-label="Previous"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6v12"/><path d="M18 6l-8 6 8 6V6z"/></svg></button>
        <button class="m-btn ic play" data-media="playpause" aria-label="Play/Pause">
          <svg class="i-play" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>
          <svg class="i-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/></svg>
        </button>
        <button class="m-btn ic" data-media="next" aria-label="Next"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l8 6-8 6V6z"/><path d="M18 6v12"/></svg></button>
      </div>
    </div>
  </div>
  <div class="m-progress"><div class="bar" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0"><div class="fill bar-fill"></div><div class="scrub-tip" aria-hidden="true">0:00</div></div><div class="times"><span class="m-pos">0:00</span><span class="m-dur">0:00</span></div></div>
  <div class="vol">
    <button class="ic sm mute" aria-label="Mute">
      <svg class="i-vol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>
      <svg class="i-mute" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/></svg>
    </button>
    <div class="vol-slider"><div class="bar-10"><div class="bar-10-fill vol-fill" style="width:50%"></div></div><input type="range" class="volr" min="0" max="100" step="1" value="50" aria-label="Volume"></div>
    <span class="vol-val">--</span>
  </div>
  <div class="offline-msg"><b data-i18n="panel.computerNotConnected">${t('panel.computerNotConnected')}</b>
    <span data-i18n="panel.offlineHelp">${t('panel.offlineHelp')}</span></div>`;

// ---------------------------------------------------------------- quotas
export const Q_STYLE = { antigravity: { color: '#38bdf8', logo: '✦' }, claude: { color: '#d97757', logo: '✳' }, codex: { color: '#e5e7eb', logo: '◎' }, cursor: { color: '#67e8f9', logo: '◆' }, grok: { color: '#f8fafc', logo: '✶' } };

export function fmtResetParts(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  const hm = fmtHM(d);
  const day = d.toDateString() === new Date().toDateString() ? hm : d.toLocaleDateString(LOCALE, { weekday: 'short' }) + ' ' + hm;
  return {
    at: t('quota.resetsAt', { time: day }),
    inText: t('time.inDur', { dur: fmtDur(ts - Date.now()) }),
    day,
  };
}

export function fmtReset(ts) {
  const parts = fmtResetParts(ts);
  if (!parts) return '';
  return `${parts.day}, ${parts.inText}`;
}

/** Compares the share of the quota used with the share of the window elapsed. */
export function paceInfo(l) {
  if (!l.resetsAt || !l.windowSec) return null;
  const win = l.windowSec * 1000;
  const left = l.resetsAt - Date.now();
  const elapsed = Math.min(1, Math.max(0, 1 - left / win));
  if (l.percent >= 100) return { elapsed, cls: 'over', text: t('pace.limitReached'), when: null };
  if (elapsed < 0.04 || l.percent < 1) return { elapsed, cls: 'calm', text: t('pace.plentyLeft'), when: null };
  const rate = l.percent / (elapsed * win);          // % per ms
  const msTo100 = (100 - l.percent) / rate;
  if (msTo100 < left) return { elapsed, cls: 'over', text: t('pace.fullIn', { dur: fmtDur(msTo100) }), when: fmtDur(msTo100) };
  const diff = l.percent - elapsed * 100;
  if (diff > 10) return { elapsed, cls: 'fast', text: t('pace.ahead'), when: null };
  if (diff < -10) return { elapsed, cls: 'calm', text: t('pace.plentyLeft'), when: null };
  return { elapsed, cls: '', text: t('pace.onPace'), when: null };
}

// ---------------------------------------------------------------- sessions & GitHub
export const S_ORDER = { waiting: 0, failed: 1, busy: 2, shell: 3, completed: 4, stopped: 4, idle: 5, unknown: 6 };
export const prevStatus = new Map();
export let workLoaded = false;

/** Vibrates and shows a toast when a session finishes or starts waiting for input; the finish toast can be turned off. */
export function notifyTransitions(sessions) {
  let finished = 0;
  for (const s of sessions) {
    const before = prevStatus.get(s.id);
    if (workLoaded && before && before !== s.status) {
      if (s.status === 'waiting') {
        buzz('0,90,90,90,90,160');
        toast(s.waitingFor || t('panel.needsInput'), 'err', s.name);
      } else if (s.status === 'idle' && (before === 'busy' || before === 'shell')) {
        buzz('0,70,110,70');
        if (cfg.display?.finishToast !== false) toast(t('panel.sessionFinished', { name: s.name }), 'ok');
        finished++;
      }
      // WorkBuddy has no idle: its busy turn ends as completed, stopped or failed. A failed turn
      // reads as a failure (the error buzz and toast, shown like a waiting prompt even with the
      // finish toast off), and a feed that went quiet (unknown) says nothing: the row's STALE badge
      // shows it, and a lost feed is not a finished turn.
      else if (s.tool === 'workbuddy' && before === 'busy' && s.status === 'failed') {
        buzz('0,90,90,90,90,160');
        toast(t('sess.failed'), 'err', s.name);
      } else if (s.tool === 'workbuddy' && before === 'busy' && (s.status === 'completed' || s.status === 'stopped')) {
        buzz('0,70,110,70');
        if (cfg.display?.finishToast !== false) toast(t('panel.sessionFinished', { name: s.name }), 'ok');
        finished++;
      }
    }
    prevStatus.set(s.id, s.status);
  }
  if (finished > 0 && cfg.display?.finishSound) chime(cfg.display.finishSoundVolume ?? 70, true);
  workLoaded = true;
}

export function prRow(p, mine) {
  const row = h('div', 'gh-pr' + (p.draft ? ' draft' : ''));
  if (mine) {
    const ciMap = { SUCCESS: '✓', FAILURE: '✗', ERROR: '✗', PENDING: '●', EXPECTED: '●' };
    row.appendChild(h('span', 'ci ' + (p.ci || 'none'), ciMap[p.ci] || '–'));
  } else {
    row.appendChild(h('span', 'ci none', '◇'));
  }
  row.append(h('span', 'rp', `${p.repo.split('/')[1]}#${p.number}`), h('span', 'tt', p.title));
  if (mine && (p.review === 'APPROVED' || p.review === 'CHANGES_REQUESTED'))
    row.appendChild(h('span', 'rv ' + p.review, p.review === 'APPROVED' ? 'approved' : 'changes'));
  // a tap opens the pull request on the phone; only the app can (a browser panel has no bridge), and the address is
  // built by the app from the repository and number
  if (bridge?.openGitHubPullRequest && !PREVIEW && p.repo && p.number > 0) {
    const open = () => { haptic(); bridge.openGitHubPullRequest(p.repo, p.number); };
    row.classList.add('link');
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  }
  return row;
}

// ---------------------------------------------------------------- processes: instance sheet
export function monogramColor(name) {
  let x = 0;
  for (const ch of name) x = (x * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${x} 70% 65%)`;
}

const ICON_CACHE = new Map();
const MAX_ICON_CACHE = 200;

/** Fills an icon box with the app icon, falling back to a coloured monogram. */
export function fillIcon(box, g) {
  box.replaceChildren();
  const cached = ICON_CACHE.get(g.name);
  if (cached) {
    box.textContent = '';
    box.style.background = 'transparent';
    box.appendChild(cached.cloneNode(true));
    return;
  }
  // neutral initial chip (design system v2, B2): the raised circle and secondary text are the CSS's, not a hash colour
  box.textContent = (g.title || g.name).charAt(0).toUpperCase();
  if (g.hasIcon !== false) {
    const img = new Image();
    img.onload = () => {
      if (ICON_CACHE.size >= MAX_ICON_CACHE) {
        const oldest = ICON_CACHE.keys().next().value;
        if (oldest !== undefined) {
          URL.revokeObjectURL(ICON_CACHE.get(oldest).src);
          ICON_CACHE.delete(oldest);
        }
      }
      // a second load of the same name may finish first: drop the entry it replaces with its blob URL
      const replaced = ICON_CACHE.get(g.name);
      if (replaced && replaced !== img) URL.revokeObjectURL(replaced.src);
      ICON_CACHE.set(g.name, img);
      box.textContent = '';
      box.style.background = 'transparent';
      box.appendChild(img);
    };
    img.onerror = () => { if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src); };
    // fetched with the panel header rather than as a plain <img>: otherwise any page in a widget's frame could load
    // the icon and tell from load or error whether a program runs on the computer
    fetch(`${API}/procs/icon?name=${encodeURIComponent(g.name)}`, { headers: PANEL_HEADERS })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => { if (blob) img.src = URL.createObjectURL(blob); })
      .catch(() => {});
  }
}

export let sheet = null;   // { group, detail, canKill }

/** Two-tap confirmation: the first tap arms the button, the second one runs the action. */
export function armButton(btn, armedText, action) {
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (btn.disabled) return;
    if (!btn.classList.contains('armed')) {
      haptic();
      btn.dataset.text = btn.textContent;
      btn.textContent = armedText;
      btn.classList.add('armed');
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.classList.remove('armed'); btn.textContent = btn.dataset.text; }, 3500);
      return;
    }
    clearTimeout(btn._t);
    btn.classList.remove('armed');
    action();
  });
}

export function openSheet(g, canKill) {
  sheet = { group: g, detail: null, canKill };
  fillIcon($('psIco'), g);
  $('psTitle').textContent = g.title;
  $('psSub').textContent = t('w.loading');
  $('psList').replaceChildren();
  $('pSheet').hidden = false;
  loadSheet();
}

export function closeSheet() {
  sheet = null;
  $('pSheet').hidden = true;
  closeSessionDetails();
}

/** The session details dialog (Sessions widget) closes like the other overlays: Back, idle return, page change. */
function closeSessionDetails() {
  const backdrop = document.querySelector('.session-backdrop');
  if (backdrop) backdrop.click(); // a click on the backdrop itself runs the dialog's own dismiss
  return !!backdrop;
}

export async function loadSheet() {
  if (!sheet) return;
  try {
    const d = await api('/procs/detail?name=' + encodeURIComponent(sheet.group.name));
    if (!sheet || d.name !== sheet.group.name) return;
    sheet.detail = d;
    renderSheet();
  } catch (_) {}
}

export function renderSheet() {
  const d = sheet.detail, canKill = sheet.canKill;
  const totalCpu = d.instances.reduce((a, i) => a + i.cpu, 0), totalMem = d.instances.reduce((a, i) => a + i.memMb, 0);
  const instLabel = t(d.instances.length === 1 ? 'panel.instanceOne' : 'panel.instanceMany', { n: d.instances.length });
  $('psSub').textContent = `${instLabel} · CPU ${totalCpu.toFixed(1)}% · ${fmtMem(totalMem)}` +
    (d.locked ? ` · ${t('panel.systemProcess')}` : !canKill ? ` · ${t('panel.endingDisabled')}` : '');
  const all = $('psAll');
  if (!all.classList.contains('armed')) all.textContent = d.instances.length > 1 ? t('panel.endAllN', { n: d.instances.length }) : t('panel.end');
  all.disabled = d.locked || !canKill || !d.instances.length;

  const list = $('psList');
  list.replaceChildren();
  if (!d.instances.length) { list.appendChild(h('div', 'empty', t('panel.noInstances'))); return; }
  for (const i of d.instances) {
    const primary = i.session ? '✳ ' + i.session : i.window || i.args || d.title;
    const secondary = [i.session ? i.args : i.window ? i.args : null,
      i.startedAt ? (Date.now() - i.startedAt < 60_000 ? t('panel.justStarted') : t('panel.startedAgo', { dur: shortDur(Date.now() - i.startedAt) })) : null]
      .filter(Boolean).join(' · ');
    const btn = h('button', 'ps-btn danger', t('panel.end'));
    btn.disabled = i.locked || !canKill;
    armButton(btn, t('panel.confirm'), () => killInstance(i, primary));
    list.appendChild(h('div', 'pi', h('span', 'pid', 'PID ' + i.pid),
      h('div', 'lbl', h('b', i.session ? 'sess' : '', primary), h('small', null, secondary)),
      h('div', 'num', h('b', null, i.cpu.toFixed(1) + '%'), h('br'), fmtMem(i.memMb)), btn));
  }
}

export async function postKill(query) {
  const r = await fetch(`${API}/procs/kill?${query}`, { method: 'POST', cache: 'no-store', headers: PANEL_HEADERS });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
}

export async function killInstance(i, label) {
  try {
    const { ok, body } = await postKill('pid=' + i.pid);
    ok ? toast(t('panel.endedPid', { label, pid: i.pid }), 'ok') : toast(body.error || t('panel.couldNotEnd'), 'err');
  } catch (_) { toast(t('panel.pcUnreachable'), 'err'); }
  setTimeout(() => { loadSheet(); loadProcs(); }, 500);
}

armButton($('psAll'), t('panel.tapToConfirm'), async () => {
  const g = sheet?.group;
  if (!g) return;
  try {
    const { ok, body } = await postKill('name=' + encodeURIComponent(g.name));
    if (ok) { toast(t('panel.endedGroup', { killed: body.killed, title: g.title }) + (body.failed ? t('panel.failedCount', { n: body.failed }) : ''), 'ok'); closeSheet(); }
    else toast(body.error || t('panel.couldNotEndThem'), 'err');
  } catch (_) { toast(t('panel.pcUnreachable'), 'err'); }
  setTimeout(loadProcs, 500);
});
$('psClose').addEventListener('click', () => { haptic(); closeSheet(); });

// ---------------------------------------------------------------- pushed data (webhook API)
export function applyPushChange(d) {
  if (!d || typeof d.version !== 'number') return;
  if (pushVersion !== null && d.version <= pushVersion) return;
  if (pushVersion === null || d.baseVersion !== pushVersion) { loadPush(); return; }
  if (d.clear === true) D.push = {};
  if (Array.isArray(d.remove)) for (const key of d.remove) if (typeof key === 'string') delete D.push[key];
  if (typeof d.key === 'string') {
    // an own entry even for "__proto__", which a plain assignment would turn into the object's prototype
    if (d.item && typeof d.item === 'object') Object.defineProperty(D.push, d.key, { value: d.item, enumerable: true, writable: true, configurable: true });
    else delete D.push[d.key];
  }
  pushVersion = d.version;
  emit('push');
}

/** Normalises whatever was pushed into { value, title, sub, unit, color, icon, progress, items, level }. */
export function pushView(item) {
  const d = item.data;
  const v = { at: item.at };
  if (Array.isArray(d)) v.items = d;
  else if (d !== null && typeof d === 'object') {
    v.value = d.value ?? d.state ?? d.status;
    v.title = d.title ?? d.label ?? d.name;
    v.sub = d.sub ?? d.subtitle ?? d.text ?? d.message;
    v.unit = d.unit;
    v.color = d.color;
    v.icon = d.icon;
    v.items = Array.isArray(d.items) ? d.items : undefined;
    v.level = d.level;
    if (typeof d.progress === 'number') v.progress = d.progress > 1 ? d.progress / 100 : d.progress;
    if (typeof d.min === 'number') v.min = d.min;
    if (typeof d.max === 'number') v.max = d.max;
    if (v.value === undefined && !v.items && v.sub === undefined) v.value = JSON.stringify(d);
  } else v.value = d;
  return v;
}

export function fmtValue(x) {
  if (typeof x === 'number') return Math.abs(x) >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10);
  if (typeof x === 'boolean') return x ? tp('On') : tp('Off');
  return x == null ? '—' : String(x);
}
export const LEVEL_COLOR = { ok: '#22c55e', success: '#22c55e', warn: '#f59e0b', warning: '#f59e0b', error: '#ef4444', fail: '#ef4444', failure: '#ef4444', info: '#60a5fa' };
export const levelOf = (v) => v.level || (typeof v.value === 'string' ? (/^(ok|pass(ed)?|success|green|up|online)$/i.test(v.value) ? 'ok'
  : /^(fail(ed|ure)?|error|red|down|offline|broken)$/i.test(v.value) ? 'error' : /^(running|pending|building|warn(ing)?|yellow)$/i.test(v.value) ? 'warn' : '') : '');

// ---------------------------------------------------------------- notifications (POST /api/notify)
export function handleNotify(d) {
  const level = d.level === 'error' ? 'err' : d.level === 'ok' || d.level === 'success' ? 'ok' : d.level === 'warn' ? 'warn' : '';
  if (d.wake && nightOn) { wakeUntil = Date.now() + 30_000; setNight(false); }
  undim();
  toast(d.text || '', level, d.title || '', d.seconds || 5);
  if (d.vibrate !== false) buzz(level === 'err' ? '0,90,90,90,90,160' : '0,70,110,70');
  D.notes.unshift({ title: d.title || '', text: d.text || '', level: d.level || 'info', at: Date.now() });
  D.notes = D.notes.slice(0, 30);
  store.set('notes', D.notes);
  emit('notes');
  // the webhook body is passed through as sent; like every other countdown, this one is 0-30 s (or the default)
  // only a number or a numeric string: Number() of an object such as {"toString":null} throws, which would stop the
  // events after this one from being handled
  const raw = d.countdown;
  const countdown = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (d.page != null) requestPage({ page: d.page, name: d.title || null, countdown: Number.isFinite(countdown) ? Math.min(30, Math.max(0, countdown)) : undefined });
}

// ---------------------------------------------------------------- permission prompts (AI coding-agent hook → phone)
export let approvals = [];
export let approvalShown = null;

// A list request sent before the answer can land after it and hand back the already answered prompt, which would
// pop the card up again on its own and buzz. Ids answered from this phone are dropped from every later list.
const answered = new Set();
const answeredCap = 50;

// Ids whose answer is on its way to the agent. Tracked per id rather than as one flag because a list request can
// put a different prompt on screen while this one is still posting, and neither may unlock the other's buttons.
const submitting = new Set();

function stillOpen(items) {
  // a list request sent before a card expired can answer after the card was taken off: it must not come back
  return items.filter((x) => !answered.has(x.id) && !(typeof x.expiresAt === 'number' && x.expiresAt <= approvalNow()));
}

// The card's expiresAt is a timestamp of the agent's clock, so the countdown and the lock
// read the agent's now, not the phone's: the offset (agent now − phone now) from each list
// request turns the phone's own Date.now() into the agent's. A phone clock a minute fast
// would otherwise lock a card the agent still accepts, and one too slow would ring a card
// back that the agent has already let go.
let agentOffset = 0;
const approvalNow = () => Date.now() + agentOffset;

let approvalBusy = false;

export async function loadApprovals() {
  if (PREVIEW || approvalBusy) return; // a slow answer must not stack up with the next tick
  approvalBusy = true;
  try {
    // api() gives up after 2.5s by default: plenty for a tap, too little for a list request on a phone that
    // dozes, and the abort then looked exactly like a broken connection.
    // The offset is taken against the midpoint of send and receive: the
    // response's now is stamped on the agent somewhere in between, so
    // comparing it against the receive time alone would blame the whole
    // round trip on the phone's clock.
    const sentAt = Date.now();
    const res = await api('/approvals', 'GET', 8000);
    if (typeof res.now === 'number') agentOffset = res.now - (sentAt + Date.now()) / 2;
    approvals = stillOpen(res.items || []);
  } catch (e) {
    const msg = (e && e.message) || String(e);
    // Logged, never shown. The boot panel is for faults that need a new build; a list request that fails is
    // routine, and an agent that goes away stays unreachable until it is back, so a banner here would outlive the
    // outage it describes and teach the reader to ignore the box. The next tick and the live stream both retry.
    if (!/abort|timeout/i.test(msg)) console.warn('approvals: list request failed:', msg);
    return;
  } finally { approvalBusy = false; }
  renderApproval();
}

// Whether the approval card's detail is fully shown; the clamp resets with every new card.
let detailExpanded = false;

export function renderApproval() {
  const a = approvals[0];
  const box = $('approval');
  if (!a) { box.hidden = true; approvalShown = null; detailExpanded = false; stopAlwaysCountdown(); return; }
  if (approvalShown !== a.id) {
    approvalShown = a.id;
    // a high-risk card opens with the full command on screen: the
    // truncated text is exactly where a dangerous tail would hide
    detailExpanded = !!a.highRisk;
    clearConfirmAllow();
    $('apAllow').textContent = t('panel.allow');
    lastTouch = Date.now();
    undim();
    // before the night screen wakes: chime() keeps quiet at night, like the finish sound
    if (cfg.display?.approvalSound) chime(cfg.display.finishSoundVolume ?? 70);
    if (nightOn) { wakeUntil = Date.now() + 60_000; setNight(false); }
    buzz('0,120,80,120,80,240');
    // A prompt whose answer is still in flight comes back locked: it can be shown again while its own post runs.
    // The Send button and the typed draft belong to the previous question: this one starts clean.
    $('apAllow').disabled = $('apDeny').disabled = $('apAlways').disabled = $('apSkip').disabled = $('apCustomSend').disabled = submitting.has(a.id);
    $('apCustomText').value = '';
    renderChoices(a);
    // Allow always saves a pattern for the whole project: give the thumb ten seconds (as configured) before it can
    // be pressed by accident.
    const countdown = Math.max(0, Math.min(60, cfg.opencode?.alwaysCountdownSec ?? 10));
    if (countdown > 0 && a.kind !== 'question' && a.always) startAlwaysCountdown(countdown); else stopAlwaysCountdown();
  }
  // A question that carries its answers (OpenCode's, or Claude Code's with "Answer Claude Code's questions on the phone"
  // on) lets the phone send the pick — or a typed answer when allowed. Any other question is answered at the PC; the phone
  // only tells you it is waiting.
  const asking = a.kind === 'question';
  const options = asking && Array.isArray(a.options) ? a.options : [];
  $('apAllow').hidden = $('apDeny').hidden = asking;
  // "Got it" is for questions answered at the PC (Claude's, or OpenCode forms with nothing to tap); a card that
  // carries its own answers answers them right here, so the extra button would only crowd the row.
  // A reply card (a finished Claude Code turn) keeps its text field and offers Done next to it, which ends the turn
  // at once instead of at the end of the countdown.
  const reply = asking && !!a.reply;
  $('apSkip').hidden = !asking || (!reply && (options.length > 0 || !!a.custom));
  // the key too, so a language change while the card is up keeps the right label
  $('apSkip').dataset.i18n = reply ? 'panel.done' : 'panel.gotIt';
  $('apSkip').textContent = t($('apSkip').dataset.i18n);
  // "Always allow" comes with OpenCode prompts (OpenCode saves the pattern for the project); the other agents have no
  // such answer and keep their two buttons. Three buttons are tighter: the countdown steps aside while the third shows.
  $('apAlways').hidden = asking || !a.always;
  box.classList.toggle('with-always', !asking && !!a.always);
  box.classList.toggle('with-choices', options.length > 0 || (asking && !!a.custom));
  $('apChoices').hidden = options.length === 0;
  $('apCustom').hidden = !(asking && a.custom);
  if (asking && a.custom) $('apCustomText').placeholder = t('panel.answerCustom');
  const source = a.source || 'AI agent';
  const sourceKind = /opencode/i.test(source) ? 'opencode' : /codex/i.test(source) ? 'codex' : /claude/i.test(source) ? 'claude' : 'agent';
  // the card wears the agent's own glyph: OpenCode's diamond (as on the sessions widget), Codex's circle, Claude's asterisk
  $('apLogo').textContent = sourceKind === 'opencode' ? '◈' : sourceKind === 'codex' ? '◎' : sourceKind === 'claude' ? '✳' : '◆';
  $('apLogo').className = `ap-logo ${sourceKind}`;
  $('apSource').textContent = source;
  $('apProject').textContent = a.project || a.session || '';
  // a long path keeps its end, which tells projects apart; the whole path is in the title
  $('apCwd').textContent = (a.cwd || '').length > 140 ? '…' + a.cwd.slice(-139) : (a.cwd || '');
  $('apCwd').title = a.cwd || '';
  $('apContextSep').hidden = !(a.cwd && (a.project || a.session));
  $('apCount').textContent = approvals.length > 1 ? t('panel.oneOfN', { n: approvals.length }) : '';
  $('apTool').textContent = a.tool;
  $('apDesc').textContent = a.description || '';
  // the agent judged this a high-risk write; the card says so before any
  // button is touched, so the second tap is a decision, not a surprise
  const risk = !a.kind || a.kind === 'permission' ? !!a.highRisk : false;
  $('apRisk').textContent = risk ? t('panel.highRisk') : '';
  $('apRisk').hidden = !risk;
  // the detail collapses to its first lines when it is long: the whole text is
  // already in a.detail, so expanding never calls the agent again. The cut ends with
  // "…", so a truncated command never reads as if it were the whole one.
  const detail = a.detail || '';
  const CLAMP_CHARS = 400;
  const longDetail = detail.length > CLAMP_CHARS || detail.split('\n').length > 6;
  const shown = detailExpanded ? detail : longDetail && !detailExpanded
    ? detail.split('\n').slice(0, 6).join('\n').slice(0, CLAMP_CHARS) + '…' : detail;
  $('apDetail').textContent = shown;
  $('apDetail').hidden = !a.detail;
  const toggle = $('apDetailToggle');
  toggle.hidden = !longDetail;
  if (!toggle.hidden) toggle.textContent = detailExpanded ? t('panel.showLess') : t('panel.showMore');
  // what Allow always would save for the project, so the card says what it agrees to from then on
  const pattern = !asking && a.always && a.alwaysPattern ? t('panel.alwaysSaves', { pattern: a.alwaysPattern }) : '';
  $('apPattern').textContent = pattern;
  $('apPattern').hidden = !pattern;
  box.hidden = false;
  tickApproval();
}

// Agent questions (OpenCode forms, Claude Code questions): one button per answer. Built only when the card changes, so the five-second list
// poll never rebuilds the buttons mid-tap or disturbs the typed answer.
function renderChoices(a) {
  const wrap = $('apChoices');
  const options = a.kind === 'question' && Array.isArray(a.options) ? a.options : [];
  wrap.replaceChildren(...options.map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ap-opt';
    b.disabled = submitting.has(a.id);
    const label = document.createElement('b');
    label.textContent = o.label || o.value || '';
    b.appendChild(label);
    if (o.description) { const d = document.createElement('small'); d.textContent = o.description; b.appendChild(d); }
    b.addEventListener('click', () => decide('answer', o.value, o.label || o.value));
    return b;
  }));
}

// Allow always arms after the configured seconds (Settings › General › OpenCode prompts); the seconds show on the
// button itself. A stale countdown never unlocks a newer card (or one whose answer is on its way): every step
// re-checks which card is current.
let alwaysCountdown = null;

function startAlwaysCountdown(seconds) {
  stopAlwaysCountdown();
  const b = $('apAlways');
  const id = approvalShown;
  let left = seconds;
  b.disabled = true;
  b.textContent = `${t('panel.allowAlways')} · ${left}`;
  alwaysCountdown = setInterval(() => {
    if (idle()) return;
    left -= 1;
    if (left > 0 && approvalShown === id) { b.textContent = `${t('panel.allowAlways')} · ${left}`; return; }
    stopAlwaysCountdown();
    // an expired card stays locked: the card's own countdown has locked the
    // decisions, and this one must not re-enable its button after that
    if (approvals[0] && approvals[0].expiresAt <= approvalNow()) return;
    if (approvalShown === id && approvals[0] && approvals[0].id === id && !submitting.has(id)) {
      b.disabled = false;
      b.textContent = t('panel.allowAlways');
    }
  }, 1000);
}

function stopAlwaysCountdown() {
  if (alwaysCountdown !== null) { clearInterval(alwaysCountdown); alwaysCountdown = null; }
}

export function tickApproval() {
  const a = approvals[0];
  if (!a || $('approval').hidden) return;
  const left = a.expiresAt - approvalNow();
  // the seconds left on the card as mm:ss while the countdown runs; a prompt
  // that expires stops at 0:00 instead of counting into the negative
  const mmss = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  // a question that offers its choices here is answered here (an answer at the PC removes the card): no terminal line
  const choices = Array.isArray(a.options) && a.options.length > 0;
  $('apTime').textContent = a.kind === 'question' ? (a.reply || choices ? '' : t('panel.answerInTerminal'))
    : left > 0 ? t('panel.askedInTerminalIn', { time: mmss(left) })
    : t('panel.askingInTerminal');
  if (left <= 0 && !lockedCard()) {
    // expired: every button locks at once — an expired prompt must not be
    // answerable here, not even in the seconds before the card goes away
    lockApprovalCard();
    $('apTime').textContent = t('panel.askingInTerminal');
    // three seconds to read why the card went dark, then it leaves. The id is
    // captured: a newer card that arrives in those seconds must not be the
    // one shifted out, and the expired card must leave even if a newer one
    // now sits on top of the list.
    const expiredId = a.id;
    setTimeout(() => {
      const i = approvals.findIndex((x) => x.id === expiredId && x.expiresAt <= approvalNow());
      if (i >= 0) { approvals.splice(i, 1); renderApproval(); }
    }, 3000);
  }
}

// The card just expired: its buttons are locked by lockApprovalCard(), and a
// newer prompt (or a fresh list) must not stay locked because of it.
function lockedCard() {
  const b = $('apAllow');
  return b.disabled;
}

function lockApprovalCard() {
  $('apAllow').disabled = $('apDeny').disabled = $('apAlways').disabled = $('apSkip').disabled = $('apCustomSend').disabled = true;
  document.querySelectorAll('#apChoices .ap-opt').forEach((b) => { b.disabled = true; });
}

// The live stream reconnects every minute on Wi-Fi and starts at the agent's current sequence, so anything emitted
// while it was down is never replayed. An approval lost that way leaves the command waiting in the dark with nothing
// on screen, so ask for the list outright as well instead of relying on the event alone. Only while the panel is on
// screen: the answer is needed when someone is looking, and a phone in a pocket should not poll all night.
// (Polled by the consolidated scheduler inside tick().)

export async function decide(decision, value, label) {
  const a = approvals[0];
  if (!a || submitting.has(a.id)) return;
  haptic();
  submitting.add(a.id);
  $('apAllow').disabled = $('apDeny').disabled = $('apAlways').disabled = $('apSkip').disabled = $('apCustomSend').disabled = true;
  document.querySelectorAll('#apChoices .ap-opt').forEach((b) => { b.disabled = true; });
  let accepted = false;
  try {
    // an answer carries its value as a second parameter; allow / always / deny / skip are plain flags
    const q = value === undefined ? `decision=${decision}` : `decision=answer&value=${encodeURIComponent(value)}`;
    await api(`/approvals/${encodeURIComponent(a.id)}?${q}`, 'POST', 4000);
    accepted = true;
    if (decision === 'skip') { if (!a.reply) toast(t('panel.questionWaiting'), 'warn'); }
    else if (decision === 'answer') toast(t('panel.answered', { answer: label || value || '' }), 'ok');
    else toast(t(decision === 'allow' ? 'panel.allowedTool' : decision === 'always' ? 'panel.allowedAlways' : 'panel.deniedTool', { tool: a.tool }), decision === 'deny' ? 'err' : 'ok');
  } catch (_) { toast(t('panel.alreadyAnswered'), 'warn'); }
  finally { submitting.delete(a.id); }
  if (!accepted) {
    // The agent never took the answer, so the prompt is still live and the command is still blocked. Hiding it
    // here would leave nothing on screen while the computer waits; the buttons come back and the next list
    // request settles whether the prompt really is gone. Only for this prompt though: a list request may have
    // moved on to another approval while this one was in flight, and unlocking that one would let a second
    // answer go out for a prompt whose own post is still running. Allow always stays locked while its own
    // countdown for this card is still running — a failed post does not arm it early.
    if (approvals[0] && approvals[0].id === a.id) {
      const stillCounting = approvalShown === a.id && alwaysCountdown !== null;
      clearConfirmAllow();
      // an expired card stays dark: the agent refuses its answers, so
      // a failed post must not light the buttons back up. It still
      // schedules its own exit: tickApproval skips locked cards, so
      // without this the dark card would sit here until the next
      // successful list request lets it go.
      if (approvals[0].expiresAt <= approvalNow()) {
        const expiredId = a.id;
        setTimeout(() => {
          const i = approvals.findIndex((x) => x.id === expiredId && x.expiresAt <= approvalNow());
          if (i >= 0) { approvals.splice(i, 1); renderApproval(); }
        }, 3000);
        return;
      }
      $('apAllow').disabled = $('apDeny').disabled = $('apSkip').disabled = $('apCustomSend').disabled = false;
      $('apAllow').textContent = t('panel.allow');
      $('apAlways').disabled = stillCounting;
      document.querySelectorAll('#apChoices .ap-opt').forEach((b) => { b.disabled = false; });
    }
    return;
  }
  // The typed draft is cleared only while this card is still the one on screen: a late success (the post landed
  // after the user had moved on) must not wipe the next question's draft. A card change clears it in renderApproval.
  if (decision === 'answer' && approvals[0] && approvals[0].id === a.id) $('apCustomText').value = '';
  // the armed confirm belongs to the card on screen too: a late success must not cancel
  // the next card's timer and leave it armed with no way to fire
  if (approvalShown === a.id) clearConfirmAllow();
  answered.add(a.id);
  if (answered.size > answeredCap) answered.delete(answered.values().next().value);
  approvals = approvals.filter((x) => x.id !== a.id);
  renderApproval();
}
// A high-risk write (judged by the agent, the card only carries the flag) does
// not allow on the first tap: the tapped button becomes a "tap again to
// confirm" for a few seconds, and only a second tap on it sends the answer.
// The gate covers Allow and Always alike — a permanent rule deserves the same
// second look. Deny is never held back. The arm resets with every new card.
let confirmAllow = null; // the id of the button that is armed, or null

function armConfirmAllow(btnId) {
  clearConfirmAllow();
  const b = $(btnId);
  const id = approvalShown;
  let left = 5;
  b.textContent = `${t('panel.confirmAllow')}, ${left}`;
  confirmAllow = btnId;
  confirmAllowTimer = setInterval(() => {
    if (idle()) return;
    left -= 1;
    if (left > 0 && approvalShown === id) { b.textContent = `${t('panel.confirmAllow')}, ${left}`; return; }
    clearConfirmAllow(); // puts the plain label back on the button too
  }, 1000);
}

let confirmAllowTimer = null;

function clearConfirmAllow() {
  if (confirmAllowTimer !== null) { clearInterval(confirmAllowTimer); confirmAllowTimer = null; }
  // the plain label goes back on the armed button: the buttons are shared
  // between cards, and renderApproval only relabels Allow, so an armed
  // Always must not carry its "tap again" text over to the next card
  if (confirmAllow !== null)
    $(confirmAllow).textContent = t(confirmAllow === 'apAlways' ? 'panel.allowAlways' : 'panel.allow');
  confirmAllow = null;
}

// The tap that armed the confirm, so a double-tap cannot ride through it: two taps under
// 400 ms apart are one accidental double-click, not "tap, read, tap to confirm". The card
// stays armed and the second tap is ignored; a deliberate confirm comes after a pause.
let armedAt = 0;

// The second-tap gate for the two yes buttons: a high-risk card arms the
// tapped button on the first tap, and the second tap (after the pause)
// sends the decision. Decisions that are not held back pass straight through.
function confirmGate(btnId, decision) {
  const a = approvals[0];
  const risk = a && (a.kind === 'permission' || !a.kind) && !!a.highRisk;
  if (a && risk && confirmAllow === null && !submitting.has(a.id)) {
    armedAt = Date.now();
    armConfirmAllow(btnId);
    return;
  }
  if (a && risk && confirmAllow !== null && Date.now() - armedAt < 400) return; // a double-tap keeps the arm
  // armed on the other button: this tap starts its own gate cleanly
  if (a && risk && confirmAllow !== null && confirmAllow !== btnId) {
    clearConfirmAllow();
    armedAt = Date.now();
    armConfirmAllow(btnId);
    return;
  }
  decide(decision);
}

$('apAllow').addEventListener('click', () => confirmGate('apAllow', 'allow'));
$('apAlways').addEventListener('click', () => confirmGate('apAlways', 'always'));
$('apDeny').addEventListener('click', () => decide('deny'));
$('apSkip').addEventListener('click', () => decide('skip'));
// Expanding the detail only re-renders with what the card already carries.
$('apDetailToggle').addEventListener('click', () => { detailExpanded = !detailExpanded; haptic(); renderApproval(); });

function sendCustomAnswer() {
  const v = $('apCustomText').value.trim();
  if (v) decide('answer', v, v);
}
$('apCustomSend').addEventListener('click', sendCustomAnswer);
$('apCustomText').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendCustomAnswer(); } });

export function handleEvent(e) {
  if (PREVIEW && (e.kind === 'goto' || e.kind === 'back' || e.kind === 'reload')) return; // the editor picks the page
  if (e.kind === 'approval' || e.kind === 'approval-done') loadApprovals();
  else if (e.kind === 'push' && e.data) applyPushChange(e.data);
  else if (e.kind === 'notify' && e.data) handleNotify(e.data);
  else if (e.kind === 'goto' && e.data) {
    // "next" and "prev" are relative: the panel alone knows which page it shows, so they step without a queue (#616).
    // They carry e.data.step, not e.data.page: a page id called "next" or "prev" must keep working through the queue.
    if (e.data.step === 'next' || e.data.step === 'prev') stepPage(e.data.step);
    else requestPage(e.data);
  }
  else if (e.kind === 'back' && e.data) requestBack(e.data.rule);
  else if (e.kind === 'refresh') { loadConfig(); loadQuotas(); loadLlamaSwap(); loadWork(); loadPush(); loadWeather(true); loadCalendar(); }
  else if (e.kind === 'reload') location.reload();
}

export const WIDGET_ICONS = { camera: '📹', dictate: '🎙️', spectrum: '📶', 'app-console': '🎛️', discord: '💬', 'discord-bar': '🔊', steam: '👥', 'steam-activity': '🔔', slack: '💼', rules: '⚡', chargecare: '🔋', nextup: '⏭️', moon: '🌙', wordclock: '🔤', clock: '🕒', weather: '⛅', forecast: '🌦️', media: '🎵', lyrics: '🎤', stat: '📈', gauge: '⏲️', chart: '📊', meters: '💾', gpu: '🎮', quotas: '✳️', sessions: '🤖', 'llama-swap': '🦙',
  github: '🐙', processes: '⚙️', shortcuts: '🎛️', button: '🔘', worldclock: '🌍', calendar: '📅', pomodoro: '🍅', focushistory: '📈', countdown: '⏳', note: '📝', command: '💻',
  push: '📡', mqtt: '🛰️', inbox: '📬', label: '🔤', analog: '🕰️', progress: '📆', stopwatch: '⏱️', timer: '⏲️', alarm: '⏰', counter: '🔢', breathe: '🫁', quote: '💬',
  checklist: '✅', battery: '🔋', topprocs: '🔥', quotaring: '🎯', volume: '🔊', sun: '🌅', air: '🍃', 'prayer-times': '🕌', hackernews: '📰', hadash: '🏡', feeds: '🗞️', photos: '🖼️', exchange: '💱', crypto: '🪙', image: '🖼️', pcswitch: '🖥️', pagebuttons: '🧭', 'plex-queue': '🎛️', 'plex-playlists': '🎶' };

// ================================================================= pages
export const pager = $('pager');
export let pages = [];       // enabled pages
export let mounted = [];     // { pi, def, inst, ctx, dirty }
export let layoutKey = '';
export let curPage = 0;
// true until the panel first leaves the page it opened on (see buildLayout)
let openedOnHome = true;
let lastHour12 = null;

export const isPortrait = () => window.innerHeight > window.innerWidth * 1.05;
export const isPhonePortrait = () => (window.innerWidth < 700 && window.innerHeight > window.innerWidth)
  || (window.innerWidth / Math.max(1, window.innerHeight) <= 0.9 && !(window.innerHeight < 520 && window.innerWidth >= window.innerHeight));

// Settings › Display › More rows on a tablet. Off by default, so an arranged tablet keeps its 12 × 6 pages.
const gridOptions = () => ({ tabletRows: cfg.display?.tabletRows === true });

function pageLayout(page, viewport, designed) {
  if (!viewport.portrait) return {
    cols: designed.cols, rows: designed.rows,
    at: (w) => landscapePlace(w) && placeWidget(w, designed.cols, designed.rows),
  };
  if (hasUprightLayout(page, (w) => !!W[w.type])) return {
    cols: UPRIGHT_COLS, rows: UPRIGHT_ROWS, at: uprightPlace,
  };
  // Automatic upright uses the landscape sizes, including widgets intentionally left off landscape.
  const packed = portraitLayout(widgetsOnGrid(page.widgets, designed.cols, designed.rows), viewport.cols);
  return { cols: viewport.cols, rows: packed.rows, at: (w) => packed.pos.get(w) };
}

// ---- card order: positions chosen on this panel (long press, then drag a card onto another) override the page layout
const wKey = (p, w, i) => `${p.id}/${w.id ?? w.type + i}`;
const getLocalLayout = () => { try { return JSON.parse(localStorage.getItem('pb-layout') || '{}') || {}; } catch (_) { return {}; } };
const getHidden = () => { try { return JSON.parse(localStorage.getItem('pb-hidden') || '[]') || []; } catch (_) { return []; } };
const withLocalLayout = (list) => {
  const L = getLocalLayout(), H = new Set(getHidden());
  if (!Object.keys(L).length && !H.size) return list;
  return list.map((p) => (Array.isArray(p.widgets) ? { ...p, widgets: p.widgets
    .map((w, i) => (w.id == null ? { ...w, id: w.type + i } : w))
    .filter((w, i) => !H.has(wKey(p, w, i)))
    .map((w, i) => (L[wKey(p, w, i)] ? { ...w, ...L[wKey(p, w, i)] } : w)) } : p));
};
export function buildLayout() {
  const enabled = (cfg.pages || []).filter((p) => p.enabled !== false && Array.isArray(p.widgets));
  const next = withLocalLayout(enabled.length ? enabled : FALLBACK_PAGES);
  const viewport = gridForViewport(window.innerWidth, window.innerHeight, gridOptions());
  const portrait = viewport.portrait;
  const phonePortrait = isPhonePortrait();
  const designed = designGrid(window.innerWidth, window.innerHeight, gridOptions());
  document.documentElement.style.setProperty('--pb-cols', String(designed.cols));
  document.documentElement.style.setProperty('--pb-rows', String(designed.rows));
  const h12 = hour12();
  // the active language belongs in the key: the widgets render their texts once, when they are created. Of the Home
  // Assistant address only the address itself: the dashboard widget reads the other addresses to try (.local names,
  // looked up again on the computer every few minutes) on each check, so a change there keeps an open dashboard loaded
  const key = JSON.stringify([next, cfg.shortcuts, cfg.homeAssistant?.url, cfg.display?.showSeconds, cfg.display?.hour12, h12, cfg.display?.appearance, viewport.cols, viewport.rows, designed.cols, designed.rows, portrait, phonePortrait, I18n?.getLang()]);
  if (key === layoutKey) return;
  layoutKey = key;
  lastHour12 = h12;
  const prevId = pages[curPage]?.id;
  pages = next;
  cancelVertAnim();
  for (const m of mounted) { try { m.inst.destroy?.(); } catch (_) {} }
  mounted = [];
  closeSheet();
  pager.replaceChildren();
  // the old layout's backgrounds are gone: release their pictures and stop their requests
  for (const bg of photoBg.values()) {
    for (const u of bg.urls) URL.revokeObjectURL(u);
    bg.inflight?.abort();
  }
  photoBg.clear();
  pages.forEach((p, pi) => {
    const grid = h('div', 'grid');
    const pageAppearance = PerchAppearance.resolve(cfg.display?.appearance, p.appearance);
    const layout = pageLayout(p, viewport, designed);
    if (portrait && !phonePortrait) {
      grid.style.gridTemplateColumns = `repeat(${layout.cols}, minmax(0, 1fr))`;
      grid.style.gridTemplateRows = `repeat(${layout.rows}, minmax(0, 1fr))`;
    }
    const widgetList = phonePortrait
      ? [...(p.widgets || [])].sort((a, b) => (a?.y ?? 0) - (b?.y ?? 0) || (a?.x ?? 0) - (b?.x ?? 0))
      : (p.widgets || []);
    let glass = false;
    for (const w of widgetList) {
      const def = W[w.type];
      if (!def) continue;
      const at = layout.at(w);
      if (!at) continue;
      const box = h('div', `w w-${w.type}${def.bare ? ' bare' : ' card'}`);
      const appearance = PerchAppearance.resolve(cfg.display?.appearance, p.appearance, w.appearance);
      box.style.gridArea = `${at.y + 1} / ${at.x + 1} / span ${at.h} / span ${at.w}`;
      box.dataset.wkey = wKey(p, w, (p.widgets || []).indexOf(w));
      grid.appendChild(box);
      const ctx = { page: p, w, o: w.options || {}, box, appearance, at, reflow: () => reflowPage(pi) };
      let inst;
      try { inst = def.create(box, ctx) || {}; } catch (e) { box.replaceChildren(h('div', 'empty', `${w.type}: ${e.message}`)); inst = {}; }
      PerchAppearance.widget(box, appearance);
      if (appearance.style === 'glass') glass = true;
      mounted.push({ pi, def: inst.needs ? { ...def, needs: inst.needs, always: inst.always ?? def.always } : def, inst, ctx, dirty: true });
    }
    const sec = h('section', 'page', grid);
    sec.dataset.pageId = p.id;
    // a page with a glass widget draws the glass mesh behind it (appearance.css); the other pages keep their background
    sec.classList.toggle('has-glass', glass);
    // a page's photo background (Settings › Pages): a dimmed picture from the Photo frame's folder behind the
    // widgets; the layers crossfade like the Photo frame widget does
    if (p.photoBg?.enabled) {
      const dim = Math.max(0, Math.min(90, +p.photoBg.dim ?? 45));
      const bg = h('div', 'page-bg');
      const imgs = [h('img', 'page-bg-img'), h('img', 'page-bg-img')];
      for (const im of imgs) { im.alt = ''; im.decoding = 'async'; }
      const shade = h('div', 'page-bg-dim');
      shade.style.setProperty('--pb-dim', String(dim / 100));
      bg.append(...imgs, shade);
      sec.prepend(bg);
      // the tick drives the slideshow: fetch the list, then a new picture every minute on this page only
      photoBg.set(p.id, { id: p.id, layer: imgs, front: 0, inflight: null, order: [], pos: 0, listAt: 0, nextAt: 0, every: 60_000, urls: new Set(), alive: true });
    }
    PerchAppearance.page(sec, grid, pageAppearance);
    sec.dataset.id = p.id;
    pager.appendChild(sec);
  });
  // a new layout keeps the page that was showing; the first one (the app just opened), or one without that page, starts
  // on the home page (this device's own, else the one for all devices), the page the idle return and Back key go to.
  // Until the panel leaves the page it opened on, a new layout goes to the home page too: the first one is built from
  // the cached settings, and the agent's may name another home page
  const kept = openedOnHome ? -1 : pages.findIndex((p) => p.id === prevId);
  const idx = kept >= 0 ? kept : homeIndex();
  if (pagePaused && (pages.length < 2 || (pausedPageId && pages[idx]?.id !== pausedPageId))) {
    pagePaused = false;
    pausedPageId = null;
  }
  buildRail();
  curPage = -1;
  goPage(idx, true);
  requestAnimationFrame(() => setActive(true));
}

export function activeSet() { return new Set([curPage]); }
export const pageOf = (kind) => mounted.filter((m) => m.pi === curPage && m.def.needs.includes(kind)).length > 0;
export const anyNeeds = (kind) => mounted.some((m) => m.def.needs.includes(kind));

export function runUpdate(m, kind, background = false) {
  try { m.inst.update?.(kind, background); } catch (e) { console.warn(m.ctx.w.type, e); }
}

/** Delivers fresh data to the widgets on the visible page; the others catch up when they come into view. */
export function emit(kind, alarmsOnly = false) {
  const act = activeSet();
  for (const m of mounted) {
    if (!m.def.needs.includes(kind)) continue;
    if (alarmsOnly) { if (m.def.always && kind === 'tick') runUpdate(m, kind, true); continue; }
    // alarms (timer, pomodoro) must go off on whatever page is showing, so those widgets get every tick
    if (act.has(m.pi)) runUpdate(m, kind);
    else if (m.def.always && kind === 'tick') runUpdate(m, kind, true);
    else m.dirty = true;
  }
  if (kind === 'state') kickFast();
}

export function setActive(all = false) {
  const act = activeSet();
  for (const m of mounted) {
    if ((m.dirty || all) && act.has(m.pi)) {
      m.dirty = false;
      for (const k of m.def.needs) runUpdate(m, k);
    }
  }
}

// ---------------------------------------------------------------- a page's photo background (Settings › Pages)
// One dimmed picture from the Photo frame's folder behind a page's widgets. Like the Photo frame widget it keeps
// its two layers crossfading and asks for the next picture on a timer; the only difference is that it is a layer of
// the page itself, so the tick drives it directly instead of a widget emitter.
const photoBg = new Map(); // page id -> { layer, front, inflight, nextAt, urls, alive }

function bgVisible(id) {
  // a neighbour page and the night screen keep ticking too: only the shown page may change its background
  return !nightOn && pages[curPage]?.id === id;
}

async function bgNext(st) {
  if (st.inflight || !st.order.length) return;
  const id = st.order[st.pos];
  st.pos = (st.pos + 1) % st.order.length;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20_000);
  // aborting doesn't always settle a body that stalled half-way, so the read itself has a deadline that rejects
  let late;
  const deadline = new Promise((_, fail) => { late = setTimeout(() => fail(new Error('timeout')), 20_000); });
  deadline.catch(() => {});
  st.inflight = ctl;
  try {
    const r = await Promise.race([fetch(`${API}/photos/${encodeURIComponent(id)}`, { cache: 'no-store', headers: PANEL_HEADERS, signal: ctl.signal }), deadline]);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const url = URL.createObjectURL(await Promise.race([r.blob(), deadline]));
    if (!st.alive || ctl.signal.aborted) { URL.revokeObjectURL(url); return; }
    st.urls.add(url);
    const next = st.layer[1 - st.front], prev = st.layer[st.front];
    // the request stays in flight until the image has decoded, so a slow photo is never overtaken
    const ok = await new Promise((done) => {
      next.onload = () => done(true);
      next.onerror = () => done(false);
      ctl.signal.addEventListener('abort', () => done(false));
      next.src = url;
    });
    next.onload = next.onerror = null;
    // hidden while it loaded (another page or the night screen): drop it rather than change a hidden page
    if (!ok || !st.alive || ctl.signal.aborted || !bgVisible(st.id)) {
      if (next.src === url) next.removeAttribute('src');
      URL.revokeObjectURL(url); st.urls.delete(url);
      if (!ok) st.nextAt = Date.now() + 5000;
      return;
    }
    next.classList.add('on'); prev.classList.remove('on');
    st.front = 1 - st.front;
    const old = st.shown; st.shown = url;
    // the old image is released once the crossfade is over
    if (old) setTimeout(() => { if (st.urls.delete(old)) URL.revokeObjectURL(old); }, 1200);
  } catch (_) {
    st.nextAt = Date.now() + 5000; // a missing or slow photo: try the next one soon
  } finally { clearTimeout(timer); clearTimeout(late); st.inflight = null; }
}

function updatePhotoBg() {
  if (nightOn) return;
  for (const [id, st] of photoBg) {
    if (!st.alive || !bgVisible(id)) continue;
    const now = Date.now();
    if (!st.listAt || now - st.listAt > 10 * 60_000) st.listAt = now, st.order = [], st.pos = 0, bgLoadList(st);
    if (st.order.length && now >= st.nextAt) { st.nextAt = now + st.every; bgNext(st); }
  }
}

async function bgLoadList(st) {
  st.listAt = Date.now();
  try {
    const r = await api('/photos', 'GET', 10_000);
    if (!st.alive) return;
    if (r.scanning) { st.listAt = Date.now() - 9 * 60_000; return; } // ask again in a minute
    const list = Array.isArray(r.ids) ? r.ids : [];
    st.order = list; st.pos = 0;
    if (!list.length) st.listAt = Date.now() - 9 * 60_000; // nothing to show: ask again in a minute
  } catch (_) {
    st.listAt = Date.now() - 9 * 60_000; // offline: ask again in a minute
  }
}

// ---------------------------------------------------------------- navigation: rail, overview, volume keys, theme switch, agent events
export let pagePaused = false;
let pausedPageId = null;
let pagePauseBtn = null;
let pageOverlayTimer = 0;

/** Builds an inline SVG element for the page pause toggle and center overlay. */
function makeSvg(cls, d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  if (cls) svg.setAttribute('class', cls);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
  return svg;
}

/** Shows a 2-second centered pause or play overlay when page switching is toggled. */
export function showPagePauseFeedback(paused) {
  const overlay = $('pagePauseOverlay');
  if (!overlay) return;
  if (pageOverlayTimer) { clearTimeout(pageOverlayTimer); pageOverlayTimer = 0; }
  overlay.replaceChildren(h('div', 'rot-overlay-icon',
    makeSvg('', paused ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z')));
  overlay.classList.remove('show');
  void overlay.offsetWidth;
  overlay.classList.add('show');
  pageOverlayTimer = setTimeout(() => {
    overlay.classList.remove('show');
    pageOverlayTimer = 0;
  }, 2000);
}

/** Syncs the page-switching pause toggle in Settings › Pages with `pagePaused`. */
export function syncPagePauseUi() {
  const btn = pagePauseBtn || $('settingsPauseSwitching');
  if (!btn) return;
  btn.classList.toggle('on', pagePaused);
  btn.setAttribute('aria-pressed', String(pagePaused));
  btn.setAttribute('aria-label', pagePaused ? t('panel.pagePaused') : t('panel.pagePause'));
  btn.title = pagePaused ? t('panel.pagePaused') : t('panel.pagePause');
}

/** Sets whether automatic page switching (idle return and rules) is paused. */
export function setPagePaused(next, { feedback = false, resume = true } = {}) {
  const val = !!(next && pages.length >= 2);
  if (val === pagePaused) return pagePaused;
  pagePaused = val;
  pausedPageId = pagePaused ? (pages[curPage]?.id ?? null) : null;
  lastTouch = Date.now();
  syncPagePauseUi();
  if (feedback) {
    haptic();
    showPagePauseFeedback(pagePaused);
  }
  if (pagePaused && navQueue.length) navQueue = navQueue.filter((r) => r.kind !== 'home');
  if (resume) pump();
  return pagePaused;
}

/** Toggles page-level switching pause with haptic and visual feedback. */
export function togglePagePaused() {
  if (pages.length < 2) return false;
  return setPagePaused(!pagePaused, { feedback: true });
}

function railIconName(p, i) {
  const raw = emojiIcon(p?.icon);
  const label = `${p?.id || ''} ${p?.title || ''}`.toLowerCase();
  if (p?.id === 'home' || i === 0 && /home|overview/.test(label) || raw === 'house') return 'house';
  if (/usage|quota|ai|token/.test(label) || raw === 'asterisk') return 'sparkles';
  if (/proc|task/.test(label) || raw === 'settings') return 'activity';
  if (/system|pc|cpu|hardware|perf|stat/.test(label) || raw === 'laptop' || raw === 'monitor') return 'cpu';
  if (/media|music|audio|player|spotify/.test(label) || raw === 'music' || raw === 'music-2') return 'music';
  if (/control|deck|shortcut|action|button/.test(label) || raw === 'sliders-horizontal' || raw === 'sliders-vertical') return 'sliders-horizontal';
  return raw && ICONS[raw] ? raw : 'layout-grid';
}

export function fitRailGap() {
  const nav = $('railNav');
  if (!nav) return;
  const u = isPhonePortrait()
    ? (window.innerWidth / 820)
    : (window.innerHeight < 520 && window.innerWidth >= window.innerHeight
        ? (window.innerHeight / 540)
        : (Math.min(window.innerWidth / 1920, window.innerHeight / 1200) || 1));
  nav.style.setProperty('--rail-gap', `${(12 * u).toFixed(2)}px`);
}

export function updateRailScrollFades() {
  const wrap = $('railNavWrap'), nav = $('railNav');
  if (!wrap || !nav) return;
  const max = nav.scrollHeight - nav.clientHeight;
  wrap.classList.toggle('has-top-fade', max > 4 && nav.scrollTop > 4);
  wrap.classList.toggle('has-bottom-fade', max > 4 && nav.scrollTop < max - 4);
}

export function updateRailStatus() {
  const btn = $('railStatus'), label = $('railStatusLabel');
  if (!btn || !label) return;
  if (!btn.querySelector('.rail-status-ico')) {
    btn.insertBefore(icon('monitor', 'rail-status-ico'), label);
  }
  const stale = online === true && lastStateAt > 0 && Date.now() - lastStateAt > 15_000;
  btn.classList.toggle('is-live', online === true && !stale);
  btn.classList.toggle('is-stale', stale);
  btn.classList.toggle('is-offline', online === false);
  const host = D.state?.host || t('rail.live');
  label.textContent = online === true ? (stale ? t('rail.stale') : host) : online === false ? t('rail.offline') : t('panel.connecting');
  btn.setAttribute('aria-label', label.textContent);
}

export function buildRail() {
  const nav = $('railNav');
  if (!nav) return;
  pagePauseBtn = $('settingsPauseSwitching');
  // no sliding indicator: the active button draws its own bar (design system v2, B3)
  const lang = I18n.getLang();
  const btns = pages.map((p, i) => {
    const rawTitle = String(p.title || '').trim();
    const labelText = /^task\s*manager$/i.test(rawTitle) && (lang === 'en' || lang === 'ar')
      ? t('rail.tasks')
      : (tp(p.title) || String(i + 1));
    const btn = h('button', 'rail-btn' + (i === curPage ? ' active' : ''),
      icon(railIconName(p, i), 'rail-ico'),
      h('span', 'rail-label', labelText));
    btn.type = 'button';
    btn.dataset.i = String(i);
    btn.setAttribute('aria-label', labelText);
    return btn;
  });
  nav.replaceChildren(...btns);
  fitRailGap();
  updateRail();
  updateRailScrollFades();
  syncPagePauseUi();
  updateRailStatus();
}

export function updateRail() {
  const nav = $('railNav');
  if (!nav) return;
  const btns = [...nav.querySelectorAll('.rail-btn')];
  let active = null;
  btns.forEach((b, i) => {
    const on = i === curPage;
    b.classList.toggle('active', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
    if (on) active = b;
  });
  // the active button carries its own bar now (design system v2, B3): nothing to slide into place,
  // only the scroll position to keep honest
  if (active) {
    active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    updateRailScrollFades();
  }
}

export const buildDots = buildRail;
export const updateDots = updateRail;

/** A widget that hides itself (box.hidden, like the Discord bar outside a voice channel) gives its cells away: the
 *  widgets right below it whose columns lie within its own grow up into its rows; with none below, the ones right above
 *  grow down. Shown again, all go back to their own cells (every call starts again from each widget's own place). */
export function reflowPage(pi) {
  const items = mounted.filter((m) => m.pi === pi);
  const area = new Map(items.map((m) => [m, { ...m.ctx.at }]));
  const shown = items.filter((m) => !m.ctx.box.hidden);
  // A neighbour that grows can reach the next hidden widget (two hidden bars stacked above a widget), so the hidden
  // widgets are tried again until none is left or none moves.
  let left = items.filter((m) => m.ctx.box.hidden);
  for (let moved = true; moved && left.length;) {
    moved = false;
    left = left.filter((gone) => {
      const g = gone.ctx.at;
      const inside = (a) => a.x >= g.x && a.x + a.w <= g.x + g.w;
      const below = shown.filter((m) => inside(area.get(m)) && area.get(m).y === g.y + g.h);
      const above = shown.filter((m) => inside(area.get(m)) && area.get(m).y + area.get(m).h === g.y);
      for (const m of below.length ? below : above) {
        const a = area.get(m);
        if (below.length) a.y = g.y;
        a.h += g.h;
      }
      if (below.length || above.length) { moved = true; return false; }
      return true;
    });
  }
  for (const m of items) { const a = area.get(m); m.ctx.box.style.gridArea = `${a.y + 1} / ${a.x + 1} / span ${a.h} / span ${a.w}`; }
}

// Update dots exported above as an alias to updateRail.

export let snapTimer = 0;
// The page goPage() takes the pager to, for a moment (a smooth scroll lands a little later). Any other page change is a
// swipe, and counts as a touch for the idle timer (#1015): a swipe that starts on a Custom HTML widget scrolls the pager
// natively while its pointer and touch events stay inside the widget's frame, so the panel's own listeners never see it.
let goingTo = null; // { page, until }
let activeVertAnim = null;
function cancelVertAnim() {
  if (!activeVertAnim) return;
  const fn = activeVertAnim;
  activeVertAnim = null;
  fn();
}
/** A touch inside a Custom HTML widget's frame (#1015), which the panel's own listeners never see. Like the frame's
 *  perch.goto(), it only restarts the idle timer, so a widget's page can do no more with it than it already could. */
export function noteFrameTouch() { lastTouch = Date.now(); }
/** The height of one page: the pager's height. */
const pageHeight = () => pager.clientHeight || window.innerHeight;
export function goPage(i, instant = false) {
  cancelVertAnim();
  i = Math.max(0, Math.min(pages.length - 1, i));
  // only a move to another page: staying put (a resize, the current page's tile) must leave no mark behind
  goingTo = i !== curPage ? { page: i, until: Date.now() + 1500 } : null;
  if (curPage >= 0 && i !== curPage && pagePaused) setPagePaused(false, { feedback: false, resume: false });
  if (isPhonePortrait()) {
    pager.scrollTop = 0;
    commitPage(i);
    return;
  }
  if (!instant) { pager.scrollTo({ top: i * pageHeight(), behavior: 'smooth' }); return; }
  // scroll-snap-stop: always would stop a programmatic jump at the next page, so snapping is paused for the jump.
  pager.style.scrollSnapType = 'none';
  pager.scrollTop = i * pageHeight();
  commitPage(i);
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => { if (!activeVertAnim) pager.style.scrollSnapType = ''; }, 120);
}

/** Switches to page i with a 300ms vertical slide matching rail order (or fade-only under prefers-reduced-motion). */
export function goVertical(i, dir = null) {
  if (pages.length < 2) return;
  i = Math.max(0, Math.min(pages.length - 1, i));
  if (i === curPage) return;
  if (isPhonePortrait()) { goPage(i, true); return; }
  cancelVertAnim();
  clearTimeout(snapTimer);
  const prev = curPage;
  const prevEl = prev >= 0 ? pager.children[prev] : null;
  const nextEl = pager.children[i];
  const moveDir = dir === 1 || dir === -1 ? dir : (i > prev ? 1 : -1);
  goingTo = { page: i, until: Date.now() + 1500 };
  if (prev >= 0 && pagePaused) setPagePaused(false, { feedback: false, resume: false });
  const h = pageHeight();
  pager.style.scrollSnapType = 'none';
  pager.style.overflowY = 'hidden';
  pager.scrollTop = i * h;
  commitPage(i, { fromScroll: true });
  if (!prevEl || !nextEl || typeof nextEl.animate !== 'function') {
    pager.style.overflowY = '';
    pager.style.scrollSnapType = '';
    return;
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dy = (i - prev) * h;
  prevEl.style.zIndex = '1';
  nextEl.style.zIndex = '2';
  const prevAnim = reduced
    ? prevEl.animate(
        [{ transform: `translateY(${dy}px)`, opacity: 1 }, { transform: `translateY(${dy}px)`, opacity: 0 }],
        { duration: 200, easing: 'ease', fill: 'forwards' }
      )
    : prevEl.animate(
        [{ transform: `translateY(${dy}px) translateY(0)` }, { transform: `translateY(${dy}px) translateY(${-moveDir * 100}%)` }],
        { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' }
      );
  const nextAnim = reduced
    ? nextEl.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 200, easing: 'ease' }
      )
    : nextEl.animate(
        [{ transform: `translateY(${moveDir * 100}%)` }, { transform: 'translateY(0)' }],
        { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
      );
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    clearTimeout(fallbackTimer);
    if (activeVertAnim === cleanup) activeVertAnim = null;
    try { prevAnim.cancel(); } catch (_) {}
    try { nextAnim.cancel(); } catch (_) {}
    prevEl.style.zIndex = '';
    nextEl.style.zIndex = '';
    pager.style.overflowY = '';
    pager.style.scrollSnapType = '';
  };
  const fallbackTimer = setTimeout(cleanup, reduced ? 280 : 380);
  activeVertAnim = cleanup;
  nextAnim.onfinish = cleanup;
  nextAnim.oncancel = cleanup;
}

export function gotoPageRef(ref) {
  const n = resolvePage(ref);
  if (n < 0) return -1;
  lastTouch = Date.now();
  goPage(n, Math.abs(n - curPage) > 1);
  return n;
}

/** The next or previous page from the computer (/api/goto/next, /api/goto/prev): the panel alone knows which page it
 *  shows, so the request carries no position of its own (#616). Like a swipe or an arrow key: it does not queue. */
export function stepPage(dir) {
  if (PREVIEW || pages.length < 2) return;
  lastTouch = Date.now();
  goVertical(curPage + (dir === 'prev' ? -1 : 1), dir === 'prev' ? -1 : 1);
}

let procsSort = 'cpu';
let procsSorter = null;

export function registerProcessesSorter(fn) {
  procsSorter = typeof fn === 'function' ? fn : null;
  if (procsSorter) procsSorter(procsSort);
}

export function currentProcessesSort() {
  return procsSort;
}

export function hasProcessesPage() {
  return resolvePage('procs') >= 0 || resolvePage('processes') >= 0
    || pages.some((p) => (p.widgets || []).some((w) => w.type === 'processes'));
}

export function gotoProcesses(sortTarget = 'cpu') {
  procsSort = sortTarget === 'mem' ? 'mem' : 'cpu';
  let idx = resolvePage('procs');
  if (idx < 0) idx = resolvePage('processes');
  if (idx < 0) idx = pages.findIndex((p) => (p.widgets || []).some((w) => w.type === 'processes'));
  if (idx >= 0) gotoPageRef(idx + 1);
  if (procsSorter) procsSorter(procsSort);
}

export const resolvePage = (ref) => {
  const n = typeof ref === 'number' ? ref - 1 : /^\d+$/.test(String(ref)) ? +ref - 1 : pages.findIndex((p) => p.id === ref || p.title.toLowerCase() === String(ref).toLowerCase());
  return n >= 0 && n < pages.length ? n : -1;
};
// this device's own home page (Settings › Phones) comes before the global one
export const homeIndex = () => { const id = cfg.homePage || cfg.display?.homePage; const i = id ? pages.findIndex((p) => p.id === id) : -1; return i >= 0 ? i : 0; };

// ================================================================= calm page switching
// Rules, webhooks and the idle return ask for a page instead of jumping to it. A request waits while you are using the
// panel and while the last automatic switch is recent, then counts down on screen ("Switching to AI in 3…") so it can be
// stopped, and fades over. Requests that come one after another are merged: the highest priority goes first, a rule
// that ends before its turn is dropped, and a page that a rule holds is not taken over by a lower rule while it lasts.
// A rule that holds its page "while active" keeps it (no idle return, up to display.holdMaxMin); when the rule ends the
// panel goes back to the page it came from, unless you moved on yourself in the meantime.
export let ruleHold = null;   // { rule, name, page, from, at, priority }
export let navQueue = [];     // { kind: 'goto' | 'back' | 'home', rule, name, detail, page, hold, priority, countdown, at }
let navCount = null;          // { req, until, total }
let navTimer = 0;
let lastAutoSwitch = 0;
let lastNav = 0;              // last automatic switch (for the idle timer)
const dsp = () => cfg.display || {};
const pageLabel = (i) => { const p = pages[i]; return p ? `${p.icon || ''} ${p.title}`.trim() : ''; };

export function requestPage(d) {
  if (PREVIEW) return;
  const page = resolvePage(d.page);
  if (page < 0) return;
  const rule = d.rule || null;
  if (rule) {
    // the rule ended and came back before its "back" ran: just stay
    const back = navQueue.find((r) => r.kind === 'back' && r.rule === rule);
    navQueue = navQueue.filter((r) => r.rule !== rule);
    if (back && ruleHold?.rule === rule && curPage === ruleHold.page) { ruleHold.at = Date.now(); return pump(); }
  }
  navQueue.push({ kind: 'goto', rule, name: d.name || null, detail: d.detail || '', page, hold: !!(d.hold && rule),
    priority: d.priority ?? 5, countdown: d.countdown, at: Date.now() });
  soon();
}

// events that arrive together (several rules at once) are looked at together, a moment later
function soon() { if (!navTimer) navTimer = setInterval(pump, 250); }

export function requestBack(rule) {
  if (PREVIEW || !rule) return;
  // the rule ended before its turn: nothing to undo
  const queued = navQueue.findIndex((r) => r.kind === 'goto' && r.rule === rule);
  if (queued >= 0) { navQueue.splice(queued, 1); return pump(); }
  if (!ruleHold || ruleHold.rule !== rule || navQueue.some((r) => r.kind === 'back' && r.rule === rule)) return;
  navQueue.push({ kind: 'back', rule, name: ruleHold.name, page: ruleHold.from, priority: ruleHold.priority, at: Date.now() });
  soon();
}

/** Seconds of no touch after which this page goes home (0 = stay). */
const idleLimit = () => pages[curPage]?.idleSec ?? dsp().idleReturnSec ?? 90;
function idleDue() {
  if (pagePaused) return false;
  const idle = idleLimit();
  if (!(idle > 0)) return false;
  const maxHold = (dsp().holdMaxMin ?? 30) * 60_000;
  const held = ruleHold && curPage === ruleHold.page && (!maxHold || Date.now() - ruleHold.at < maxHold);
  return !held && Date.now() - Math.max(lastTouch, lastNav) > idle * 1000
    && (curPage !== homeIndex() || !!sheet || !$('overview').hidden);
}

function softGo(i) {
  if (i === curPage) return;
  if (Math.abs(i - curPage) === 1) { goPage(i); return; }
  pager.classList.add('fade');
  const pausedBefore = pagePaused; // the Back key goes home through here while paused, and that must still work
  setTimeout(() => {
    pager.classList.remove('fade');
    if (pagePaused && !pausedBefore) return; // paused during the fade: this automatic switch is dropped
    goPage(i, true);
  }, 320);
}

function perform(req) {
  navQueue = navQueue.filter((r) => r !== req);
  navCount = null;
  if (req.kind === 'goto') {
    // a rule taking over another rule's page inherits where that one came from
    const from = ruleHold && curPage === ruleHold.page ? ruleHold.from : curPage;
    navQueue = navQueue.filter((r) => r.kind !== 'back'); // whatever was going back is replaced by this
    if (req.hold) ruleHold = { rule: req.rule, name: req.name, page: req.page, from, at: Date.now(), priority: req.priority };
    else if (ruleHold && req.page !== ruleHold.page) ruleHold = null;
    softGo(req.page);
  } else if (req.kind === 'back') {
    const h = ruleHold;
    ruleHold = null;
    if (h && curPage === h.page && h.from !== h.page) softGo(h.from);
  } else {
    ruleHold = null;
    closeSheet(); closeOverview();
    softGo(homeIndex());
  }
  if (req.kind !== 'home') lastAutoSwitch = Date.now();
  lastNav = Date.now();
  renderNav();
  if (navQueue.length) setTimeout(pump, 0);
}

/** Drops a request (the Stay button). A dropped rule page also gives up its "back". */
function dismiss(req) {
  haptic();
  navQueue = navQueue.filter((r) => r !== req);
  if (req.kind === 'home') lastTouch = Date.now();
  // staying after a rule ended ends its hold, or the list of active rules (applyState) would ask to go back again
  if (req.kind === 'back' && ruleHold?.rule === req.rule) ruleHold = null;
  navCount = null;
  pump();
}

function nextRequest() {
  const hold = ruleHold && curPage === ruleHold.page ? ruleHold : null;
  // the rule ended after you moved on: its hold is over, so coming back to that page later does not undo it
  if (ruleHold && !hold && navQueue.some((r) => r.kind === 'back' && r.rule === ruleHold.rule)) ruleHold = null;
  navQueue = navQueue.filter((r) => (r.kind === 'back' ? hold && hold.rule === r.rule : r.kind === 'home' ? idleDue() : true));
  // already there: a rule just takes the page over
  for (const r of navQueue.filter((r) => r.kind === 'goto' && r.page === curPage)) {
    if (r.hold && (!hold || r.priority >= hold.priority)) ruleHold = { rule: r.rule, name: r.name, page: r.page, from: hold ? hold.from : curPage, at: Date.now(), priority: r.priority };
    navQueue = navQueue.filter((x) => x !== r);
  }
  const ending = hold && navQueue.some((r) => r.kind === 'back' && r.rule === hold.rule);
  const blocked = (r) => r.kind === 'goto' && hold && !ending && r.priority < hold.priority;
  const order = { goto: 0, back: 1, home: 2 };
  return navQueue.filter((r) => !blocked(r)).sort((a, b) => order[a.kind] - order[b.kind] || b.priority - a.priority || a.at - b.at)[0] || null;
}

/** Why a request has to wait, or '' when it may go. */
function waitReason(req) {
  if (!$('approval').hidden) return 'after the permission prompt';
  if (req.kind === 'home') return '';
  if (pagePaused) return t('panel.pagePausedWait');
  const grace = (dsp().touchGraceSec ?? 20) * 1000;
  if (Date.now() - lastUserTouch < grace) return 'waits until you are done';
  if (sheet || !$('overview').hidden) return 'waits until you are done';
  const dwell = (dsp().minDwellSec ?? 15) * 1000 - (Date.now() - lastAutoSwitch);
  if (dwell > 0) return `in ${Math.ceil(dwell / 1000)} s`;
  return '';
}

export function pump() {
  if (idle()) return;
  const req = nextRequest();
  if (!req) { navCount = null; renderNav(); clearInterval(navTimer); navTimer = 0; return; }
  if (!navTimer) navTimer = setInterval(pump, 250);
  const why = waitReason(req);
  if (why) { navCount = null; renderNav(req, why); return; }
  const seconds = nightOn ? 0 : req.countdown ?? dsp().switchCountdownSec ?? 3;
  if (!navCount || navCount.req !== req) {
    if (seconds <= 0) return perform(req);
    navCount = { req, until: Date.now() + seconds * 1000, total: seconds };
    buzz('0,40');
  }
  if (Date.now() >= navCount.until) return perform(req);
  renderNav(req);
}

let navShown = null;
let navWoken = null; // the waiting request or the countdown that last brightened a dimmed panel
function renderNav(req = null, why = '') {
  const card = $('navCard'), chip = $('navChip');
  if (!req) { card.classList.remove('on'); chip.classList.remove('on'); navShown = null; navWoken = null; return; }
  // a new waiting request or countdown must not be hidden under the dark layer; this runs every 250 ms while one
  // waits, so only its first appearance counts, or the panel would never dim behind a request that keeps waiting
  const wakeKey = why ? req : navCount;
  if (wakeKey !== navWoken) { navWoken = wakeKey; undim(); }
  const name = req.name || (req.kind === 'home' ? t('panel.nobodyAround') : req.kind === 'back' ? t('panel.done') : t('panel.pageSwitch'));
  const target = req.kind === 'home' ? pageLabel(homeIndex()) : pageLabel(req.page);
  const more = navQueue.length > 1 ? ` +${navQueue.length - 1}` : '';
  if (why) {
    card.classList.remove('on');
    chip.classList.add('on');
    navShown = null;
    $('ncText').replaceChildren(rich(`${name} → ${target}${more}`));
    $('ncWhy').textContent = why;
    $('ncGo').onclick = () => { haptic(); perform(req); };
    $('ncX').onclick = () => dismiss(req);
    return;
  }
  chip.classList.remove('on');
  if (navShown !== navCount) {
    navShown = navCount;
    $('nvName').textContent = name;
    $('nvLine').replaceChildren(rich(req.kind === 'goto' ? t('panel.switchingTo', { target }) : t('panel.backTo', { target })));
    $('nvDetail').textContent = req.detail && req.detail !== 'test' ? req.detail : more ? t('panel.moreWaiting', { n: navQueue.length - 1 }) : '';
    const ring = $('nvRing');
    ring.style.animation = 'none';
    void ring.getBoundingClientRect();
    ring.style.animation = `nav-ring ${Math.max(0.1, (navCount.until - Date.now()) / 1000)}s linear forwards`;
    $('nvStay').onclick = () => dismiss(req);
    $('nvGo').onclick = () => { haptic(); perform(req); };
    card.classList.add('on');
  }
  $('nvNum').textContent = Math.max(1, Math.ceil((navCount.until - Date.now()) / 1000));
}

/** Overview: pause the agent's rules for an hour, or resume them. */
export async function toggleRulesPause() {
  haptic();
  const paused = rulesPaused && rulesPaused > Date.now();
  try {
    const r = await api(`/rules/pause?minutes=${paused ? 0 : 60}`, 'POST', 4000);
    rulesPaused = r.pausedUntil || null;
    if (rulesPaused) navQueue = navQueue.filter((x) => x.kind !== 'goto' || !x.rule);
    toast(rulesPaused ? t('panel.rulesPausedToast') : t('panel.rulesResumedToast'), 'ok');
  } catch (_) { toast(t('panel.pcNoAnswer'), 'warn'); }
  renderRulesBtn();
}
export function renderRulesBtn() {
  const b = $('ovRules');
  if (!b) return;
  const paused = rulesPaused && rulesPaused > Date.now();
  b.hidden = PREVIEW || !online;
  b.classList.toggle('on', !!paused);
  b.replaceChildren(icon(paused ? 'play' : 'pause', 'm'), paused ? t('panel.rulesPausedUntil', { time: fmtHM(new Date(rulesPaused)) }) : t('panel.pauseRules1h'));
}

function commitPage(p, { fromScroll = false } = {}) {
  if (p === curPage) return;
  const prev = curPage;
  curPage = p;
  for (let i = 0; i < pager.children.length; i++) {
    pager.children[i].classList.toggle('is-current', i === p);
  }
  const going = !!goingTo && Date.now() < goingTo.until;
  if (!going || goingTo.page === p) goingTo = null;
  if (!going && prev >= 0) lastTouch = Date.now();
  if (prev >= 0) openedOnHome = false;
  if (prev >= 0 && pagePaused) setPagePaused(false, { feedback: false, resume: false });
  updateRail();
  const pageEl = pager.children[p];
  if (pageEl && !fromScroll && prev < 0) {
    pageEl.classList.remove('is-entering');
    void pageEl.offsetWidth;
    pageEl.classList.add('is-entering');
    setTimeout(() => pageEl.classList.remove('is-entering'), 520);
  }
  setActive();
  kickFast();
  if (sheet) closeSheet();
  if (pageOf('procs')) loadProcs();
  watchMedia(true);
}

export function onScroll() {
  if (isPhonePortrait()) return;
  const p = Math.max(0, Math.min(pages.length - 1, Math.round(pager.scrollTop / pageHeight())));
  if (p === curPage) return;
  commitPage(p, { fromScroll: true });
}
pager.addEventListener('scroll', onScroll, { passive: true });

export function openOverview() {
  haptic();
  const ov = $('overview');
  const tile = (p, i) => {
    const g = designGrid(window.innerWidth, window.innerHeight, gridOptions());
    const map = h('div', 'ov-map', p.widgets.flatMap((w) => {
      const at = landscapePlace(w) && placeWidget(w, g.cols, g.rows);
      if (!at) return [];
      const b = h('span', null, emo(WIDGET_ICONS[w.type] || '◻'));
      b.style.gridArea = `${at.y + 1} / ${at.x + 1} / span ${at.h} / span ${at.w}`;
      return [b];
    }));
    // Tracks follow the same grid as the icons, even when the page layout was not rebuilt after a resize.
    map.style.gridTemplateColumns = `repeat(${g.cols}, 1fr)`;
    map.style.gridTemplateRows = `repeat(${g.rows}, 1fr)`;
    const t = h('button', 'ov-tile' + (i === curPage ? ' on' : ''), map, h('div', 'ov-name', h('b', null, `${i + 1}`), rich(` ${p.icon || ''} ${p.title}`)));
    t.addEventListener('click', (e) => { e.stopPropagation(); haptic(); closeOverview(); goPage(i, true); });
    return t;
  };
  $('ovGrid').replaceChildren(...pages.map(tile));
  renderThemeBtn();
  renderRulesBtn();
  renderAodBtn();
  // the phone's own Phone bridge screen (clipboard sharing with a Mac): only inside the Android app, and only when the agent
  // says it has a bridge (macOS). A Windows or Linux agent, or one from before the bridge, sends no such flag: no button.
  const ob = $('ovBridge');
  ob.hidden = PREVIEW || !bridge?.openBridge || cfg.bridge?.supported !== true;
  ob.replaceChildren(icon('smartphone', 'm'), t('s.bridge.title'));
  // the computer's address on this Wi-Fi: typed, or searched for (only inside the Android app)
  const oc = $('ovConn');
  oc.hidden = PREVIEW || !bridge?.connectionSettings;
  oc.replaceChildren(icon('wifi', 'm'), t('status.wiFi'));
  // several paired computers: switch between them here (a USB cable always wins)
  const pcs = pairedPcs();
  $('ovPcs').replaceChildren(...(pcs.length > 1 ? pcs.map((pc) => {
    const b = h('button', 'ov-pc' + (pc.active ? ' on' : ''), icon('monitor', 'm'), pc.name || t('panel.computer'));
    b.addEventListener('click', (e) => { e.stopPropagation(); switchPc(pc); });
    return b;
  }) : []));
  $('ovGrid').style.setProperty('--n', Math.min(4, Math.ceil(Math.sqrt(pages.length * 1.6))));
  ov.hidden = false;
}
window.openOverview = openOverview;

/** The computers this phone is paired with over Wi-Fi: [{ id, name, active }] (empty outside the app). */
export function pairedPcs() {
  try { return bridge?.pcs ? JSON.parse(bridge.pcs()) : []; } catch (_) { return []; }
}
/** Makes another paired computer the one used over Wi-Fi; the app then reloads the panel from it. */
export function switchPc(pc) {
  if (!pc || pc.active || !bridge?.selectPc) return;
  haptic(); toast(t('panel.switchingPc', { name: pc.name || t('panel.otherComputer') }));
  setTimeout(() => bridge.selectPc(pc.id), 300);
}
export function closeOverview() { $('overview').hidden = true; }
$('overview').addEventListener('click', closeOverview);
$('ovRules').addEventListener('click', (e) => { e.stopPropagation(); toggleRulesPause(); });
$('ovAod').addEventListener('click', (e) => { e.stopPropagation(); haptic(); setAod(!aodOn); });
$('nAodExit').addEventListener('click', (e) => { e.stopPropagation(); setAod(false); });
document.body.classList.toggle('aod', aodOn);
$('ovBridge').addEventListener('click', (e) => { e.stopPropagation(); haptic(); closeOverview(); bridge?.openBridge?.(); });
$('ovConn').addEventListener('click', (e) => { e.stopPropagation(); haptic(); closeOverview(); bridge?.connectionSettings?.(); });
$('ovTheme')?.addEventListener('click', (e) => { e.stopPropagation(); haptic(); closeOverview(); openThemeSheet(); });

// ---- Rail interaction: page buttons, scroll fades, pause, status & #brandMark long-press theme switcher
export const pageBarMode = () => 'rail';
export function applyPageBar() { updateRailScrollFades(); }
export function fitPageBar() { updateRailScrollFades(); }

$('railNav')?.addEventListener('scroll', updateRailScrollFades, { passive: true });
$('railNav')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.rail-btn');
  if (!btn) return;
  const i = Number(btn.dataset.i);
  if (Number.isInteger(i) && i >= 0 && i < pages.length) {
    haptic();
    lastTouch = Date.now();
    if (i !== curPage) goVertical(i);
  }
});
// ---- Rail interaction: page buttons, scroll fades & #brandMark long-press theme switcher
let brandHoldTimer = 0;
let brandHeld = false;
$('brandMark')?.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  brandHeld = false;
  clearTimeout(brandHoldTimer);
  brandHoldTimer = setTimeout(() => {
    brandHoldTimer = 0;
    brandHeld = true;
    haptic();
    openThemeSheet();
  }, 500);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
  $('brandMark')?.addEventListener(ev, () => { clearTimeout(brandHoldTimer); brandHoldTimer = 0; });
});
// Long-press theme switcher on brandMark is handled via pointerdown; tap no longer opens overview.

// ---- Theme switching: dark / light / auto via html[data-theme]
const THEME_KEY = 'pb-theme';
export function getThemePref() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'auto') return saved;
  } catch (_) {}
  const fromCfg = cfg.display?.theme;
  if (fromCfg === 'dark' || fromCfg === 'light' || fromCfg === 'auto') return fromCfg;
  return 'auto';
}
export function resolveTheme(pref = getThemePref()) {
  if (pref === 'light' || pref === 'dark') return pref;
  try { return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; }
  catch (_) { return 'dark'; }
}
export function renderThemeBtn() {
  const b = $('ovTheme');
  if (!b) return;
  const pref = getThemePref();
  const name = pref === 'light' ? t('theme.light') : pref === 'dark' ? t('theme.dark') : t('theme.auto');
  b.hidden = false;
  b.replaceChildren(icon(resolveTheme(pref) === 'light' ? 'sun' : 'moon', 'm'), `${t('theme.title')}: ${name}`);
}
export function applyTheme() {
  const pref = getThemePref();
  const active = resolveTheme(pref);
  document.documentElement.dataset.theme = active;
  document.documentElement.dataset.themePref = pref;
  try { applyAccent(); } catch (_) {}
  document.querySelectorAll('#themeSheet [data-theme-choice], #settingsSheet [data-theme-choice]').forEach((btn) => {
    const on = btn.dataset.themeChoice === pref;
    btn.classList.toggle('active', on);
    // the selected option says so in the markup too, so the fill is more than a colour (design system v2, B5.10)
    btn.setAttribute('aria-pressed', String(on));
  });
  renderThemeBtn();
}
export function setThemePref(pref) {
  const next = (pref === 'dark' || pref === 'light' || pref === 'auto') ? pref : 'auto';
  try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
  applyTheme();
}
export function openThemeSheet() {
  applyTheme();
  const s = $('themeSheet');
  if (s) s.hidden = false;
}
export function closeThemeSheet() {
  const s = $('themeSheet');
  if (s && !s.hidden) { s.hidden = true; return true; }
  return false;
}
$('themeSheet')?.addEventListener('click', (e) => {
  if (e.target === $('themeSheet') || e.target.closest('#themeSheetClose')) { closeThemeSheet(); return; }
  const opt = e.target.closest('[data-theme-choice]');
  if (opt) { haptic(); setThemePref(opt.dataset.themeChoice); closeThemeSheet(); }
});
try {
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (getThemePref() === 'auto') applyTheme();
  });
} catch (_) {}

// ---- Settings sheet: the theme (through the controller above) and the panel language
// A language picked here is saved on this tablet and wins over the one the computer sends
// (Settings › Display › Language); 'auto' follows the computer again.
const LANG_KEY = 'pb-lang-panel';
export function getLanguageChoice() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved) return saved;
  } catch (_) {}
  return 'auto';
}
/** The language to show: this tablet's own choice, else the one the computer sends. */
export function languagePref(fromAgent) {
  const local = getLanguageChoice();
  return local && local !== 'auto' ? local : (fromAgent || 'auto');
}
/** Applies a language at once, saves it, and rebuilds the panel so every widget speaks it. */
export async function setLanguageChoice(code) {
  const next = code || 'auto';
  try { localStorage.setItem(LANG_KEY, next); } catch (_) {}
  const pref = languagePref(cfg.display?.language);
  await I18n?.ensureLocale?.(pref);
  await I18n?.ensureFeatureLocales?.(cfg, I18n?.resolveLang(pref));
  // 'auto' follows the computer again: its language, or the phone's own when the computer says auto too
  if (I18n) I18n.setLang(pref);
  LOCALE = I18n ? I18n.getLocale() : LOCALE;
  I18n?.applyDom();
  buildLayout();
  renderApproval();
  renderSettingsSheet();
  if (PREVIEW || !bridge) return;
  try { bridge.setLanguage?.(I18n?.getPref() || 'auto'); } catch (_) {}
}
// The Settings card: four sections on the left, their content on the right.
let settingsTab = 'appearance';
let settingsLangOpen = false;
const SETTINGS_TABS = ['appearance', 'display', 'language', 'connection', 'pages', 'about'];
const ACCENTS = { molten: ['#FF5900', '#E04E00'], ember: ['#FFB347', '#FF7A1F'], lava: ['#FF3B2F', '#FF6A4D'], moss: ['#9CCB1F', '#739912'], ash: ['#C9C4BD', '#808080'], sky: ['#5CB0FF', '#1F7FE0'], iris: ['#A18BFF', '#6D4BE8'], rose: ['#FF6FA8', '#D62F78'], mint: ['#4FE3B8', '#0E9F78'], gold: ['#FFD43B', '#B88600'] };
const getCustomHex = () => { try { const v = localStorage.getItem('pb-accent-hex'); return /^#[0-9a-f]{6}$/i.test(v || '') ? v : '#6D4BE8'; } catch (_) { return '#6D4BE8'; } };
const getAccent = () => { try { return localStorage.getItem('pb-accent') || 'iris'; } catch (_) { return 'iris'; } };
// contrast helpers: a chosen colour is nudged until it reads on the surface it sits on, and the text on a filled accent
// switches between white and near-black
const lumOf = (hex) => { const n = parseInt(hex.slice(1), 16); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const contrastOf = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mixHex = (hex, to, t) => { const n = parseInt(hex.slice(1), 16), m = parseInt(to.slice(1), 16); const ch = (sh) => Math.round(((n >> sh) & 255) * (1 - t) + ((m >> sh) & 255) * t); return '#' + [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join(''); };
const fitContrast = (hex, bg, towards, min = 3) => { let c = hex; for (let i = 0; i < 14 && contrastOf(c, bg) < min; i++) c = mixHex(c, towards, 0.1); return c; };
export function applyAccent() {
  const custom = getAccent() === 'custom';
  const pair = custom ? [getCustomHex(), getCustomHex()] : ACCENTS[getAccent()];
  const light = document.documentElement.dataset.theme === 'light';
  for (const st of [document.documentElement.style, document.body?.style].filter(Boolean)) {
    for (const k of ['--accent-blue', '--accent-violet', '--rail-active-from', '--on-accent']) st.removeProperty(k);
    if (pair) {
      const c = light ? fitContrast(custom ? pair[0] : pair[1], '#FAF7F2', '#000000') : fitContrast(pair[0], '#161616', '#ffffff');
      st.setProperty('--accent-blue', c); st.setProperty('--accent-violet', c);
      st.setProperty('--on-accent', contrastOf(c, '#ffffff') >= contrastOf(c, '#0b0b0b') ? '#ffffff' : '#0b0b0b');
      st.setProperty('--rail-active-from', `color-mix(in srgb, ${c} ${light ? 16 : 28}%, transparent)`);
    }
  }
}
applyAccent();
const prefOn = (k) => k === 'showSeconds' ? cfg.display?.showSeconds !== false : k === 'hour24' ? !hour12() : k === 'idleReturn' ? (cfg.display?.idleReturnSec ?? 90) > 0 : cfg.display?.vibrate !== false;
function setPref(k, on) {
  let l = {};
  try { l = JSON.parse(localStorage.getItem('pb-disp') || '{}') || {}; } catch (_) {}
  if (k === 'showSeconds') l.showSeconds = on; else if (k === 'hour24') l.hour12 = !on; else if (k === 'idleReturn') l.idleReturnSec = on ? 90 : 0; else if (k === 'vibrate') l.vibrate = on;
  try { localStorage.setItem('pb-disp', JSON.stringify(l)); } catch (_) {}
  applyLocalDisp();
  buildLayout();
  renderSettingsSheet();
}

export function setSettingsTab(tab) {
  settingsTab = SETTINGS_TABS.includes(tab) ? tab : 'appearance';
  document.querySelectorAll('#settingsNav [data-settings-tab]').forEach((b) => {
    const on = b.dataset.settingsTab === settingsTab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  document.querySelectorAll('#settingsSheet .settings-panel').forEach((p) => {
    p.classList.toggle('active', p.dataset.settingsPanel === settingsTab);
  });
}

/** Connection facts: the computer, how the phone reaches it, and how fresh the last state is. */
export function renderSettingsConnection() {
  const box = $('settingsConn');
  if (!box) return;
  const host = D.state?.host || t('panel.computer');
  const via = transport();
  const link = via === 'wifi' ? t('status.wiFi') : via === 'usb' ? t('status.usb') : '';
  const stale = online === true && lastStateAt > 0 && Date.now() - lastStateAt > 15_000;
  const state = online === false ? 'is-offline' : stale ? 'is-stale' : online === true ? 'is-live' : 'is-stale';
  const status = online === false ? t('rail.offline') : stale ? t('rail.stale') : online === true ? t('rail.live') : t('panel.connecting');
  const updated = lastStateAt ? ago(lastStateAt) : '—';
  box.replaceChildren(
    h('div', 'settings-conn-row', h('span', 'settings-conn-label', t('panel.computer')), h('strong', null, host)),
    h('div', 'settings-conn-row', h('span', 'settings-conn-label', t('settings.link')), h('strong', null, link || '—')),
    h('div', 'settings-conn-row', h('span', 'settings-conn-label', t('settings.status')), h('strong', 'settings-conn-status', h('i', 'settings-conn-dot ' + state), status)),
    h('div', 'settings-conn-row', h('span', 'settings-conn-label', t('settings.lastUpdate')), h('strong', null, updated)),
  );
}

export function renderSettingsSheet() {
  applyTheme(); // the segmented control reads the same theme controller as the theme sheet
  setSettingsTab(settingsTab);
  const pref = getLanguageChoice();
  const current = $('settingsLangCurrent');
  if (current) {
    const lang = (I18n?.LANGUAGES || []).find((l) => l.code === pref);
    current.textContent = pref === 'auto' ? t('settings.followComputer') : (lang?.nativeName || pref);
    if (lang?.dir) current.dir = lang.dir; else current.removeAttribute('dir');
  }
  const list = $('settingsLangs');
  if (list) {
    list.hidden = !settingsLangOpen;
    const row = $('settingsLangRow');
    if (row) row.setAttribute('aria-expanded', String(settingsLangOpen));
    const option = (code, label, dir) => {
      const mark = code === pref ? h('span', 'settings-lang-check', icon('check')) : h('span', 'settings-lang-check');
      const b = h('button', 'settings-lang' + (code === pref ? ' active' : ''), h('span', 'settings-lang-name', label), mark);
      b.type = 'button';
      b.dataset.langChoice = code;
      if (dir) b.dir = dir;
      b.setAttribute('aria-pressed', code === pref ? 'true' : 'false');
      return b;
    };
    const items = [option('auto', t('settings.followComputer'))];
    for (const lang of I18n?.LANGUAGES || []) items.push(option(lang.code, lang.nativeName, lang.dir));
    list.replaceChildren(...items);
  }
  renderSettingsConnection();
  document.querySelectorAll('#settingsSheet [data-pref]').forEach((b) => {
    const on = prefOn(b.dataset.pref);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  document.querySelectorAll('#settingsAccents [data-accent]').forEach((b) => {
    const on = b.dataset.accent === getAccent();
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
    if (b.dataset.accent === 'custom') b.style.setProperty('--sw', getCustomHex());
  });
  const hexIn = $('accentHex'), picker = $('accentPicker');
  if (hexIn && document.activeElement !== hexIn) hexIn.value = getCustomHex().toUpperCase();
  if (picker) picker.value = getCustomHex().toLowerCase();
  const about = $('settingsAbout');
  if (about) about.replaceChildren(
    h('div', 'settings-conn-row', h('span', 'settings-conn-label', 'Pages'), h('strong', null, String(pages.length))),
    h('div', 'settings-conn-row', h('span', 'settings-conn-label', 'Computer'), h('strong', null, D.state?.host || '—')),
    h('div', 'settings-conn-row', h('span', 'settings-conn-label', 'Panel'), h('strong', null, 'perch')),
  );
  syncPagePauseUi();
}
export function openSettingsSheet() {
  renderSettingsSheet();
  const s = $('settingsSheet');
  if (s) s.hidden = false;
}
export function closeSettingsSheet() {
  const s = $('settingsSheet');
  if (s && !s.hidden) {
    settingsLangOpen = false;
    s.hidden = true;
    return true;
  }
  return false;
}
$('settingsSheet')?.addEventListener('click', (e) => {
  const pref = e.target.closest('[data-pref]');
  if (pref) { haptic(); setPref(pref.dataset.pref, !prefOn(pref.dataset.pref)); return; }
  const acc = e.target.closest('[data-accent]');
  if (acc) { haptic(); try { localStorage.setItem('pb-accent', acc.dataset.accent); } catch (_) {} applyAccent(); renderSettingsSheet(); }
});
const setCustomAccent = (hex) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  try { localStorage.setItem('pb-accent-hex', hex.toUpperCase()); localStorage.setItem('pb-accent', 'custom'); } catch (_) {}
  applyAccent(); renderSettingsSheet();
  return true;
};
$('accentPicker')?.addEventListener('input', (e) => setCustomAccent(e.target.value));
$('accentHex')?.addEventListener('input', (e) => {
  let v = e.target.value.trim();
  if (v && v[0] !== '#') v = '#' + v;
  if (/^#[0-9a-f]{6}$/i.test(v)) setCustomAccent(v);
});
$('settingsNav')?.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-settings-tab]');
  if (!tab) return;
  haptic();
  settingsLangOpen = false;
  setSettingsTab(tab.dataset.settingsTab);
  renderSettingsSheet();
});
$('settingsLangRow')?.addEventListener('click', (e) => {
  e.stopPropagation();
  haptic();
  settingsLangOpen = !settingsLangOpen;
  renderSettingsSheet();
});
$('settingsAllPages')?.addEventListener('click', (e) => {
  e.stopPropagation();
  haptic();
  closeSettingsSheet();
  openOverview();
});
$('settingsPauseSwitching')?.addEventListener('click', (e) => {
  e.stopPropagation();
  togglePagePaused();
  syncPagePauseUi();
});
$('settingsSheet')?.addEventListener('click', (e) => {
  if (e.target === $('settingsSheet') || e.target.closest('#settingsSheetClose')) { closeSettingsSheet(); return; }
  const themeOpt = e.target.closest('[data-theme-choice]');
  if (themeOpt) { haptic(); setThemePref(themeOpt.dataset.themeChoice); return; }
  const langOpt = e.target.closest('[data-lang-choice]');
  if (langOpt) { haptic(); settingsLangOpen = false; setLanguageChoice(langOpt.dataset.langChoice); }
});
$('railSettings')?.addEventListener('click', (e) => { e.stopPropagation(); haptic(); openSettingsSheet(); });
// the rail button keeps the gear icon out of the markup: icons come from ICONS like every other rail icon
if ($('railSettings') && !$('railSettings').querySelector('.rail-ico')) {
  $('railSettings').insertBefore(icon('settings', 'rail-ico'), $('railSettings').querySelector('.rail-label'));
}

// Long press on an empty part of a page opens the overview too.
export let pressTimer = 0;
export let pressAt = null;
pager.addEventListener('pointerdown', (e) => {
  if (!e.target.classList.contains('grid') && !e.target.classList.contains('page')) return;
  pressAt = [e.clientX, e.clientY];
  pressTimer = setTimeout(() => { pressAt = null; openOverview(); }, 550);
});
pager.addEventListener('pointermove', (e) => { if (pressAt && Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) > 12) { clearTimeout(pressTimer); pressAt = null; } });
['pointerup', 'pointercancel'].forEach((ev) => pager.addEventListener(ev, () => { clearTimeout(pressTimer); pressAt = null; }));

// Vertical paging only (matching the vertical rail order); horizontal swipes never change pages.
const SWIPE_BLOCKED = 'input, textarea, select, [contenteditable], [role="slider"], .bar, .vol-slider, .volume-slider, .vb, .deck-slider, .mq-slider, .mq-range, .ac-dial, .deck-trackpad, .deck-trackpad-bar, .radio-carousel-track, .fh-line';
let swipeStartX = 0;
let swipeStartY = 0;
let swipeStartPage = 0;
let swipeStartTime = 0;
let swipeTracking = false;
let swipeLastX = 0, swipeLastY = 0;
let swipeScrollables = [];

function restoreSwipeScrollables() {
  for (const s of swipeScrollables) {
    if (s.lockedOverscroll) s.el.style.overscrollBehaviorY = s.prevOverscroll;
  }
  swipeScrollables = [];
}

function scrollableAncestors(el) {
  const out = [];
  for (let n = el; n && n !== pager; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && n.scrollHeight > n.clientHeight + 2) {
      const top = n.scrollTop;
      const max = n.scrollHeight - n.clientHeight;
      const prevOverscroll = n.style.overscrollBehaviorY;
      // Only hand over to page change when a gesture starts at an edge and cannot scroll further.
      const lockedOverscroll = top > 2 && top < max - 2;
      if (lockedOverscroll) n.style.overscrollBehaviorY = 'contain';
      out.push({ el: n, top, max, scrolled: false, lockedOverscroll, prevOverscroll });
    }
  }
  return out;
}

function canScrollInDir(el, dir) {
  for (let n = el; n && n !== pager; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && n.scrollHeight > n.clientHeight + 2) {
      if (dir > 0 && n.scrollTop + n.clientHeight < n.scrollHeight - 2) return true;
      if (dir < 0 && n.scrollTop > 2) return true;
    }
  }
  return false;
}

function allowsVerticalSwipe(el) {
  for (let n = el; n && n !== pager; n = n.parentElement) {
    const ta = getComputedStyle(n).touchAction;
    if (ta === 'none') return false;
    if (ta !== 'auto' && ta !== 'manipulation' && !/pan-(y|up|down)/.test(ta)) return false;
  }
  return true;
}

const TOP_NAV_MQ = matchMedia('(max-height: 440px) and (min-aspect-ratio: 1/1)');
pager.addEventListener('touchstart', (e) => {
  swipeTracking = false;
  restoreSwipeScrollables();
  if (e.touches.length !== 1 || pages.length < 2) return;
  // Dragging a slider, the volume bar, a scrub bar or the station carousel must never flip the page.
  if (volDragging || e.target.closest?.(SWIPE_BLOCKED)) return;
  const x = e.touches[0].clientX;
  if (isPhonePortrait()) {
    // Portrait pages scroll vertically; only horizontal edge swipes (or bottom rail swipes) change pages.
    if (x >= 28 && x <= window.innerWidth - 28) return;
  } else if (TOP_NAV_MQ.matches) {
    // sideways paging on a 16:9 phone: only controls that use touch themselves (touch-action none) keep the gesture
    for (let n = e.target; n && n !== pager; n = n.parentElement) if (getComputedStyle(n).touchAction === 'none') return;
  } else if (!allowsVerticalSwipe(e.target)) {
    return;
  }
  swipeScrollables = isPhonePortrait() || TOP_NAV_MQ.matches ? [] : scrollableAncestors(e.target);
  swipeStartX = x;
  swipeStartY = e.touches[0].clientY;
  swipeStartPage = curPage;
  swipeStartTime = Date.now();
  swipeLastX = swipeStartX; swipeLastY = swipeStartY;
  swipeTracking = true;
}, { passive: true });

// the last place the finger was seen, for a swipe whose end comes as a touchcancel (#651)
pager.addEventListener('touchmove', (e) => {
  if (!swipeTracking || e.touches.length !== 1) return;
  swipeLastX = e.touches[0].clientX; swipeLastY = e.touches[0].clientY;
  for (const s of swipeScrollables) {
    if (!s.scrolled && Math.abs(s.el.scrollTop - s.top) > 1) {
      s.scrolled = true;
      if (!s.lockedOverscroll) {
        s.el.style.overscrollBehaviorY = 'contain';
        s.lockedOverscroll = true;
      }
    }
  }
}, { passive: true });

/** Finishes a touch gesture on #pager: vertical paging in rail order (swipe up = next, swipe down = prev). */
function finishSwipe(x, y) {
  const scrollables = swipeScrollables;
  restoreSwipeScrollables();
  swipeTracking = false;
  if (pages.length < 2) return;
  const dx = x - swipeStartX;
  const dy = y - swipeStartY;
  const dt = Date.now() - swipeStartTime;

  // Portrait: horizontal swipe from bottom bar / screen edges; tablet/landscape: vertical paging.
  if (curPage !== swipeStartPage) return;
  // a 16:9 phone has its navigation across the top, so pages flip sideways like on a portrait phone
  if (isPhonePortrait() || TOP_NAV_MQ.matches) {
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      const next = curPage + (dx < 0 ? 1 : -1);
      if (next >= 0 && next < pages.length) {
        haptic();
        lastTouch = Date.now();
        requestAnimationFrame(() => { if (!swipeTracking) goPage(next, true); });
      }
    }
    return;
  }
  const fastFlick = dt < 300 && Math.abs(dy) >= 28;
  if ((Math.abs(dy) >= 60 || fastFlick) && Math.abs(dy) > Math.abs(dx) * 1.2) {
    const dir = dy < 0 ? 1 : -1;
    const scrolledInner = scrollables.some((s) =>
      s.scrolled || (dir > 0 ? s.top < s.max - 2 : s.top > 2) || Math.abs(s.el.scrollTop - s.top) > 1
    );
    if (scrolledInner) return;
    const next = curPage + dir;
    if (next >= 0 && next < pages.length) {
      const startPage = swipeStartPage;
      haptic();
      lastTouch = Date.now();
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      requestAnimationFrame(() => {
        if (!swipeTracking && curPage === startPage) goPage(next, reduced);
      });
    }
  }
}

let lastWheelPageAt = 0;
let lastWheelInnerScrollAt = 0;
let wheelAccum = 0;
let wheelAccumAt = 0;
let wheelLastDir = 0;

pager.addEventListener('wheel', (e) => {
  if (isPhonePortrait() || pages.length < 2 || e.ctrlKey || nightOn || dimmed) return;
  if (volDragging || e.target.closest?.(SWIPE_BLOCKED)) return;
  const mult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? (pager.clientHeight || window.innerHeight) : 1;
  const dx = e.deltaX * mult;
  const dy = e.deltaY * mult;
  if (Math.abs(dy) <= Math.abs(dx) || Math.abs(dy) < 2) return;
  const dir = dy > 0 ? 1 : -1;
  const now = Date.now();
  if (canScrollInDir(e.target, dir)) {
    lastWheelInnerScrollAt = now;
    wheelAccum = 0;
    return;
  }
  e.preventDefault();
  if (now - lastWheelPageAt < 500 || now - lastWheelInnerScrollAt < 500) {
    wheelAccum = 0;
    return;
  }
  if (now - wheelAccumAt > 180 || wheelLastDir !== dir) wheelAccum = 0;
  wheelAccum += dy;
  wheelAccumAt = now;
  wheelLastDir = dir;
  if (Math.abs(wheelAccum) < 32) return;
  wheelAccum = 0;
  const next = curPage + dir;
  if (next >= 0 && next < pages.length) {
    lastWheelPageAt = now;
    lastTouch = now;
    goVertical(next, dir);
  }
}, { passive: false });

pager.addEventListener('touchend', (e) => {
  if (!swipeTracking || !e.changedTouches || e.changedTouches.length !== 1) {
    swipeTracking = false;
    restoreSwipeScrollables();
    return;
  }
  finishSwipe(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
}, { passive: true });

// Some WebViews (a Galaxy M52 on Android 13, #651) hand a swipe at the first or last page to their own overscroll and
// end it with a touchcancel instead of a touchend: the swipe is judged by where the finger was last seen.
// A touch that began at the screen's very edge is left alone: Android's back/system gesture ends with a touchcancel too.
pager.addEventListener('touchcancel', (e) => {
  if (!swipeTracking) { restoreSwipeScrollables(); return; }
  if (!isPhonePortrait() && (swipeStartX < 24 || swipeStartX > window.innerWidth - 24 || swipeStartY < 24 || swipeStartY > window.innerHeight - 24)) {
    swipeTracking = false;
    restoreSwipeScrollables();
    return;
  }
  // the cancelled touch's own last position when the event has it, else the last move seen
  const t = e.changedTouches?.length === 1 ? e.changedTouches[0] : null;
  if (t && Number.isFinite(t.clientX) && Number.isFinite(t.clientY)) finishSwipe(t.clientX, t.clientY);
  else finishSwipe(swipeLastX, swipeLastY);
}, { passive: true });

// Bottom-bar horizontal swipe in phone portrait flips pages without interfering with page vertical scroll.
if ($('rail')) {
  let rStartX = 0, rStartY = 0, rTime = 0, rTrack = false;
  $('rail').addEventListener('touchstart', (e) => {
    if (!isPhonePortrait() || e.touches.length !== 1 || pages.length < 2) { rTrack = false; return; }
    rStartX = e.touches[0].clientX; rStartY = e.touches[0].clientY; rTime = Date.now(); rTrack = true;
  }, { passive: true });
  $('rail').addEventListener('touchend', (e) => {
    if (!rTrack || !isPhonePortrait() || !e.changedTouches || e.changedTouches.length !== 1) { rTrack = false; return; }
    rTrack = false;
    const dx = e.changedTouches[0].clientX - rStartX;
    const dy = e.changedTouches[0].clientY - rStartY;
    if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.2 && Date.now() - rTime < 800) {
      const next = curPage + (dx < 0 ? 1 : -1);
      if (next >= 0 && next < pages.length) { haptic(); lastTouch = Date.now(); goPage(next, true); }
    }
  }, { passive: true });
}

const WAKE_MS = 30_000;
// Cap a contact without any move or release so a missed WebView up/cancel cannot hold the screen awake indefinitely.
const TOUCH_STALE_MS = 120_000;
const activePointers = new Map();
const ignoredPointers = new Set();
const activeTouchMap = new Map();
const ignoredTouches = new Set();
// The night flashlight's icon and layer count here too: their taps must not wake the night screen or count as use.
const UNTRACKED = '#navCard, #navChip, #nTorch, #torch';
const isNavControl = (e) => !!e.target?.closest?.(UNTRACKED);
function clearActiveInput() {
  activePointers.clear();
  ignoredPointers.clear();
  activeTouchMap.clear();
  ignoredTouches.clear();
}
function clearMousePointers() {
  for (const [id, p] of activePointers) if (p.mouse) activePointers.delete(id);
}
function isTouching(now = Date.now()) {
  for (const [id, p] of activePointers) if (now - p.at >= TOUCH_STALE_MS) activePointers.delete(id);
  for (const [id, at] of activeTouchMap) if (now - at >= TOUCH_STALE_MS) activeTouchMap.delete(id);
  return activePointers.size > 0 || activeTouchMap.size > 0;
}
// In AOD a touch must not lift the night screen: only an alert's wake does (it sets wakeUntil itself).
const extendWake = (now = Date.now()) => { if (aodOn && nightOn) return; wakeUntil = Math.max(wakeUntil, now + WAKE_MS); };

function wakeFromNight(now = Date.now()) {
  if (aodOn && nightOn) { showAodExit(); return; }
  extendWake(now);
  if (darkRoom) {
    darkRoom = false;
    darkSince = lux !== null && lux < 3 ? now : 0;
  }
  setNight(false);
}

function recordInteraction(now = Date.now()) {
  lastTouch = lastUserTouch = now;
  if (nightOn) wakeFromNight(now);
  else extendWake(now);
}

/** Called by the Android shell (volume keys) and by arrow keys in a desktop browser. */
window.onAndroidKey = (k) => {
  const wasNight = nightOn;
  recordInteraction();
  if (wasNight) return;
  if (!$('overview').hidden) closeOverview();
  if (k === 'next') goVertical(curPage + 1 >= pages.length ? 0 : curPage + 1, 1);
  else if (k === 'prev') goVertical(curPage - 1 < 0 ? pages.length - 1 : curPage - 1, -1);
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const noteEdit = document.querySelector('.note-edit');
    if (noteEdit) { e.preventDefault(); noteEdit.remove(); return; }
    if (closeSettingsSheet()) { e.preventDefault(); return; }
    if (closeThemeSheet()) { e.preventDefault(); return; }
    if (closeSessionDetails()) { e.preventDefault(); return; }
    if (sheet) { e.preventDefault(); closeSheet(); return; }
    $('overview').hidden ? openOverview() : closeOverview();
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"]') || document.querySelector('.note-edit')) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') window.onAndroidKey('next');
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') window.onAndroidKey('prev');
  else if (e.key === 'o') ($('overview').hidden ? openOverview() : closeOverview());
});
window.onAndroidBack = () => {
  if (!$('approval').hidden) return; // answer it (or let it time out); Back must not dismiss a permission prompt
  const noteEdit = document.querySelector('.note-edit');
  if (noteEdit) { noteEdit.remove(); return; }
  if (closeSettingsSheet()) return;
  if (closeThemeSheet()) return;
  if (closeSessionDetails()) return;
  if (!$('overview').hidden) closeOverview();
  else if (sheet) closeSheet();
  else if (curPage !== homeIndex()) goPage(homeIndex(), true);
  else openOverview();
};
window.addEventListener('resize', () => { buildLayout(); goPage(curPage, true); fitRailGap(); updateRail(); updateRailScrollFades(); });

let lastMoveTouch = 0;
function noteMove() {
  if (nightOn || dimmed) return;
  const now = Date.now();
  if (Math.abs(now - lastMoveTouch) < 1000) return;
  lastMoveTouch = now;
  recordInteraction(now);
}
function onTouchBegin(e) {
  if (navQueue.length) { navQueue = navQueue.filter((r) => r.kind !== 'home'); pump(); }
  recordInteraction();
}
window.addEventListener('pointerdown', (e) => {
  if (dimmed) wakeFromDim();
  const id = e.pointerId ?? 0;
  if (isNavControl(e)) { ignoredPointers.add(id); return; }
  ignoredPointers.delete(id);
  activePointers.set(id, { at: Date.now(), mouse: e.pointerType === 'mouse' });
  onTouchBegin(e);
}, { passive: true, capture: true });
window.addEventListener('touchstart', (e) => {
  if (dimmed) wakeFromDim();
  const list = e.changedTouches?.length ? e.changedTouches : e.touches;
  const nav = isNavControl(e);
  const now = Date.now();
  let nonNav = false;
  for (let i = 0; list && i < list.length; i++) {
    const t = list[i];
    const id = t.identifier ?? i;
    if (nav || t.target?.closest?.(UNTRACKED)) {
      ignoredTouches.add(id);
      activeTouchMap.delete(id);
    } else {
      ignoredTouches.delete(id);
      activeTouchMap.set(id, now);
      nonNav = true;
    }
  }
  if (!nonNav) return;
  onTouchBegin(e);
}, { passive: true, capture: true });
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && e.buttons === 0) { clearMousePointers(); return; }
  if (e.buttons === 0 && e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
  const id = e.pointerId ?? 0;
  if (ignoredPointers.has(id) || isNavControl(e)) return;
  if (activePointers.has(id)) activePointers.set(id, { at: Date.now(), mouse: e.pointerType === 'mouse' });
  noteMove();
}, { passive: true, capture: true });
document.documentElement.addEventListener('pointerleave', clearMousePointers, { passive: true });
window.addEventListener('touchmove', (e) => {
  const list = e.changedTouches?.length ? e.changedTouches : e.touches;
  const nav = isNavControl(e);
  const now = Date.now();
  let movedNonNav = false;
  for (let i = 0; list && i < list.length; i++) {
    const id = list[i].identifier ?? i;
    if (ignoredTouches.has(id)) continue;
    if (activeTouchMap.has(id) || !nav) {
      activeTouchMap.set(id, now);
      movedNonNav = true;
    }
  }
  if (movedNonNav) noteMove();
}, { passive: true, capture: true });
['pointerup', 'pointercancel'].forEach((ev) => window.addEventListener(ev, (e) => {
  const id = e.pointerId ?? 0;
  const ignored = ignoredPointers.delete(id);
  const tracked = activePointers.delete(id);
  if (ignored || isNavControl(e) || !tracked) return;
  if (!nightOn) recordInteraction();
}, { passive: true, capture: true }));
['touchend', 'touchcancel'].forEach((ev) => window.addEventListener(ev, (e) => {
  const ended = e.changedTouches?.length ? e.changedTouches : null;
  let releasedNonNav = false;
  if (ended) {
    for (let i = 0; i < ended.length; i++) {
      const id = ended[i].identifier ?? i;
      const ignored = ignoredTouches.delete(id);
      const tracked = activeTouchMap.delete(id);
      if (!ignored && tracked && !isNavControl(e)) releasedNonNav = true;
    }
  } else if ((e.touches?.length ?? 0) === 0) {
    releasedNonNav = activeTouchMap.size > 0 && !isNavControl(e);
    activeTouchMap.clear();
    ignoredTouches.clear();
  }
  if (e.touches && e.touches.length === 0) { activeTouchMap.clear(); ignoredTouches.clear(); }
  if (releasedNonNav && !nightOn) recordInteraction();
}, { passive: true, capture: true }));
window.addEventListener('blur', clearActiveInput);

// ---------------------------------------------------------------- clock tick & night mode
export function parseHM(s) { const [hh, mm] = (s || '0:0').split(':').map(Number); return hh * 60 + (mm || 0); }
export function isNight(now) {
  const n = cfg.night || {};
  if (!n.enabled) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  const a = parseHM(n.start), b = parseHM(n.end);
  return a <= b ? t >= a && t < b : t >= a || t < b;
}

export function setNight(on) {
  if (on === nightOn) return;
  nightOn = on;
  document.body.classList.toggle('night', on);
  refreshBatteryReminder?.();
  if (!on) setTorch(false); // the flashlight belongs to the night screen and never outlasts it
  applyBrightness(true);
}

/** Turns AOD on (the night screen now, until turned off) or off (back to the page, like a tap on the night screen). */
export function setAod(on) {
  aodOn = !PREVIEW && on;
  store.set('aod', aodOn);
  document.body.classList.toggle('aod', aodOn);
  clearTimeout(aodExitTimer);
  $('nAodExit').hidden = true;
  if (aodOn) {
    closeOverview();
    wakeUntil = 0;
    setNight(true);
    renderAodWeather();
    loadWeather();
  } else if (nightOn) wakeFromNight();
  renderAodBtn();
}

/** A timer or Pomodoro going off under AOD lights the screen for a minute, like a permission prompt; then AOD comes back.
 *  One that goes off while the screen is already lit gets its full minute too, and a longer wake is never cut short. */
export function alarmWake() {
  if (!aodOn) return;
  wakeUntil = Math.max(wakeUntil, Date.now() + 60_000);
  setNight(false);
}

// A tap in AOD shows the way out for a few seconds instead of waking the page, so a hand on the desk can't end it.
function showAodExit() {
  const b = $('nAodExit');
  b.hidden = false;
  clearTimeout(aodExitTimer);
  aodExitTimer = setTimeout(() => { b.hidden = true; }, 5000);
}

// AOD's weather line needs a place: without one it is neither shown nor asked for (PRIVACY.md).
function aodWeatherWanted() {
  const w = cfg.weather;
  return aodOn && !!w?.city && Number.isFinite(w.lat) && Number.isFinite(w.lon);
}

// The weather line under the night clock, only in AOD and only with a place set; no forecast, no line (never an error).
function renderAodWeather() {
  const l = aodWeatherWanted() ? wxLines() : null;
  const el = $('nWx');
  el.hidden = !l;
  if (l) el.replaceChildren(h('span', 'nwx-icon', emo(l.icon)), h('span', 'nwx-temp', l.temp), h('span', 'nwx-desc', l.desc));
}

function renderAodBtn() {
  const b = $('ovAod');
  if (!b) return;
  b.hidden = PREVIEW;
  b.classList.toggle('on', aodOn);
  b.title = t('panel.aodHint');
  b.replaceChildren(icon('moon', 'm'), t('panel.aod'));
}

// ---------------------------------------------------------------- night flashlight (#369)
// Settings › Night mode › Flashlight puts an icon under the night clock. "flash" lights the camera flash through the
// shell (no camera permission), or the white screen when the phone has none; "screen" is white at full brightness.
// It always turns itself off: after the chosen minutes, on any tap, when the night screen ends and when the panel
// leaves the screen.
export let torchOn = null; // null, 'flash' or 'screen'
let torchTimer = 0;
const torchMode = () => (['flash', 'screen'].includes(cfg.night?.torch) ? cfg.night.torch : 'off');

export function setTorch(on) {
  if (!!on === !!torchOn) return;
  clearTimeout(torchTimer);
  if (on) {
    let mode = torchMode();
    if (mode === 'off' || !nightOn) return;
    if (mode === 'flash') {
      let lit = false;
      try { lit = !!bridge?.setTorch?.(true); } catch (_) {}
      if (!lit) mode = 'screen';
    }
    torchOn = mode;
    const min = [1, 5, 15].includes(+cfg.night?.torchMin) ? +cfg.night.torchMin : 5;
    torchTimer = setTimeout(() => setTorch(false), min * 60_000);
  } else {
    if (torchOn === 'flash') try { bridge?.setTorch?.(false); } catch (_) {}
    torchOn = null;
  }
  const layer = $('torch');
  if (layer) {
    // keyboard users land on the way out while it is on, and back on the icon afterwards
    const hadFocus = document.activeElement === layer;
    layer.hidden = !torchOn;
    if (torchOn) layer.focus();
    else if (hadFocus && nightOn) $('nTorch')?.focus();
  }
  document.body.classList.toggle('torch-screen', torchOn === 'screen');
  applyBrightness(true);
}
function renderTorch() {
  const off = PREVIEW || torchMode() === 'off';
  if ($('nTorch')) $('nTorch').hidden = off;
  if (off) setTorch(false);
}
$('nTorch')?.addEventListener('click', () => setTorch(true));
$('torch')?.addEventListener('click', () => setTorch(false));
document.addEventListener('visibilitychange', () => { if (document.hidden) setTorch(false); });
let unreachableSince = 0;

function reconcileUnreachableNight(now = new Date()) {
  const enabled = !PREVIEW && cfg.display?.nightWhenUnreachable === true;
  if (!enabled) unreachableSince = 0;
  else if (online === false && unreachableSince === 0) unreachableSince = Date.now();
  const delayMin = Math.max(1, Math.min(30, +cfg.display?.unreachableNightDelayMin || 5));
  const unreachable = enabled && unreachableSince > 0
    && Date.now() - unreachableSince >= delayMin * 60_000;
  const dark = darkRoom && cfg.display?.nightWhenDark === true;
  // a running rule can hold the night screen up (its "night" action): the agent's active list carries ids only, so match them against cfg.rules
  const ruleNight = (D.state?.rules || []).some((id) => (cfg.rules || []).some((r) => r.id === id && r.then === 'night'));
  setNight(aodOn ? Date.now() > wakeUntil
    : (isNight(now) || dark || unreachable || ruleNight) && Date.now() > wakeUntil && !isTouching());
}
/**
 * Before widgets are built: a timer that ran out while the panel was closed rings during the build, so the night
 * screen must already be on if the schedule says so (nightOn is null at start, and new settings may move the night).
 * Only ever turns night on; tick() keeps the state up to date as before, so the day is unchanged.
 */
function nightBeforeBuild() { if ((aodOn || isNight(new Date())) && Date.now() > wakeUntil) setNight(true); }

// ---------------------------------------------------------------- phone sensors
// Room light (lux) and proximity come from the Android shell. Brightness can follow the room, the night screen can
// come on when the room goes dark, and a hand near the phone wakes the night screen.
export let lux = null;
export let darkSince = 0;
export let darkRoom = false;
export let lastBrightness = null;

/** 1 lux → 5 %, 10 → 37 %, 100 → 68 %, 1000+ lux → 100 % (perceived brightness is roughly logarithmic). */
export const luxToBrightness = (l) => Math.max(0.05, Math.min(1, 0.05 + (0.95 * Math.log10(l + 1)) / 3));

export function applyBrightness(force = false) {
  if (!bridge) return;
  let v = -1; // the phone's own setting
  if (torchOn === 'screen') v = 1;
  else if (nightOn) v = cfg.night?.brightness ?? 0.02;
  else if (cfg.display?.autoBrightness && lux != null) v = luxToBrightness(lux);
  if (!force && lastBrightness != null && v >= 0 && lastBrightness >= 0 && Math.abs(v - lastBrightness) < 0.04) return;
  lastBrightness = v;
  try { bridge.setBrightness(v); } catch (_) {}
}

window.onAndroidSensor = (kind, value) => {
  if (kind === 'light') {
    lux = +value;
    // dark room: below 3 lux for 30 s; light again above 15 lux
    if (lux < 3) { darkSince = darkSince || Date.now(); } else darkSince = 0;
    // the flashlight's own light is not the room's: it must not end the dark room's night screen it lights
    if (darkRoom && lux > 15 && !torchOn) darkRoom = false;
    applyBrightness();
  } else if (kind === 'proximity' && value === true && cfg.display?.proximityWake !== false && (nightOn || dimmed)) {
    undim();
    if (!nightOn) return;
    wakeFromNight();
  }
};

// ---------------------------------------------------------------- OLED burn-in protection
// Pixel shift (display.pixelShift): every 2 minutes the panel steps along a small loop, at most 2 px from its place, so
// edges and text don't sit on the same pixels all day; the night clock, the most static thing on screen, drifts further.
// Idle dim (display.idleDimMin): after that many minutes without a touch, page switch, notification or prompt, a dark
// layer covers the panel. Like waking the night screen, the touch that brightens it does nothing else.
const SHIFT = [[0, 0], [1, 0], [2, 1], [1, 2], [0, 2], [-1, 1], [-2, 0], [-1, -1], [0, -2], [1, -1]];
const NIGHT_SHIFT = [[0, 0], [4, -3], [-4, 3], [3, 4], [-4, -2], [2, -4], [-2, 2], [4, 1], [-3, -4], [1, 3]]; // vmin
const SHIFT_MS = 120_000;
let shiftStep = -1;
let lastWake = Date.now();
export let dimmed = false;

/** Something happened that the user should see: brighten a dimmed panel and restart its idle time. */
export function undim() {
  lastWake = Date.now();
  if (!dimmed) return;
  dimmed = false;
  document.body.classList.remove('dimmed');
  refreshBatteryReminder?.();
}

// The dark layer keeps catching this touch until the finger lifts, so the widget under it is not pressed.
function wakeFromDim() {
  const body = document.body.classList;
  body.add('waking');
  undim();
  const done = () => {
    clearTimeout(fallback);
    ['pointerup', 'pointercancel'].forEach((t) => document.removeEventListener(t, done, true));
    setTimeout(() => body.remove('waking'), 300);
  };
  const fallback = setTimeout(done, 3000);
  ['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, done, true));
}

export function applyBurnIn() {
  const d = cfg.display || {};
  const shift = d.pixelShift === true && !PREVIEW;
  document.body.classList.toggle('shifted', shift);
  const step = shift ? Math.floor(Date.now() / SHIFT_MS) % SHIFT.length : -1;
  if (step !== shiftStep) {
    shiftStep = step;
    const [x, y] = step < 0 ? [0, 0] : SHIFT[step];
    const [nx, ny] = step < 0 ? [0, 0] : NIGHT_SHIFT[step];
    const root = document.documentElement.style;
    root.setProperty('--shift-x', `${x}px`);
    root.setProperty('--shift-y', `${y}px`);
    root.setProperty('--night-x', `${nx}vmin`);
    root.setProperty('--night-y', `${ny}vmin`);
  }
  const after = Math.max(0, Math.floor(+d.idleDimMin || 0)) * 60_000;
  const dim = after > 0 && !PREVIEW && !nightOn && $('approval').hidden
    && Date.now() - Math.max(lastTouch, lastNav, lastWake) > after;
  if (dim !== dimmed) {
    dimmed = dim;
    document.body.classList.toggle('dimmed', dim);
    refreshBatteryReminder?.();
  }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) undim(); }); // woken on plug-in, back from another app

let tickTimer = 0;
function scheduleTick(ms) {
  clearTimeout(tickTimer);
  tickTimer = setTimeout(tick, ms);
}

const dueAt = { weather: 0, quotas: 0, llama: 0, cal: 0, work: 0, procs: 0, cfg: 0, media: 0, rail: 0, approvals: 0, bat: 0, rem: 0 };
function runScheduledTasks(nowMs) {
  if (idle()) return;
  if (!$('approval').hidden) tickApproval();
  if (nowMs - dueAt.weather >= 15 * 60_000) { dueAt.weather = nowMs; loadWeather(); }
  if (online && nowMs - dueAt.quotas >= 30_000 && anyNeeds('quotas')) { dueAt.quotas = nowMs; loadQuotas(); }
  const llamaGap = (D.llamaswap?.inflight || 0) > 0 ? 5_000 : 30_000;
  if (online && nowMs - dueAt.llama >= llamaGap && anyNeeds('llamaswap')) { dueAt.llama = nowMs; loadLlamaSwap(); }
  if (online && nowMs - dueAt.cal >= 120_000 && anyNeeds('calendar')) { dueAt.cal = nowMs; loadCalendar(); }
  if (online && nowMs - dueAt.work >= 3_000 && anyNeeds('work') && !streaming()) { dueAt.work = nowMs; loadWork(); }
  if (online && nowMs - dueAt.procs >= 2_000) {
    dueAt.procs = nowMs;
    if (pageOf('procs')) loadProcs();
    if (sheet) loadSheet();
  }
  if (online && nowMs - dueAt.cfg >= 60_000) { dueAt.cfg = nowMs; loadConfig(); }
  if (nowMs - dueAt.media >= 5_000) { dueAt.media = nowMs; watchMedia(); }
  if (nowMs - dueAt.rail >= 5_000) { dueAt.rail = nowMs; updateRailStatus(); }
  if (!PREVIEW && nowMs - dueAt.approvals >= 5_000) { dueAt.approvals = nowMs; loadApprovals(); }
  if (!PREVIEW && bridge?.battery && nowMs - dueAt.bat >= 30_000) { dueAt.bat = nowMs; reportBattery(); }
  if (refreshBatteryReminder && nowMs - dueAt.rem >= 10_000) { dueAt.rem = nowMs; refreshBatteryReminder(); }
}

export function tick() {
  tickTimer = 0;
  if (idle()) {
    // Pause DOM/polling while hidden or screen off; only keep a coarse 5s alarm check while a timer/pomodoro/water reminder runs.
    const hasActiveAlarm = aodOn
      || !!document.querySelector('.w-timer.run, .w-pomodoro.run')
      || mounted.some((m) => m.ctx.w.type === 'water-intake' && Number(m.ctx.o?.reminderMinutes) > 0);
    if (hasActiveAlarm) {
      emit('tick', true);
      scheduleTick(5000);
    }
    return;
  }
  if (lastHour12 !== null && hour12() !== lastHour12) { buildLayout(); renderRulesBtn(); }
  const now = new Date();
  const nowMs = now.getTime();
  if (nightOn) {
    $('nClock').textContent = fmtNightClock(now);
    $('nDate').textContent = now.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
    if (aodOn) renderAodWeather();
  }
  const touching = isTouching(nowMs);
  if (touching) { lastTouch = lastUserTouch = nowMs; extendWake(nowMs); }
  if (darkSince && !touching && nowMs - Math.max(darkSince, lastUserTouch) > 30_000) darkRoom = true;
  reconcileUnreachableNight(now);
  renderTorch();
  if (!PREVIEW && idleDue() && !navQueue.some((r) => r.kind === 'home')) {
    if (curPage === homeIndex()) { closeSheet(); closeOverview(); lastNav = Date.now(); } // only a sheet to close
    else { navQueue.push({ kind: 'home', at: Date.now(), priority: -1 }); pump(); }
  }
  applyBurnIn();
  document.body.classList.toggle('controls-top', cfg.display?.controlsTop === true);
  applyPageBar();
  if (!nightOn) {
    emit('tick');
    updatePhotoBg();
    if (!fastTimer) {
      emit('fast');
      const pulsing = beat();
      if (fastNeeded(pulsing)) kickFast();
    }
  }
  // AOD can stay up for hours: a timer or Pomodoro set before it must still go off (alarmWake lights the screen)
  else if (aodOn) emit('tick', true);
  runScheduledTasks(nowMs);
  scheduleTick(1000 - (Date.now() % 1000) + 5);
}

// ---------------------------------------------------------------- data from the agent
// The wallpaper (Settings › Display): one picture behind every page, darkened and optionally blurred so the widgets
// stay readable. Its revision is in the URL, so an unchanged picture comes from the cache and a new one is fetched.
let wallpaperRev = null;
function applyWallpaper(w = {}) {
  const rev = cfg.wallpaperRev ?? null;
  let el = document.getElementById('wallpaper');
  document.body.classList.toggle('has-wallpaper', rev != null);
  if (rev == null) { el?.remove(); wallpaperRev = null; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'wallpaper';
    el.setAttribute('aria-hidden', 'true');
    document.body.prepend(el);
  }
  const num = (v, def, max) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(max, Math.max(0, +v)) : def);
  el.style.setProperty('--wp-dim', String(num(w.dim, 45, 90) / 100));
  el.style.setProperty('--wp-blur', `${num(w.blur, 0, 20)}px`);
  if (rev !== wallpaperRev) {
    el.style.backgroundImage = `url("${API}/wallpaper?v=${encodeURIComponent(String(rev))}")`;
    wallpaperRev = rev;
  }
}

export function applyDisplay() {
  const d = cfg.display || {};
  // a language picked in Settings on this tablet wins over the one the computer sends
  const langPref = languagePref(d.language);
  const langChanged = I18n ? I18n.setLang(langPref) : false;
  LOCALE = I18n ? I18n.getLocale() : 'en-GB';
  I18n?.applyDom();
  if (I18n?.ensureLocale) {
    I18n.ensureLocale(langPref).then((ok) => {
      if (ok && I18n.setLang(langPref)) {
        LOCALE = I18n.getLocale();
        I18n.applyDom();
        buildLayout();
        renderApproval();
      }
    }).catch(() => {});
  }
  // Apply Stone dark/light/auto theme via html[data-theme]; keep calm --data series tokens untouched
  document.body.dataset.theme = ['amoled', 'midnight', 'warm', 'graphite'].includes(d.theme) ? d.theme : 'default';
  applyTheme();
  const accent = hexToRgb(d.accent);
  const before = DEFAULT_AMBIENT;
  DEFAULT_AMBIENT = '255, 89, 0';
  artTint = d.artTint !== false;
  if (before !== DEFAULT_AMBIENT || !artTint) setAmbient(artTint ? currentArtColor : null);
  applyWallpaper(d.wallpaper);
  if (langChanged) { buildLayout(); renderApproval(); }
  updateRailStatus();
  renderRulesBtn();
  if (PREVIEW || !bridge) return;
  try { bridge.setLanguage?.(I18n?.getPref() || 'auto'); } catch (_) {}
  try { bridge.setVolumeKeys && bridge.setVolumeKeys(d.volumeKeys !== false); } catch (_) {}
  try { bridge.setPinned && bridge.setPinned(d.pin === true); } catch (_) {}
  try { bridge.setOrientation && bridge.setOrientation(['portrait', 'auto'].includes(d.orientation) ? d.orientation : 'landscape'); } catch (_) {}
  try { bridge.setHomeScreen && bridge.setHomeScreen(d.homeScreen === true); } catch (_) {}
  // standby is opt-in: an absent or older agent leaves the stock behaviour alone
  try { bridge.setStandby && bridge.setStandby(d.standby || 'off', +(d.standbyGraceSec ?? 30)); } catch (_) {}
  applyBrightness(true);
}

/** A mark taken before the panel writes the config itself (a note save). */
export function configMark() { return configRequest; }
/** Whether a config read that started after `mark` has been applied: it already shows the write, or a later one. */
export function configReadSince(mark) { return appliedConfigRequest > mark; }
/** The panel's own write was stored as version `v`: a config read that started before it must not apply over it. */
export function localWriteStored(v) {
  if (v != null) cfgVersion = v;
  writeBarrier = configRequest + 1;
}

export async function loadConfig() {
  if (PREVIEW) return;
  const request = ++configRequest;
  try {
    const r = await api('/config');
    if (request < appliedConfigRequest || request < writeBarrier) return;
    const before = JSON.stringify(cfg);
    const previousCharge = cfg.charge;
    const first = cfgVersion === null;
    cfg = { ...DEFAULT_CFG, ...r.config };
    applyLocalDisp();
    cfgVersion = r.version;
    appliedConfigRequest = request;
    if (first || JSON.stringify(cfg) !== before) {
      store.set('cfg', cfg);
      if (JSON.stringify(previousCharge) !== JSON.stringify(cfg.charge)) refreshBatteryReminder?.();
      if (JSON.stringify(cfg) !== before) {
        const pref = languagePref(cfg.display?.language);
        await I18n?.ensureLocale?.(pref);
        await I18n?.ensureFeatureLocales?.(cfg, I18n?.resolveLang(pref));
        nightBeforeBuild();
        buildLayout();
        applyDisplay();
      }
      loadWeather();
    }
  } catch (_) {}
}

// All-day events have a date but no time zone: the agent sends the UTC midnight of that date. Show them on that date in
// the phone's own zone (west of UTC they would land a day early, east of UTC run into the next day).
const localDay = (ms) => { const d = new Date(ms); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };
export async function loadCalendar() {
  try {
    const cal = await api('/calendar');
    cal.events = (cal.events || []).map((e) => (e.allDay ? { ...e, start: localDay(e.start), end: localDay(e.end) } : e)).sort((a, b) => a.start - b.start);
    D.calendar = cal;
    emit('calendar');
  } catch (_) {}
}

export async function loadQuotas() {
  try { D.quotas = await api('/quotas'); emit('quotas'); } catch (_) {}
}

let llamaSwapEpoch = 0;
export async function loadLlamaSwap() {
  const mine = ++llamaSwapEpoch;
  try {
    const d = await api('/llamaswap');
    if (mine !== llamaSwapEpoch) return; // a newer request already owns the panel state
    D.llamaswap = d;
    emit('llamaswap');
  } catch (_) {
    if (mine !== llamaSwapEpoch) return; // a stale failure must not erase a newer success
    D.llamaswap = { connected: false, error: 'unreachable' };
    emit('llamaswap');
  }
}

let workEpoch = 0;
export function applyWork(w) {
  workEpoch++;
  D.work = w;
  notifyTransitions(w.sessions || []);
  emit('work');
}

export async function loadWork() {
  const stamp = ++workEpoch;
  try {
    const w = await api('/work');
    if (stamp !== workEpoch) return;
    D.work = w;
    notifyTransitions(w.sessions || []);
    emit('work');
  } catch (_) {}
}

export async function loadProcs() {
  try { D.procs = await api('/procs?top=150'); emit('procs'); } catch (_) {}
}

let pushRequest = 0, appliedPushRequest = 0;
export async function loadPush() {
  const req = ++pushRequest, startVersion = pushVersion;
  try {
    const r = await api('/push');
    if (req < appliedPushRequest) return;
    // an event applied while this request was out is newer than an answer with a lower version: the next state asks
    // again. A lower version alone is not stale (the agent restarted or its clock stepped back)
    if (pushVersion !== startVersion && r.version < pushVersion) return;
    appliedPushRequest = req;
    D.push = r.items || {};
    pushVersion = r.version;
    emit('push');
  } catch (_) {}
}

// ---------------------------------------------------------------- Wake-on-LAN
// While the PC is unreachable the app (which holds the PC's MAC addresses) can wake it. The page only ever passes the
// computer's id to the bridge. One tap sends one burst; the button waits 10 s before it can send again and reports
// "didn't wake" after 3 minutes. The agent answering again (setOnline(true)) resets everything.
const WAKE_COOLDOWN_MS = 10_000, WAKE_WINDOW_MS = 180_000;
let wakeAt = 0, wakeTicker = 0, canWakeAt = 0, canWakeNow = false;
// canWake() looks at the phone's network interfaces: asked at most every 5 s, since a PC that sleeps all night keeps
// this panel offline (and calling it on every failed poll) for hours
function wakeAvailable() {
  if (Date.now() - canWakeAt > 5000) { canWakeAt = Date.now(); canWakeNow = !!bridge?.canWake?.(); }
  return canWakeNow;
}
function wakeRender() {
  const box = $('wake');
  if (!box) return;
  const waited = wakeAt ? Date.now() - wakeAt : Infinity;
  const waking = waited < WAKE_WINDOW_MS;
  // the 1 s timer only runs while a wake is in progress (the cooldown and the 3 minutes), not for the whole outage;
  // stopped before the hidden check below, because the phone may have left the network and hidden the button meanwhile
  if (!waking && wakeTicker) { clearInterval(wakeTicker); wakeTicker = 0; }
  const offline = document.body.classList.contains('offline');
  box.hidden = !(offline && wakeAvailable());
  if (box.hidden) return;
  const btn = box.querySelector('button');
  btn.textContent = t(waking ? 'panel.waking' : 'panel.wake');
  btn.disabled = waited < WAKE_COOLDOWN_MS;
  box.querySelector('.note').textContent = wakeAt && !waking ? t('panel.wakeFailed') : '';
}
$('wake')?.querySelector('button').addEventListener('click', () => {
  if (Date.now() - wakeAt < WAKE_COOLDOWN_MS) return;
  const pc = pairedPcs().find((p) => p.active);
  if (!pc || !bridge?.wakePc) return;
  haptic();
  if (bridge.wakePc(pc.id)) {
    wakeAt = Date.now();
    if (!wakeTicker) wakeTicker = setInterval(() => { if (!idle()) wakeRender(); }, 1000);
  } else toast(t('panel.wakeFailed'), 'err');
  wakeRender();
});

export function setOnline(on) {
  document.body.classList.toggle('offline', !on);
  if (on) { wakeAt = 0; clearInterval(wakeTicker); wakeTicker = 0; }
  wakeRender();
  if (on && online !== true) { loadConfig(); loadQuotas(); loadLlamaSwap(); loadWork(); loadPush(); loadApprovals(); loadCalendar(); }
  const changed = online !== on;
  if (!on && changed) unreachableSince = unreachableSince || Date.now();
  if (on && changed) unreachableSince = 0;
  online = on;
  updateRailStatus();
  reconcileUnreachableNight();
  if (changed) emit('state');
}

export function applyState(s, replayGen = null) {
  lastStateAt = Date.now();
  // compares the agent's wall clock across responses: if the PC's clock steps back (NTP), polled events are
  // ignored until it catches up — the stream still delivers them meanwhile
  // a late answer is at most a few seconds old (the request deadline), so a bigger step back is the clock itself
  const fresh = s.ts == null || s.ts >= stateTs || stateTs - s.ts > 10_000;
  // the answer to a ?ev=0 replay can be overtaken by streamed states on the way; its events are still the backlog.
  // they go through evOffer like live ones: while a replay is armed the queue merges them before dispatch
  if (fresh || replayGen === evGen) for (const e of s.events || []) evOffer(e);
  if (!fresh) return replayGen === evGen;
  const shownMedia = effectiveMedia(s.media); // s.media stays the agent's own reading (see above)
  D.state = s;
  media = mediaFrom(media, shownMedia);
  setOnline(true);
  if (s.cfgVersion !== undefined && cfgVersion !== null && s.cfgVersion !== cfgVersion) loadConfig();
  if (s.pushVersion !== undefined && s.pushVersion !== pushVersion) loadPush();
  if (fresh) {
    if (s.ts != null) { stateTs = s.ts; stateTsAt = Date.now(); }
    // the agent restarted: it counts events from 0 again — forget what was handled and replay its backlog once
    if (evSeq != null && s.evSeq != null && s.evSeq < evSeq) { evSeen.clear(); evQueue = []; evDrop = 0; evReplay = true; evGen++; evSeq = 0; }
    evSeq = Math.max(evSeq ?? 0, s.evSeq ?? 0);
  }
  // the "back" event can be missed while offline; the list of active rules settles it
  if (ruleHold && Array.isArray(s.rules) && !s.rules.includes(ruleHold.rule) && Date.now() - ruleHold.at > 8000) requestBack(ruleHold.rule);
  rulesPaused = s.rulesPaused || null;
  if (!$('overview').hidden) renderRulesBtn();
  {
    const pc = s.pc;
    if (pc && (pc.seq == null || pc.seq !== histSeq || (pc.runId ?? null) !== histRunId)) {
      histSeq = pc.seq ?? null;
      histRunId = pc.runId ?? null;
      pushHist('cpu', pc.cpu);
      pushHist('gpu', pc.gpu?.util);
      pushHist('ram', pc.ramUsedGb);
      const mem = gpuMem(pc.gpu);
      pushHist('vram', mem ? (mem.used / mem.total) * 100 : 0);
      pushHist('down', pc.netDownBps);
      pushHist('up', pc.netUpBps);
      pushHist('ping', s.ping?.ms);
      pushHist('gputemp', pc.gpu?.temp);
      pushHist('cputemp', pc.cpuTemp);
      pushHist('hotspot', pc.gpu?.hotSpot);
      pushHist('gpupower', pc.gpu?.power ?? pc.gpu?.powerPct);
      pushHist('gpuclock', pc.gpu?.clock);
      pushHist('cpupower', pc.cpuPower);
      histVer++;
    }
  }
  emit('state');
  updateRailStatus();
  return fresh || replayGen === evGen;
}

// Live stream from the Android shell (see AgentStream.kt); polling below is the fallback when it is not running.
export let streamOn = false;
export let lastStateAt = 0;
window.onAgentStream = (event, data) => {
  // the stream can send events before its first state (Program.cs sends the backlog first): an event that is only
  // new to this run would dispatch now and again when the replay delivers it — hold them until the state decides
  if (event === 'open') { streamOn = true; evPre = []; pollFails = 0; return; } // the agent answers: a later outage starts a fresh back-off
  if (event === 'close') { streamOn = false; return; }
  let d;
  try { d = JSON.parse(data); } catch (_) { return; }
  if (event === 'state') { applyState(d); for (const e of evPre || []) evOffer(e); evPre = null; }
  else if (event === 'work') applyWork(d);
  else if (event === 'spectrum') window.dispatchEvent(new CustomEvent('perch-spectrum', { detail: d }));
  else if (event === 'event') { if (evPre) { evPre.push(d); if (evPre.length > 100) evPre.shift(); } else evOffer(d); }
};
export const streaming = () => streamOn && Date.now() - lastStateAt < 3000;

// Nobody can see the panel: the screen is off or another app is in front (the shell tells us — WebView.onPause() does not
// stop JavaScript — and a browser tab reports it as hidden). The shell closes the stream then, and the polling that
// would take over, the 250 ms refresh and the periodic loads below all wait. Clocks, timers and alarms keep running.
let appPaused = false;
export const idle = () => appPaused || document.hidden;
function syncIdleClass() {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('is-idle', idle());
}
window.onAppPause = (paused) => {
  const was = idle();
  appPaused = !!paused;
  syncIdleClass();
  if (appPaused) {
    clearActiveInput();
    setTorch(false);
    clearTimeout(fastTimer); fastTimer = 0;
  }
  if (was && !idle()) wokeUp();
};
document.addEventListener('visibilitychange', () => {
  syncIdleClass();
  if (document.hidden) {
    clearActiveInput();
    clearTimeout(fastTimer); fastTimer = 0;
  } else if (!appPaused) {
    wokeUp();
  }
});
// what the paused panel skipped is fetched at once, not at the next interval
function wokeUp() {
  syncIdleClass();
  setActive(true);
  if (!tickTimer) tick();
  kickFast();
  if (!pollTimer) poll();
  if (!online) return;
  loadConfig(); loadPush(); loadApprovals();
  watchMedia(true);
  if (anyNeeds('quotas')) loadQuotas();
  if (anyNeeds('llamaswap')) loadLlamaSwap();
  if (anyNeeds('calendar')) loadCalendar();
  if (anyNeeds('work') && !streaming()) loadWork();
  if (pageOf('procs')) loadProcs();
  reportBattery();
  refreshBatteryReminder?.();
}

// Failed polls in a row. While the agent can't be reached, the poll waits 2, 4, 8 and then 10 s between attempts instead
// of 1 s (#1035): each attempt costs the app a connection, and 10 s is still a quick return once the computer is back.
let pollFails = 0;
let pollTimer = 0;
export const pollWait = (fails) => (fails > 0 ? Math.min(10_000, 1000 * 2 ** fails) : 1000);

export async function poll() {
  pollTimer = 0;
  // a pending replay must go through even while the stream is live: the stream only sends events newer than
  // its own connect, so the poll is the only way to get the ones the restarted agent queued before it
  if (idle()) return;
  if (!streaming() || evReplay) {
    const replay = evReplay, gen = evGen;
    try {
      const s = await api('/state' + (replay ? '?ev=0' : evSeq != null ? '?ev=' + evSeq : ''));
      pollFails = 0;
      // disarm only when this replay's own answer applied: a stale answer or a restart armed meanwhile keeps it
      // on, and so does an answer that ends before the seqs pushed out of the full buffer — the next pass gets them
      if (applyState(s, replay ? gen : null) && replay && gen === evGen) { evReplay = s.evSeq != null && s.evSeq < evDrop; evDrop = 0; if (!evReplay) evDrain(); }
    }
    catch (_) { if (!streaming()) { setOnline(false); pollFails++; } }
  } else pollFails = 0; // the live stream answers
  if (!idle()) pollTimer = setTimeout(poll, pollWait(pollFails));
}

// The status pulses (session dots, OBS LED, on-air sign, dictation mic, radio equalizer) are stepped here, not by CSS animations:
// an animation that never ends makes the browser draw a frame on every display refresh while it is on screen, and for these
// that cost the panel 50 to 100 percentage points of a core each on a 120 Hz phone. beat-N is on during every other run of N
// ticks of 250 ms (N = 2 is a half-second on, a half-second off). It only moves while something that pulses is on screen
// (every page is mounted, side by side, and a stack keeps its other cards in place at opacity 0, so being in the page is not enough), and the
// tick above is skipped when the panel is not visible or the night screen is up.
const PULSING = '.sess.busy, .sess.shell, .sess.waiting, .obs-pill.on, .w-onair.on, .dc-mic.on, .radio-card.is-playing, .ls-dot.on';
const pulseShown = (el) => { if (el.closest('.stack-item:not(.active)')) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; };
let beatN = 0;
function beat() {
  if (![...document.querySelectorAll(PULSING)].some(pulseShown)) return false;
  beatN++;
  const cl = document.documentElement.classList;
  for (const n of [2, 3, 4]) cl.toggle('beat-' + n, Math.floor(beatN / n) % 2 === 1);
  return true;
}

let fastTimer = 0;
function fastNeeded(hasPulse) {
  if (nightOn || idle()) return false;
  if (hasPulse) return true;
  if (media?.playing && mounted.some((m) => m.pi === curPage && (m.def.needs.includes('fast') || m.ctx.w.type === 'lyrics') && !m.ctx.box.closest('.stack-item:not(.active)'))) return true;
  for (const sw of document.querySelectorAll('.page.is-current .w-stopwatch.run')) {
    if (!sw.closest('.stack-item:not(.active)')) return true;
  }
  return mounted.some((m) => m.pi === curPage && (m.ctx.w.type === 'discord' || m.ctx.w.type === 'discord-bar') && !m.ctx.box.closest('.stack-item:not(.active)'));
}
function fastLoop() {
  fastTimer = 0;
  if (nightOn || idle()) return;
  emit('fast');
  const pulsing = beat();
  if (fastNeeded(pulsing)) fastTimer = setTimeout(fastLoop, 250);
}
export function kickFast() {
  if (!fastTimer && !nightOn && !idle() && fastNeeded(false)) {
    fastTimer = setTimeout(fastLoop, 250);
  }
}

// ---------------------------------------------------------------- start
async function boot() {
  syncIdleClass();
  const initPref = languagePref(cfg.display?.language);
  await I18n?.ensureLocale?.(initPref);
  const initLang = I18n ? I18n.resolveLang(initPref) : 'en';
  await I18n?.ensureFeatureLocales?.(cfg, initLang);
  if (I18n) {
    I18n.setLang(initPref);
    LOCALE = I18n.getLocale();
    I18n.applyDom();
  }
  nightBeforeBuild();
  buildLayout();
  applyDisplay();
  tick();
  dueAt.weather = dueAt.cfg = dueAt.bat = dueAt.rem = Date.now();
  loadWeather();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && lastHour12 !== null && hour12() !== lastHour12) {
      buildLayout();
      renderRulesBtn();
      $('nClock').textContent = fmtNightClock(new Date());
    }
  });
  // the phone's song at once: with the computer off no state frame comes to ask for it, and the push from onResume runs before this
  // page has loaded
  window.onPhoneMedia(bridge?.phoneMedia?.() ?? 'null');
  poll();

  if (PREVIEW) {
    let weatherKey = '';
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.data?.type !== 'perch-preview') return;
      const c = e.data.config || {};
      // no night screen and no idle return in the preview
      cfg = { ...DEFAULT_CFG, ...c, night: { ...(c.night || {}), enabled: false }, display: { ...(c.display || {}), idleReturnSec: 0 } };
      buildLayout();
      applyDisplay();
      const wk = JSON.stringify(cfg.weather);
      if (wk !== weatherKey) { weatherKey = wk; loadWeather(); }
      // the editor's page index counts hidden pages too; the panel only has the shown ones
      const list = cfg.pages || [], sel = list[e.data.page];
      const shown = (p) => p.enabled !== false && Array.isArray(p.widgets);
      const i = sel && shown(sel) ? list.slice(0, e.data.page).filter(shown).length : -1;
      if (i >= 0 && i !== curPage) goPage(i, true);
    });
    window.parent.postMessage({ type: 'perch-preview-ready' }, location.origin);
  }

  if (!PREVIEW && bridge?.battery) {
    const updateReminder = batteryReminder({
      store, t,
      canPresent: () => !nightOn && !dimmed && !idle() &&
        $('approval').hidden && !document.querySelector('.session-backdrop'),
    });
    refreshBatteryReminder = () => {
      const charge = cfg.charge;
      let battery = null;
      if (!idle() && charge?.reminders === true && charge.enabled !== true) {
        // A USB-only panel can still read its own battery after disconnecting from the agent.
        try { battery = JSON.parse(bridge.battery()); } catch (_) {}
      }
      updateReminder(charge, online ? transport() : 'none', battery);
    };
  }

  setTimeout(reportBattery, 5000);
  // index.html's boot watchdog waits for this: reaching the end of the module means the panel got through its first
  // render, so a throw anywhere above shows up as a message there instead of a black screen.
  window.__pbUp = true;
  // A slow module graph can still arrive after the watchdog spoke: with the boot warning left in place the panel would
  // report a failure while working normally.
  if (window.__pbClear) window.__pbClear('the panel did not finish booting');
}

// ---------------------------------------------------------------- battery report (the agent's charge guard)
function reportBattery() {
  if (PREVIEW || !bridge?.battery || !online || idle()) return;
  try {
    const b = JSON.parse(bridge.battery());
    // the phone's view of its USB link lets the agent explain a cable that only charges (see UsbDoctor.cs)
    const usb = b.usb ? ['connected', 'configured', 'adb'].filter((k) => b.usb[k]).join(',') || 'none' : '';
    if (b.level >= 0) api(`/phone/battery?level=${b.level}&plugged=${!!b.plugged}&temp=${b.temp || 0}&source=${b.source || ''}&usb=${usb}&viewWidth=${window.innerWidth}&viewHeight=${window.innerHeight}`, 'POST', 4000).catch(() => {});
  } catch (_) {}
}
let resizeReportTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeReportTimer);
  resizeReportTimer = setTimeout(reportBattery, 300);
});

boot().catch((e) => {
  if (window.__pbFail) window.__pbFail('BOOT ' + ((e && (e.stack || e.message)) || String(e)));
});


// ---- arrange mode: long press a card, drag it onto another card to swap their places
(() => {
  let on = false, holdTimer = 0, sx = 0, sy = 0, swallow = false, drag = null;
  const bar = h('div', 'arrange-bar', h('span', null, tp('Drag a card here to remove · or onto another to swap')), h('button', 'ab-reset', tp('Reset page')), h('button', 'ab-done', tp('Done')));
  bar.hidden = true;
  document.body.append(bar);
  const rects = () => {
    const out = {};
    for (const p of pages) (p.widgets || []).forEach((w, i) => { out[wKey(p, w, i)] = { x: w.x, y: w.y, w: w.w, h: w.h }; });
    return out;
  };
  const addDel = () => {
    refreshReset();
    for (const c of pager.querySelectorAll('.w')) {
      if (!on) { c.querySelector(':scope > .w-del')?.remove(); continue; }
      if (!c.querySelector(':scope > .w-del')) c.append(h('button', 'w-del', '✕'));
    }
  };
  const resetBtn = bar.querySelector('.ab-reset');
  const refreshReset = () => {
    const id = pages[curPage]?.id;
    const n = getHidden().filter((k) => k.startsWith(id + '/')).length;
    resetBtn.textContent = n ? tp('Restore cards') + ' (' + n + ')' : tp('Reset page');
  };
  document.addEventListener('pb-arrange', () => setOn(!on));
  const setOn = (v) => { on = v; refreshReset(); document.body.classList.toggle('arranging', v); bar.hidden = !v; addDel(); if (v) haptic(); };
  // Removing a card: its neighbours along one edge, if together they span exactly its height (or width), grow into the gap.
  const growInto = (d, others) => {
    const sides = [
      { touch: (o) => o.x + o.w === d.x, within: (o) => o.y >= d.y && o.y + o.h <= d.y + d.h, lo: (o) => o.y, hi: (o) => o.y + o.h, span: d.h, from: d.y, grow: (o) => { o.w += d.w; } },
      { touch: (o) => o.x === d.x + d.w, within: (o) => o.y >= d.y && o.y + o.h <= d.y + d.h, lo: (o) => o.y, hi: (o) => o.y + o.h, span: d.h, from: d.y, grow: (o) => { o.x = d.x; o.w += d.w; } },
      { touch: (o) => o.y + o.h === d.y, within: (o) => o.x >= d.x && o.x + o.w <= d.x + d.w, lo: (o) => o.x, hi: (o) => o.x + o.w, span: d.w, from: d.x, grow: (o) => { o.h += d.h; } },
      { touch: (o) => o.y === d.y + d.h, within: (o) => o.x >= d.x && o.x + o.w <= d.x + d.w, lo: (o) => o.x, hi: (o) => o.x + o.w, span: d.w, from: d.x, grow: (o) => { o.y = d.y; o.h += d.h; } },
    ];
    let best = null;
    for (const sd of sides) {
      const ns = others.filter((o) => sd.touch(o.r) && sd.within(o.r)).sort((a, b) => sd.lo(a.r) - sd.lo(b.r));
      let at = sd.from;
      for (const n of ns) { if (sd.lo(n.r) !== at) { at = -1; break; } at = sd.hi(n.r); }
      if (!ns.length || at !== sd.from + sd.span) continue;
      const area = ns.reduce((a, n) => a + n.r.w * n.r.h, 0);
      if (!best || ns.length < best.ns.length || (ns.length === best.ns.length && area > best.area)) best = { sd, ns, area };
    }
    if (best) for (const n of best.ns) best.sd.grow(n.r);
    return best ? best.ns : [];
  };
  const removeCard = (card) => {
    const key = card.dataset.wkey, R = rects();
    if (!key || !R[key]) return;
    const pid = key.split('/')[0];
    const others = Object.keys(R).filter((k) => k !== key && k.startsWith(pid + '/')).map((k) => ({ k, r: { ...R[k] } }));
    const grown = growInto(R[key], others);
    const L = getLocalLayout();
    for (const n of grown) L[n.k] = n.r;
    const H = getHidden();
    if (!H.includes(key)) H.push(key);
    try { localStorage.setItem('pb-layout', JSON.stringify(L)); localStorage.setItem('pb-hidden', JSON.stringify(H)); } catch (_) {}
    haptic();
    buildLayout();
    addDel();
  };
  bar.querySelector('.ab-done').addEventListener('click', () => setOn(false));
  bar.querySelector('.ab-reset').addEventListener('click', () => {
    const id = pages[curPage]?.id;
    const L = getLocalLayout();
    for (const k of Object.keys(L)) if (k.startsWith(id + '/')) delete L[k];
    try { localStorage.setItem('pb-layout', JSON.stringify(L)); localStorage.setItem('pb-hidden', JSON.stringify(getHidden().filter((k) => !k.startsWith(id + '/')))); } catch (_) {}
    buildLayout();
    addDel();
  });
  document.addEventListener('keydown', (e) => { if (on && e.key === 'Escape') setOn(false); });
  const cancelHold = () => { clearTimeout(holdTimer); holdTimer = 0; };
  pager.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.w');
    if (!card) return;
    if (on && e.target.closest('.w-del')) { e.preventDefault(); removeCard(card); return; }
    if (on) {
      drag = { card, id: e.pointerId, x: e.clientX, y: e.clientY, target: null };
      try { card.setPointerCapture(e.pointerId); } catch (_) {}
      card.classList.add('dragging');
      e.preventDefault();
      return;
    }
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    sx = e.clientX; sy = e.clientY;
    cancelHold();
    holdTimer = setTimeout(() => { holdTimer = 0; swallow = true; setOn(true); }, 650);
  });
  pager.addEventListener('pointermove', (e) => {
    if (holdTimer && Math.hypot(e.clientX - sx, e.clientY - sy) > 12) cancelHold();
    if (!drag || e.pointerId !== drag.id) return;
    drag.card.style.transform = `translate(${e.clientX - drag.x}px, ${e.clientY - drag.y}px)`;
    drag.card.style.pointerEvents = 'none';
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.w');
    drag.card.style.pointerEvents = '';
    const br = bar.getBoundingClientRect();
    const trash = e.clientX >= br.left && e.clientX <= br.right && e.clientY >= br.top - 24 && e.clientY <= br.bottom + 24;
    drag.trash = trash; bar.classList.toggle('drop-trash', trash);
    const t = !trash && under && under !== drag.card && under.parentElement === drag.card.parentElement ? under : null;
    if (t !== drag.target) { drag.target?.classList.remove('drop'); t?.classList.add('drop'); drag.target = t; }
  });
  const endDrag = (e, commit) => {
    cancelHold();
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const { card, target, trash } = drag;
    drag = null;
    bar.classList.remove('drop-trash');
    card.classList.remove('dragging'); card.style.transform = '';
    target?.classList.remove('drop');
    if (commit && trash) { removeCard(card); return; }
    if (commit && target) {
      const R = rects(), a = card.dataset.wkey, b = target.dataset.wkey;
      if (R[a] && R[b]) {
        const L = getLocalLayout();
        L[a] = R[b]; L[b] = R[a];
        try { localStorage.setItem('pb-layout', JSON.stringify(L)); } catch (_) {}
        haptic();
        buildLayout();
      }
    }
  };
  pager.addEventListener('pointerup', (e) => { cancelHold(); endDrag(e, true); if (swallow) setTimeout(() => { swallow = false; }, 350); });
  pager.addEventListener('pointercancel', (e) => endDrag(e, false));
  // the finger that opened arrange mode must not also press a button under it, and in arrange mode nothing inside a card reacts
  pager.addEventListener('click', (e) => { if (swallow || on) { e.stopPropagation(); e.preventDefault(); } }, true);
})();
import './onboarding.js';

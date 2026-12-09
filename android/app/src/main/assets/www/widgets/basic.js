import { shortcutCategory, $, API, D, LEVEL_COLOR, alarmWake, phoneMediaArt, phoneMediaControl, phoneAudio, phoneMute, phoneVolume, setMediaChoice, swapOn, swapPhone, LOCALE, mediaHtml, METRICS, PANEL_HEADERS, PREVIEW, Q_STYLE, S_ORDER, agentClock, ago, api, averageColor, buildLayout, buzz, cfg, chime, cfgVersion, chart, cleanCpu, color, cssVar, currentProcessesSort, emit, fillIcon, fmtClock, clockPeriod, fmtDur, fmtHM, fmtMem, fmtRate, fmtReset, fmtResetParts, fmtTime, fmtValue, gotoProcesses, gpuMem, gpusOf, h, en, haptic, hasProcessesPage, hist, histVer, hour12, icon, idle, keyButton, setKeyFace, labelled, levelOf, media, mediaPosMs, metricText, online, openSheet, paceInfo, pad, prRow, pushView, quotaProviders, quotaWanted, r1, registerProcessesSorter, renderStatus, ringSvg, ringThresholdColor, setArtColor, configMark, configReadSince, localWriteStored, setMediaState, setVolDragging, shortDur, shortGpu, store, t, tick, toast, transport, updateRingSvg, volDragging, wxBlock, wxDeg, wxIcon, wxLines, wxText, emo, rich, tp, tpv, quotaText, providersFor, pages, curPage, gotoPageRef, bridge } from '../main.js';
import { deckState, deckCommand, invalidateDeckState } from './controls.js';
import { W } from '../registry.js';
import { weekStartDay } from './time.js';
import { parseWidgets } from './stack.js';
import { every, countUpOnce, updateSparkSvg, wxSvgName, tweenValue, aiBrandMark } from './helpers.js';

function bindProcessLink(box, sortTarget) {
  if (!hasProcessesPage()) return;
  box.style.cursor = 'pointer';
  box.addEventListener('click', () => {
    if (!hasProcessesPage()) return;
    haptic();
    gotoProcesses(sortTarget);
  });
}

// ================================================================= widgets
// Each widget: { needs: [data kinds], bare?: no card background, create(box, ctx) -> { update(kind) } }
// Data kinds: tick (every second), fast (4×/s), state, weather, quotas, work, procs, push, notes.

let clockWaveSeq = 0;

W.clock = {
  needs: ['tick', 'state'],
  create(box, { o }) {
    const statusRow = o.status !== false ? h('div', 'status-row') : null;
    const liveDot = h('span', 'live-dot');
    const connText = h('span', 'chip-text', t('panel.connecting'));
    const connChip = h('span', 'status-chip conn-chip', liveDot, connText);
    const batChip = h('span', 'status-chip bat-chip');
    batChip.hidden = true;
    if (statusRow) statusRow.append(connChip, batChip);

    const clockHours = h('span', null, '--');
    const clockColon = h('span', 'clock-colon', ':');
    const clockMins = h('span', null, '--');
    const mainEl = h('span', 'clock-main', clockHours, clockColon, clockMins);
    const secEl = h('span', 'clock-sec');
    const periodEl = h('span', 'clock-period');
    const clockRow = h('div', 'clock-row', mainEl, h('span', 'clock-trail', secEl, periodEl));
    const dateEl = o.date !== false ? h('div', 'clock-date') : null;
    const clockBlock = h('div', 'clock-block', clockRow, dateEl || '');

    const tile = h('div', 'now-tile', statusRow || '', clockBlock);
    const waveId = `cw-${++clockWaveSeq}`;
    const waveEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    waveEl.setAttribute('class', 'clock-wave');
    waveEl.setAttribute('viewBox', '0 0 400 60');
    waveEl.setAttribute('preserveAspectRatio', 'none');
    waveEl.setAttribute('aria-hidden', 'true');
    waveEl.innerHTML = `<defs><linearGradient id="${waveId}" x1="0%" y1="0%" x2="100%" y2="0%">` +
      '<stop offset="0%" style="stop-color:var(--accent-blue)" stop-opacity="0"/>' +
      '<stop offset="25%" style="stop-color:var(--accent-blue)" stop-opacity="1"/>' +
      '<stop offset="75%" style="stop-color:var(--accent-violet)" stop-opacity="1"/>' +
      '<stop offset="100%" style="stop-color:var(--accent-violet)" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      `<path d="M0,44 C55,44 85,18 145,28 C205,38 235,14 295,24 C345,32 375,18 400,20" stroke="url(#${waveId})"/>`;
    box.classList.toggle('clock-centered', o.align === 'center');
    if (o.title) box.append(h('div', 'w-title', o.title));
    box.append(tile, waveEl);

    // the chip has room for 18 characters (the name and its link); anything longer ellipsizes, and the tooltip keeps the
    // whole line so a long computer name is still readable
    const CHIP_CHARS = 18;
    const chipLine = (text) => (text.length > CHIP_CHARS ? text.slice(0, CHIP_CHARS - 1).trimEnd() + '…' : text);
    const updateStatus = () => {
      if (!statusRow) return;
      const via = transport();
      const viaLabel = via === 'wifi' ? t('status.wiFi') : via === 'usb' ? t('status.usb') : '';
      const host = D.state?.host || 'PC';
      let full;
      if (online === true) {
        liveDot.classList.remove('is-offline', 'is-stale');
        full = viaLabel ? `${host}, ${viaLabel}` : host;
      } else if (online === false) {
        liveDot.classList.add('is-offline');
        liveDot.classList.remove('is-stale');
        full = t('panel.pcNotConnected');
      } else {
        liveDot.classList.add('is-stale');
        liveDot.classList.remove('is-offline');
        full = t('panel.connecting');
      }
      connText.textContent = chipLine(full);
      connChip.title = full;
      if (bridge?.battery) {
        try {
          const b = JSON.parse(bridge.battery());
          if (b && Number.isFinite(b.level)) {
            batChip.hidden = false;
            batChip.replaceChildren(icon(b.plugged ? 'zap' : 'battery'), h('span', 'chip-text', `${b.level}%`));
          }
        } catch (_) { batChip.hidden = true; }
      } else {
        batChip.hidden = true;
      }
    };

    updateStatus();
    return {
      update(kind) {
        if (kind === 'tick') {
          const now = new Date();
          const H = now.getHours(), h12 = hour12();
          clockHours.textContent = h12 ? String(H % 12 || 12) : pad(H);
          clockMins.textContent = pad(now.getMinutes());
          secEl.textContent = cfg.display?.showSeconds === false ? '' : pad(now.getSeconds());
          periodEl.textContent = h12 ? clockPeriod(now) : '';
          if (dateEl) dateEl.textContent = now.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
          if (statusRow && now.getSeconds() % 30 === 0) updateStatus();
        } else {
          updateStatus();
        }
      },
    };
  },
};

W.weather = {
  needs: ['weather'],
  create(box, { o }) {
    const iconSlot = h('span', 'wx-svg-slot', icon('cloud-sun', 'wx-svg-icon'));
    const tempEl = h('span', 'wx-temp-big', '--°');
    const descEl = h('div', 'wx-desc', t('w.loading'));
    const rangeEl = h('div', 'wx-range w-note');
    const wrap = h('div', 'wx', iconSlot, tempEl, h('div', 'wx-meta', descEl, rangeEl));
    box.append(wrap);
    return {
      update() {
        const l = wxLines({ humidity: o.humidity === true });
        if (!l) {
          iconSlot.replaceChildren(icon('cloud-sun', 'wx-svg-icon'));
          tempEl.textContent = '--°';
          rangeEl.textContent = '';
          descEl.textContent = D.weather === null ? t('w.loading') : t('w.weatherUnavailable');
          return;
        }
        iconSlot.replaceChildren(icon(wxSvgName(l.code, l.isDay), 'wx-svg-icon'));
        tempEl.textContent = l.temp;
        descEl.textContent = l.desc;
        rangeEl.textContent = l.range;
      },
    };
  },
};

W.forecast = {
  needs: ['weather'],
  create(box, { o }) {
    const daily = o.mode === 'daily';
    const row = h('div', 'fc');
    box.append(h('div', 'w-title', en(daily ? '7-day forecast' : 'Next hours'), h('span', 'w-sub', '')), row);
    return {
      update() {
        const w = D.weather;
        if (!w?.hourly || !w?.daily) { row.replaceChildren(h('div', 'empty', D.weather === null ? t('w.loading') : t('w.weatherUnavailable'))); return; }
        box.querySelector('.w-sub').textContent = cfg.weather?.city || '';
        const vertical = box.clientHeight > box.clientWidth * 0.9;
        const room = vertical ? box.clientHeight - 30 : box.clientWidth - 16;
        const n = Math.max(3, Math.min(daily ? 7 : 12, Math.floor(room / (vertical ? 30 : 50))));
        row.classList.toggle('vert', vertical);
        const cells = [];
        if (daily) {
          const d = w.daily;
          for (let i = 0; i < Math.min(n, d.time.length); i++) {
            // some models (Météo-France, CMA) forecast fewer than 7 days and send null for the rest: stop there, not at "0°"
            if (d.temperature_2m_max?.[i] == null) break;
            const day = i === 0 ? t('time.today') : new Date(d.time[i] + 'T12:00').toLocaleDateString(LOCALE, { weekday: 'short' });
            const rain = d.precipitation_probability_max?.[i];
            cells.push(h('div', 'fc-i', h('span', 'fc-t', day), h('span', 'fc-ic', emo(wxIcon(d.weather_code[i]))),
              h('span', 'fc-v', wxDeg(d.temperature_2m_max[i]) + '°', h('small', null, ' ' + wxDeg(d.temperature_2m_min[i]) + '°')),
              h('span', 'fc-r', rain >= 20 ? rich(`💧${rain}%`) : '')));
          }
        } else {
          const hr = w.hourly;
          let start = hr.time.indexOf((w.current?.time || '').slice(0, 13) + ':00');
          if (start < 0) start = 0;
          const step = n >= 10 ? 1 : 2;
          for (let k = 0; k < n; k++) {
            const i = start + k * step;
            if (i >= hr.time.length || hr.temperature_2m?.[i] == null) break;
            const rain = hr.precipitation_probability?.[i];
            cells.push(h('div', 'fc-i', h('span', 'fc-t', k === 0 ? tp('Now') : hr.time[i].slice(11, 13)), h('span', 'fc-ic', emo(wxIcon(hr.weather_code[i], hr.is_day?.[i]))),
              h('span', 'fc-v', wxDeg(hr.temperature_2m[i]) + '°'), h('span', 'fc-r', rain >= 20 ? rich(`💧${rain}%`) : '')));
          }
        }
        row.replaceChildren(...cells);
      },
    };
  },
};

const niceApp = (a) => (a && a.includes('.') && !a.includes(' ') ? a.split('.').pop().replace(/WebBrowser$|Browser$/, '').replace(/([a-z])([A-Z])/g, '$1 $2') : a);
W.media = {
  needs: ['state', 'fast', 'media'], // 'media': the agent reads the players every second while this is on screen
  create(box, { o }) {
    box.innerHTML = mediaHtml();
    box.classList.toggle('media-centered', o.align === 'center');
    const q = (s) => box.querySelector(s);
    const img = q('.art'), vol = q('.volr');
    const sourceIcon = q('.m-source-icon');
    const sourceIcons = {
      YouTube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="5" fill="#ff0033"/><path d="m10 8 6 4-6 4z" fill="#fff"/></svg>',
      'YouTube Music': '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#ff0033"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" stroke-width="1.4"/><path d="m10 8.5 5.5 3.5-5.5 3.5z" fill="#fff"/></svg>',
      'Internet Radio': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 6.8 18.5 2a1 1 0 0 1 .7 1.9L10.8 7H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.2zm1.8 5.2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm6 1.5v1.8h4v-1.8h-4zm0 3.2v1.8h4v-1.8h-4z" fill="#38bdf8"/></svg>',
    };
    let artId = -1, volTimer = 0, volumeRelease = 0;
    img.addEventListener('load', () => { img.classList.add('on'); setArtColor(averageColor(img)); });
    img.addEventListener('error', () => img.classList.remove('on'));
    box.querySelectorAll('[data-media]').forEach((btn) => btn.addEventListener('click', async () => {
      haptic();
      const action = btn.dataset.media;
      if (action === 'playpause' && media) {
        media.posMs = mediaPosMs(media);
        media.playing = !media.playing; // optimistic update
        media.at = performance.now();
        box.classList.toggle('playing', media.playing);
      }
      if (media?.phone) { phoneMediaControl(action); return; } // the phone's own song: its buttons drive the phone, and it tells the panel back
      try {
        const res = await api('/media/' + action, 'POST');
        if (res && typeof res === 'object' && 'media' in res) setMediaState(res.media);
        invalidateDeckState();
        emit('tick');
      } catch (_) {}
    }));
    // both the computer and the phone play: a two-sided switch shows which one the widget follows
    q('.m-swap').addEventListener('click', () => { haptic(); setMediaChoice(swapPhone ? 'mac' : 'phone'); });
    // The position bar is a slider. Holding it (touch, mouse) or moving it with the arrow keys shows a bubble with the time
    // the song will continue from; it seeks on release, not while moving. Meanwhile the once-a-second state and the 250 ms
    // refresh leave the bar alone (see update()).
    const bar = q('.bar'), tip = q('.scrub-tip');
    let scrub = null, seekTimer = 0, ariaSec = -1; // scrub: { id, ms, key } while held
    const canScrub = () => !!(media && media.durMs > 0 && media.canSeek);
    // which song a held bar belongs to: a different one underneath (next track) cancels the scrub instead of seeking it
    const trackKey = () => (media ? [media.phone ? 'phone' : 'computer', media.app, media.title, media.durMs].join('\n') : ''); // the source too: a pending seek must not follow a switch to the other one
    const paintAria = (ms) => {
      bar.setAttribute('aria-valuenow', Math.round(ms / 1000));
      bar.setAttribute('aria-valuetext', fmtTime(ms));
    };
    const nowMs = () => mediaPosMs(media);
    const msFrom = (clientX) => {
      const r = bar.getBoundingClientRect();
      return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * media.durMs);
    };
    const paintScrub = (ms) => {
      const pct = (ms / media.durMs) * 100;
      q('.fill').style.width = pct + '%';
      q('.m-pos').textContent = tip.textContent = fmtTime(ms);
      bar.style.setProperty('--tip', pct + '%');
      paintAria(ms);
    };
    const endScrub = (commit) => {
      clearTimeout(seekTimer);
      if (!scrub) return;
      const { key } = scrub;
      // whole milliseconds: the agent refuses a fraction, and a time counted on from the playing song has one
      const ms = Math.round(scrub.ms);
      scrub = null;
      bar.classList.remove('scrubbing');
      if (!commit || !canScrub() || key !== trackKey()) return; // checked again: the song may have changed since it was held
      haptic();
      // the bar stays where it was put until the agent has caught up: its next samples still hold the old position
      media.posMs = ms; media.at = performance.now(); media.hold = performance.now() + 2500;
      if (media.phone) phoneMediaControl('seek', ms);
      else api('/media/seek?ms=' + ms, 'POST').catch(() => {});
    };
    const startScrub = (id, ms) => { scrub = { id, ms, key: trackKey() }; bar.classList.add('scrubbing'); paintScrub(ms); };
    bar.addEventListener('pointerdown', (e) => {
      if (!canScrub() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      clearTimeout(seekTimer);
      startScrub(e.pointerId, msFrom(e.clientX));
      try { bar.setPointerCapture(e.pointerId); } catch (_) {}
    });
    bar.addEventListener('pointermove', (e) => {
      if (scrub && e.pointerId === scrub.id) { scrub.ms = msFrom(e.clientX); paintScrub(scrub.ms); }
    });
    bar.addEventListener('pointerup', (e) => { if (scrub && e.pointerId === scrub.id) endScrub(true); });
    bar.addEventListener('pointercancel', () => endScrub(false));
    bar.addEventListener('lostpointercapture', () => endScrub(false)); // a no-op after pointerup: the scrub has ended
    bar.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 5000, ArrowUp: 5000, ArrowLeft: -5000, ArrowDown: -5000, PageUp: 30000, PageDown: -30000 }[e.key];
      if (step === undefined && e.key !== 'Home' && e.key !== 'End') return;
      if (!canScrub()) return;
      e.preventDefault();
      const base = scrub ? scrub.ms : nowMs();
      const ms = e.key === 'Home' ? 0 : e.key === 'End' ? Math.max(0, media.durMs - 1000) : Math.min(media.durMs, Math.max(0, base + step));
      startScrub(-1, ms);
      clearTimeout(seekTimer);
      seekTimer = setTimeout(() => endScrub(true), 350); // a run of key presses seeks once
    });
    const paintVol = (v) => {
      vol.style.setProperty('--p', v + '%');
      const volFill = q('.vol-fill');
      if (volFill) volFill.style.width = v + '%';
      q('.vol-val').textContent = v + '%';
    };
    const cancelVolumeDrag = () => {
      clearTimeout(volTimer);
      clearTimeout(volumeRelease);
      setVolDragging(vol, false);
    };
    vol.addEventListener('input', () => {
      clearTimeout(volumeRelease);
      setVolDragging(vol, true);
      paintVol(vol.value);
      clearTimeout(volTimer);
      const toPhone = !!media?.phone, level = vol.value; // bound to what the slider showed when it moved
      volTimer = setTimeout(() => {
        if (!!media?.phone !== toPhone) return; // the source changed meanwhile: this level was not meant for the other device
        if (toPhone) phoneVolume(Number(level)); else api('/volume?level=' + level, 'POST').catch(() => {});
      }, 120);
    });
    const releaseVolumeDrag = () => {
      clearTimeout(volumeRelease);
      volumeRelease = setTimeout(() => setVolDragging(vol, false), 600);
    };
    // 'change' only comes when the drag ends on another value than it began on: a drag that ends where it began must
    // release on the lift as well, or the slider stops following the computer's volume and no swipe wraps any more
    vol.addEventListener('change', releaseVolumeDrag);
    vol.addEventListener('pointerup', releaseVolumeDrag);
    vol.addEventListener('touchend', releaseVolumeDrag);
    // a new press within the release delay keeps the drag until that press lifts
    const holdVolumeDrag = () => clearTimeout(volumeRelease);
    vol.addEventListener('pointerdown', holdVolumeDrag);
    vol.addEventListener('touchstart', holdVolumeDrag, { passive: true });
    vol.addEventListener('pointercancel', cancelVolumeDrag);
    q('.mute').addEventListener('click', async () => {
      haptic();
      if (media?.phone) { phoneMute(); setTimeout(() => emit('state'), 150); return; } // the phone's own media volume
      if ((!D.state?.audio || D.state.audio.canControl === false)) return;
      try { const a = await api('/volume?op=mute', 'POST'); D.state.audio = a; emit('state'); } catch (_) {}
    });

    return {
      update(kind) {
        if (scrub && scrub.key !== trackKey()) endScrub(false); // the song changed under the finger
        if (kind === 'fast') {
          if (!media || scrub) return; // while the bar is held it shows the chosen time, not the song's
          if (media.durMs > 0) {
            const pos = mediaPosMs(media);
            q('.fill').style.width = (pos / media.durMs) * 100 + '%';
            q('.m-pos').textContent = fmtTime(pos);
            if (Math.floor(pos / 1000) !== ariaSec) { ariaSec = Math.floor(pos / 1000); paintAria(pos); } // once a second, not every 250 ms
          } else if (media.app === 'Internet Radio') {
            const pos = mediaPosMs(media);
            q('.fill').style.width = media.playing ? '100%' : '0';
            q('.m-pos').textContent = fmtTime(pos);
          }
          return;
        }
        const m = media, a = m?.phone ? phoneAudio() : D.state?.audio; // the volume row follows the song shown
        vol.disabled = (!a || a.canControl === false);
        box.classList.toggle('volume-unavailable', (!a || a.canControl === false));
        q('.mute').disabled = (!a || a.canControl === false);
        box.classList.toggle('muted-on', !!a?.muted);
        if (a) {
          if (!volDragging) { vol.value = a.volume; paintVol(a.volume); }
        } else q('.vol-val').textContent = 'n/a';
        box.classList.toggle('idle', !m);
        box.classList.toggle('phone-song', !!m?.phone); // its own song needs no computer: the offline message stays off it
        q('.m-swap').hidden = !swapOn; // while the phone has a song, also when the computer shows nothing
        q('.m-swap').classList.toggle('phone', swapPhone);
        if (!m) {
          endScrub(false);
          box.classList.remove('playing');
          if (q('.m-app-name')) q('.m-app-name').textContent = tp('Media');
          if (sourceIcon) sourceIcon.replaceChildren();
          q('.m-title').textContent = t('w.nothingPlaying');
          q('.m-artist').textContent = t('w.playSomething');
          q('.fill').style.width = '0';
          q('.m-pos').textContent = q('.m-dur').textContent = '0:00';
          ariaSec = -1; paintAria(0); bar.setAttribute('aria-disabled', 'true');
          if (artId !== 0) { artId = 0; img.classList.remove('on'); setArtColor(null); }
          return;
        }
        box.classList.toggle('playing', m.playing);
        if (q('.m-app-name')) q('.m-app-name').textContent = niceApp(m.app) || tp('Media');
        if (sourceIcon) sourceIcon.innerHTML = sourceIcons[m.app] || '';
        q('.m-title').textContent = m.title || tp('Unknown track');
        const sourcePart = m.app ? tpv('on {source}', { source: niceApp(m.app) }) : m.album;
        q('.m-artist').textContent = [m.artist, sourcePart].filter(Boolean).join(', ') || '—';
        if (m.app === 'Internet Radio' && !(m.durMs > 0)) {
          q('.fill').style.width = m.playing ? '100%' : '0';
          q('.m-pos').textContent = fmtTime(m.posMs || 0);
          q('.m-dur').textContent = m.playing ? tp('LIVE') : '0:00';
        } else {
          q('.m-dur').textContent = fmtTime(m.durMs);
        }
        // the slider's range and value for assistive technology (its maximum defaults to 100 without this)
        if (m.durMs > 0) {
          bar.setAttribute('aria-valuemax', Math.max(1, Math.round(m.durMs / 1000)));
          bar.setAttribute('aria-disabled', String(!m.canSeek));
          if (media && !scrub) { ariaSec = Math.floor(nowMs() / 1000); paintAria(nowMs()); }
        } else {
          // no known length (a live stream): no range to move on, and nothing left over from the song before
          bar.setAttribute('aria-valuemax', '0');
          bar.setAttribute('aria-disabled', 'true');
          ariaSec = -1; paintAria(0);
        }
        if (m.artId !== artId) {
          artId = m.artId;
          const phoneArt = m.artId && m.phone ? phoneMediaArt(m.artId) : '';
          if (phoneArt || (m.artId && !m.phone)) img.src = phoneArt || `${API}/art?id=${m.artId}`;
          else { img.classList.remove('on'); setArtColor(null); }
        }
      },
      destroy() { endScrub(false); cancelVolumeDrag(); },
    };
  },
};

// KPI series colours: the dot at full strength, the chart with its gradient
const KPI_VAR = { cpu: '--kpi-cpu', gpu: '--kpi-gpu', ram: '--kpi-ram', net: '--kpi-net', down: '--kpi-net', cputemp: '--kpi-temp', gputemp: '--kpi-temp', hotspot: '--kpi-temp' };
const kpiColor = (key) => `var(${KPI_VAR[key] || '--data'})`;
const kpiMinRange = (key) => (key === 'ram' ? 2 : key === 'net' || key === 'down' ? 0 : key === 'cputemp' || key === 'gputemp' ? 5 : 12);
const CHART_GRAD = {
  cpu: ['--accent-blue', '--accent-violet'],
  ram: ['--accent-alt', '--accent-alt'],
  gpu: ['--accent-violet', '--accent-cyan'],
  vram: ['--accent-blue', '--accent-violet'],
  gpuclock: ['--accent-violet', '--accent-cyan'],
  net: ['--accent-cyan', '--accent-blue'],
  down: ['--accent-cyan', '--accent-blue'],
  up: ['--accent-blue', '--accent-violet'],
  ping: ['--accent-cyan', '--accent-blue'],
  gputemp: ['--accent-orange', '--accent-red'],
  cputemp: ['--accent-orange', '--accent-red'],
  hotspot: ['--accent-orange', '--accent-red'],
  gpupower: ['--accent-green', '--accent-cyan'],
  cpupower: ['--accent-green', '--accent-cyan'],
};
const chartGradFor = (key) => CHART_GRAD[key] || ['--accent-blue', '--accent-violet'];
const chartPeakFmt = (m, s) => {
  if (m.rate) return (v) => fmtRate(v).join(' ');
  const unitRaw = typeof m.unit === 'function' ? m.unit(s) : m.unit;
  const unit = tp(unitRaw || '');
  if (m.fmt) return (v) => `${m.fmt(v)}${unit ? ' ' + unit : ''}`;
  return (v) => `${Math.round(v)}${unit === '%' ? '%' : unit ? ' ' + unit : ''}`;
};
const ringGradStops = (pct) => {
  const n = Number(pct);
  if (Number.isFinite(n) && n >= 90) return ['var(--accent-red)', 'var(--accent-red-end)'];
  if (Number.isFinite(n) && n >= 70) return ['var(--accent-orange)', 'var(--accent-orange-end)'];
  return ['var(--accent-blue)', 'var(--accent-violet)'];
};
// cleanCpu ("Intel(R) Core(TM) i7-9750H CPU @ 2.60GHz" → "i7-9750H") lives in main.js: one cleaner for every card

W.stat = {
  needs: ['state'],
  create(box, { o }) {
    const m = METRICS[o.metric] || METRICS.cpu;
    const title = o.metric === 'ram' ? t('w.memory') : tp(m.label);
    const lbl = h('span', 't-label metric-label', title);
    const head = h('div', 'metric-head', lbl);
    const val = h('b', 'st-val metric-num', '—'), unit = h('small', 'metric-unit'), sub = h('div', 't-sub metric-note', ' ');
    const valRow = h('div', 't-val metric-val', val, unit);
    const valBlock = h('div', 'stat-top', valRow, sub);
    const canvas = h('canvas', 'stat-chart');
    const chartWrap = h('div', 'stat-chart-wrap', canvas);
    const body = h('div', 'stat-body', valBlock, chartWrap);
    box.append(head, body);
    const baseColor = kpiColor(o.metric);
    box.style.setProperty('--kpi', baseColor);
    if (o.metric === 'cpu' || o.metric === 'ram') bindProcessLink(box, o.metric === 'cpu' ? 'cpu' : 'mem');
    let lastState = null;
    const renderChart = () => {
      if (!lastState) return;
      const hKey = m.hist || o.metric;
      const seriesData = hist[hKey] || hist.cpu;
      chart(canvas, [{
        data: seriesData,
        max: m.max(lastState) || 100,
        grad: chartGradFor(o.metric),
        peakFmt: chartPeakFmt(m, lastState),
      }], { grid: true, peak: true, seq: histVer });
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => renderChart()) : null;
    ro?.observe(chartWrap);
    return {
      update() {
        const s = D.state;
        if (!s) return;
        lastState = s;
        const [v, u] = metricText(m, s);
        const raw = m.val(s);
        const pctVal = m.pct?.(s);
        const unitRaw = typeof m.unit === 'function' ? m.unit(s) : m.unit;
        const isPctMetric = m.pct != null || unitRaw === '%';
        const rawRingPct = pctVal != null ? pctVal : (raw == null ? 0 : (Number(raw) / ((m.max?.(s)) || 100)) * 100);
        const ringPct = Number.isFinite(Number(rawRingPct)) ? Math.max(0, Math.min(100, Number(rawRingPct))) : 0;
        let sigCol = baseColor;
        if (isPctMetric && raw != null) {
          sigCol = ringThresholdColor(ringPct, baseColor);
        } else if (m.hot && raw != null) {
          sigCol = Number(raw) > m.hot[1] ? 'var(--signal)' : Number(raw) > m.hot[0] ? 'var(--warning)' : baseColor;
        }
        box.classList.toggle('is-critical', sigCol === 'var(--signal)');
        box.classList.toggle('is-warn', sigCol === 'var(--warning)');
        if (!m.rate && raw != null && Number.isFinite(Number(raw))) {
          tweenValue(val, Number(raw), (n) => (m.fmt ? m.fmt(n) : String(Math.round(n))));
        } else {
          val.textContent = v;
        }
        unit.textContent = u;
        sub.replaceChildren(h('bdi', null, o.metric === 'cpu'
          ? [cleanCpu(s.pc?.cpuName), s.pc?.cpuTemp != null ? `${Math.round(s.pc.cpuTemp)}°C` : ''].filter(Boolean).join(' · ')
          : o.metric === 'ram' && s.pc?.ramTotalGb
            ? t('w.ramOf', { used: r1(s.pc.ramUsedGb), total: Math.round(s.pc.ramTotalGb) })
            : m.sub?.(s) || ' '));
        renderChart();
      },
      destroy() {
        ro?.disconnect();
      },
    };
  },
};

W.computer = {
  needs: ['state'],
  create(box) {
    const hostSub = h('span', 'tile-sub');
    const header = h('div', 'tile-header', h('span', 'tile-title', tp('Computer')), hostSub);
    const grid = h('div', 'comp-grid');
    const keys = ['cpu', 'gpu', 'ram', 'net'];
    const NAMES = { cpu: 'CPU', gpu: 'GPU', ram: 'Memory', net: 'Network' };
    const cells = keys.map((key) => {
      const m = METRICS[key];
      const nameEl = h('span', 'metric-label', key === 'ram' ? t('w.memory') : tp(NAMES[key]));
      const noteEl = h('div', 'metric-note', '');
      const numEl = h('span', 'metric-num', '—');
      const unitEl = h('span', 'metric-unit', '');
      const sparkEl = h('div', 'spark-wrap');
      const cell = h('div', 'comp-cell',
        h('div', 'metric-head', nameEl),
        h('div', 'metric-readout', h('div', 'metric-val', numEl, unitEl), noteEl),
        sparkEl);
      cell.style.setProperty('--kpi', kpiColor(key));
      if (key === 'cpu' || key === 'ram') bindProcessLink(cell, key === 'cpu' ? 'cpu' : 'mem');
      grid.append(cell);
      return { key, m, cell, nameEl, noteEl, numEl, unitEl, sparkEl };
    });
    box.append(header, grid);
    return {
      update() {
        const s = D.state;
        if (!s) return;
        hostSub.textContent = s.host || '';
        for (const c of cells) {
          const [v, u] = metricText(c.m, s);
          const raw = c.m.val(s);
          const pctVal = c.m.pct?.(s);
          const isCrit = (c.key === 'cpu' && Number(raw) > 90) || (c.key === 'ram' && Number(pctVal) > 90);
          c.cell.classList.toggle('is-critical', isCrit);
          if (!c.m.rate && raw != null && Number.isFinite(Number(raw))) {
            tweenValue(c.numEl, Number(raw), (n) => (c.m.fmt ? c.m.fmt(n) : String(Math.round(n))));
          } else {
            c.numEl.textContent = v;
          }
          c.unitEl.textContent = u;
          c.noteEl.textContent = c.key === 'cpu'
            ? [cleanCpu(s.pc?.cpuName), s.pc?.cpuTemp != null ? `${Math.round(s.pc.cpuTemp)}°C` : ''].filter(Boolean).join(', ')
            : c.key === 'ram' && s.pc?.ramTotalGb
              ? t('w.ramOf', { used: r1(s.pc.ramUsedGb), total: Math.round(s.pc.ramTotalGb) })
              : c.m.sub?.(s) || '';
          const hKey = c.m.hist || c.key;
          updateSparkSvg(c.sparkEl, hist[hKey] || hist.cpu, isCrit, c.key === 'net' ? hist.up : null, kpiColor(c.key), kpiMinRange(c.key));
        }
      },
    };
  },
};

W.gauge = {
  needs: ['state'],
  create(box, { o }) {
    const m = METRICS[o.metric] || METRICS.cpu;
    box.style.setProperty('--q', color(m.color));
    const dial = h('div', 'g-dial'), pct = h('div', 'g-val'), sub = h('div', 'g-sub');
    box.append(dial, h('div', 'g-label', tp(m.label)), sub);
    dial.append(pct);
    if (o.metric === 'cpu' || o.metric === 'ram') bindProcessLink(box, o.metric === 'cpu' ? 'cpu' : 'mem');
    let svg = null;
    dial.insertAdjacentHTML('afterbegin', ringSvg(0));
    svg = dial.firstElementChild;
    return {
      update() {
        const s = D.state;
        if (!s) return;
        const raw = m.pct ? m.pct(s) : m.val(s);
        const p = raw == null ? 0 : (raw / (m.pct ? 100 : m.max(s))) * 100;
        const unitRaw = typeof m.unit === 'function' ? m.unit(s) : m.unit;
        const isPct = m.pct != null || unitRaw === '%';
        const col = m.hot
          ? (raw > m.hot[1] ? 'var(--signal)' : raw > m.hot[0] ? 'var(--warning)' : 'var(--q)')
          : (isPct ? ringThresholdColor(p, 'var(--q)') : 'var(--q)');
        dial.style.setProperty('--qc', col);
        updateRingSvg(svg, p);
        const [v, u] = metricText(m, s);
        pct.replaceChildren(v, h('small', null, u));
        sub.replaceChildren(h('bdi', null, m.sub?.(s) || ''));
      },
    };
  },
};

W.chart = {
  needs: ['state'],
  create(box, { o }) {
    const requested = Array.isArray(o.metrics) && o.metrics.length ? o.metrics : ['cpu'];
    const known = k => Object.prototype.hasOwnProperty.call(METRICS, k);
    const keys = requested.filter(known);
    const missing = [...new Set(requested.filter(k => typeof k === 'string' && !known(k)))].join(', ');
    if (!keys.length) keys.push('cpu');
    const single = keys.length === 1 ? METRICS[keys[0]] : null;
    const isNet = keys.every((k) => k === 'down' || k === 'up');
    const label = single ? tp(single.name) : isNet ? tp('Network') : keys.map((k) => tp(METRICS[k].name)).join(', ');
    const baseCol = CHART_GRAD[keys[0]]?.[0] || (single || METRICS[keys[0]]).color;
    box.style.setProperty('--c', baseCol.startsWith('--') ? `var(${baseCol})` : baseCol);
    const head = h('div', 's-head', h('span', 's-label', label), h('span', 's-name', ''));
    const main = h('div', 's-main');
    const canvas = h('canvas');
    box.append(head, main, canvas);
    if (missing) {
      const message = t('w.chartUnknownMetrics', { metrics: missing });
      const note = h('div', 'chart-missing', message);
      note.title = message;
      box.append(note);
    }
    if (keys.includes('cpu') || keys.includes('ram')) bindProcessLink(box, keys.includes('cpu') ? 'cpu' : 'mem');
    let lastState = null;
    const renderChart = () => {
      if (!lastState) return;
      chart(canvas, keys.map((k, i) => ({
        data: hist[METRICS[k].hist || k],
        max: METRICS[k].max(lastState),
        grad: chartGradFor(k),
        peakFmt: chartPeakFmt(METRICS[k], lastState),
        dots: i === 0,
        peak: i === 0,
        strokeU: i === 0 ? 3 : 2.2,
        glowU: i === 0 ? 9 : 7,
        glowAlpha: i === 0 ? 0.22 : 0.14,
        areaAlpha: i === 0 ? 0.28 : 0.12,
        endU: i === 0 ? 5 : 4,
      })), { grid: true, peak: true, seq: histVer });
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => renderChart()) : null;
    ro?.observe(canvas);
    return {
      update() {
        const s = D.state;
        if (!s) return;
        lastState = s;
        if (single) {
          const [v, u] = metricText(single, s);
          main.replaceChildren(h('b', null, v), h('small', null, u), h('span', 'chips', single.sub?.(s) ? h('span', 'chip', h('bdi', null, single.sub(s))) : ''));
          head.lastChild.textContent = single.title?.(s) || '';
        } else {
          main.replaceChildren(...keys.map((k) => {
            const mm = METRICS[k];
            const [v, u] = metricText(mm, s);
            // ↓ and ↑ stand beside the values at 26u secondary; a named series keeps its small label
            const label = k === 'down' || k === 'up' ? h('span', 'multi-mark', k === 'down' ? '↓' : '↑') : tp(mm.label);
            const e = h('span', 'multi', label, h('b', null, v + ' ' + u));
            const cTok = CHART_GRAD[k]?.[0] || mm.color;
            e.style.color = cTok.startsWith('--') ? `var(${cTok})` : cTok;
            return e;
          }));
          head.lastChild.textContent = isNet && s.ping ? tpv('Ping {ms} · loss {loss}%', { ms: s.ping.ms != null ? Math.round(s.ping.ms) + ' ' + tp('ms') : '—', loss: s.ping.lossPct }) : '';
        }
        renderChart();
      },
      destroy() {
        ro?.disconnect();
      },
    };
  },
};

W.meters = {
  needs: ['state'],
  create(box) {
    box.style.setProperty('--c', 'var(--accent-blue)');
    const up = h('span', 's-name');
    const list = h('div', 'meters');
    box.append(h('div', 's-head', h('span', 's-label', t('w.memory')), up), list);
    bindProcessLink(box, 'mem');
    const cache = new Map();
    const getEntry = (id) => {
      if (cache.has(id)) return cache.get(id);
      const numEl = h('span', 'meter-pct-num', '0');
      const pctEl = h('div', 'meter-pct', numEl, h('span', 'meter-pct-unit', '%'));
      const nameEl = h('div', 'meter-name');
      const subEl = h('div', 'meter-sub');
      const ring = h('div', 'ai-seg meter-seg', h('i', 'ai-seg-fill'));
      const el = h('div', 'meter-item', h('div', 'meter-top', nameEl, pctEl), ring, subEl);
      const entry = { id, el, ring, svg: null, numEl, nameEl, subEl };
      cache.set(id, entry);
      return entry;
    };
    let lastIds = '';
    return {
      update() {
        const pc = D.state?.pc;
        if (!pc) return;
        const s = pc.uptimeSec, d = Math.floor(s / 86400), hr = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
        up.textContent = tp('Up ') + (d ? t('time.dH', { d, h: hr }) : hr ? t('time.hMin', { h: hr, m }) : t('time.min', { m }));
        const specs = [
          {
            id: 'ram',
            name: tp('RAM'),
            sub: `${r1(pc.ramUsedGb)} / ${Math.round(pc.ramTotalGb)} ${tp('GB')}`,
            pct: pc.ramTotalGb ? (pc.ramUsedGb / pc.ramTotalGb) * 100 : 0,
            color: 'var(--accent-alt)',
          },
        ];
        const gpus = gpusOf(D.state);
        gpus.forEach((g, idx) => {
          const gm = gpuMem(g);
          if (!gm) return;
          specs.push({
            id: `gpu:${idx}`,
            name: gm.label === 'VRAM' ? 'VRAM' : 'GPU',
            sub: `${r1(gm.used)} / ${Math.round(gm.total)} ${tp('GB')}`,
            pct: gm.total ? (gm.used / gm.total) * 100 : 0,
            color: 'var(--kpi-cpu-from)',
          });
        });
        for (const dk of (pc.disks || [])) {
          const dpct = dk.totalGb ? (dk.usedGb / dk.totalGb) * 100 : 0;
          specs.push({
            id: `disk:${dk.name}`,
            name: dk.name === '/' ? tp('DISK') : dk.name,
            sub: dk.usedGb != null && dk.totalGb != null ? `${r1(dk.usedGb)} / ${Math.round(dk.totalGb)} ${tp('GB')}` : `${Math.round(dpct)}%`,
            pct: dpct,
            color: 'var(--kpi-net-from)',
          });
        }
        const idsKey = specs.map((x) => x.id).join('|');
        if (idsKey !== lastIds) {
          lastIds = idsKey;
          const rows = Math.max(1, Math.ceil(specs.length / 2));
          list.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
          list.style.setProperty('--mcount', String(specs.length));
          list.replaceChildren(...specs.map((x) => getEntry(x.id).el));
        }
        for (const x of specs) {
          const entry = getEntry(x.id);
          const clamped = Math.max(0, Math.min(100, Number(x.pct) || 0));
          const ringCol = ringThresholdColor(clamped, x.color);
          entry.el.classList.toggle('is-critical', ringCol === 'var(--signal)');
          entry.el.classList.toggle('is-warn', ringCol === 'var(--warning)');
          entry.ring.style.setProperty('--ring-color', ringCol);
          entry.ring.style.setProperty('--pct', String(clamped / 100));
          entry.numEl.textContent = String(Math.round(clamped));
          entry.nameEl.textContent = x.name;
          entry.subEl.textContent = x.sub;
        }
      },
    };
  },
};

const AI_MARKS = {
  claude: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/></svg>',
  codex: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8 8l-4 4 4 4M13.5 6.5l-3 11M16 8l4 4-4 4"/></svg>',
  antigravity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5L14.2 9.8L20.5 12L14.2 14.2L12 20.5L9.8 14.2L3.5 12L9.8 9.8Z"/></svg>',
  grok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M7.5 16.5L16.5 7.5"/></svg>',
  cursor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><polygon points="12 3 20 12 12 21 4 12 12 3"/></svg>',
};

W.quotas = {
  needs: ['quotas', 'push', 'tick', 'work'],
  /**
   * Creates the AI usage widget as separate single-ring blocks per limit plus Hermes status.
   */
  create(box, { o }) {
    const tokens = (n) => n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
    const subHdr = h('span', 'tile-sub');
    const hdr = h('div', 'tile-header', h('span', 'tile-title', tp('AI usage')), subHdr);
    const table = h('div', 'ai-table');
    box.append(hdr, table);
    let last = 0;
    let offset = 0;
    let lastRotate = Date.now();
    let lastHermesFresh = null;
    let isCompact = false;
    let isWide = false;
    const firstSeenRows = new Set();
    const lastPct = new Map();
    const blockCache = new Map();
    const sess = o.sessions === true ? W.sessions.create(h('div')) : null;

    const isRotateEnabled = () => {
      if (o.rotate !== undefined && o.rotate !== null) return !!o.rotate;
      if (cfg.codexBar?.rotate !== undefined && cfg.codexBar?.rotate !== null) return !!cfg.codexBar.rotate;
      return true;
    };

    const getPageSize = () => {
      if (o.pageSize !== undefined && o.pageSize !== null && o.pageSize !== '') {
        const n = Number(o.pageSize);
        return Number.isFinite(n) ? Math.max(0, Math.min(6, Math.floor(n))) : 3;
      }
      return cfg.codexBar?.pageSize ?? 3;
    };

    const getRotateInterval = () => {
      if (!isRotateEnabled()) return 0;
      if (o.rotateInterval !== undefined && o.rotateInterval !== null && o.rotateInterval !== '') {
        const n = Number(o.rotateInterval);
        return Number.isFinite(n) ? Math.max(2, Math.min(300, n)) : 8;
      }
      return cfg.codexBar?.rotateInterval ?? 8;
    };

    const getProviders = () => providersFor(o);
    const isOverviewEnabled = () => o.showOverview === true;

    const getItems = () => {
      const want = getProviders();
      const items = quotaProviders().filter((p) => quotaWanted(want, p.id));
      if (isOverviewEnabled() && D.quotas?.overview) {
        return [{ id: '__overview__', isOverview: true, overview: D.quotas.overview }, ...items];
      }
      return items;
    };

    const fmtCurrency = (amount, code = 'USD') => {
      const n = Number(amount || 0);
      const cur = (code || 'USD').toUpperCase();
      try { return new Intl.NumberFormat(LOCALE, { style: 'currency', currency: cur }).format(n); }
      catch (_) { return `${cur === 'USD' ? '$' : cur + ' '}${n.toFixed(2)}`; }
    };

    const syncMode = () => {
      const w = table.clientWidth;
      const ht = table.clientHeight;
      if (!w || !ht) return false;
      const phonePortrait = (window.innerWidth < 700 && window.innerHeight > window.innerWidth) || window.innerHeight > window.innerWidth * 1.1;
      let nextCompact = false, nextWide = false;
      if (!phonePortrait) {
        const u = window.innerHeight < 520 && window.innerWidth >= window.innerHeight
          ? (window.innerHeight / 540)
          : (Math.min(window.innerWidth / 1920, window.innerHeight / 1200) || 1);
        const uw = w / u;
        const uh = ht / u;
        nextCompact = uh < 620 && uw / uh > 1.35;
        nextWide = !nextCompact && uw >= 1200;
      }
      const changed = nextCompact !== isCompact || nextWide !== isWide;
      isCompact = nextCompact;
      isWide = nextWide;
      table.classList.toggle('is-compact', isCompact);
      table.classList.toggle('is-wide', isWide);
      table.classList.toggle('is-bars', bars);
      table.classList.toggle('is-home', o.sessions !== true);
      return changed;
    };

    const getOverviewEntry = () => {
      const id = '__overview__';
      if (blockCache.has(id)) return blockCache.get(id);
      const mark = aiBrandMark('', 'ai-mark');
      mark.replaceChildren(icon('chart-column'));
      const planEl = h('div', 'ai-brand-plan');
      const headEl = h('div', 'ai-block-head', mark, h('div', 'ai-brand-name', tp('Overview')), planEl);
      const valEl = h('div', 'ai-overview-val');
      const ringEl = h('div', 'ai-ring ai-overview-ring', valEl);
      const ringWrap = h('div', 'ai-ring-wrap', ringEl);
      const subEl = h('div', 'ai-week-label');
      const countEl = h('div', 'ai-reset-at');
      const metaEl = h('div', 'ai-meta', subEl, h('div', 'ai-reset', countEl));
      const el = h('div', 'ai-block q-overview-card', headEl, ringWrap, metaEl);
      const entry = { id, kind: 'overview', el, planEl, valEl, subEl, countEl };
      blockCache.set(id, entry);
      return entry;
    };

    const updateOverviewEntry = (entry, ov) => {
      const days = ov.windowDays || 30;
      const count = ov.providerCount ?? (ov.subscriptions || []).length;
      entry.valEl.textContent = fmtCurrency(ov.totalCost, ov.currencyCode);
      entry.planEl.textContent = tpv('{n}-day spend', { n: days });
      entry.subEl.textContent = `${tp('Recorded tokens')}: ${tokens(ov.totalTokens || 0)}`;
      entry.countEl.textContent = `${count} ${count === 1 ? tp('provider') : tp('providers')}`;
    };

    const bars = true;
    const makeRingSlot = () => {
      const numSpan = h('span', 'ai-pct-num', '0');
      const unitSpan = h('span', 'ai-pct-unit', '%');
      const valEl = h('div', 'ai-ring-val', numSpan, unitSpan);
      const captionEl = h('div', 'ai-ring-caption');
      const resetAtEl = h('span', 'ai-reset-at');
      const resetInEl = h('span', 'ai-reset-in');
      const resetEl = h('div', 'ai-reset', resetAtEl, resetInEl);
      if (bars) {
        const ringEl = h('div', 'ai-seg', h('i', 'ai-seg-fill'));
        const colEl = h('div', 'ai-ring-col', h('div', 'ai-slot-head', captionEl, valEl), ringEl, resetEl);
        return { colEl, ringEl, svg: null, valEl, numSpan, unitSpan, captionEl, resetAtEl, resetInEl, resetEl };
      }
      const ringEl = h('div', 'ai-ring');
      ringEl.appendChild(valEl);
      const ringWrap = h('div', 'ai-ring-wrap', ringEl);
      const colEl = h('div', 'ai-ring-col', ringWrap, captionEl, resetEl);
      return { colEl, ringEl, svg: null, valEl, numSpan, unitSpan, captionEl, resetAtEl, resetInEl, resetEl };
    };

    const cancelTween = (el) => {
      if (el?._tweenRaf) {
        cancelAnimationFrame(el._tweenRaf);
        el._tweenRaf = 0;
      }
    };

    const isWeeklyLimit = (lim) => (lim?.windowSec && lim.windowSec >= 5 * 86400) || /week/i.test(lim?.label || '');
    const isFiveHourLimit = (lim) => (lim?.windowSec && lim.windowSec <= 86400) || /5-?hour/i.test(lim?.label || '');

    const getProviderEntry = (id, key) => {
      if (blockCache.has(id)) return blockCache.get(id);
      const brandName = h('div', 'ai-brand-name');
      const planEl = h('div', 'ai-brand-plan');
      const sumEl = h('span', 'ai-block-sum');
      sumEl.hidden = true;
      const headEl = h('div', 'ai-block-head', aiBrandMark(key, 'ai-mark'), brandName, planEl, sumEl);
      const slots = [makeRingSlot(), makeRingSlot()];
      const ringsEl = h('div', 'ai-rings', slots[0].colEl, slots[1].colEl);
      const errorEl = h('div', 'ai-error');
      const paceEl = h('div', 'ai-pace');
      const sessEl = h('div', 'ai-sessions');
      const el = h('div', 'ai-block is-quota', headEl, ringsEl, errorEl, paceEl, sessEl);
      const entry = {
        id, kind: 'provider', el, headEl, brandName, planEl, sumEl, ringsEl, slots, errorEl, paceEl, sessEl,
      };
      blockCache.set(id, entry);
      return entry;
    };

    const updateSlot = (slot, providerId, idx, limit, caption, hasError, firstPaint) => {
      const pct = hasError ? 0 : Math.max(0, Math.min(100, Number(limit?.percent || 0)));
      const ringCrit = !hasError && pct >= 90;
      const ringWarn = !hasError && !ringCrit && pct >= 70;
      // the 5-hour limit is the accent colour, the weekly one moss: told apart at a glance
      const base = idx === 1 ? 'var(--accent-weekly)' : 'var(--accent-blue)';
      const ringCol = hasError ? 'var(--track)' : ringThresholdColor(pct, base);
      slot.ringEl.style.setProperty('--ring-color', ringCol);
      if (bars) {
        slot.ringEl.style.setProperty('--pct', String(pct / 100));
      } else {
        if (!slot.svg) {
          slot.ringEl.insertAdjacentHTML('afterbegin', ringSvg(pct, { r: 43, strokeWidth: 'calc(16 * var(--u))', grad: true }));
          slot.svg = slot.ringEl.querySelector('svg');
        } else {
          updateRingSvg(slot.svg, pct);
        }
        slot.ringEl.style.setProperty('--ring-start', ringCol);
        slot.ringEl.style.setProperty('--ring-end', ringCol);
      }
      slot.colEl.classList.toggle('is-error', hasError);
      slot.colEl.classList.toggle('is-critical', ringCrit);
      slot.colEl.classList.toggle('is-warn', ringWarn);

      if (hasError) {
        cancelTween(slot.numSpan);
        slot.numSpan.textContent = '—';
        slot.unitSpan.textContent = '';
        lastPct.delete(`${providerId}:${idx}`);
      } else {
        const shownPct = Math.round(pct);
        const pctKey = `${providerId}:${idx}`;
        slot.unitSpan.textContent = '%';
        tweenValue(slot.numSpan, shownPct, null, { from: lastPct.has(pctKey) ? lastPct.get(pctKey) : 0, initialDuration: firstPaint ? 600 : 400 });
        lastPct.set(pctKey, shownPct);
      }

      slot.captionEl.textContent = caption;
      const resetParts = !hasError && limit?.resetsAt ? fmtResetParts(limit.resetsAt) : null;
      slot.resetAtEl.textContent = resetParts ? `${String(resetParts.at).trimEnd()},` : '';
      slot.resetInEl.textContent = resetParts ? ` ${resetParts.inText}` : '';
      slot.resetEl.hidden = !resetParts;
    };

    const updateProviderEntry = (entry, p) => {
      const limits = Array.isArray(p.limits) ? p.limits : [];
      const hasError = !!p.error || !limits.length;
      const firstPaint = !firstSeenRows.has(p.id);
      firstSeenRows.add(p.id);

      entry.brandName.textContent = p.name || '';
      entry.planEl.textContent = p.plan || '';
      entry.el.classList.toggle('is-error', hasError);

      const cap5h = t(isCompact ? 'quota.limit5hShort' : 'quota.limit5h');
      const capWeekly = t(isCompact ? 'quota.limitWeeklyShort' : 'quota.limitWeekly');
      const single = !hasError && limits.length === 1;
      entry.ringsEl.classList.toggle('is-single', single);
      entry.slots[1].colEl.hidden = single;

      if (hasError) {
        updateSlot(entry.slots[0], p.id, 0, null, cap5h, true, firstPaint);
        updateSlot(entry.slots[1], p.id, 1, null, capWeekly, true, firstPaint);
        entry.errorEl.textContent = p.error || tp('Not signed in');
        entry.errorEl.hidden = false;
        entry.paceEl.textContent = '';
        entry.paceEl.hidden = true;
        entry.paceEl.classList.remove('is-limit');
        return;
      }

      if (single) {
        const l0 = limits[0];
        const cap0 = isWeeklyLimit(l0) ? capWeekly : isFiveHourLimit(l0) ? cap5h : quotaText(l0.label || '');
        updateSlot(entry.slots[0], p.id, 0, l0, cap0, false, firstPaint);
        cancelTween(entry.slots[1].numSpan);
        lastPct.delete(`${p.id}:1`);
      } else {
        updateSlot(entry.slots[0], p.id, 0, limits[0], cap5h, false, firstPaint);
        updateSlot(entry.slots[1], p.id, 1, limits[1], capWeekly, false, firstPaint);
      }

      entry.errorEl.textContent = '';
      entry.errorEl.hidden = true;

      const pace0 = limits[0]?.resetsAt ? paceInfo(limits[0]) : null;
      const pace1 = limits[1]?.resetsAt ? paceInfo(limits[1]) : null;
      const pace = pace0?.cls === 'over' ? pace0 : pace1?.cls === 'over' ? pace1 : (pace0 || pace1);
      entry.paceEl.classList.toggle('is-limit', pace?.cls === 'over' && !pace?.when);
      if (pace && pace.text) {
        entry.paceEl.hidden = false;
        if (pace.when) {
          const parts = String(pace.text).split(pace.when);
          entry.paceEl.replaceChildren(parts[0], h('span', 'ai-pace-when', pace.when), parts.slice(1).join(pace.when));
        } else {
          entry.paceEl.textContent = String(pace.text);
        }
      } else {
        entry.paceEl.textContent = '';
        entry.paceEl.hidden = true;
      }
    };

    const readHermesStatus = () => {
      const rawItem = Object.prototype.hasOwnProperty.call(D.push || {}, 'hermes') ? D.push.hermes : null;
      const exp = rawItem?.expiresAt != null ? Number(rawItem.expiresAt) : null;
      const expMs = exp != null && Number.isFinite(exp) ? (exp < 1e12 ? exp * 1000 : exp) : null;
      const expired = !rawItem
        || (expMs != null && Date.now() > expMs)
        || (rawItem.at != null && Date.now() - Number(rawItem.at) > 65_000);
      const data = !expired && rawItem?.data && typeof rawItem.data === 'object' ? rawItem.data : null;
      const rawState = String(data?.state || '').toLowerCase();
      const state = rawState === 'working' ? 'working' : rawState === 'running' ? 'running' : 'off';
      return {
        fresh: !expired,
        state,
        model: state === 'off' ? '' : String(data?.model || '').trim(),
        provider: state === 'off' ? '' : String(data?.provider || '').trim(),
      };
    };

    const getHermesEntry = () => {
      const id = '__hermes__';
      if (blockCache.has(id)) return blockCache.get(id);
      const mark = aiBrandMark('hermes', 'ai-mark');
      const logo = h('img', 'hermes-logo');
      logo.src = 'brand/hermes.png';
      logo.alt = '';
      mark.replaceChildren(logo);
      const headEl = h('div', 'ai-block-head', mark, h('div', 'ai-brand-name', 'Hermes'));
      const stateEl = h('span', 'ai-state-text', t('hermes.off'));
      const modelEl = h('div', 'ai-hermes-model');
      const providerEl = h('div', 'ai-hermes-provider');
      const metaEl = h('div', 'ai-hermes-meta', modelEl, providerEl);
      const ringEl = h('div', 'ai-seg', h('i', 'ai-seg-fill'));
      const col = h('div', 'ai-ring-col', h('div', 'ai-slot-head', h('div', 'ai-ring-caption', modelEl), h('div', 'ai-ring-val is-state', stateEl)), ringEl);
      const el = h('div', 'ai-block is-hermes', headEl, h('div', 'ai-rings is-single', col));
      const entry = { id, kind: 'hermes', el, ringEl, stateEl, modelEl, providerEl, metaEl };
      blockCache.set(id, entry);
      return entry;
    };

    const updateHermesEntry = (entry) => {
      const st = readHermesStatus();
      lastHermesFresh = st.fresh;
      const ringCol = st.state === 'working' ? 'var(--accent-green)' : st.state === 'running' ? 'var(--accent-blue)' : 'var(--track)';
      entry.ringEl.style.setProperty('--ring-color', ringCol);
      entry.ringEl.style.setProperty('--pct', st.state === 'off' ? '0' : '1');
      entry.el.classList.toggle('is-working', st.state === 'working');
      entry.el.classList.toggle('is-running', st.state === 'running');
      entry.el.classList.toggle('is-off', st.state === 'off');
      entry.stateEl.textContent = t(st.state === 'working' ? 'hermes.working' : st.state === 'running' ? 'hermes.on' : 'hermes.off');
      entry.modelEl.textContent = st.model;
    };

    let lastOrderKey = '';

    const render = () => {
      syncMode();
      subHdr.textContent = D.quotas ? tpv('Updated {time}', { time: fmtHM(new Date()) }) : '';
      const list = D.quotas ? getItems() : [];
      const ps = getPageSize();
      const needsPaging = isRotateEnabled() && ps > 0 && list.length > ps;
      if (offset >= list.length) offset = 0;

      let visible = list;
      if (needsPaging) {
        visible = [];
        for (let i = 0; i < ps; i++) visible.push(list[(offset + i) % list.length]);
      }

      const nodes = [];
      for (const p of visible) {
        if (p.isOverview) {
          const entry = getOverviewEntry();
          updateOverviewEntry(entry, p.overview);
          nodes.push(entry);
          continue;
        }
        const key = String(p.id || '').split('@')[0];
        const entry = getProviderEntry(p.id, key);
        updateProviderEntry(entry, p);
        nodes.push(entry);
      }

      if (o.sessions === true && sess) {
        const all = (D.work?.sessions || []).slice().sort((x, y) => (S_ORDER[x.status] ?? 9) - (S_ORDER[y.status] ?? 9) || y.since - x.since);
        const used = new Set();
        for (const n of nodes) {
          if (n.kind !== 'provider') continue;
          const key = String(n.id || '').split('@')[0];
          const mine = all.filter((x) => (x.tool || 'codex') === key);
          if (mine.length) used.add(key);
          n.sessEl.replaceChildren(...(mine.length ? [h('div', 'ai-sess-label', h('span', null, tp('Sessions')), h('span', 'ai-sess-count', String(mine.length)))] : []), ...mine.map((x) => sess.sessionRow(x)));
          const busy = mine.filter((x) => x.status === 'busy' || x.status === 'shell').length;
          const wait = mine.filter((x) => x.status === 'waiting').length;
          n.sumEl.textContent = [busy ? tpv('{n} working', { n: busy }) : '', wait ? tpv('{n} waiting', { n: wait }) : ''].filter(Boolean).join(' · ');
          n.sumEl.classList.toggle('is-wait', wait > 0);
          n.sumEl.hidden = !n.sumEl.textContent;
          n.el.classList.toggle('has-sessions', mine.length > 0);
        }
        const byTool = new Map();
        for (const x of all) { const k = x.tool || 'codex'; if (!used.has(k)) { if (!byTool.has(k)) byTool.set(k, []); byTool.get(k).push(x); } }
        if (byTool.size) {
          if (!blockCache.has('sess:other')) {
            const sEl = h('div', 'ai-sessions');
            const el = h('div', 'ai-block is-tool has-sessions', h('div', 'ai-block-head', h('div', 'ai-brand-name', tp('Other tools'))), sEl);
            blockCache.set('sess:other', { id: 'sess:other', kind: 'sessions', el, sEl });
          }
          const e = blockCache.get('sess:other');
          const kids = [];
          for (const [k, items] of byTool) {
            kids.push(h('div', 'ai-sess-group', aiBrandMark(k, 'ai-mark sm'), h('span', null, sess.toolTitle(k))), ...items.map((x) => sess.sessionRow(x)));
          }
          e.sEl.replaceChildren(...kids);
          nodes.push(e);
        }
      }
      if (o.hermes === true) {
        const hermes = getHermesEntry();
        updateHermesEntry(hermes);
        nodes.push(hermes);
      }

      const orderKey = nodes.map((n) => n.id).join('|');
      table.classList.toggle('is-hermes-tail-3', isWide && nodes.length === 3 && nodes[2].kind === 'hermes');
      table.classList.toggle('is-hermes-tail-5', isWide && nodes.length === 5 && nodes[4].kind === 'hermes');
      if (orderKey !== lastOrderKey) {
        lastOrderKey = orderKey;
        if (o.sessions === true) {
          // three bands: providers with limits, tools without limits, then Hermes as a slim strip
          const band = (cls, kinds) => {
            const els = nodes.filter((n) => kinds.includes(n.el.classList.contains('is-tool') ? 'tool' : n.kind)).map((n) => n.el);
            return els.length ? h('div', 'ai-band ' + cls, ...els) : null;
          };
          const foot = nodes.filter((n) => n.el.classList.contains('is-tool') || n.kind === 'hermes').map((n) => n.el);
          const qb = band('is-quota-band', ['provider', 'overview']);
          qb?.classList.toggle('is-many', nodes.filter((n) => n.kind === 'provider').length >= 3);
          table.replaceChildren(...[qb, foot.length ? h('div', 'ai-band is-foot-band', ...foot) : null].filter(Boolean));
        } else {
          table.replaceChildren(...nodes.map((n) => n.el));
        }
      }
    };

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      if (syncMode()) render();
    }) : null;
    ro?.observe(table);

    render();

    table.onclick = () => {
      const ps = getPageSize();
      const list = D.quotas ? getItems() : [];
      if (ps > 0 && list.length > ps) {
        offset = (offset + 1) % list.length;
        lastRotate = Date.now();
        render();
        haptic();
      }
    };

    const isStackPaused = () => box.closest('.w-stack')?.dataset.stackPaused === '1';

    return {
      update(kind) {
        if (kind === 'tick') {
          const sec = getRotateInterval();
          if (isStackPaused()) {
            lastRotate = Date.now();
          } else if (sec > 0 && D.quotas && Date.now() - lastRotate >= sec * 1000) {
            const ps = getPageSize();
            const list = getItems();
            if (ps > 0 && list.length > ps) {
              offset = (offset + 1) % list.length;
              lastRotate = Date.now();
              render();
            }
          }
          const hNow = readHermesStatus().fresh;
          if (o.hermes === true && lastHermesFresh !== null && hNow !== lastHermesFresh) render();
          if (Date.now() - last > 30_000) { last = Date.now(); render(); }
          return;
        }
        last = Date.now();
        render();
      },
      destroy() {
        ro?.disconnect();
      },
    };
  },
};

W.codexbar = W.quotas;

W.sessions = {
  needs: ['work', 'tick'],
  create(box) {
    const sum = h('span', 'w-sum');
    const list = h('div', 's-list', h('div', 'empty', t('sess.waitingData')));
    box.append(h('div', 'w-head', h('span', 's-label', t('w.sessions')), sum), list);
    box.style.setProperty('--c', '#d97757');
    const tokens = (n) => n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
    const statusText = (s) => s.status === 'busy' ? t('sess.working') : s.status === 'waiting' ? t('sess.waiting') : s.status === 'shell' ? t('sess.shell') : s.status === 'completed' ? t('sess.completed') : s.status === 'failed' ? t('sess.failed') : s.status === 'stopped' ? t('sess.stopped') : s.status === 'unknown' ? tp('unknown') : s.outcome === 'completed' ? t('sess.completed') : s.outcome === 'failed' ? t('sess.failed') : s.outcome === 'aborted' ? t('sess.aborted') : t('sess.idle');
    // The tool each session comes from: one glyph in the list, a glyph and a name in the details panel.
    const toolIcon = (tool) => tool === 'claude' ? '✳' : tool === 'codex' ? '◎' : tool === 'cursor' ? '◆' : tool === 'opencode' ? '◈' : tool === 'antigravity' ? Q_STYLE.antigravity.logo : tool === 'grok' ? Q_STYLE.grok.logo : tool === 'workbuddy' ? '❖' : tool === 'pi' ? 'π' : tool === 'gentle-shell' ? '❯' : '◎';
    const toolTitle = (tool) => tool === 'claude' ? 'Claude Code' : tool === 'codex' ? 'Codex' : tool === 'cursor' ? 'Cursor' : tool === 'opencode' ? 'OpenCode' : tool === 'antigravity' ? 'Antigravity' : tool === 'grok' ? 'Grok' : tool === 'workbuddy' ? 'WorkBuddy' : tool === 'pi' ? 'Pi' : tool === 'gentle-shell' ? 'Gentle Shell' : 'Codex';
    const ageText = (since) => Date.now() - since < 60_000 ? 'just now' : shortDur(Date.now() - since) + ' ago';
    // A session's title is the main label and the project folder goes under it: Claude Code sends it only while
    // Settings › Claude Code › "Show session titles on the phone" is on, OpenCode only while "Show OpenCode session
    // titles" is on, and Antigravity only while "Show Antigravity chat titles on the phone" is on; without a title
    // the folder is the label, as before.
    const titleOf = (s) => s.title || s.project || s.name;
    const folderOf = (s) => (s.title ? s.project : '');
    // A Claude Code chat's recent steps, last exchange and message list. The agent sends them only when Settings › Claude Code
    // › "Show the conversation on the phone" is on. Returns the function that stops the refresh.
    const conversationSection = (panel, s) => {
      const box = h('div', 'session-conv');
      panel.append(box);
      let data = null, expanded = false, gone = false, asked = 0, applied = 0;
      let labels = []; // the time label of each step on screen, so they can move on without drawing everything again
      const stepAge = (st) => (st.running ? (st.at ? 'running ' + shortDur(Date.now() - st.at) : 'running') : st.at ? ageText(st.at) : '');
      const refreshLabels = () => { for (const [el, st] of labels) el.textContent = stepAge(st); };
      const toolName = (n) => n.startsWith('mcp__') ? n.slice(5).replace(/__/g, ' › ') : n;
      const clip = (text, n) => text.length > n ? text.slice(0, n) + '…' : text;
      const message = (m, full) => h('div', 'conv-msg ' + m.role,
        h('span', 'conv-who', m.role === 'user' ? tp('You') : 'Claude'),
        h('div', full ? 'conv-text' : 'conv-text clamp', full ? m.text : clip(m.text, 500)));
      const render = () => {
        const prevList = box.querySelector('.conv-list');
        // a list read to its end follows the chat as new messages come in; one scrolled back stays where it is (#460)
        const atEnd = !prevList || prevList.scrollHeight - prevList.scrollTop - prevList.clientHeight < 24;
        const top = prevList && !atEnd ? prevList.scrollTop : null;
        labels = [];
        if (!data.enabled) {
          box.replaceChildren(h('p', 'session-note', tp('The conversation is off. Turn it on in Settings › Claude Code › Show the conversation on the phone.')));
          return;
        }
        const messages = data.messages || [], steps = data.steps || [];
        const kids = [];
        if (steps.length) {
          kids.push(h('div', 'conv-h', tp('Recent steps')));
          for (const st of [...steps].reverse().slice(0, 6)) {
            const age = h('span', 'cs-a', stepAge(st));
            labels.push([age, st]);
            kids.push(h('div', 'conv-step' + (st.running ? ' on' : ''), h('span', 'cs-t', toolName(st.tool)), h('span', 'cs-d', st.detail || ''), age));
          }
        }
        if (!messages.length) kids.push(h('p', 'session-note', tp('No messages yet.')));
        else if (expanded) {
          kids.push(h('div', 'conv-h', tp('Conversation')), h('div', 'conv-list', messages.map((m) => message(m, true))));
        } else {
          const lastOf = (role) => [...messages].reverse().find((m) => m.role === role);
          kids.push(h('div', 'conv-h', tp('Last exchange')));
          for (const m of [lastOf('user'), lastOf('assistant')]) if (m) kids.push(message(m, false));
        }
        if (messages.length) {
          const toggle = h('button', 'conv-toggle', expanded ? tp('Hide the conversation') : tpv('Show the conversation ({n})', { n: messages.length }));
          toggle.type = 'button';
          toggle.addEventListener('click', () => { haptic(); expanded = !expanded; render(); });
          kids.push(toggle);
        }
        box.replaceChildren(...kids);
        const list = box.querySelector('.conv-list');
        if (list) list.scrollTop = top ?? list.scrollHeight; // a new view starts at the newest message, and keeps up with it
      };
      const load = async () => {
        if (gone || idle()) return;
        const mine = ++asked;
        try {
          const d = await api('/work/conversation?id=' + encodeURIComponent(s.id), 'GET', 5000);
          // A slower earlier request can finish after a newer one: its answer is older, and must not replace it (for
          // example a "turned off" answer that has already been shown).
          if (gone || mine < applied) return;
          applied = mine;
          // the messages are drawn again only when they changed, to keep the scroll position and the focus; the ages
          // of the steps move on with the clock either way
          if (JSON.stringify(d) !== JSON.stringify(data)) { data = d; render(); } else refreshLabels();
        } catch (_) {
          if (!gone && !data) box.replaceChildren(h('p', 'session-note', tp('Could not read the conversation.')));
        }
      };
      load();
      const timer = setInterval(load, 3000);
      return () => { gone = true; clearInterval(timer); };
    };
    // WorkBuddy's setup check: three lines — the hook, the approval switch and the heartbeat's
    // age. All of them come from the agent's own "work" frame (D.work.workbuddy: booleans the
    // agent judged — the hook's settings path names the user's home folder and never travels),
    // so the card also works over Wi-Fi and USB and never phones home for the path. Anything
    // that cannot be read says "unknown" rather than "on": a check that fails must not pass
    // itself (fail-loud). Values go in with textContent only. The card follows the latest
    // "work" frame every second while it is open, so the heartbeat's age keeps counting and
    // turns stale when the agent says so; it returns the function that stops that.
    const workbuddyCheck = (panel, first) => {
      const box = h('div', 'session-conv wb-check');
      panel.append(box);
      const render = () => {
        // a session the latest frame no longer lists (its process exited) has no heartbeat to report: unknown
        const live = D.work?.sessions ? D.work.sessions.find((x) => x.id === first.id) : first;
        const s = live || { id: first.id };
        const wb = D.work?.workbuddy || null; // the agent's booleans; null when the agent is older
        // the heartbeat the row's own freshness is judged on; since is a status-change time and can differ.
        // Its age is counted on the computer's clock (agentClock), never the phone's. 0 means the file
        // had no time at all: there is nothing to judge, so it reads unknown, not stale.
        const beat = s.heartbeat > 0 ? s.heartbeat : s.since > 0 ? s.since : null;
        const beatAge = beat != null ? Math.max(0, Math.round((agentClock() - beat) / 1000)) : null;
        const rows = [
          [tp('Hook'), wb == null ? null : wb.installed === true ? tp('installed') : wb.installed === false ? tp('not installed') : null],
          [tp('Agent setting'), wb == null ? null : wb.approvals === true ? tp('on') : wb.approvals === false ? tp('off') : null],
          // the agent's recent flag is only as fresh as the last frame: when the feed stops, the age
          // keeps counting and passes the same 90 s window, so an old "recent" turns stale too
          [tp('Last heartbeat'), beatAge == null ? null : s.recent === false || beatAge > 90 ? tp('stale') : tpv('{n}s ago', { n: beatAge })],
        ];
        box.replaceChildren(h('div', 'conv-h', tp('WorkBuddy check')), ...rows.map(([label, text]) => {
          const strong = h('strong', null, text ?? tp('unknown'));
          if (text == null || text === tp('stale')) strong.classList.add('wb-unknown');
          return h('div', 'wb-check-row', h('span', null, label), strong);
        }));
      };
      render();
      const timer = setInterval(() => { if (!idle()) render(); }, 1000);
      return () => clearInterval(timer);
    };
    const openDetails = (s) => {
      haptic();
      const backdrop = h('div', 'session-backdrop');
      const panel = h('div', 'session-panel');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      const title = h('h2', null, titleOf(s));
      const close = h('button', 'session-close', icon('x'));
      close.setAttribute('aria-label', tp('Close session details'));
      let stopConversation = () => {};
      const onKey = (e) => { if (e.key === 'Escape') dismiss(); };
      const dismiss = () => { stopConversation(); backdrop.remove(); document.removeEventListener('keydown', onKey); };
      close.addEventListener('click', dismiss);
      backdrop.addEventListener('click', (e) => { if (e.target === backdrop) dismiss(); });
      panel.append(h('div', 'session-panel-head', h('span', null, toolIcon(s.tool) + ' ' + toolTitle(s.tool)), close), title);
      const rows = [
        ['Folder', folderOf(s) || null],
        ['Status', statusText(s)],
        ['Started', s.startedAt ? ageText(s.startedAt) : null],
        ['Last activity', s.since ? ageText(s.since) : null],
        ['Current turn', s.status === 'busy' && s.turnStartedAt ? shortDur(Date.now() - s.turnStartedAt) : null],
        ['Model', s.model], ['Reasoning', s.effort],
        ['Session tokens', s.totalTokens != null ? tokens(s.totalTokens) : null],
        ['Input / output', s.inputTokens != null || s.outputTokens != null ? `${tokens(s.inputTokens)} / ${tokens(s.outputTokens)}` : null],
        ['Cached input', s.cachedInputTokens != null ? tokens(s.cachedInputTokens) : null],
        ['Reasoning output', s.reasoningTokens != null ? tokens(s.reasoningTokens) : null],
        ['Last input / context window', s.lastInputTokens != null && s.contextWindow ? `${tokens(s.lastInputTokens)} / ${tokens(s.contextWindow)}` : null],
        // Pi (and friends) without a known context window: the current context size on its own
        ['Context', s.lastInputTokens != null && s.contextWindow == null ? tokens(s.lastInputTokens) : null],
        ['Recent tool', s.lastTool],
      ];
      // a small label over each value, four to a row: the facts take one line instead of four
      panel.append(h('div', 'session-grid', rows.filter(([, value]) => value != null)
        .map(([label, value]) => h('div', 'session-cell', h('span', null, tp(label)), h('strong', null, value)))));
      if (s.tool === 'codex' || s.tool === 'grok' || (s.tool === 'antigravity' && s.totalTokens != null) || ((s.tool === 'pi' || s.tool === 'gentle-shell') && s.totalTokens != null)) panel.append(h('p', 'session-note', tp('Token totals are for this local session, not your account allowance.')));
      if (s.tool === 'workbuddy') stopConversation = workbuddyCheck(panel, s);
      if (s.tool === 'claude') stopConversation = conversationSection(panel, s);
      backdrop.append(panel);
      document.body.append(backdrop);
      close.focus();
      document.addEventListener('keydown', onKey);
    };
    const sessionRow = (s) => {
      // a stale row is one the agent itself judged not recent (WorkBuddy's flag, judged on the
      // computer's clock — the phone never compares its own clock to the computer's): it dims
      // and gets the badge, because the dot it shows is only as fresh as the feed.
      const stale = s.tool === 'workbuddy' && s.recent === false;
      const title = titleOf(s) || '';
      // the title block keeps the panel's own direction, so it always holds the inline start next to the dot;
      // an Arabic title is isolated in a <bdi> and never moves with its own direction
      const titleText = h('bdi', null, title);
      if (/[\u0600-\u06FF]/.test(title)) titleText.setAttribute('dir', 'rtl');
      const titleEl = h('div', 'nm', titleText);
      const meta = [folderOf(s), [s.model, s.effort].filter(Boolean).join(', ') || statusText(s)].filter(Boolean).join(', ');
      const row = h('button', 'sess ' + s.status + (stale ? ' stale' : ''),
        h('span', 'st'), h('span', 'sess-main', titleEl, h('span', 'sess-meta', meta)),
        h('span', 'ds', shortDur(Date.now() - s.since)),
        stale ? h('span', 'stale-badge', tp('stale')) : null);
      row.type = 'button';
      row.addEventListener('click', () => openDetails(s));
      return row;
    };
    return {
      sessionRow, toolTitle,
      update() {
        const sessions = D.work?.sessions;
        if (!sessions) return;
        const counts = { waiting: 0, busy: 0, shell: 0, idle: 0 };
        sessions.forEach((s) => (counts[s.status] = (counts[s.status] || 0) + 1));
        // the statuses that mean a turn is over count together as finished; unknown gets its own
        // fragment so a list of rows never reads as "no open sessions"
        const done = (counts.completed || 0) + (counts.failed || 0) + (counts.stopped || 0);
        sum.textContent = [
          counts.busy + counts.shell ? tpv('{n} working', { n: counts.busy + counts.shell }) : '',
          counts.waiting ? tpv('{n} waiting', { n: counts.waiting }) : '',
          counts.idle ? tpv('{n} idle', { n: counts.idle }) : '',
          done ? tpv('{n} finished', { n: done }) : '',
          counts.unknown ? tpv('{n} unknown', { n: counts.unknown }) : '',
        ].filter(Boolean).join(', ')
          || (sessions.length ? tpv('{n} sessions', { n: sessions.length }) : t('w.noOpenSessions'));
        const sorted = [...sessions].sort((a, b) => (S_ORDER[a.status] ?? 9) - (S_ORDER[b.status] ?? 9) || b.since - a.since);
        if (!sorted.length) {
          list.replaceChildren(h('div', 'sess-empty',
            aiBrandMark('generic', 'ai-mark lg'),
            h('div', 'sess-empty-text', t('w.noActiveSessions'))));
          return;
        }
        // one group per app, with its real logo: the sessions of a Claude Code, a Codex, a Cursor… never mix
        const groups = new Map();
        for (const s of sorted) {
          const tool = s.tool || 'codex';
          if (!groups.has(tool)) groups.set(tool, []);
          groups.get(tool).push(s);
        }
        const rows = [];
        for (const [tool, items] of groups) {
          rows.push(h('div', 'sess-group',
            h('div', 'sess-group-head',
              aiBrandMark(tool, 'ai-mark sm'),
              h('span', 'sess-group-name', toolTitle(tool)),
              h('span', 'sess-group-count', String(items.length))),
            ...items.map(sessionRow)));
        }
        list.replaceChildren(...rows);
      },
    };
  },
};

// A poll gap this long can hide a request ending and its id being reused: the widget must not carry the old
// request's timer across it. The fast poll is 5 s while requests are in flight, so three missed polls is a gap.
const LLAMA_POLL_GAP_MS = 15_000;
// The agent measures each request's elapsed time live, so between two polls the local count and the server's value
// differ only by the request's latency. A larger difference means the id now belongs to another request.
const LLAMA_DRIFT_MS = 2_000;

W['llama-swap'] = {
  needs: ['llamaswap', 'tick'],
  create(box) {
    const tok = (n) => n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
    box.style.setProperty('--c', '#7d9c85');
    // head: name + version, the status dot pulses while requests are in flight (beat-2 from main.js, not a CSS animation)
    const dot = h('span', 'ls-dot');
    const sum = h('span', 'w-sum', dot);
    const head = h('div', 'w-head', h('span', 's-label', 'llama-swap'), sum);
    const models = h('div', 'ls-models');
    const heroN = h('b', null, '0');
    const heroT = h('span', 'ls-hero-t');
    const hero = h('div', 'ls-hero', h('span', 't-label', tp('In flight')), h('span', 'ls-hero-n', heroN, heroT));
    const flight = h('div', 'ls-reqs');
    // when each in-flight request first appeared, so the seconds grow between polls; seeded by the server's elapsed
    const seen = new Map();
    // the server's elapsed for each id at the last poll: the same id reappearing with a lower value is a request
    // that the router renumbered after a restart, not the one the local seed belongs to
    const prevEl = new Map();
    let lastData = null; // last rendered data object: a tick with the same data only updates the seconds labels
    let lastDataAt = 0; // when that data arrived, to notice a poll gap the phone did not observe
    let flightRefs = []; // the seconds span of each request row, so a tick advances them without a re-render
    const row = (k, v) => h('div', 'ls-stat', h('span', 'ls-k', k), h('span', 'ls-v', v));
    const stats = h('div', 'ls-stats');
    const spd = h('span', null, '—'), last = h('span', null, '—');
    const foot = h('div', 'ls-foot',
      h('div', 'ls-mini ls-spd', h('span', 'ls-k', tp('Speed')), spd),
      h('div', 'ls-mini', h('span', 'ls-k', tp('Last request')), last));
    // The today numbers and the speed are pinned to the bottom of the card: when the queue grows, the scrolling
    // middle (the models, the in-flight rows) is what gives way, never what the glance is for
    stats.style.display = 'none';
    foot.style.display = 'none';
    const list = h('div', 'ls-list', models, hero, flight);
    box.append(head, list, stats, foot);
    return {
      needs: W['llama-swap'].needs,
      update() {
        const d = D.llamaswap;
        // A card that is not connected must not keep an in-flight display: a pulsing dot would keep the beat
        // timer drawing, and the version label would stay stale.
        const reset = () => { seen.clear(); prevEl.clear(); lastData = null; lastDataAt = 0; sum.replaceChildren(dot); dot.className = 'ls-dot'; flightRefs = []; flight.replaceChildren(); flight.style.display = 'none'; stats.style.display = 'none'; foot.style.display = 'none'; };
        if (!d) { list.replaceChildren(h('div', 'empty', t('w.loading'))); reset(); return; }
        if (d.configured === false) { list.replaceChildren(h('div', 'empty', tp('Set the server address in Settings › General › llama-swap.'))); reset(); return; }
        if (!d.connected) { // error: the address is set but the server is down. No error: the first refresh has not finished yet.
          list.replaceChildren(h('div', 'empty', d.error ? tp('llama-swap is offline.') : t('w.loading'))); reset(); return;
        }
        if (list.firstChild !== models) list.replaceChildren(models, hero, flight);
        if (d === lastData) { // the data did not change: only the seconds of the in-flight requests move
          const n = performance.now(); let o = 0;
          for (const t0 of seen.values()) o = Math.max(o, n - t0);
          heroT.textContent = seen.size ? Math.floor(o / 1000) + 's' : '';
          for (const q of flightRefs) q.t.textContent = Math.floor((n - seen.get(q.id)) / 1000) + 's';
          return;
        }
        // elapsed times run on the monotonic clock: a phone clock set back between polls must not show -5s
        const now = performance.now();
        // A gap since the last poll can contain a request ending and another reusing its id: the old local
        // start belongs to a request the widget no longer saw, so the new one is seeded from its own elapsed.
        if (lastDataAt && now - lastDataAt > LLAMA_POLL_GAP_MS) { seen.clear(); prevEl.clear(); }
        lastDataAt = now;
        lastData = d;
        const n = d.inflight || 0;
        sum.replaceChildren(dot, d.version || '');
        dot.className = 'ls-dot' + (n ? ' on' : '');
        heroN.textContent = String(n);
        // the seconds are how long the oldest request in flight has been going
        const reqs = d.inflightRequests || [];
        for (const r of reqs) {
          if (!r.id) continue;
          const el = typeof r.elapsedMs === 'number' ? r.elapsedMs : 0;
          // the router renumbers its ids from 1 on a restart: for one request the server's elapsed only grows,
          // so the same id with a lower value than the last poll is a renumbered id - re-seed it
          const prev = prevEl.get(r.id);
          // ... and an id whose local count has drifted from the server's elapsed by more than latency can explain
          // is another request too (a restart between two polls can bring the same id back with a larger value)
          const drift = prev === undefined ? 0 : Math.abs((now - seen.get(r.id)) - el);
          if (prev === undefined || el < prev || drift > LLAMA_DRIFT_MS) seen.set(r.id, now - el);
          prevEl.set(r.id, el);
        }
        for (const id of [...seen.keys()]) if (!reqs.some(r => r.id === id)) { seen.delete(id); prevEl.delete(id); }
        let oldest = 0;
        for (const t0 of seen.values()) oldest = Math.max(oldest, now - t0);
        heroT.textContent = seen.size ? Math.floor(oldest / 1000) + 's' : '';
        // one row per in-flight request, oldest first: its model and its own seconds. Three rows at most - the card
        // has a floor, and the hero number is the one that tells the truth
        const ordered = reqs.filter(r => r.id).sort((a, b) => (b.elapsedMs || 0) - (a.elapsedMs || 0));
        flightRefs = [];
        const rows = ordered.slice(0, 3).map((r) => {
          const s = h('span', 'ls-rs', Math.floor((now - seen.get(r.id)) / 1000) + 's');
          flightRefs.push({ id: r.id, t: s });
          return h('div', 'ls-req', h('span', 'ls-rm', r.model || r.id), s);
        });
        if (ordered.length > 3) rows.push(h('div', 'ls-more', '+' + (ordered.length - 3)));
        flight.replaceChildren(...rows);
        flight.style.display = rows.length ? '' : 'none';
        const ms = d.loadedModels || [];
        models.style.display = ms.length ? '' : 'none';
        models.replaceChildren(...ms.map((m) => h('div', 'ls-model', m)));
        // today's numbers come from the router's day range, so they are exact totals, not a lower bound
        const tv = (v) => v == null ? '—' : tok(v);
        stats.style.display = '';
        foot.style.display = '';
        stats.replaceChildren(
          row(tp('Today'), `${d.todayRequests == null ? '—' : d.todayRequests} · ${tpv('{a} in / {b} out', { a: tv(d.todayInputTokens), b: tv(d.todayOutputTokens) })}`));
        spd.textContent = d.genTps != null ? d.genTps.toFixed(1) + ' tok/s' : '—';
        const at = d.lastRequestAt ? Date.parse(d.lastRequestAt) : NaN;
        last.textContent = !d.lastRequestAt || Number.isNaN(at) ? '—' : ago(at); // the shared helper: every language orders the duration and the word as it wants
      },
    };
  },
};

W.github = {
  needs: ['work'],
  create(box) {
    box.style.setProperty('--c', '#c9d1d9');
    const user = h('span', 'w-sum'), bell = h('span', 'gh-bell');
    const rc = h('b'), mc = h('b'), rev = h('div', 'gh-list'), mine = h('div', 'gh-list'), err = h('div', 'gh-err', tp('Waiting for GitHub data…'));
    box.append(h('div', 'w-head', h('span', 's-label', 'GitHub'), user, bell),
      h('div', 'gh-sec', h('span', null, tp('Review requests')), rc), rev,
      h('div', 'gh-sec', h('span', null, tp('My pull requests')), mc), mine, err);
    return {
      update() {
        const g = D.work?.github;
        if (!g) return;
        const rows = Math.max(1, Math.floor((box.clientHeight - 90) / 25));
        user.textContent = g.user ? '@' + g.user : '';
        bell.replaceChildren(rich(`🔔 ${g.notifications >= 50 ? '50+' : g.notifications}`));
        rc.textContent = g.reviewRequests.length;
        mc.textContent = g.myPrs.length;
        const nRev = Math.min(g.reviewRequests.length || 1, Math.max(1, Math.floor(rows / 2)));
        rev.replaceChildren(...(g.reviewRequests.length ? g.reviewRequests.slice(0, nRev).map((p) => prRow(p, false)) : [h('div', 'gh-pr', t('w.noReviews'))]));
        mine.replaceChildren(...(g.myPrs.length ? g.myPrs.slice(0, Math.max(1, rows - nRev)).map((p) => prRow(p, true)) : [h('div', 'gh-pr', t('w.noPrs'))]));
        err.textContent = g.error ? 'GitHub: ' + g.error : '';
      },
    };
  },
};

W.processes = {
  needs: ['procs', 'state'],
  create(box, { o }) {
    const canKill = o.allowKill !== false;
    let sort = currentProcessesSort();
    const sum = h('span', 'p-sum');
    const seg = h('div', 'seg', h('button', sort === 'cpu' ? 'on' : null, 'CPU'), h('button', sort === 'mem' ? 'on' : null, 'RAM'));
    const grid = h('div', 'p-grid', h('div', 'empty', t('w.procsWait')));
    box.append(h('div', 'p-head', h('span', 's-label p-title-h', t('w.processes')), sum, seg), grid);
    const els = new Map();
    const rowEl = (g) => {
      let e = els.get(g.name);
      if (e) return e;
      e = h('div', 'proc');
      e.innerHTML = '<div class="p-ico"></div><div class="p-info"><div class="p-title"><span class="p-t"></span><span class="p-count"></span><span class="p-lock"></span></div>' +
        '<div class="p-bar"><i></i></div></div><div class="p-nums"><b></b><small></small></div>';
      fillIcon(e.querySelector('.p-ico'), g);
      e.addEventListener('click', () => { haptic(); openSheet(e._g, canKill); });
      els.set(g.name, e);
      return e;
    };
    const render = () => {
      const data = D.procs;
      if (!data) return;
      if (!data.groups.length) { sum.textContent = ''; grid.replaceChildren(h('div', 'empty', t('w.measuring'))); return; }
      // rows are 88u tall, counted from the measured grid instead of a px guess: no row stretches and none is
      // cut off at the bottom
      const phonePortrait = (window.innerWidth < 700 && window.innerHeight > window.innerWidth) || window.innerHeight > window.innerWidth * 1.1;
      const u = phonePortrait
        ? (window.innerWidth / 820)
        : (window.innerHeight < 520 && window.innerWidth >= window.innerHeight
            ? (window.innerHeight / 540)
            : (Math.min(window.innerWidth / 1920, window.innerHeight / 1200) || 1));
      const cols = phonePortrait ? 1 : (box.clientWidth > 460 * u ? 2 : 1);
      const rows = phonePortrait
        ? Math.min(12, data.groups.length)
        : Math.max(1, Math.floor((grid.clientHeight || 0) / (88 * u)));
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      grid.style.gridTemplateRows = phonePortrait ? '' : `repeat(${rows}, calc(88 * var(--u)))`;
      grid.classList.toggle('sort-mem', sort === 'mem');
      const list = [...data.groups].sort((a, b) => (sort === 'cpu' ? b.cpu - a.cpu || b.memMb - a.memMb : b.memMb - a.memMb)).slice(0, cols * rows);
      const max = Math.max(0.1, ...list.map((g) => (sort === 'cpu' ? g.cpu : g.memMb)));
      const pc = D.state?.pc;
      const cpuPct = pc && pc.cpu != null ? Math.round(pc.cpu) : null;
      const cpuPart = cpuPct != null ? t('w.totalCpu', { pct: cpuPct }) : '';
      const countPart = box.clientWidth > 380
        ? t('w.procsLine', { n: data.total, apps: data.groupCount ?? data.groups.length })
        : t('w.procsSummaryShort', { n: data.total });
      sum.textContent = [cpuPart, countPart].filter(Boolean).join(', ');
      if (grid.querySelector('.empty')) grid.replaceChildren();
      const keep = new Set(list.map((g) => g.name));
      for (const [n, e] of els) if (!keep.has(n)) { e.remove(); els.delete(n); }
      for (const g of list) {
        const e = rowEl(g);
        e._g = g;
        const amount = sort === 'cpu' ? g.cpu : g.memMb;
        e.querySelector('.p-t').textContent = g.title;
        e.querySelector('.p-count').textContent = g.count > 1 ? '×' + g.count : '';
        e.querySelector('.p-lock').replaceChildren(...(g.locked ? [emo('🔒')] : []));
        e.querySelector('.p-bar').classList.toggle('zero', !(amount > 0.05));
        e.querySelector('.p-bar i').style.width = (amount / max) * 100 + '%';
        e.querySelector('.p-nums b').textContent = sort === 'cpu' ? g.cpu.toFixed(1) + '%' : fmtMem(g.memMb);
        e.querySelector('.p-nums small').textContent = sort === 'cpu' ? fmtMem(g.memMb) : g.cpu.toFixed(1) + '%';
        grid.appendChild(e); // keeps the order
      }
    };
    const setSort = (s) => {
      sort = s === 'mem' ? 'mem' : 'cpu';
      [...seg.children].forEach((x, i) => x.classList.toggle('on', (i === 0 ? 'cpu' : 'mem') === sort));
      render();
    };
    registerProcessesSorter(setSort);
    [...seg.children].forEach((b, i) => b.addEventListener('click', () => {
      haptic();
      setSort(i === 0 ? 'cpu' : 'mem');
    }));
    return { update: render };
  },
};

// On / off keys light up from the agent's state (D.state.toggles: { id: true | false }).
export function applyToggles(root) {
  const t = D.state?.toggles || {};
  root.querySelectorAll('.key.toggle').forEach((b) => {
    const on = t[b.dataset.id] === true;
    b.classList.toggle('on', on);
    const state = b.querySelector('.k-state');
    if (state) state.textContent = t(on ? 's.idx.on' : 's.idx.off');
  });
  applyCycles(root);
}

// A key that cycles through other keys shows the one that ran last (D.state.cycles: { id: the id of that key }); before the
// first tap, and after the agent restarted, it shows its own icon and name. The agent sends the id, not a position, so
// the face never depends on which version of the list the phone has loaded.
function applyCycles(root) {
  const at = D.state?.cycles || {}, all = cfg.shortcuts || [];
  root.querySelectorAll('.key.cycle').forEach((b) => {
    const id = b.dataset.id, own = all.find((x) => x.id === id);
    if (!own) return;
    const want = at[id] != null ? all.find((x) => x.id === at[id]) : (b.dataset.face ? own : null);
    // a key the phone has not loaded yet leaves the face as it is: not the key's own, which did not run
    if (!want || (b.dataset.face || '') === (want.id === id ? '' : want.id)) return;
    setKeyFace(b, want, b._cover === true);
  });
}

W.shortcuts = {
  needs: ['state'],
  create(box, { o }) {
    const all = cfg.shortcuts || [];
    const ids = Array.isArray(o.ids) && o.ids.length ? o.ids : null;
    const list = ids ? ids.map((id) => all.find((s) => s.id === id)).filter(Boolean) : all;
    if (!list.length) {
      box.append(h('div', 'empty', all.length ? t('w.shortcutsMissing') : t('w.shortcutsWait')));
      return {};
    }
    // Quick-settings layout: neutral key tiles, then volume (and brightness when the display reports it), then a footer
    const cols = Math.min(8, Math.max(1, o.columns || 4));
    const keys = [...list].sort((x, y) => (shortcutCategory(x) === 'power') - (shortcutCategory(y) === 'power'));
    const grid = h('div', 'deck-grid qs-tiles', ...keys.map(keyButton));
    grid.style.gridTemplateColumns = `repeat(${Math.min(cols, keys.length)}, 1fr)`;
    const slider = (iconName, label, onSet) => {
      const btn = h('button', 'qs-ico', icon(iconName)); btn.type = 'button'; btn.setAttribute('aria-label', label);
      const fillEl = h('i', 'qs-fill'), thumb = h('b', 'qs-thumb');
      const track = h('div', 'qs-track deck-slider', fillEl, thumb);
      const num = h('span', 'qs-num', '–');
      const row = h('div', 'qs-row', btn, track, num);
      let drag = false, timer = 0, endT = 0;
      const paint = (v) => { fillEl.style.inlineSize = v + '%'; thumb.style.insetInlineStart = `calc(${v}% - var(--qs-thumb) / 2)`; num.textContent = v + '%'; };
      const from = (e) => { const r = track.getBoundingClientRect(); const v = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 100); paint(v); clearTimeout(timer); timer = setTimeout(() => onSet(v), 80); };
      track.addEventListener('pointerdown', (e) => { clearTimeout(endT); drag = true; try { track.setPointerCapture(e.pointerId); } catch (_) {} from(e); });
      track.addEventListener('pointermove', (e) => { if (drag) from(e); });
      track.addEventListener('pointerup', () => { endT = setTimeout(() => { drag = false; }, 400); });
      track.addEventListener('pointercancel', () => { drag = false; });
      return { row, btn, set(v) { if (!drag) paint(Math.round(v)); }, icon(n) { btn.replaceChildren(icon(n)); } };
    };
    const vol = slider('volume-2', tp('Mute'), (v) => api('/volume?level=' + v, 'POST').catch(() => {}));
    vol.btn.addEventListener('click', async () => { haptic(); try { const a = await api('/volume?op=mute', 'POST'); vol.set(a.volume); vol.icon(a.muted ? 'volume-x' : 'volume-2'); } catch (_) {} });
    const bri = slider('sun', tp('Brightness'), (v) => { const m = D.briMon; if (m) deckCommand('brightness', { id: m, value: v }).catch(() => {}); });
    bri.row.hidden = true;
    bri.btn.disabled = true;
    const hostEl = h('span', 'qs-host'), batEl = h('span', 'qs-bat');
    const stat = (name) => { const v = h('b', null, '–'), bar = h('i'); return { v, bar, el: h('div', 'qs-stat', h('span', null, tp(name)), v, h('div', 'qs-bar', bar)) }; };
    const stats = { cpu: stat('CPU'), ram: stat('Memory'), gpu: stat('GPU') };
    const qs = h('div', 'qs', grid, h('div', 'qs-panel', h('div', 'qs-sliders', vol.row, bri.row), h('div', 'qs-stats', stats.cpu.el, stats.ram.el, stats.gpu.el)), h('div', 'qs-foot', hostEl, batEl));
    box.append(qs);
    let briAt = 0;
    return {
      update() {
        applyToggles(box);
        const a = D.state?.audio;
        if (a) { vol.set(a.volume ?? 0); vol.icon(a.muted ? 'volume-x' : a.volume < 40 ? 'volume-1' : 'volume-2'); }
        vol.row.classList.toggle('is-off', !a || a.canControl === false);
        const pc = D.state?.pc;
        const put = (st, pct, text) => { st.v.textContent = pct == null ? '–' : text; st.bar.style.inlineSize = (pct == null ? 0 : Math.min(100, pct)) + '%'; };
        put(stats.cpu, pc?.cpu, Math.round(pc?.cpu ?? 0) + '%');
        put(stats.ram, pc?.ramTotalGb ? (pc.ramUsedGb / pc.ramTotalGb) * 100 : null, Math.round(pc?.ramTotalGb ? (pc.ramUsedGb / pc.ramTotalGb) * 100 : 0) + '%');
        put(stats.gpu, pc?.gpu?.util, Math.round(pc?.gpu?.util ?? 0) + '%');
        hostEl.textContent = D.state?.host ? D.state.host : '';
        let level = null, plugged = false;
        try { const b = JSON.parse(bridge?.battery?.() || 'null'); if (b && b.level >= 0) { level = b.level; plugged = !!b.plugged; } } catch (_) {}
        batEl.replaceChildren(...(level == null ? [] : [icon('battery'), `${level}%${plugged ? ' ⚡' : ''}`]));
        if (performance.now() - briAt > 5000) {
          briAt = performance.now();
          deckState().then((d) => {
            const m = d?.monitors?.find((x) => x.brightness != null);
            D.briMon = m?.id;
            bri.row.hidden = !m;
            if (m) { bri.set(m.brightness); bri.btn.disabled = false; }
          }).catch(() => {});
        }
      },
    };
  },
};

W.button = {
  bare: true, needs: ['state'],
  create(box, { o }) {
    const s = (cfg.shortcuts || []).find((x) => x.id === o.id) || (cfg.shortcuts || [])[0];
    box.append(s ? keyButton(s, { cover: o.cover === true, label: o.showLabel !== false }) : h('div', 'empty', t('w.pickShortcut')));
    return { update: () => applyToggles(box) };
  },
};

W.worldclock = {
  needs: ['tick'],
  create(box, { o }) {
    const zones = (Array.isArray(o.zones) && o.zones.length ? o.zones : ['Tallinn=Europe/Tallinn', 'Istanbul=Europe/Istanbul', 'London=Europe/London', 'New York=America/New_York', 'Tokyo=Asia/Tokyo'])
      .map((z) => { const i = z.indexOf('='); return i > 0 ? [z.slice(0, i).trim(), z.slice(i + 1).trim()] : [z.split('/').pop().replace(/_/g, ' '), z.trim()]; });
    const items = zones.map(([name, tz]) => {
      let fmt = null;
      try { fmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch (_) {}
      const t = h('div', 'wc-t', fmt ? '--:--' : '??'), s = h('div', 'wc-s', fmt ? '' : 'unknown zone');
      return { fmt, t, s, el: h('div', 'wc', h('div', 'wc-n', name), t, s) };
    });
    const row = h('div', 'wc-row', items.map((i) => i.el));
    box.append(row);
    let shown = -1;
    return {
      update() {
        // once a minute, and at once after ticks were missed (the page was not visible, the night screen was on)
        const minute = Math.floor(Date.now() / 60000);
        if (minute === shown) return;
        shown = minute;
        const now = new Date();
        const localUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
        row.classList.toggle('vert', box.clientHeight > box.clientWidth * 1.1);
        row.classList.toggle('h12', hour12());
        for (const it of items) {
          if (!it.fmt) continue;
          const p = Object.fromEntries(it.fmt.formatToParts(now).map((x) => [x.type, x.value]));
          const [hm, ap] = fmtClock(+p.hour % 24, +p.minute).split(' ');
          it.t.replaceChildren(hm, ap ? h('span', 'wc-ap', ' ' + ap) : '');
          const zoneUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
          const diffH = (zoneUtc - localUtc) / 3600000;
          const dayDiff = Math.round((Date.UTC(+p.year, +p.month - 1, +p.day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
          const day = dayDiff > 0 ? t('time.tomorrow') : dayDiff < 0 ? t('time.yesterday') : t('time.today');
          it.s.textContent = diffH === 0 ? day : `${day}, ${diffH > 0 ? '+' : '−'}${Math.abs(diffH)}h`;
        }
      },
    };
  },
};

// How long a month other than the current one stays on screen without a touch before the widget goes back to today
const CAL_BROWSE_MS = 60_000;

W.calendar = {
  needs: ['tick'],
  create(box) {
    let shown = '', offset = 0, back = 0;
    // ‹ and › show the previous and next months; tapping the month's name, or a minute without a touch, comes back
    const browse = (to) => {
      haptic();
      offset = to;
      clearTimeout(back);
      if (offset) back = setTimeout(() => { offset = 0; self.update(); }, CAL_BROWSE_MS);
      self.update();
    };
    const self = {
      update() {
        const now = new Date();
        const firstDay = weekStartDay();
        const key = now.toDateString() + '/' + firstDay + '/' + offset;
        if (key === shown) return;
        shown = key;
        const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        const y = month.getFullYear(), m = month.getMonth();
        const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
        const lead = (first.getDay() - firstDay + 7) % 7;
        const weekday = new Intl.DateTimeFormat(LOCALE, { weekday: 'narrow' });
        const weekend = (day) => day === 0 || day === 6;
        const cells = Array.from({ length: 7 }, (_, i) => {
          const day = (firstDay + i) % 7;
          return h('span', 'cal-h' + (weekend(day) ? ' we' : ''), weekday.format(new Date(2024, 0, 7 + day)));
        });
        const prevDays = new Date(y, m, 0).getDate();
        for (let i = 0; i < lead; i++) cells.push(h('span', 'cal-d out', prevDays - lead + 1 + i));
        for (let d = 1; d <= days; d++) {
          const wd = (first.getDay() + d - 1) % 7;
          cells.push(h('span', 'cal-d' + (!offset && d === now.getDate() ? ' today' : '') + (weekend(wd) ? ' we' : ''), d));
        }
        const total = Math.ceil(cells.length / 7) * 7;
        for (let d = 1; cells.length < total; d++) cells.push(h('span', 'cal-d out', d));
        const grid = h('div', 'cal', cells);
        grid.style.gridTemplateRows = `auto repeat(${total / 7 - 1}, 1fr)`;
        const prev = h('button', 'cal-nav', '‹'), next = h('button', 'cal-nav', '›');
        // each arrow is named by the month it shows, which Intl words in every language
        const monthName = (d) => new Date(y, m + d, 1).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
        prev.setAttribute('aria-label', monthName(-1));
        next.setAttribute('aria-label', monthName(1));
        const name = h('span', 'cal-month' + (offset ? ' away' : ''), month.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }));
        prev.addEventListener('click', (e) => { e.stopPropagation(); browse(offset - 1); });
        next.addEventListener('click', (e) => { e.stopPropagation(); browse(offset + 1); });
        name.addEventListener('click', (e) => { if (offset) { e.stopPropagation(); browse(0); } });
        box.replaceChildren(h('div', 'w-title', prev, name, next,
          h('span', 'w-sub', tp('Week ') + weekNumber(now, firstDay))), grid);
      },
      destroy() { clearTimeout(back); },
    };
    return self;
  },
};

function weekNumber(d, firstDay) {
  if (firstDay === 1) return isoWeek(d);
  const start = Date.UTC(d.getFullYear(), 0, 1);
  const leadingDays = (new Date(start).getUTCDay() - firstDay + 7) % 7;
  const elapsed = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - start) / 86400000;
  return 1 + Math.floor((elapsed + leadingDays) / 7);
}

export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

/**
 * A Pomodoro sequence from text such as "25 focus, 5 break, 25 focus, 15 long" ("focus 25", "25 min long break" and
 * "f / b / l" work too). Returns { steps, bad }: steps is null when the text is empty or not understood.
 */
export function parsePomodoro(text) {
  const kindOf = (k) => (/^l/i.test(k) ? 'long' : /^(b|s)/i.test(k) ? 'break' : 'focus');
  const KIND = '(focus|work|f|short\\s*break|break|b|long\\s*break|long|l)';
  const re = new RegExp(`^(?:${KIND}\\s*(\\d{1,3})\\s*(?:m|min|minutes?)?|(\\d{1,3})\\s*(?:m|min|minutes?)?\\s*${KIND})$`, 'i');
  const steps = [];
  for (const raw of String(text || '').split(/[,;\n]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(re);
    const min = m ? +(m[2] || m[3]) : 0;
    if (!m || min < 1 || min > 600) return { steps: null, bad: part };
    steps.push({ kind: kindOf(m[1] || m[4]), ms: min * 60_000 });
    if (steps.length > 48) return { steps: null, bad: 'more than 48 steps' };
  }
  return { steps: steps.length ? steps : null, bad: null };
}

// ---------------------------------------------------------------- focus history (#350)
// Finished Pomodoro focus minutes per local day, shared by every timer on the panel and shown by the Focus history
// widget. Kept only while that widget is on the panel, and only for the last seven days.
const FOCUS_KEY = 'focus-history';
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** The last seven days, oldest first, today last (at noon, so a daylight-saving change can't skip or repeat a day). */
function lastWeek() {
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(noon); d.setDate(noon.getDate() - 6 + i); return d; });
}
/** A Focus history widget the panel shows: on a page that is on, on its own or as a card of a Smart Stack that is on. */
function focusHistoryShown() {
  return (cfg.pages || []).some((p) => p.enabled !== false && (p.widgets || []).some((w) => w.type === 'focushistory'
    || (w.type === 'stack' && parseWidgets(w.options?.widgets).some((c) => c.type === 'focushistory'))));
}
/** The stored minutes of the last seven days only; days before them are dropped from storage too. */
function focusWeek() {
  const keep = new Set(lastWeek().map(dayKey)), old = store.get(FOCUS_KEY, null), hist = {};
  if (!old || typeof old !== 'object') return hist;
  for (const [k, v] of Object.entries(old)) if (keep.has(k)) hist[k] = +v || 0;
  if (Object.keys(hist).length !== Object.keys(old).length) store.set(FOCUS_KEY, hist);
  return hist;
}
/** Adds a finished focus step to the day it ended, by the phone's clock. */
function addFocusMinutes(endedAt, minutes) {
  const hist = focusWeek(), k = dayKey(new Date(endedAt));
  if (!new Set(lastWeek().map(dayKey)).has(k)) return;
  hist[k] = (hist[k] || 0) + minutes;
  store.set(FOCUS_KEY, hist);
}

/**
 * The timers of the Pomodoro widgets, one per sequence (#741): widgets with the same sequence share one timer, so
 * starting, pausing, restarting or skipping on one page does the same on the others. owners counts the widgets on it.
 */
const POMO = new Map();
/**
 * Focus minutes of the focus steps that are running or paused, not yet in the history: the Focus history shows them as
 * they go, and they drop out again when the step is restarted or skipped (#741).
 */
function liveFocusMinutes(now = Date.now()) {
  let ms = 0;
  for (const { st } of POMO.values()) {
    if (st.phase !== 'focus' || !(st.stepMs > 0)) continue;
    const left = st.endsAt ? Math.max(0, st.endsAt - now) : +st.left || 0;
    ms += Math.min(st.stepMs, Math.max(0, st.stepMs - left));
  }
  return ms / 60_000;
}

W.pomodoro = {
  needs: ['tick'],
  always: true, // the alarm goes off on whatever page is showing
  create(box, { o, page, w }) {
    const key = `pomo:${page.id}/${w.id}`;
    const minutes = (v, d, max) => Math.min(max, Math.max(1, +v || d)) * 60_000;
    const lenKey = `pomo-len:${page.id}/${w.id}`;
    const ownLen = +store.get(lenKey, 0) || 0; // minutes chosen on the card itself; it beats the settings value
    const focus = { kind: 'focus', ms: minutes(ownLen || o.focus, 25, 180) }, brk = { kind: 'break', ms: minutes(o.break, 5, 60) };
    const long = { kind: 'long', ms: minutes(o.longBreak, 15, 120) };
    const every = Math.min(12, Math.max(0, Math.floor(+o.longEvery || 0)));
    const rounds = Math.min(99, Math.max(0, Math.floor(+o.rounds || 0)));
    const custom = parsePomodoro(o.sequence);
    // the plan: the own sequence, or focus / break with a long break after every N focus sessions
    let plan = custom.steps;
    if (!plan) {
      plan = [];
      if (!every) plan.push(focus, brk);
      else for (let i = 0; i < every; i++) plan.push(focus, i === every - 1 ? long : brk);
    }
    const sig = plan.map((s) => `${s.kind[0]}${s.ms / 60_000}`).join(' ') + `/${rounds}`;
    const focusTotal = plan.filter((s) => s.kind === 'focus').length;
    const today = new Date().toDateString();
    let st = store.get(key, null);
    if (!st || typeof st !== 'object') st = { phase: 'focus', endsAt: null, left: plan[0].ms, count: 0, day: today };
    if (st.sig === undefined) {
      // state from before sequences (focus / break only): keep a running timer where it is
      st.step = st.phase === 'break' && plan.length > 1 ? 1 : 0;
      st.round = 0;
      st.sig = sig;
    } else if (st.sig !== sig) {
      // the sequence was changed in the settings: start it from the beginning
      // saved: 0, so a reset state never replaces a timer that already runs this sequence on another widget
      Object.assign(st, { step: 0, round: 0, endsAt: null, left: plan[0].ms, sig, saved: 0 });
    }
    if (!(st.step >= 0 && st.step < plan.length)) st.step = 0;
    if (st.day !== today) { st.count = 0; st.day = today; }
    // one timer per sequence: the first widget brings its state; after a reload the state saved last wins
    let shared = POMO.get(sig);
    if (!shared) POMO.set(sig, shared = { st, owners: 0 });
    else if ((st.saved || 0) > (shared.st.saved || 0)) Object.assign(shared.st, st);
    shared.owners++;
    st = shared.st;
    const save = (changed = true) => {
      st.phase = plan[st.step].kind;
      st.stepMs = plan[st.step].ms;
      if (changed) st.saved = Date.now();
      store.set(key, st);
    };
    save(false);
    const dial = h('div', 'g-dial'), time = h('div', 'g-val'), phase = h('div', 'g-label'), count = h('div', 'g-sub');
    const play = labelled(h('button', 'pb main', icon('play')), t('w.a.start')), reset = labelled(h('button', 'pb', icon('rotate-ccw')), t('w.a.restart')), skip = labelled(h('button', 'pb', icon('skip-forward')), t('w.a.skip'));
    dial.append(time);
    const stepLen = (d) => {
      const cur = Math.round(focus.ms / 60_000);
      const next = Math.min(180, Math.max(5, cur + d));
      if (next === cur) return;
      haptic();
      store.set(lenKey, next);
      focus.ms = next * 60_000; // the plan holds this very object, so the running sequence follows
      lenVal.textContent = `${next} ${tp('min')}`;
      if (!st.endsAt && plan[st.step].kind === 'focus') st.left = focus.ms;
      st.sig = `${plan.map((x) => `${x.kind[0]}${x.ms / 60_000}`).join(' ')}/${rounds}`;
      save();
      render();
    };
    const lenMinus = labelled(h('button', 'pb sm', icon('minus')), tp('Shorter')), lenPlus = labelled(h('button', 'pb sm', icon('plus')), tp('Longer'));
    lenMinus.addEventListener('click', () => stepLen(-5));
    lenPlus.addEventListener('click', () => stepLen(5));
    const lenVal = h('span', 'pomo-len-val', `${Math.round(focus.ms / 60_000)} ${tp('min')}`);
    const lenRow = h('div', 'pomo-len', h('span', 'pomo-len-lbl', tp('Duration')), h('div', 'pomo-len-ctl', lenMinus, h('div', 'pomo-len-mid', lenVal), lenPlus));
    if (o.title) box.append(h('div', 'w-title', o.title));
    box.append(h('div', 'timer-layout', dial, phase, count, h('div', 'pomo-btns', reset, play, skip), ...(custom.steps ? [] : [lenRow])));
    let svg = null;
    const total = () => plan[st.step].ms;
    const remaining = () => (st.endsAt ? Math.max(0, st.endsAt - Date.now()) : st.left);
    /** Moves to the next step; returns true when the last round of the sequence is over (the timer then stops). */
    const advance = (manual) => {
      if (plan[st.step].kind === 'focus' && !manual) {
        st.count++;
        // for the Focus history widget: the day the step ended, so one across midnight, or one that ended while the panel
        // was closed, counts on the day it finished
        if (focusHistoryShown()) addFocusMinutes(st.endsAt || Date.now(), plan[st.step].ms / 60_000);
      }
      st.step++;
      if (st.step >= plan.length) { st.step = 0; st.round = (st.round || 0) + 1; }
      st.left = total();
      const finished = rounds > 0 && st.round >= rounds;
      if (finished) st.round = 0;
      st.endsAt = manual || finished ? null : Date.now() + st.left;
      save();
      return finished;
    };
    const label = () => {
      const s = plan[st.step];
      if (s.kind === 'long') return t('w.longBreak');
      if (s.kind === 'break') return t('w.break');
      const n = plan.slice(0, st.step + 1).filter((x) => x.kind === 'focus').length;
      return focusTotal > 1 ? `${t('w.focus')} ${n}/${focusTotal}` : t('w.focus');
    };
    const render = () => {
      // "today" starts over at midnight also while the panel stays open
      const day = new Date().toDateString();
      if (st.day !== day) { st.count = 0; st.day = day; save(); }
      if (st.endsAt && remaining() <= 0) {
        const was = plan[st.step].kind;
        const finished = advance(false);
        alarmWake();
        buzz(finished ? '0,200,120,200,120,200,120,600' : '0,200,120,200,120,400');
        if (o.sound === true) chime(o.soundVolume, finished);
        const next = plan[st.step].kind;
        toast(finished ? tp('Sequence finished, well done')
          : next === 'long' ? tp('Time for a long break') : next === 'break' ? tp('Time for a break')
            : was === 'focus' ? tp('Next focus session') : tp('Back to focus'), 'ok', '🍅 Pomodoro', 5);
      }
      const left = remaining();
      const kind = plan[st.step].kind;
      box.classList.toggle('brk', kind !== 'focus');
      box.classList.toggle('long', kind === 'long');
      box.classList.toggle('run', !!st.endsAt);
      if (svg) svg.remove();
      dial.insertAdjacentHTML('afterbegin', ringSvg(100 * (1 - left / total())));
      svg = dial.firstElementChild;
      time.textContent = fmtTime(left + 999);
      phase.textContent = label();
      const tomatoes = st.count ? '🍅'.repeat(Math.min(st.count, 6)) + (st.count > 6 ? ` ×${st.count}` : '') : t('w.noSessionsToday');
      count.replaceChildren(rich(custom.bad ? tpv('Sequence not understood: "{seq}"', { seq: custom.bad })
        : rounds > 1 ? tpv('Round {n}/{total}', { n: (st.round || 0) + 1, total: rounds }) + ` · ${tomatoes}` : tomatoes));
      // the tomato icons are decorative (aria-hidden), so say the count in words for screen readers
      if (st.count && !custom.bad) count.append(h('span', 'sr-only', ' ' + t('w.a.sessionsToday', { n: st.count })));
      lenMinus.disabled = lenPlus.disabled = !!st.endsAt;
      play.replaceChildren(icon(st.endsAt ? 'pause' : 'play'));
      labelled(play, t(st.endsAt ? 'w.a.pause' : 'w.a.start'));
    };
    play.addEventListener('click', () => {
      haptic();
      if (st.endsAt && remaining() <= 0) {
        render();
        if (!st.endsAt) return;
      }
      if (st.endsAt) { st.left = remaining(); st.endsAt = null; } else st.endsAt = Date.now() + st.left;
      save(); render();
    });
    // ↺ restarts this step; pressed again on a step that has not started, it goes back to the start of the sequence
    reset.addEventListener('click', () => {
      haptic();
      if (!st.endsAt && st.left === total()) { st.step = 0; st.round = 0; }
      st.endsAt = null; st.left = total(); save(); render();
    });
    skip.addEventListener('click', () => { haptic(); advance(true); render(); });
    return {
      update: render,
      destroy() {
        // the widget's own key gets the shared state, so a widget that stays after a rebuild doesn't bring back an older one
        store.set(key, st);
        if (--shared.owners <= 0 && POMO.get(sig) === shared) POMO.delete(sig);
      },
    };
  },
};

W.focushistory = {
  needs: ['tick'],
  create(box) {
    const total = h('span', 'fh-total'), line = h('div', 'fh-line'), plot = h('div', 'fh-plot'), days = h('div', 'fh-days');
    const guide = h('div', 'fh-guide'), tip = h('div', 'fh-tip');
    guide.hidden = tip.hidden = true;
    line.setAttribute('role', 'img');
    line.append(plot, guide, tip);
    box.append(h('div', 'w-title', h('span', 'fh-name', t('w.focusHistTitle')), total), line, days);
    let shown = '', week = [], mins = [], sel = -1, timer = null;
    const weekday = (d) => new Intl.DateTimeFormat(LOCALE, { weekday: 'short' }).format(d);
    /** Marks one day with a line through its point and its minutes on top; -1 clears the mark. */
    const select = (i) => {
      sel = i;
      guide.hidden = tip.hidden = i < 0;
      [...days.children].forEach((s, j) => { s.classList.toggle('sel', j === i); s.setAttribute('aria-pressed', String(j === i)); });
      if (i < 0) return;
      const x = ((i + 0.5) / 7) * 100;
      guide.style.left = `${x}%`;
      tip.style.left = `clamp(48px, ${x}%, calc(100% - 48px))`; // the label stays inside the card at either end
      tip.textContent = `${weekday(week[i])} · ${t('w.focusMin', { n: mins[i] })}`;
    };
    // a tap or a hold on the line or a weekday shows that day; a hold keeps it while the finger stays, and it clears a
    // moment after the finger lifts. A second tap on the same day closes it. A finger that moves is a swipe: nothing is
    // marked and nothing is prevented, so the page still turns.
    let down = null, holdTimer = null;
    const release = () => { clearTimeout(timer); timer = setTimeout(() => select(-1), 4000); };
    const end = (e) => {
      if (!down) return;
      const p = down;
      down = null;
      clearTimeout(holdTimer);
      document.removeEventListener('pointermove', move);
      if (e.type === 'pointercancel') { if (p.held) select(-1); return; } // the browser took the touch for a swipe
      if (!p.held) { if (p.i === sel) { clearTimeout(timer); select(-1); return; } haptic(); select(p.i); }
      release();
    };
    const move = (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) {
        if (down.held) select(-1);
        down = null;
        clearTimeout(holdTimer);
        document.removeEventListener('pointermove', move);
      }
    };
    const press = (e) => {
      const r = line.getBoundingClientRect();
      const i = Math.min(6, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * 7)));
      down = { x: e.clientX, y: e.clientY, i, held: false };
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => { if (down) { down.held = true; clearTimeout(timer); haptic(); select(i); } }, 250);
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', end, { once: true });
      document.addEventListener('pointercancel', end, { once: true });
    };
    line.addEventListener('pointerdown', press);
    days.addEventListener('pointerdown', press);
    // a keyboard (Enter or Space on a weekday) does what a tap does; a finger's click is handled on pointerdown above
    days.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || e.detail !== 0) return;
      const i = [...days.children].indexOf(b);
      if (i === sel) { clearTimeout(timer); select(-1); } else { select(i); release(); }
    });
    return {
      update() {
        week = lastWeek();
        const keys = week.map(dayKey), hist = keys[6] === shown.slice(0, 10) ? store.get(FOCUS_KEY, {}) || {} : focusWeek();
        // today also shows the focus step that is still going
        const live = liveFocusMinutes();
        mins = keys.map((k, i) => Math.round((+hist[k] || 0) + (i === 6 ? live : 0)));
        const sig = keys[6] + '|' + mins.join(',') + '|' + LOCALE;
        if (sig === shown) return;
        shown = sig;
        // 0 at the bottom, so a quiet week stays low; each point sits above its weekday, today last with a dot
        const max = Math.max(...mins, 1);
        const pts = mins.map((m, i) => [r1(((i + 0.5) / 7) * 100), r1(37 - (m / max) * 34)]);
        // numbers only, as with ringSvg; vector-effect keeps the line and the dot round when the box is stretched
        plot.innerHTML = '<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">'
          + `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
          + `<path d="M${pts[6][0]} ${pts[6][1]}h0" stroke="currentColor" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
        line.dataset.minutes = mins.join(',');
        line.setAttribute('aria-label', t('w.a.focusWeek', { list: week.map((d, i) => `${weekday(d)} ${mins[i]}`).join(', ') }));
        days.replaceChildren(...week.map((d, i) => {
          const b = h('button', i === 6 ? 'today' : null, weekday(d));
          b.type = 'button';
          b.setAttribute('aria-label', `${weekday(d)} · ${t('w.focusMin', { n: mins[i] })}`);
          return b;
        }));
        total.textContent = t('w.focusMin', { n: mins.reduce((a, b) => a + b, 0) });
        select(sel); // a marked day keeps its mark, with the new minutes
      },
    };
  },
};

W.countdown = {
  needs: ['tick'],
  create(box, { o }) {
    const m = String(o.target || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    let target = NaN;
    if (m) {
      const [, year, month, day, hour = '0', minute = '0', second = '0'] = m;
      const date = new Date(0);
      date.setFullYear(+year, +month - 1, +day);
      date.setHours(+hour, +minute, +second, 0);
      if (date.getFullYear() === +year && date.getMonth() === +month - 1 &&
          date.getDate() === +day && +hour < 24 && +minute < 60 && +second < 60) {
        // the time is checked as numbers: one the clocks skip (spring forward) still counts, moved on like before
        target = date.getTime();
      }
    }
    const big = h('div', 'cd-v'), sub = h('div', 'cd-s');
    box.append(h('div', 'cd-l', o.label || tp('Countdown')), big, sub);
    if (Number.isNaN(target)) { big.textContent = '—'; sub.textContent = t('w.setDateFormat'); return {}; }
    sub.textContent = new Date(target).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + fmtHM(new Date(target));
    return {
      update() {
        let d = target - Date.now();
        const past = d < 0;
        d = Math.abs(d);
        const days = Math.floor(d / 86400000), hrs = Math.floor((d % 86400000) / 3600000), mins = Math.floor((d % 3600000) / 60000), secs = Math.floor((d % 60000) / 1000);
        big.textContent = (past ? '+' : '') + (days ? `${days}d ${hrs}h` : hrs ? `${hrs}h ${pad(mins)}m` : `${mins}:${pad(secs)}`);
        box.classList.toggle('past', past);
      },
    };
  },
};

const NOTE_MAX = 500;

W.note = {
  bare: true, needs: [],
  create(box, { o, page, w }) {
    const paint = () => {
      const text = String(o.text ?? '');
      box.style.setProperty('--n', o.color || '#fbbf24');
      box.style.setProperty('--nf', text.length < 25 ? 15 : text.length < 70 ? 10.5 : text.length < 160 ? 8 : 6.5);
      box.replaceChildren(h('div', 'note-t', text));
    };
    paint();
    if (PREVIEW || String(w.id).includes(':')) return {};
    box.addEventListener('click', () => {
      if (!$('overview').hidden) return;
      haptic();
      const wrap = h('div', 'note-edit');
      wrap.onclick = (e) => { if (e.target === wrap) wrap.remove(); };
      const card = h('div', 'note-card');
      const ta = document.createElement('textarea');
      ta.className = 'note-ta';
      ta.value = String(o.text ?? '');
      let opened = cfgVersion;
      let unsure = null; // the text of a save that timed out: the agent may have stored it anyway
      ta.maxLength = NOTE_MAX;
      ta.rows = 6;
      const row = h('div', 'note-actions');
      const cancel = h('button', 'btn sm', t('w.note.cancel'));
      cancel.onclick = () => wrap.remove();
      const save = h('button', 'btn primary sm', t('w.note.save'));
      save.onclick = async () => {
        const submitted = ta.value;
        save.disabled = true;
        ta.disabled = true;
        try {
          const path = '/widget/' + encodeURIComponent(page.id) + '/' + encodeURIComponent(w.id)
            + '/note?text=' + encodeURIComponent(submitted) + '&version=' + encodeURIComponent(opened ?? '');
          const mark = configMark();
          const result = await api(path, 'POST', 8000);
          o.text = submitted;
          // a config read that started after this save already holds it (or something newer): leave it alone.
          // Otherwise the config the panel holds gets the text first, then the version, so an identical refresh keeps
          // it and a rebuild doesn't bring the old text back; reads that started before the save can't apply over it
          if (!configReadSince(mark)) {
            const saved = (cfg.pages || []).find((p) => p.id === page.id)?.widgets?.find((x) => x.id === w.id);
            if (saved) { saved.options = { ...(saved.options || {}), text: submitted }; store.set('cfg', cfg); }
            localWriteStored(result?.version);
          }
          paint();
          // a refresh while the editor was open rebuilt the page under it: draw the new widget from the updated config
          if (!box.isConnected) buildLayout();
          wrap.remove();
        } catch (error) {
          if (error?.status === 409) {
            // a save that timed out may have been stored: then this conflict is our own, so save again on top of it
            if (unsure != null) {
              const earlier = unsure;
              unsure = null;
              // read the agent's config without applying it: a rebuild now would replace this widget under the editor
              const current = await api('/config').catch(() => null);
              if (!wrap.isConnected) return; // the editor was closed meanwhile: nothing to save
              const now = (current?.config?.pages || []).find((p) => p.id === page.id)?.widgets?.find((x) => x.id === w.id)?.options?.text;
              if (now === earlier && current?.version != null) {
                opened = current.version;
                return save.onclick();
              }
            }
            wrap.remove();
            toast(t('w.note.changed'));
            return;
          }
          // no HTTP answer (a timeout or a dropped connection): the agent may still have stored it
          if (error?.status == null) unsure = submitted;
          save.disabled = false;
          ta.disabled = false;
          toast(t('w.note.failed'));
        }
      };
      row.append(cancel, save);
      card.append(ta, row);
      wrap.append(card);
      document.body.append(wrap);
      ta.focus();
    });
    return {};
  },
};

// Page buttons: one button per page (the ticked ones, or all), the page you are on highlighted. A tap goes there the
// same way a rule or a webhook does.
W.pagebuttons = {
  bare: true, needs: ['tick'],
  create(box, { o }) {
    const list = h('div', 'pgb');
    if (o.title) box.append(h('div', 'w-title', o.title));
    box.append(list);
    let shown = '';
    const render = () => {
      const ids = Array.isArray(o.ids) ? o.ids : [];
      let items = pages.map((p, i) => ({ p, i })).filter(({ p }) => !ids.length || ids.includes(p.id));
      if (!items.length) items = pages.map((p, i) => ({ p, i })); // the ticked pages are gone: show them all
      const key = items.map(({ p, i }) => `${i}:${p.id}:${p.icon || ''}:${p.title}`).join('|');
      if (key !== shown) {
        shown = key;
        list.replaceChildren(...items.map(({ p, i }) => {
          const b = h('button', 'pgb-b', p.icon ? h('span', 'pgb-i', rich(p.icon)) : null, h('span', 'pgb-t', p.title || `${i + 1}`));
          b.type = 'button';
          b.dataset.i = i;
          b.setAttribute('aria-label', `${i + 1} · ${p.title || ''}`);
          b.onclick = (e) => { e.stopPropagation(); haptic(); gotoPageRef(i + 1); };
          return b;
        }));
      }
      list.querySelectorAll('.pgb-b').forEach((b) => b.classList.toggle('on', +b.dataset.i === curPage));
      fit();
    };
    // columns for the widget's shape: buttons about twice as wide as tall, with few empty cells
    let fitted = '';
    const fit = () => {
      const n = list.children.length, W = list.clientWidth, H = list.clientHeight;
      if (!n || !W || !H) return;
      let best = 1, score = Infinity;
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const s = Math.abs(Math.log((W / cols) / (H / rows) / 2)) + 0.15 * (cols * rows - n);
        if (s < score) { score = s; best = cols; }
      }
      const value = `repeat(${best}, minmax(0, 1fr))`;
      if (value !== fitted) { fitted = value; list.style.gridTemplateColumns = value; }
    };
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    watch?.observe(list);
    render();
    return { update: render, destroy() { watch?.disconnect(); } };
  },
};

W.label = {
  bare: true, needs: [],
  create(box, { o }) {
    box.append(h('div', 'lbl-t', o.text || ''));
    return {};
  },
};

W.command = {
  needs: ['tick'],
  create(box, { o, page, w }) {
    const out = h('div', 'cmd-o', '…'), foot = h('div', 'cmd-f', '');
    box.append(h('div', 'w-title', o.title || en('Command')), out, foot);
    let last = 0, busy = false, res = null;
    const load = async (force) => {
      if (busy) return;
      busy = true;
      try {
        res = await api(`/widget/${encodeURIComponent(page.id)}/${encodeURIComponent(w.id)}${force ? '?force=true' : ''}`, 'GET', 4000);
        const text = res.output ?? '';
        out.textContent = text || (res.running ? t('w.running') : t('w.noOutput'));
        const short = text.length <= 14 && !text.includes('\n');
        out.classList.toggle('big', short);
        box.classList.toggle('bad', res.ok === false);
      } catch (_) { if (!res) out.textContent = online ? t('w.unavailable') : '—'; }
      busy = false;
    };
    box.addEventListener('click', () => { haptic(); last = Date.now(); load(true).then(() => setTimeout(() => load(false), 1500)); });
    return {
      update() {
        if (res?.at) foot.textContent = (res.running ? 'refreshing · ' : '') + ago(res.at) + (res.durationMs ? ` · ${Math.round(res.durationMs)} ms` : '');
        if (!online || Date.now() - last < (res?.running || !res?.at ? 2000 : 5000)) return;
        last = Date.now();
        load(false);
      },
    };
  },
};

W.push = {
  needs: ['push', 'tick'],
  create(box, { o }) {
    const key = o.key || '';
    let shown; // the item drawn last, null for "no data yet"; two values can share a millisecond, so not its time
    const render = () => {
      const item = Object.prototype.hasOwnProperty.call(D.push, key) ? D.push[key] : null; // not Object.prototype for "__proto__"
      if (!item) {
        if (shown === null) return;
        shown = null;
        box.style.removeProperty('--c');
        box.replaceChildren(h('div', 'w-title', o.title || key), h('div', 'push-empty', t('w.noDataYet'), h('code', null, `POST /api/push/${key}`)));
        return;
      }
      const ageEl = box.querySelector('.push-age');
      if (item === shown) { if (ageEl) ageEl.textContent = ago(item.at); return; }
      shown = item;
      const v = pushView(item);
      const lvl = levelOf(v);
      const c = v.color || LEVEL_COLOR[lvl] || '';
      if (c) box.style.setProperty('--c', c); else box.style.removeProperty('--c');
      const unit = v.unit ?? o.unit ?? '';
      const style = o.style && o.style !== 'auto' ? o.style : v.items ? 'list' : 'big';
      const title = h('div', 'w-title', v.icon ? rich(v.icon + ' ') : '', o.title || v.title || key, h('span', 'push-age w-sub', ago(item.at)));
      let body;
      if (style === 'list') {
        const items = v.items || (v.value != null ? [v.value] : []);
        body = h('div', 'push-list', items.slice(0, 30).map((x) => {
          if (x && typeof x === 'object') {
            const li = h('div', 'pl-i', h('span', 'pl-l', x.label ?? x.title ?? x.name ?? ''), h('span', 'pl-v', fmtValue(x.value ?? x.status ?? '')));
            const lc = LEVEL_COLOR[x.level || levelOf({ value: x.value ?? x.status })];
            if (lc) li.style.setProperty('--lc', lc);
            return li;
          }
          return h('div', 'pl-i', h('span', 'pl-l', fmtValue(x)));
        }));
      } else if (style === 'gauge') {
        const min = v.min ?? (typeof o.min === 'number' ? o.min : 0), max = v.max ?? (typeof o.max === 'number' ? o.max : 100);
        const num = typeof v.value === 'number' ? v.value : parseFloat(v.value);
        const pct = v.progress != null ? v.progress * 100 : Number.isFinite(num) ? ((num - min) / (max - min || 1)) * 100 : 0;
        const dial = h('div', 'g-dial');
        dial.innerHTML = ringSvg(pct);
        dial.appendChild(h('div', 'g-val', fmtValue(v.value ?? Math.round(pct)), h('small', null, unit)));
        box.style.setProperty('--q', ringThresholdColor(pct, c || 'var(--cpu)'));
        body = h('div', 'push-gauge', dial, v.sub ? h('div', 'g-sub', v.sub) : null);
      } else {
        body = h('div', 'push-big', h('div', 'pv', fmtValue(v.value), unit ? h('small', null, unit) : null),
          v.sub ? h('div', 'ps', String(v.sub)) : null,
          v.progress != null ? h('div', 'track', h('i')) : null);
        const bar = body.querySelector('.track i');
        if (bar) bar.style.width = Math.max(0, Math.min(100, v.progress * 100)) + '%';
      }
      box.className = box.className.replace(/\bps-\w+/g, '') + ' ps-' + style;
      box.replaceChildren(title, body);
    };
    return { update: render };
  },
};

// MQTT: the connection's state from /api/mqtt/status (only a kind of error: the phone never gets the broker, the user name or a
// topic), the values of the keys it lists, read from the pushed values as a Pushed value widget reads them, and, with its
// control option on (off by default), the actions it lists: buttons, toggles and sliders defined in Settings › General ›
// MQTT › Actions. The phone sends an action's id, and for a slider a number; the topic and the message stay on the computer.
const MQTT_ERR = (kind) => 's.mqtt.err.' + (['dns', 'refused', 'timeout'].includes(kind) ? 'network' : ['tls', 'auth', 'config'].includes(kind) ? kind : 'other');
const MQTT_ARM_MS = 4000;
// the agent's refusals by their code, in the panel's language (the agent's own English words when the code is not known)
const MQTT_REFUSED = {
  'not-allowed': () => tp('This widget may not send this action.'),
  'not-connected': () => tp('MQTT is not connected.'),
  'state-unknown': () => tp('The state of this toggle is not known yet.'),
  rate: () => tp('Too many taps. Try again in a moment.'),
  refused: () => tp('The broker did not take the message.'),
  value: () => t('panel.valueRefused'),
};
// whether a pushed value is on, as the agent reads it for a toggle (Shortcuts.PushIsOn); null while there is none
const mqttOn = (item) => {
  if (!item) return null;
  let d = item.data;
  if (d && typeof d === 'object' && !Array.isArray(d) && 'value' in d) d = d.value;
  if (d === true) return true;
  if (typeof d === 'number') return d !== 0;
  if (typeof d === 'string') return d.length > 0 && !['0', 'false', 'off', 'no'].includes(d.toLowerCase());
  return false;
};
W.mqtt = {
  needs: ['push', 'tick'],
  create(box, { o, page, w }) {
    // the subscriptions allow 32 keys, and a key is what a subscription row names
    const keys = [...new Set(String(o.keys || '').split(',').map((k) => k.trim()).filter(Boolean))].slice(0, 32);
    const actionIds = [...new Set(String(o.actions || '').split(',').map((k) => k.trim()).filter(Boolean))].slice(0, 32);
    let status = null, failed = false, lastKey = '';
    const load = async () => {
      try { status = await api('/mqtt/status'); failed = false; return true; } catch (_) { failed = true; return false; }
    };
    // a failed request wins over an answer kept from before: the agent may be gone, so its last state no longer holds
    // (the values stay: they are the push store's, and the next answer brings the state back)
    const stateText = () => {
      if (failed) return t('w.offline');
      if (!status) return t('w.loading');
      if (status.state === 'connected') return t('s.cd.connected');
      if (status.state === 'connecting') return t('panel.connecting');
      if (status.state === 'error') return t(MQTT_ERR(status.errorKind));
      return tp('Turn on MQTT in Settings › General › MQTT.');
    };
    // the parts that are drawn anew when something changes; the actions are built once and only updated, so a redraw
    // never ends a drag on a slider or forgets a tap waiting for its second
    const title = h('div', 'w-title'), state = h('div', 'mq-state'), body = h('div', 'mq-body'), acts = h('div', 'mq-acts');
    box.append(title, state, body, acts);

    // ---- actions: only with the widget's control option on, and only those the agent sent for it (cfg.mqttActions)
    let armed = null, armTimer = 0, actsKey = null;
    const busy = new Set(), parts = new Map();
    const disarm = () => { clearTimeout(armTimer); armed = null; refresh(); };
    const arm = (id) => { clearTimeout(armTimer); armed = id; armTimer = setTimeout(disarm, MQTT_ARM_MS); refresh(); };
    const send = async (a, value) => {
      haptic();
      clearTimeout(armTimer); armed = null;
      busy.add(a.id); refresh();
      try {
        // the agent checks this widget (and this phone's pages), not any other one that lists the action
        const q = '?widget=' + encodeURIComponent(`${page.id}/${w.id}`) + (value == null ? '' : '&value=' + encodeURIComponent(String(+(+value).toFixed(12))));
        const r = await fetch(`${API}/mqtt/action/${encodeURIComponent(a.id)}${q}`, { method: 'POST', cache: 'no-store', headers: PANEL_HEADERS });
        if (!r.ok) { const j = await r.json().catch(() => ({})); toast(MQTT_REFUSED[j.code]?.() || j.error || tp('Could not send it'), 'err'); }
      } catch (_) { toast(t('panel.pcNoAnswer'), 'err'); }
      busy.delete(a.id); refresh();
    };
    // a tap that may need a second one: "ask first" (on by default) arms the action, and a second tap within 4 s sends it
    const tap = (a, value) => { if (busy.has(a.id)) return; if (a.askFirst !== false && armed !== a.id) { arm(a.id); return; } send(a, value); };
    const build = (defs) => {
      parts.clear();
      acts.replaceChildren(...defs.map((a) => {
        if (a.kind === 'slider') {
          const r = a.range || { min: 0, max: 100, step: 1 };
          // as many decimals as the lowest value or the step has: a 0.01 step shows 0.04, not 0, and a 0.25 minimum with a
          // 0.5 step shows 1.25, not 1.3 (what is shown is what is sent)
          const decimalsOf = (x) => Math.min(6, (String(x).split('.')[1] || '').length);
          const decimals = Math.max(decimalsOf(r.min), decimalsOf(r.step));
          const shown = (x) => x.toFixed(decimals);
          const input = h('input', 'mq-range');
          Object.assign(input, { type: 'range', min: r.min, max: r.max, step: r.step });
          input.setAttribute('aria-label', a.name);
          const val = h('b', 'mq-sv'), go = h('button', 'mq-go');
          const row = h('div', 'mq-slider', h('span', 'mq-an', a.name), input, val, go);
          const p = { row, input, val, go, dragging: false, pending: null, shown };
          input.addEventListener('pointerdown', () => { p.dragging = true; });
          // a tap that does not move the thumb fires no change: the slider follows its state again when the finger lifts
          for (const end of ['pointerup', 'pointercancel']) input.addEventListener(end, () => { p.dragging = false; });
          input.addEventListener('input', () => { val.textContent = shown(+input.value); });
          input.addEventListener('change', () => {
            p.dragging = false;
            if (a.askFirst !== false) { p.pending = +input.value; arm(a.id); } else send(a, +input.value);
          });
          go.addEventListener('click', () => { if (armed === a.id && p.pending != null) send(a, p.pending); });
          parts.set(a.id, p);
          return row;
        }
        const btn = h('button', 'mq-btn ' + (a.kind === 'toggle' ? 'toggle' : 'button'), h('span', 'mq-an', a.name), h('span', 'mq-as'));
        btn.addEventListener('click', () => tap(a));
        parts.set(a.id, { row: btn });
        return btn;
      }));
    };
    const refresh = () => {
      const all = o.control === true && Array.isArray(cfg?.mqttActions) ? cfg.mqttActions : [];
      const byId = new Map(all.map((a) => [a.id, a]));
      const defs = actionIds.map((id) => byId.get(id)).filter(Boolean);
      const key = JSON.stringify(defs);
      if (key !== actsKey) { actsKey = key; build(defs); }
      acts.hidden = !defs.length;
      for (const a of defs) {
        const p = parts.get(a.id);
        const item = a.stateKey && Object.prototype.hasOwnProperty.call(D.push, a.stateKey) ? D.push[a.stateKey] : null;
        p.row.classList.toggle('armed', armed === a.id);
        p.row.classList.toggle('busy', busy.has(a.id));
        if (a.kind === 'slider') {
          // the stored value shows where the slider stands, unless a finger is on it or a value waits to be sent
          const num = item ? +pushView(item).value : NaN;
          if (!p.dragging && armed !== a.id && Number.isFinite(num)) p.input.value = num;
          if (armed !== a.id) p.pending = null;
          p.val.textContent = p.shown(+p.input.value);
          p.go.hidden = armed !== a.id;
          p.go.textContent = tpv('Send {value}', { value: p.shown(p.pending ?? +p.input.value) });
          continue;
        }
        const on = a.kind === 'toggle' ? mqttOn(item) : null;
        p.row.classList.toggle('on', on === true);
        p.row.querySelector('.mq-as').textContent = armed === a.id ? tp('Tap again to send') : a.kind === 'toggle' ? (on == null ? '—' : fmtValue(on)) : '';
      }
    };

    const render = () => {
      refresh();
      const items = keys.map((k) => [k, Object.prototype.hasOwnProperty.call(D.push, k) ? D.push[k] : null]); // not Object.prototype for "__proto__"
      const at = status?.lastMessageAt;
      const key = JSON.stringify([status, failed, at ? ago(at) : '', items.map(([k, it]) => [k, it ? [it.at, ago(it.at)] : null]), box.clientHeight]);
      if (key === lastKey) return;
      lastKey = key;
      const rows = items.map(([k, it]) => {
        if (!it) return h('div', 'mq-row none', h('span', 'mq-k', k), h('span', 'mq-v', t('w.noDataYet')), h('span', 'mq-age'));
        const v = pushView(it), unit = v.unit ?? '';
        const row = h('div', 'mq-row', h('span', 'mq-k', v.title || k), h('b', 'mq-v', String(v.value === undefined && Array.isArray(v.items) ? v.items.map((x) => (x && typeof x === 'object' ? JSON.stringify(x) : fmtValue(x))).join(', ') : fmtValue(v.value)).slice(0, 200), unit ? h('small', null, unit) : null), h('span', 'mq-age', ago(it.at)));
        const c = v.color || LEVEL_COLOR[levelOf(v)];
        if (c) row.style.setProperty('--c', c);
        return row;
      });
      title.replaceChildren(o.title || 'MQTT', h('span', 'w-sub mq-last', tp('Last message') + ' ' + (at ? ago(at) : '—')));
      state.className = 'mq-state ' + (failed ? 'error' : status ? status.state : 'connecting');
      state.replaceChildren(h('span', 'mq-dot'), h('span', 'mq-text', stateText()));
      // the list is drawn anew: a list scrolled down to later keys stays where it was
      const top = body.querySelector('.mq-list')?.scrollTop || 0;
      body.replaceChildren(...(rows.length ? [h('div', 'mq-list', ...rows)] : []));
      const list = body.querySelector('.mq-list');
      if (list) list.scrollTop = top;
    };
    const tick = every(5000, async () => { const ok = await load(); render(); return ok; }, 15_000);
    return { update: () => { tick(); render(); }, destroy() { clearTimeout(armTimer); } };
  },
};

W.inbox = {
  needs: ['notes', 'tick'],
  create(box) {
    const list = h('div', 'inbox');
    const clear = h('button', 'mini-btn', tp('Clear'));
    clear.addEventListener('click', () => { haptic(); D.notes = []; store.set('notes', []); emit('notes'); });
    box.append(h('div', 'w-title', en('Notifications'), clear), list);
    let shown = '';
    return {
      update(kind) {
        const key = D.notes.length + ':' + (D.notes[0]?.at || 0) + ':' + Math.floor(Date.now() / 60000);
        if (key === shown && kind === 'tick') return;
        shown = key;
        list.replaceChildren(...(D.notes.length ? D.notes.map((n) => {
          const e = h('div', 'ib-i', h('div', 'ib-h', h('b', null, n.title || n.text), h('span', null, ago(n.at))), n.title && n.text ? h('div', 'ib-t', n.text) : null);
          e.style.setProperty('--lc', LEVEL_COLOR[n.level] || 'var(--dim)');
          return e;
        }) : [h('div', 'empty', t('w.notifyEmpty'))]));
      },
    };
  },
};

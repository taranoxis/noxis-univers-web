(() => {
  'use strict';
  if (window.NoxisEQ) return;
  const root = new URL('../', document.currentScript.src);
  const key = 'noxis-univers:web-equalizer-v1';
  const frequencies = [70, 250, 1000, 3200, 10000];
  const labels = ['70 Hz', '250 Hz', '1 kHz', '3.2 kHz', '10 kHz'];
  const presets = {
    'Flat': [0, 0, 0, 0, 0],
    'Warm Bass': [5, 2, 0, -1, 0],
    'Clear Vocals': [-2, -2, 2, 4, 1],
    'Noxis Rock': [3, 0, -1, 3, 2]
  };
  const supported = Boolean(window.AudioContext || window.webkitAudioContext);
  const zero = () => ({enabled:false, gains:[...presets.Flat]});
  const normalize = value => ({
    enabled: value?.enabled === true,
    gains: frequencies.map((_, i) => {
      const n = value?.gains?.[i];
      return Number.isFinite(n) ? Math.min(9, Math.max(-9, Math.round(n))) : 0;
    })
  });
  const read = () => { try { return normalize(JSON.parse(localStorage.getItem(key))); } catch { return zero(); } };
  let settings = read();
  let context;
  let dialog;
  const graphs = new Set();
  const players = new Map();

  function tune(graph, immediate = false) {
    const gains = settings.enabled ? settings.gains : presets.Flat;
    const at = graph.ctx.currentTime;
    const set = (p, value) => {
      p.cancelScheduledValues(at);
      if (immediate) p.setValueAtTime(value, at);
      else p.setTargetAtTime(value, at, .024);
    };
    graph.bands.forEach((f, i) => set(f.gain, gains[i]));
    const boost = Math.max(0, ...gains);
    set(graph.trim.gain, Math.pow(10, -(boost ? boost + 1.5 : 0) / 20));
  }

  function build(ctx, target) {
    const trim = ctx.createGain();
    const bands = frequencies.map((hz, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? 'lowshelf' : i === frequencies.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = Math.min(hz, ctx.sampleRate * .45);
      f.Q.value = .9;
      return f;
    });
    trim.connect(bands[0]);
    bands.forEach((f, i) => f.connect(bands[i + 1] || target));
    const graph = {ctx, trim, bands};
    tune(graph, true);
    return graph;
  }

  function attach(el, record, ctx) {
    if (!settings.enabled || players.get(el) !== record || record.graph || ctx.state !== 'running') return;
    let graph;
    try {
      // Only local, first-party tracks (or local Blob audio) are ever routed.
      const sourceUrl = new URL(el.currentSrc || el.getAttribute('src'), location.href);
      if (!el.currentSrc && !el.getAttribute('src')) return;
      if (sourceUrl.origin !== location.origin ||
          !['https:', 'http:', 'blob:'].includes(sourceUrl.protocol)) return;
      graph = build(ctx, ctx.destination);
      const source = ctx.createMediaElementSource(el);
      try { source.connect(graph.trim); }
      catch (error) { source.connect(ctx.destination); throw error; }
      record.graph = graph;
      record.source = source;
      graphs.add(graph);
    } catch {
      if (graph) [graph.trim, ...graph.bands].forEach(n => n.disconnect());
    }
  }

  function prepare(el, gesture = false) {
    const record = players.get(el);
    if (!supported || !record || (!settings.enabled && !record.graph && !gesture)) return;
    let ctx = record.ctx || context;
    try {
      if (!ctx && gesture) context = ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (!ctx) return;
      if (ctx.state === 'running') attach(el, record, ctx);
      else if (gesture && ctx.state !== 'closed') ctx.resume().then(() => attach(el, record, ctx)).catch(() => {});
    } catch { /* Leave the native player unchanged if Web Audio is unavailable. */ }
  }

  function register(el, ctx = null) {
    if (!el || players.has(el)) return;
    const record = {ctx, graph:null, source:null};
    record.onPlay = () => prepare(el, true);
    players.set(el, record);
    el.addEventListener('play', record.onPlay);
    el.addEventListener('pointerup', record.onPlay);
    el.addEventListener('keydown', record.onPlay);
  }

  function release(el) {
    const record = players.get(el);
    if (!record) return;
    el.removeEventListener('play', record.onPlay);
    el.removeEventListener('pointerup', record.onPlay);
    el.removeEventListener('keydown', record.onPlay);
    players.delete(el);
    if (record.graph) {
      graphs.delete(record.graph);
      [record.source, record.graph.trim, ...record.graph.bands].forEach(n => n.disconnect());
    }
  }

  function connectOutput(ctx, node, target) {
    let graph;
    try {
      graph = build(ctx, target);
      node.connect(graph.trim);
      graphs.add(graph);
    } catch {
      if (graph) [graph.trim, ...graph.bands].forEach(n => n.disconnect());
      node.connect(target);
    }
  }

  function refresh(gesture = false) {
    graphs.forEach(g => tune(g));
    players.forEach((_, el) => { if (!el.paused) prepare(el, gesture); });
    if (dialog) draw();
  }

  function save(next) {
    settings = normalize(next);
    try { localStorage.setItem(key, JSON.stringify(settings)); } catch {}
    refresh(true);
  }

  function draw() {
    const d = dialog;
    d.querySelector('#noxisEqEnabled').checked = settings.enabled;
    d.querySelectorAll('[data-noxis-band]').forEach((input, i) => {
      let n = settings.gains[i];
      input.value = n;
      d.querySelector('#noxisEqValue' + i).textContent = (n > 0 ? '+' : '') + n + ' dB';
    });
    d.querySelectorAll('[data-noxis-preset]').forEach(button => {
      button.setAttribute('aria-pressed', String(settings.enabled &&
        presets[button.dataset.noxisPreset].every((v, i) => v === settings.gains[i])));
    });
    const coordinates = (settings.enabled ? settings.gains : presets.Flat).map((v, i) => [16 + i * 92, 48 - v * 3.8]);
    const line = coordinates.slice(1).map(([x, y], i) => {
      const [px, py] = coordinates[i];
      return 'C' + (px+42) + ' ' + py + ' ' + (x-42) + ' ' + y + ' ' + x + ' ' + y;
    });
    const path = 'M' + coordinates[0].join(' ') + line.join(' ');
    d.querySelector('.neq-curve').setAttribute('d', path);
    d.querySelector('.neq-fill').setAttribute('d', path + ' V96 H16 Z');
    d.querySelectorAll('.neq-star').forEach((c, i) => c.setAttribute('cy', coordinates[i][1]));
  }

  function view() {
    const d = document.createElement('dialog');
    d.id = 'noxisEqDialog';
    d.setAttribute('aria-labelledby', 'noxisEqTitle');
    d.innerHTML = `
      <div class="neq-head">
        <p>✦ &nbsp; NOXIS SOUND</p>
        <h2 id="noxisEqTitle">Equalizer</h2>
      </div>
      <button class="neq-close" type="button" aria-label="Close Equalizer" autofocus>×</button>
      <div class="neq-controls">
        <label class="neq-toggle"><input id="noxisEqEnabled" type="checkbox"> Enable equalizer</label>
        <div class="neq-presets" aria-label="Equalizer presets">${Object.keys(presets).map(name =>
          '<button type="button" data-noxis-preset="' + name + '" aria-pressed="false">' + name + '</button>').join('')}</div>
        <svg class="neq-plot" viewBox="0 0 400 96" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="neqViolet" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <stop stop-color="#9d72ba" stop-opacity=".47"/><stop offset="1" stop-color="#9d72ba" stop-opacity="0"/>
          </linearGradient></defs>
          <path class="neq-grid" d="M16 20H384M16 48H384M16 76H384M16 10V87M108 10V87M200 10V87M292 10V87M384 10V87"/>
          <path class="neq-fill" fill="url(#neqViolet)"/><path class="neq-curve"/>
          ${frequencies.map((_, i) => '<circle class="neq-star" cx="' + (16+i*92) + '" cy="48" r="3"/>').join('')}
        </svg>
        <div class="neq-bands">${labels.map((label, i) => `<label class="neq-band"><span>${label}</span>
          <input type="range" min="-9" max="9" step="1" data-noxis-band="${i}" aria-label="${label} gain in decibels">
          <output id="noxisEqValue${i}">0 dB</output></label>`).join('')}</div>
        <div class="neq-resetline"><button type="button" class="neq-reset">Reset</button><small>Saved in this browser</small></div>
      </div>
      <p class="neq-note">For music in NOXIS Players. This doesn’t change your device’s sound settings.</p>
      <nav class="neq-links" aria-label="Listen in NOXIS"><a data-link="playlists/">Playlists</a>
        <a data-link="wild-wels-west/">Wild Wels West</a>
        <a data-link="projects/questions-to-the-universe/noxis-constellation-web.html">Questions to the Universe</a></nav>`;
    d.querySelectorAll('[data-link]').forEach(a => {
      const href = new URL(a.dataset.link, root);
      if (href.pathname === location.pathname || href.pathname + 'index.html' === location.pathname) a.remove();
      else a.href = href.href;
    });
    d.querySelector('.neq-close').addEventListener('click', () => d.close());
    d.querySelector('#noxisEqEnabled').addEventListener('change', e => save({...settings, enabled:e.target.checked}));
    d.querySelectorAll('[data-noxis-preset]').forEach(b =>
      b.addEventListener('click', () => save({enabled:true, gains:presets[b.dataset.noxisPreset]})));
    d.querySelectorAll('[data-noxis-band]').forEach((input, i) => input.addEventListener('input', () => {
      const gains = [...settings.gains]; gains[i] = input.valueAsNumber;
      save({enabled:true, gains});
    }));
    d.querySelector('.neq-reset').addEventListener('click', () => save(zero()));
    if (!supported) {
      d.querySelectorAll('.neq-controls button, .neq-controls input').forEach(el => { el.disabled = true; });
      d.querySelector('.neq-note').textContent = 'This browser does not support web audio equalization. Music still plays normally.';
    }
    document.body.append(d);
    return d;
  }

  function open() {
    dialog ||= view();
    draw();
    if (!dialog.open) dialog.showModal();
  }

  document.addEventListener('click', event => {
    const button = event.target instanceof Element && event.target.closest('[data-noxis-eq-open]');
    if (button) { event.preventDefault(); open(); }
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { settings = read(); refresh(); }
  });
  window.NoxisEQ = Object.freeze({register, release, prepare, connectOutput});
  const ready = () => {
    if (new URLSearchParams(location.search).get('open') === 'equalizer' &&
        document.querySelector('[data-noxis-eq-open]')) open();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, {once:true});
  else ready();
})();

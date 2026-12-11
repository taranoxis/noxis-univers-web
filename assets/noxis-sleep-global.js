(function () {
  'use strict';
  if (window.NoxisSleep) return;
  const key = 'noxis-univers:web-sleep-deadline-v1';
  const cover = new URL('noxis-sleep-cover.webp', document.currentScript.src).href;
  const restCss = new URL('noxis-sleep-rest.css', document.currentScript.src).href;
  let rest = null;
  let restoreFocus = null;
  let sawActive = false;
  const chimeKey = key + ':chimed';
  const chimeMaxDelay = 20000;
  let chimeAudio = null;
  let chimedHere = 0;
  let pendingChime = 0;

  // Audio is unlocked by a real visitor action, not by opening the page.
  function unlockChime() {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      if (!chimeAudio || chimeAudio.state === 'closed') chimeAudio = new Context();
      if (chimeAudio.state !== 'running') chimeAudio.resume().catch(() => {});
    } catch (_) { /* the visual pause still works without sound */ }
  }

  function ringOnce(endedAt) {
    if (!sawActive || chimeAudio?.state !== 'running' ||
        Date.now() - endedAt > chimeMaxDelay ||
        chimedHere === endedAt || pendingChime === endedAt) return;
    const ring = () => {
      if (persisted() !== endedAt || !sawActive || chimeAudio?.state !== 'running' ||
          Date.now() - endedAt > chimeMaxDelay || chimedHere === endedAt) return;
      try {
        if (localStorage.getItem(chimeKey) === String(endedAt)) return;
        localStorage.setItem(chimeKey, String(endedAt));
      } catch (_) { /* local-only timer when storage is disabled */ }
      chimedHere = endedAt;
      try {
        const ctx = chimeAudio;
        const now = ctx.currentTime + 0.025;
        const notes = [[784, 0, 0.3, 0.060], [1046.5, 0.16, 0.46, 0.046]];
        for (const [pitch, delay, length, volume] of notes) {
          for (const [ratio, level] of [[1, 1], [2.4, 0.10]]) {
            const start = now + delay;
            const tone = ctx.createOscillator();
            const gain = ctx.createGain();
            tone.type = 'sine';
            tone.frequency.value = pitch * ratio;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(volume * level, start + 0.014);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
            tone.connect(gain); gain.connect(ctx.destination);
            tone.onended = () => { tone.disconnect(); gain.disconnect(); };
            tone.start(start); tone.stop(start + length + 0.01);
          }
        }
      } catch (_) { /* an audio error must not interrupt the pause */ }
    };
    if (navigator.locks?.request) {
      pendingChime = endedAt;
      navigator.locks.request(chimeKey, ring)
        .catch(ring)
        .finally(() => { if (pendingChime === endedAt) pendingChime = 0; });
    } else {
      ring();
    }
  }
  function showRest() {
    if ((!sawActive && Date.now() - deadline > 300000) || !document.body || typeof HTMLDialogElement === 'undefined') return;
    if (!rest) {
      rest = document.createElement('dialog');
      rest.id = 'noxis-rest-screen';
      rest.setAttribute('aria-labelledby', 'noxis-rest-title');
      rest.setAttribute('aria-describedby', 'noxis-rest-note');
      const art = document.createElement('img'); art.alt = ''; art.src = cover;
      art.className = 'noxis-rest-art';
      const card = document.createElement('section');
      const title = document.createElement('h2'); title.id = 'noxis-rest-title'; title.textContent = 'Time to pause.';
      const note = document.createElement('p'); note.id = 'noxis-rest-note'; note.textContent = 'Your timer has ended. Your place is still here.';
      const resume = document.createElement('button'); resume.type = 'button'; resume.textContent = 'Continue browsing';
      resume.addEventListener('click', () => window.NoxisSleep.cancel());
      rest.addEventListener('cancel', (event) => {
        event.preventDefault(); window.NoxisSleep.cancel();
      });
      rest.addEventListener('close', () => {
        if (restoreFocus && restoreFocus.isConnected && typeof restoreFocus.focus === 'function') restoreFocus.focus({ preventScroll: true });
        restoreFocus = null;
      });
      card.append(title, note, resume);
      rest.append(art, card); document.body.append(rest);
    }
    if (!rest.open) {
      restoreFocus = document.activeElement;
      rest.showModal();
    }
  }
  function hideRest() { if (rest && rest.open) rest.close(); }
  const listeners = new Set();
  const maxMs = 720 * 60000;
  let deadline = 0, wake = 0, scheduled = 0;
  function persisted() {
    try {
      const n = Number(localStorage.getItem(key));
      return Number.isSafeInteger(n) && n > 0 && n <= Date.now() + maxMs ? n : 0;
    } catch (_) { return deadline; }
  }
  function check() {
    deadline = persisted();
    const remaining = deadline - Date.now();
    if (remaining > 0) {
      sawActive = true;
      hideRest();
      if (scheduled !== deadline || !wake) {
        if (wake) clearTimeout(wake);
        scheduled = deadline;
        wake = setTimeout(() => { wake = 0; check(); }, remaining);
      }
      return false;
    }
    if (wake) clearTimeout(wake);
    wake = 0;
    scheduled = 0;
    if (!deadline) { hideRest(); return false; }
    for (const listener of listeners) {
      if (listener.fired === deadline) continue;
      listener.fired = deadline;
      try { listener.fn(); } catch (_) { /* one player must not stop the others from pausing */ }
    }
    ringOnce(deadline);
    return true;
  }
  function write(value) {
    deadline = value;
    try {
      if (deadline) localStorage.setItem(key, String(deadline));
      else localStorage.removeItem(key);
    } catch (_) { /* timer still works within this page */ }
    check();
  }
  window.NoxisSleep = Object.freeze({
    check,
    now() { check(); return { deadline, remaining: Math.max(0, deadline - Date.now()) }; },
    start(minutes) {
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720) return false;
      unlockChime();
      write(Date.now() + minutes * 60000);
      return true;
    },
    cancel() { write(0); },
    onExpire(fn) {
      const entry = { fn, fired: 0 };
      listeners.add(entry);
      check();
      return () => listeners.delete(entry);
    },
    watchMedia(...media) {
      const stop = this.onExpire(() => media.forEach(el => { if (el && !el.paused) el.pause(); }));
      media.forEach(el => { if (el) el.addEventListener('timeupdate', check); });
      return () => { stop(); media.forEach(el => { if (el) el.removeEventListener('timeupdate', check); }); };
    }
  });
  // Following a link to another NOXIS page preserves the timer; a tap or
  // keystroke there can unlock its chime too. One tab claims each deadline.
  const armOnUse = () => {
    if (deadline > Date.now() && chimeAudio?.state !== 'running') unlockChime();
  };
  window.addEventListener('pointerup', armOnUse, { capture: true, passive: true });
  window.addEventListener('touchend', armOnUse, { capture: true, passive: true });
  window.addEventListener('keydown', armOnUse, { capture: true });
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  window.addEventListener('focus', check);
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) check(); });
  const installRest = () => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = restCss; document.head.append(css);
    window.NoxisSleep.onExpire(showRest);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installRest, { once: true });
  else installRest();
  check();
})();

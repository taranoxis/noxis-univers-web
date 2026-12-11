(function () {
  'use strict';
  if (window.NoxisSleep) return;
  const key = 'noxis-univers:web-sleep-deadline-v1';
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
    if (!deadline) return false;
    for (const listener of listeners) {
      if (listener.fired === deadline) continue;
      listener.fired = deadline;
      try { listener.fn(); } catch (_) { /* one player must not stop the others from pausing */ }
    }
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
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  window.addEventListener('focus', check);
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) check(); });
  check();
})();

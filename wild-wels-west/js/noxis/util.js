/* ============================================================
 * WILD WELS WEST - util.js
 * Small helpers: seeded RNG, math, tweens, formatting.
 * Everything hangs off window.NOXIS (no module system so the
 * portal also works when opened directly via file://).
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});

  /* ---------- deterministic RNG ---------- */

  /** 32-bit string hash (FNV-1a style) -> uint. Stable across sessions. */
  function hashString(str) {
    var h = 2166136261 >>> 0;
    str = String(str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** mulberry32 PRNG: returns function() -> [0,1). Deterministic per seed. */
  function makeRng(seed) {
    var a = (typeof seed === "string" ? hashString(seed) : seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Range helper: rng() mapped into [min,max). */
  function rngRange(rng, min, max) {
    return min + rng() * (max - min);
  }

  /** Pick a random element. */
  function rngPick(rng, arr) {
    return arr[Math.floor(rng() * arr.length) % arr.length];
  }

  /* ---------- math ---------- */

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  /* easings used by the cinematic camera moves */
  var ease = {
    inOutCubic: function (t) {
      t = clamp(t, 0, 1);
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    },
    outCubic: function (t) {
      t = clamp(t, 0, 1);
      return 1 - Math.pow(1 - t, 3);
    },
    outQuint: function (t) {
      t = clamp(t, 0, 1);
      return 1 - Math.pow(1 - t, 5);
    },
    inCubic: function (t) {
      t = clamp(t, 0, 1);
      return t * t * t;
    }
  };

  /* ---------- tiny tween engine (no external libs) ---------- */
  var activeTweens = [];

  /**
   * Tween numeric properties of `target` (plain object).
   * opts: { to: {key: value}, duration: ms, ease: fn, onUpdate, onDone }
   * Returns a cancel() function.
   */
  function tween(target, opts) {
    var from = {};
    var to = opts.to || {};
    for (var k in to) from[k] = target[k];
    var dur = Math.max(1, opts.duration || 600);
    var easeFn = opts.ease || ease.inOutCubic;
    var start = null;
    var cancelled = false;
    var handle = {
      cancel: function () {
        cancelled = true;
        var i = activeTweens.indexOf(step);
        if (i !== -1) activeTweens.splice(i, 1);
      }
    };
    function step(now) {
      if (cancelled) return;
      if (start === null) start = now;
      var t = clamp((now - start) / dur, 0, 1);
      var e = easeFn(t);
      for (var k in to) target[k] = lerp(from[k], to[k], e);
      if (opts.onUpdate) opts.onUpdate(e, t);
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        var i = activeTweens.indexOf(step);
        if (i !== -1) activeTweens.splice(i, 1);
        if (opts.onDone) opts.onDone();
      }
    }
    activeTweens.push(step);
    requestAnimationFrame(step);
    return handle;
  }

  /* ---------- misc ---------- */

  /** Filesystem-safe slug from an id/title. */
  function slugify(text) {
    return String(text)
      .toLowerCase()
      .replace(/[ăâ]/g, "a").replace(/î/g, "i").replace(/ș/g, "s").replace(/ț/g, "t")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "track";
  }

  /** Seconds -> "m:ss" (or "--:--" when unknown). */
  function formatTime(sec) {
    if (sec == null || !isFinite(sec) || sec < 0) return "--:--";
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  /** Escape a string for safe innerHTML insertion. */
  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /** Color helpers (hex <-> hsl) used by texture generation & halos. */
  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return { r: 136, g: 136, b: 153 };
    var n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function shiftColor(hex, dh, ds, dl) {
    var rgb = hexToRgb(hex);
    var r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h, s, l = (max + min) / 2;
    if (max === min) {
      h = s = 0;
    } else {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    h = (h + (dh || 0) / 360 + 1) % 1;
    s = clamp(s + (ds || 0), 0, 1);
    l = clamp(l + (dl || 0), 0, 1);
    /* hsl -> rgb */
    function hue2rgb(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var rr, gg, bb;
    if (s === 0) rr = gg = bb = l;
    else {
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      var p = 2 * l - q;
      rr = hue2rgb(p, q, h + 1 / 3);
      gg = hue2rgb(p, q, h);
      bb = hue2rgb(p, q, h - 1 / 3);
    }
    function toHex(x) {
      var v = Math.round(clamp(x, 0, 1) * 255).toString(16);
      return v.length < 2 ? "0" + v : v;
    }
    return "#" + toHex(rr) + toHex(gg) + toHex(bb);
  }

  NOXIS.hashString = hashString;
  NOXIS.makeRng = makeRng;
  NOXIS.rngRange = rngRange;
  NOXIS.rngPick = rngPick;
  NOXIS.clamp = clamp;
  NOXIS.lerp = lerp;
  NOXIS.ease = ease;
  NOXIS.tween = tween;
  NOXIS.slugify = slugify;
  NOXIS.formatTime = formatTime;
  NOXIS.escapeHtml = escapeHtml;
  NOXIS.hexToRgb = hexToRgb;
  NOXIS.shiftColor = shiftColor;

  /* namespaced access (NOXIS.util.*) used by the other modules */
  NOXIS.util = {
    hashString: hashString, makeRng: makeRng, rngRange: rngRange, rngPick: rngPick,
    clamp: clamp, lerp: lerp, ease: ease, tween: tween, slugify: slugify,
    formatTime: formatTime, escapeHtml: escapeHtml, hexToRgb: hexToRgb, shiftColor: shiftColor
  };
})();

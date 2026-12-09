/* ============================================================
 * WILD WELS WEST - stellartitle.js
 * NEBULA & CONSTELLATION stellar typography.
 *
 * The main title is drawn procedurally on a canvas:
 *  - the letterforms glow softly (nebula light, gold/silver/violet);
 *  - fine stardust particles trace the organic contours of the letters;
 *  - small stars sit on characteristic points and are connected by
 *    very thin lines - the title becomes a constellation;
 *  - stars pulse very slowly; a subtle stellar reflection occasionally
 *    sweeps across the letters.
 *
 * Everything is deterministic (seeded), fully legible, and respects
 * the animation settings: FULL (living sky), REDUCED / OFF (static
 * frame). No heavy dependencies - one small canvas.
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});
  var U = NOXIS.util;

  var FONT_FAMILY = '"Cormorant Garamond", Georgia, serif';
  var DUST_COLORS = ["255,211,119", "247,191,91", "255,226,164", "255,244,214"];

  function StellarTitle(container, opts) {
    this.container = container;
    this.opts = opts || {};
    this.text = opts.text || "WILD WELS WEST";
    this.animMode = opts.animations || "full";
    this.seed = opts.seed || "nebula-title-www";

    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.ready = false;
    this.introT = 0;               /* 0..1 materialize progress */
    this._t = 0;
    this._last = performance.now();
    this.running = false;

    var self = this;
    var started = false;
    function start() {
      if (started) return;
      started = true;
      self._build();
      if (self.animMode === "full") self._startLoop();
      else self._renderStatic();
    }
    /* wait for the starry serif to load, then build (max 1.6s fallback) */
    if (document.fonts && document.fonts.load) {
      document.fonts.load('italic 500 80px "Cormorant Garamond"').then(start).catch(start);
      setTimeout(start, 1600);
    } else {
      setTimeout(start, 120);
    }
  }

  /* ---------------- geometry & sampling ---------------- */

  StellarTitle.prototype._measure = function () {
    /* when the container is hidden (cover gate) clientWidth is 0 ->
     * fall back to the real viewport so the title never overflows */
    var vw = window.innerWidth;
    var fromContainer = this.container.clientWidth || Math.round(vw * 0.92);
    var W = Math.max(280, Math.min(this.opts.maxWidth || 840, fromContainer, Math.round(vw * 0.92)));
    var fontSize = Math.round(W / 9.5);
    var spacing = 0;
    return { W: W, H: Math.round(fontSize * 1.6), fontSize: fontSize, spacing: spacing };
  };

  /** Draw the text char-by-char (stable letter-spacing everywhere). */
  StellarTitle.prototype._drawText = function (ctx, m, fill) {
    ctx.font = "italic 500 " + m.fontSize + "px " + FONT_FAMILY;
    var label = "Wild Wels West";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "center";
    if (fill !== undefined) ctx.fillStyle = fill;
    ctx.fillText(label, m.W / 2, m.H * 0.72, m.W * 0.94);
  };

  StellarTitle.prototype._build = function () {
    var m = this._measure();
    this.m = m;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._dpr = dpr;
    this.canvas.width = Math.round(m.W * dpr);
    this.canvas.height = Math.round(m.H * dpr);
    this.canvas.style.width = m.W + "px";
    this.canvas.style.height = m.H + "px";
    this.canvas.style.display = "block";
    this.canvas.style.margin = "0 auto";

    /* offscreen mask: solid text for edge sampling */
    var mask = document.createElement("canvas");
    mask.width = m.W; mask.height = m.H;
    var mctx = mask.getContext("2d");
    mctx.fillStyle = "#fff";
    this._drawText(mctx, m, "#fff");
    var md = mctx.getImageData(0, 0, m.W, m.H).data;

    /* collect outline points (alpha edges) */
    var pts = [];
    for (var y = 1; y < m.H - 1; y += 2) {
      for (var x = 1; x < m.W - 1; x += 2) {
        var idx = (y * m.W + x) * 4 + 3;
        if (md[idx] > 140) {
          var edge =
            md[((y - 1) * m.W + x) * 4 + 3] <= 140 ||
            md[((y + 1) * m.W + x) * 4 + 3] <= 140 ||
            md[(y * m.W + x - 1) * 4 + 3] <= 140 ||
            md[(y * m.W + x + 1) * 4 + 3] <= 140;
          pts.push([x, y]);
        }
      }
    }

    var rng = U.makeRng(this.seed);
    this.dust = [];
    var dustCount = Math.min(950, Math.round(m.W * 1.15));
    for (var i = 0; i < dustCount && pts.length; i++) {
      var p = pts[(rng() * pts.length) | 0];
      var off = rng() < 0.72 ? 0 : 2.4;
      this.dust.push({
        x: p[0] + (rng() - 0.5) * off * 2,
        y: p[1] + (rng() - 0.5) * off * 2,
        r: 0.35 + rng() * 0.85,
        a: 0.42 + rng() * 0.55,
        c: DUST_COLORS[(rng() * DUST_COLORS.length) | 0],
        delay: rng() * 0.55
      });
    }

    /* constellation stars: well separated, on letterforms */
    this.stars = [];
    var tries = 0;
    while (this.stars.length < 5 && tries < 600 && pts.length) {
      tries++;
      var sp = pts[(rng() * pts.length) | 0];
      var ok = true;
      for (var k = 0; k < this.stars.length; k++) {
        var dx = this.stars[k].x - sp[0], dy = this.stars[k].y - sp[1];
        if (dx * dx + dy * dy < Math.pow(m.W * 0.075, 2)) { ok = false; break; }
      }
      if (ok) {
        this.stars.push({
          x: sp[0], y: sp[1],
          s: 1.1 + rng() * 1.1,
          a: 0.55 + rng() * 0.4,
          speed: 0.9 + rng() * 0.9,
          phase: rng() * 6.283,
          warm: rng() < 0.5
        });
      }
    }

    /* fine constellation lines between nearby stars */
    this.lines = [];
    var maxLen = m.W * 0.19;
    var used = {};
    var bestKey = "";
    for (i = 0; i < this.stars.length; i++) {
      var best = -1, bestD = maxLen * maxLen;
      for (var j = 0; j < this.stars.length; j++) {
        if (i === j) continue;
        var key = i < j ? i + "-" + j : j + "-" + i;
        if (used[key]) continue;
        var ddx = this.stars[j].x - this.stars[i].x;
        var ddy = this.stars[j].y - this.stars[i].y;
        var dd = ddx * ddx + ddy * ddy;
        if (dd < bestD) { bestD = dd; best = j; bestKey = key; }
      }
      if (best !== -1) {
        used[bestKey] = true;
        this.lines.push([i, best]);
      }
    }
    this.ready = true;
  };

  /* ---------------- rendering ---------------- */

  StellarTitle.prototype._render = function (now) {
    if (!this.ready) return;
    var m = this.m;
    var ctx = this.ctx;
    ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    ctx.clearRect(0, 0, m.W, m.H);

    var full = this.animMode === "full";
    var t = this._t;
    var intro = U.ease.outCubic(U.clamp(this.introT, 0, 1));

    /* nebula text: light gradient fill + two whisper-soft glow layers */
    var grad = ctx.createLinearGradient(0, m.H * 0.1, 0, m.H * 0.92);
    grad.addColorStop(0, "#fff0c4");
    grad.addColorStop(0.34, "#f6d48b");
    grad.addColorStop(0.58, "#e8b65e");
    grad.addColorStop(0.8, "#dcb779");
    grad.addColorStop(1, "#bda47a");

    ctx.save();
    ctx.globalAlpha = 0.10 * intro;
    ctx.shadowColor = "rgba(100,211,202,0.35)";
    ctx.shadowBlur = m.fontSize * 0.16;
    this._drawText(ctx, m, grad);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.15 * intro;
    ctx.shadowColor = "rgba(255,199,92,0.58)";
    ctx.shadowBlur = m.fontSize * 0.07;
    this._drawText(ctx, m, grad);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.27 * intro;
    ctx.shadowColor = "rgba(8,6,22,0.9)";
    ctx.shadowBlur = 2;
    this._drawText(ctx, m, grad);
    ctx.restore();

    /* stellar reflection sweeping across the letters (subtle, slow) */
    if (full) {
      var span = m.W + m.H;
      var cycle = 9.5;
      var sx = ((t * 0.11) % 1) * span * 2 - span * 0.5;
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      var sweep = ctx.createLinearGradient(sx - 90, 0, sx + 90, m.H);
      sweep.addColorStop(0.42, "rgba(255,250,230,0)");
      sweep.addColorStop(0.5, "rgba(255,250,230,0.13)");
      sweep.addColorStop(0.58, "rgba(255,250,230,0)");
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, m.W, m.H);
      ctx.restore();
    }

    /* stardust tracing the letters */
    for (var i = 0; i < this.dust.length; i++) {
      var p = this.dust[i];
      var da = full ? U.clamp((this.introT * 1.7) - p.delay, 0, 1) : 1;
      if (da <= 0) continue;
      ctx.globalAlpha = p.a * da * intro;
      ctx.fillStyle = "rgba(" + p.c + ",1)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* Tiny shooting stars travel along short paths anchored to the lettering. */
    for (var q = 0; q < this.dust.length; q += 19) {
      var d = this.dust[q];
      var phase = full ? (t * 0.22 + q * 0.137) % 1 : 0.55;
      var a = Math.sin(phase * Math.PI) * intro * 0.85;
      var x = d.x + (phase - 0.5) * 8, y = d.y - (phase - 0.5) * 3;
      var len = 5 + (q % 7);
      var tail = ctx.createLinearGradient(x-len,y+len*0.36,x,y);
      tail.addColorStop(0, 'rgba('+d.c+',0)');
      tail.addColorStop(1, 'rgba('+d.c+','+a+')');
      ctx.strokeStyle = tail; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x-len,y+len*0.36); ctx.lineTo(x,y); ctx.stroke();
      ctx.fillStyle = 'rgba(255,235,185,'+a+')';
      ctx.beginPath(); ctx.arc(x,y,0.95,0,Math.PI*2); ctx.fill();
    }
    /* constellation stars with a slow, gentle pulse */
    for (i = 0; i < this.stars.length; i++) {
      var st = this.stars[i];
      var pulse = full ? 0.72 + 0.28 * Math.sin(t * st.speed + st.phase) : 0.85;
      var alpha = st.a * pulse * intro;
      var col = st.warm ? "255,232,180" : "255,218,151";
      var rr = st.s * (full ? 1 : 0.9);
      /* faint halo */
      var g = ctx.createRadialGradient(st.x, st.y, 0, st.x, st.y, rr * 6);
      g.addColorStop(0, "rgba(" + col + "," + (alpha * 0.5).toFixed(3) + ")");
      g.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(st.x, st.y, rr * 6, 0, 6.283);
      ctx.fill();
      /* core + sparkle cross */
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(" + col + ",1)";
      ctx.beginPath();
      ctx.arc(st.x, st.y, rr, 0, 6.283);
      ctx.fill();
      ctx.strokeStyle = "rgba(" + col + "," + (alpha * 0.7).toFixed(3) + ")";
      ctx.lineWidth = 0.7;
      var fl = rr * 3.2;
      ctx.beginPath();
      ctx.moveTo(st.x - fl, st.y); ctx.lineTo(st.x + fl, st.y);
      ctx.moveTo(st.x, st.y - fl); ctx.lineTo(st.x, st.y + fl);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };

  StellarTitle.prototype._startLoop = function () {
    this.running = true;
    var self = this;
    function loop(now) {
      if (!self.running) return;
      requestAnimationFrame(loop);
      var dt = Math.min(0.05, (now - self._last) / 1000);
      self._last = now;
      if (self.introT < 1) {
        self.introT = Math.min(1, self.introT + dt / 1.9);
      }
      self._t += dt;
      self._render(now);
    }
    requestAnimationFrame(loop);
  };

  /** Static frame for REDUCED / OFF modes (identity kept, no motion). */
  StellarTitle.prototype._renderStatic = function () {
    this.introT = 1;
    this._render(performance.now());
  };

  StellarTitle.prototype.setAnimations = function (mode) {
    this.animMode = mode;
    if (mode === "full") {
      if (!this.running) this._startLoop();
    } else {
      this.running = false;
      this._renderStatic();
    }
  };

  StellarTitle.prototype.resize = function () {
    this._build();
    if (this.animMode === "full") {
      this.introT = Math.min(1, this.introT + 0.35); /* quick re-materialize */
    } else {
      this._renderStatic();
    }
  };

  StellarTitle.prototype.destroy = function () {
    this.running = false;
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  };

  NOXIS.StellarTitle = StellarTitle;
})();

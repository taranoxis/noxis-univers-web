/* ============================================================
 * WILD WELS WEST - galaxy2d.js
 * Simplified 2D galaxy renderer (canvas fallback).
 *
 * Used on weak hardware or when WebGL is unavailable. It renders the
 * SAME free asymmetric layout (from NOXIS.layout) - planets are still
 * worlds in space, never a grid. Lower CPU/GPU cost: pre-rendered
 * texture canvases, scrolling longitude, static shading overlay,
 * few stars, no shaders.
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});
  var U = NOXIS;
  var T = NOXIS.textures;

  function Galaxy2D(container, opts) {
    this.container = container;
    this.opts = opts || {};
    this.onHover = opts.onHover || function () {};
    this.onSelect = opts.onSelect || function () {};
    this.onLetterbox = opts.onLetterbox || function () {};
    this.animMode = opts.animations || "full";
    this.planets = {};   /* id -> record */
    this.hoveredId = null;
    this.focusedId = null;
    this.cam = { s: 1, x: 0, y: 0 };       /* current cinematic transform */
    this.camT = { s: 1, x: 0, y: 0 };
    this.flight = null;
    this.running = false;
    this.renderRequested = true;
    this.t = 0;
    this._lastT = performance.now();

    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.style.display = "block";
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");
    this.orbitPhase = 0;
    this._bindPointer();
    this._buildBackground();
  }

  /* ---------- background (stars + nebulae, pre-rendered) ---------- */
  Galaxy2D.prototype._buildBackground = function () {
    var rng = U.makeRng("2d-bg-www");
    this.stars = [];
    var n = 150;
    for (var i = 0; i < n; i++) {
      this.stars.push({
        x: rng(), y: rng(),
        s: 0.6 + rng() * 1.7,
        a: 0.15 + rng() * 0.61,
        tw: rng() < 0.4 ? (0.5 + rng() * 2) : 0,
        ph: rng() * 6.28,
        layer: rng() < 0.5 ? 0 : 1
      });
    }
    /* nebula blobs on offscreen canvases */
    this.nebulae = [];
    var palette = [
      ["#5b3fa8", "#2b4bb8", "#8f5fe8"],
      ["#c9b2f5", "#5b3fa8", "#d9a441"],
      ["#1f3a9e", "#8f5fe8", "#c9b2f5"]
    ];
    for (i = 0; i < 3; i++) {
      var c = T.nebulaSprite(3000 + i * 91, palette[i]);
      this.nebulae.push({
        img: c,
        x: (rng() - 0.5) * 1.4,
        y: (rng() - 0.5) * 1.0,
        scale: 0.9 + rng() * 0.9,
        alpha: 0.4 + rng() * 0.2,
        layer: 0
      });
    }
    /* 3.0 - filamentary gas INSIDE the world layer (between planets,
     * drawn after the background, before the planets) + a faint
     * foreground breath + drifting cosmic dust motes */
    this.midWisps = [];
    for (i = 0; i < 5; i++) {
      this.midWisps.push({
        img: T.wispSprite("2d-mid-" + i, T.WISP_PALETTES[(rng() * T.WISP_PALETTES.length) | 0]),
        x: (rng() - 0.5) * 1.1, y: (rng() - 0.5) * 0.9,
        scale: 0.16 + rng() * 0.2,
        alpha: 0.10 + rng() * 0.08,
        drift: { ax: 0.010 + rng() * 0.02, ay: 0.008 + rng() * 0.016, sp: 0.05 + rng() * 0.06, ph: rng() * 6.28 }
      });
    }
    this.foreWisps = [];
    for (i = 0; i < 2; i++) {
      this.foreWisps.push({
        img: T.wispSprite("2d-fore-" + i, T.WISP_PALETTES[(rng() * T.WISP_PALETTES.length) | 0]),
        x: (rng() - 0.5) * 1.0, y: (rng() - 0.5) * 0.8,
        scale: 0.3 + rng() * 0.25,
        alpha: 0.045 + rng() * 0.03,
        drift: { ax: 0.008 + rng() * 0.014, ay: 0.006 + rng() * 0.012, sp: 0.04 + rng() * 0.05, ph: rng() * 6.28 }
      });
    }
    this.motes = [];
    var nMotes = 110;
    for (i = 0; i < nMotes; i++) {
      this.motes.push({
        x: rng(), y: rng(),
        s: 0.7 + rng() * 1.4,
        a: 0.2 + rng() * 0.35,
        dx: (rng() - 0.5) * 0.012,
        dy: (rng() - 0.5) * 0.008,
        ph: rng() * 6.28
      });
    }
    this.galaxyImg = T.galaxySprite(777);
    this.galaxyPos = { x: -0.42, y: -0.34, scale: 0.55, rot: 0.5 };
  };

  /* ---------- planets ---------- */
  Galaxy2D.prototype.addPlanet = function (track, item, tex) {
    var rpx = Math.max(18, Math.round(item.R * (this.h / 2)));
    var texW = Math.max(160, rpx * 4);
    var texH = texW / 2;
    var scroll = document.createElement("canvas");
    scroll.width = Math.round(texW); scroll.height = Math.round(texH);
    var sctx = scroll.getContext("2d");
    /* draw the generated equirect texture into the scroll strip */
    sctx.drawImage(tex.map, 0, 0, scroll.width, scroll.height);
    var lightStrip = null;
    if(tex.surfaceLights && tex.emissive){
      lightStrip=document.createElement("canvas");
      lightStrip.width=scroll.width;lightStrip.height=scroll.height;
      lightStrip.getContext("2d").drawImage(tex.emissive,0,0,scroll.width,scroll.height);
    }
    var edgePhase = track.id === "track-15" && NOXIS.planetFinishes && NOXIS.planetFinishes.edgePhase;
    var shade = edgePhase ? edgePhase(rpx * 2 + 2) : T.shading2D(rpx * 2 + 2);
    var halo = T.glowSprite(U.shiftColor(track.planet.color, 0, 0.05, 0.18), 0.4);
    this.planets[track.id] = {
      id: track.id,
      track: track,
      item: item,
      strip: scroll,
      lightStrip: lightStrip,
      shade: shade,
      edgePhase: edgePhase,
      halo: halo,
      ring: track.planet.ring ? T.ringTexture({ seed: track.planet.seed, color: track.planet.color }) : null,
      rot: 0,
      rotSpeed: 0.12 + (U.hashString(track.id) % 100) / 100 * 0.14,
      scale: 0.001,
      revealT: 0,
      hoverS: 1
    };
  };

  Galaxy2D.prototype.revealPlanet = function (id, delayMs) {
    var p = this.planets[id];
    if (!p) return;
    setTimeout(function () {
      p.revealStart = performance.now();
      this.renderRequested = true;
    }.bind(this), delayMs || 0);
  };

  Galaxy2D.prototype.setFeaturedPlanet = function (id) {
    this.featuredPlanetId = id || null;
    this.renderRequested = true;
  };

  Galaxy2D.prototype.reposition = function (items) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var p = this.planets[it.id];
      if (!p) continue;
      p.item = it;
      p.rpxDirty = true;
      this.renderRequested = true;
    }
  };

  Galaxy2D.prototype.beginSpiralEntry = function () {
    var rows=Object.values(this.planets);
    var plan=NOXIS.spiralEntry.plan(rows.map(function(p){return p.item;}));
    var animated=this.animMode==="full"&&plan;
    this.orbitPhase=0;
    rows.forEach(function(p){p.hidden=false;p.revealStart=0;p.scale=animated?.001:1;});
    this.renderRequested=true;
    if(!animated)return 0;
    this.spiralEntry={plan:plan,elapsed:0,started:performance.now()};
    document.body.dataset.spiralEntering="active";
    return plan.duration;
  };

  Galaxy2D.prototype.endSpiralEntry = function () {
    if(!this.spiralEntry)return;
    this.spiralEntry=null;
    delete document.body.dataset.spiralEntering;
    Object.values(this.planets).forEach(function(p){
      p.arrival=null;p.hidden=false;p.revealStart=0;p.scale=1;
    });
    this.renderRequested=true;
  };

  Galaxy2D.prototype.removePlanet = function (id) {
    delete this.planets[id];
    this.renderRequested = true;
  };

  /** Fold all worlds back into darkness (the EP cover gate). */
  Galaxy2D.prototype.hideAllPlanets = function () {
    this.endSpiralEntry();
    for (var k in this.planets) {
      this.planets[k].hidden = true;
      this.planets[k].revealStart = 0;
    }
    this.renderRequested = true;
  };

  /** Unfold the worlds (entry into the galaxy). */
  Galaxy2D.prototype.revealAllPlanets = function (staggerMs) {
    var i = 0;
    for (var k in this.planets) {
      this.planets[k].hidden = false;
      this.revealPlanet(k, (staggerMs || 80) * i++);
    }
    this.renderRequested = true;
  };

  Galaxy2D.prototype.highlightPlanet = function (id, on) {
    this.focusedId = on ? id : null;
    this.renderRequested = true;
  };

  /* ---------- pointer ---------- */
  Galaxy2D.prototype._bindPointer = function () {
    var self = this;
    var el = this.canvas;
    var down = null;
    el.addEventListener("pointermove", function (e) {
      if (down) {
        self.camT.x += (e.clientX - down.x) * 0.15;
        self.camT.y += (e.clientY - down.y) * 0.15;
        down = { x: e.clientX, y: e.clientY };
        self.dragTotal = (self.dragTotal || 0) + Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
        self.renderRequested = true;
        return;
      }
      self._pointer = { x: e.clientX, y: e.clientY };
      self._hoverDirty = true;
    });
    el.addEventListener("pointerdown", function (e) {
      down = { x: e.clientX, y: e.clientY };
      self.pointerDown = true;
      self.dragTotal = 0;
    });
    el.addEventListener("pointerup", function (e) {
      down = null;
      self.pointerDown = false;
      if (self.dragTotal < 8 && !self.flight) {
        var id = self._pick(e.clientX, e.clientY);
        if (id) self.onSelect(id);
      }
    });
    el.addEventListener("wheel", function (e) {
      e.preventDefault();
      self.camT.s = U.clamp(self.camT.s * (e.deltaY > 0 ? 0.93 : 1.07), 0.55, 2.6);
      self.renderRequested = true;
    }, { passive: false });
    el.addEventListener("pointerleave", function () { down = null; self.pointerDown = false; self._setHover(null); });
    el.addEventListener("pointercancel", function () { down = null; self.pointerDown = false; self._setHover(null); });
  };

  Galaxy2D.prototype._planetPx = function (p) {
    var it = p.item;
    var pos = p.arrival || NOXIS.layout.orbitPosition(it,this.orbitPhase);
    var x = (pos.X / this.aspect) * (this.w / 2) + this.w / 2;
    var y = -pos.Y * (this.h / 2) + this.h / 2;
    var r = Math.max(7, it.R * (this.h / 2));
    return { x: x, y: y, r: r };
  };

  Galaxy2D.prototype._pick = function (cx, cy) {
    if(this.spiralEntry)return null;
    var best = null, bestD = 1e9;
    for (var k in this.planets) {
      var px = this._planetPx(this.planets[k]);
      var d = Math.hypot(cx - (this.cam.x + px.x * this.cam.s), cy - (this.cam.y + px.y * this.cam.s));
      if (d < Math.max(15,px.r * this.cam.s * 1.15) && d < bestD) { best = k; bestD = d; }
    }
    return best;
  };

  Galaxy2D.prototype._setHover = function (id) {
    if (this.hoveredId === id) return;
    this.hoveredId = id;
    this.container.style.cursor = id ? "pointer" : "";
    this.onHover(id);
    this.renderRequested = true;
  };

  /* ---------- cinematic moves ---------- */
  Galaxy2D.prototype.playIntro = function () {
    var self = this;
    var st = { s: 1.5 };
    this.cam.s = 1.5;
    return new Promise(function (resolve) {
      U.tween(st, {
        to: { s: 1 },
        duration: 2600,
        ease: U.ease.inOutCubic,
        onUpdate: function () { self.cam.s = st.s; self.renderRequested = true; },
        onDone: resolve
      });
    });
  };

  Galaxy2D.prototype.flyToPlanet = function (id, mode, instant) {
    var p = this.planets[id];
    if (!p) return Promise.resolve();
    var self = this;
    var px = this._planetPx(p);
    var portrait = mode === "top";
    var radius = portrait ? Math.min(this.h * 0.16, this.w * (p.ring ? 0.20 : 0.25)) :
      Math.min(this.h * 0.24, this.w * (p.ring ? 0.095 : 0.14));
    var scale = radius / px.r;
    var target = {
      s: scale,
      x: this.w * (portrait ? 0.5 : 0.77) - px.x * scale,
      y: this.h * (portrait ? 0.245 : 0.50) - px.y * scale
    };
    if (instant) {
      if (this.flight) this.flight.cancel();
      this.flight = null;
      this.camLocked = true;
      Object.assign(this.cam, target);
      this._setHover(null);
      this.renderRequested = true;
      return Promise.resolve();
    }
    var st = { s: this.cam.s, x: this.cam.x, y: this.cam.y };
    this.onLetterbox(true);
    this._setHover(null);
    this.camLocked = true;
    return new Promise(function (resolve) {
      self.flight = U.tween(st, {
        to: target,
        duration: 1500,
        ease: U.ease.inOutCubic,
        onUpdate: function () {
          self.cam.s = st.s; self.cam.x = st.x; self.cam.y = st.y;
          self.renderRequested = true;
        },
        onDone: function () { self.flight = null; resolve(); }
      });
    });
  };

  Galaxy2D.prototype.flyHome = function () {
    var self = this;
    var st = { s: this.cam.s, x: this.cam.x, y: this.cam.y };
    this.camLocked = true;
    return new Promise(function (resolve) {
      self.flight = U.tween(st, {
        to: { s: 1, x: 0, y: 0 },
        duration: 1300,
        ease: U.ease.inOutCubic,
        onUpdate: function () {
          self.cam.s = st.s; self.cam.x = st.x; self.cam.y = st.y;
          self.renderRequested = true;
        },
        onDone: function () {
          self.flight = null;
          self.camLocked = false;
          self.camT = { s: 1, x: 0, y: 0 };
          self.onLetterbox(false); resolve();
        }
      });
    });
  };

  /* ---------- drawing ---------- */
  Galaxy2D.prototype.draw = function () {
    var ctx = this.ctx;
    var W = this.w, H = this.h;
    var cam = this.cam;
    ctx.setTransform(this._dpr || 1, 0, 0, this._dpr || 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var px = this._parX || 0, py = this._parY || 0;
    var animate = this.animMode === "full";
    var dt=Math.min(.05,(performance.now()-this._lastT)/1000);
    this.t += animate ? dt : 0;
    this._lastT = performance.now();
    var entry=this.spiralEntry;
    if(entry){
      entry.elapsed=(performance.now()-entry.started)/1000;
      if(entry.elapsed>=entry.plan.duration){this.endSpiralEntry();entry=null;}
      else {
        Object.values(this.planets).forEach(function(p){
          p.arrival=NOXIS.spiralEntry.frame(entry.plan,p.item,entry.elapsed);
          if(p.arrival)p.scale=p.arrival.scale;
        });
      }
    }
    if(!entry && animate && !this.featuredPlanetId && !this.hoveredId && !this.focusedId &&
       !this.pointerDown && !this.flight && !this.camLocked) this.orbitPhase+=dt;
    /* background layer (nebulae + galaxy), partial parallax & zoom */
    ctx.save();
    ctx.translate(W / 2 + px * 14, H / 2 + py * 10);
    ctx.scale(1 + (cam.s - 1) * 0.25, 1 + (cam.s - 1) * 0.25);
    ctx.translate(-W / 2, -H / 2);
    var g = this.galaxyPos;
    ctx.globalAlpha = 0;
    this._drawImageRot(ctx, this.galaxyImg,
      (g.x * 0.5 + 0.5) * W + px * 20, (g.y * 0.5 + 0.5) * H + py * 14,
      W * g.scale, W * g.scale, g.rot);
    for (var i = 0; i < this.nebulae.length; i++) {
      var nb = this.nebulae[i];
      ctx.globalAlpha = nb.alpha * 0.08;
      ctx.drawImage(nb.img,
        (nb.x * 0.5 + 0.5) * W - W * nb.scale / 2 + px * 26,
        (nb.y * 0.5 + 0.5) * H - W * nb.scale / 2 + py * 18,
        W * nb.scale, W * nb.scale);
    }
    ctx.globalAlpha = 1;
    /* far stars */
    for (i = 0; i < this.stars.length; i++) {
      var s = this.stars[i];
      if (s.layer !== 0) continue;
      var a = s.tw && animate ? s.a * (0.7 + 0.3 * Math.sin(this.t * s.tw + s.ph)) : s.a;
      ctx.globalAlpha = a;
      ctx.fillStyle = "#dfe6ff";
      ctx.fillRect((s.x * W + px * 34) % W, s.y * H + py * 22, s.s, s.s);
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    /* world layer: filamentary gas BETWEEN the planets, then the
     * planets themselves, then the faint foreground breath */
    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.s, cam.s);

    for (var i = 0; i < this.midWisps.length; i++) {
      var mw = this.midWisps[i];
      var ox = animate ? Math.sin(this.t * mw.drift.sp + mw.drift.ph) * mw.drift.ax : 0;
      var oy = animate ? Math.cos(this.t * mw.drift.sp * 0.8 + mw.drift.ph) * mw.drift.ay : 0;
      ctx.globalAlpha = mw.alpha;
      ctx.drawImage(mw.img,
        (mw.x + ox) * W - W * mw.scale / 2,
        (mw.y + oy) * H - W * mw.scale / 2,
        W * mw.scale, W * mw.scale);
    }
    ctx.globalAlpha = 1;

    var ids = Object.keys(this.planets);
    ids.sort(function (a, b) { return this.planets[b].item.z - this.planets[a].item.z; }.bind(this));
    for (i = 0; i < ids.length; i++) {
      if (!this.featuredPlanetId || ids[i] === this.featuredPlanetId) {
        this._drawPlanet(ctx, this.planets[ids[i]], animate);
      }
    }

    for (i = 0; i < this.foreWisps.length; i++) {
      var fw = this.foreWisps[i];
      var fox = animate ? Math.sin(this.t * fw.drift.sp + fw.drift.ph) * fw.drift.ax : 0;
      var foy = animate ? Math.cos(this.t * fw.drift.sp * 0.8 + fw.drift.ph) * fw.drift.ay : 0;
      ctx.globalAlpha = fw.alpha;
      ctx.drawImage(fw.img,
        (fw.x + fox) * W - W * fw.scale / 2,
        (fw.y + foy) * H - W * fw.scale / 2,
        W * fw.scale, W * fw.scale);
    }

    /* cosmic dust motes */
    ctx.globalAlpha = 1;
    for (i = 0; i < this.motes.length; i++) {
      var mo = this.motes[i];
      if (animate) {
        mo.x += mo.dx * 0.016;
        mo.y += mo.dy * 0.016;
        if (mo.x < 0) mo.x += 1; else if (mo.x > 1) mo.x -= 1;
        if (mo.y < 0) mo.y += 1; else if (mo.y > 1) mo.y -= 1;
      }
      ctx.globalAlpha = mo.a;
      ctx.fillStyle = "#e0c394";
      ctx.fillRect(mo.x * W + px * 20, mo.y * H + py * 14, mo.s, mo.s);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };

  Galaxy2D.prototype._drawPlanet = function (ctx, p, animate) {
    var px = this._planetPx(p);
    if (p.rpxDirty || !p._lastR || Math.abs(p._lastR - px.r) > 1) {
      p.shade = p.edgePhase ? p.edgePhase(px.r * 2 + 2) : T.shading2D(px.r * 2 + 2);
      p._lastR = px.r;
      p.rpxDirty = false;
    }
    var r = px.r;
    /* reveal animation */
    if (p.revealStart) {
      var k = U.clamp((performance.now() - p.revealStart) / 700, 0, 1);
      p.scale = U.ease.outCubic(k);
      this.renderRequested = true;
    }
    var sc = p.scale * (this.hoveredId === p.id ? 1.05 : 1);
    if (sc <= 0.001 || p.hidden) return;

    if (animate) p.rot += p.rotSpeed * 0.016;

    /* halo (subtle - astronomical, not decorative) */
    ctx.globalAlpha = (this.hoveredId === p.id ? 0.55 : 0.3) * sc +
      (this.focusedId === p.id ? 0.22 + 0.13 * Math.sin(performance.now() / 240) : 0);
    var haloS = r * 2.6;
    ctx.drawImage(p.halo, px.x - haloS / 2, px.y - haloS / 2, haloS, haloS);
    ctx.globalAlpha = 1;

    /* ring behind */
    if (p.ring) this._drawRing(ctx, p, px, r, sc, true);

    /* sphere: clipped scrolling texture + shading */
    ctx.save();
    ctx.beginPath();
    ctx.arc(px.x, px.y, r * sc, 0, Math.PI * 2);
    ctx.clip();
    var D = 2 * r * sc;                 /* sphere diameter on screen  */
    var scrollPx = ((p.rot * r) % D + D) % D;
    var x0 = px.x - r * sc - scrollPx;
    /* draw the 2:1 strip twice (width 2D each) for a seamless wrap */
    ctx.drawImage(p.strip, x0, px.y - r * sc, 2 * D, D);
    ctx.drawImage(p.strip, x0 + 2 * D, px.y - r * sc, 2 * D, D);
    ctx.drawImage(p.shade, px.x - r * sc, px.y - r * sc, D, D);
    if(p.lightStrip){
      ctx.globalCompositeOperation="screen";
      ctx.globalAlpha=.78;
      ctx.drawImage(p.lightStrip,x0,px.y-r*sc,2*D,D);
      ctx.drawImage(p.lightStrip,x0+2*D,px.y-r*sc,2*D,D);
    }
    ctx.restore();

    /* ring front */
    if (p.ring) this._drawRing(ctx, p, px, r, sc, false);
  };

  Galaxy2D.prototype._drawRing = function (ctx, p, px, r, sc, behind) {
    var rw = r * 2.25 * 2 * sc;
    var rh = rw * 0.32;
    ctx.save();
    ctx.translate(px.x, px.y + (behind ? -r * 0.12 : r * 0.12) * sc);
    ctx.rotate(-0.28);
    ctx.globalAlpha = behind ? 0.85 : 1;
    if (behind) {
      ctx.drawImage(p.ring, -rw / 2, -rh / 2, rw, rh);
    } else {
      /* front half only: clip to lower half */
      ctx.beginPath();
      ctx.rect(-rw / 2, 0, rw, rh / 2);
      ctx.clip();
      ctx.drawImage(p.ring, -rw / 2, -rh / 2, rw, rh);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  Galaxy2D.prototype._drawImageRot = function (ctx, img, x, y, w, h, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  };

  /* ---------- lifecycle ---------- */
  Galaxy2D.prototype.start = function () {
    this.running = true;
    var self = this;
    function loop() {
      if (!self.running) return;
      requestAnimationFrame(loop);
      if (self.animMode === "off" && !self.renderRequested && !self.flight) return;
      self.renderRequested = false;
      /* smooth camera (suspended while a cinematic move holds the frame) */
      if (!self.camLocked) {
        self.cam.s += (self.camT.s - self.cam.s) * 0.12;
        self.cam.x += (self.camT.x - self.cam.x) * 0.12;
        self.cam.y += (self.camT.y - self.cam.y) * 0.12;
        if (self._hoverDirty && !self.flight) {
          self._hoverDirty = false;
          self._setHover(self._pointer ? self._pick(self._pointer.x, self._pointer.y) : null);
        }
      }
      self.draw();
    }
    requestAnimationFrame(loop);
  };

  Galaxy2D.prototype.setParallax = function (nx, ny) {
    this._parX = 0; this._parY = 0;
    this._hoverDirty = true;
    this.renderRequested = true;
  };

  Galaxy2D.prototype.setAnimations = function (mode) {
    this.animMode = mode;
    if(mode!=="full")this.endSpiralEntry();
    this.renderRequested = true;
  };

  Galaxy2D.prototype.resize = function (w, h) {
    this.w = w; this.h = h; this.aspect = w / h;
    var dpr = Math.min(window.devicePixelRatio || 1, this.opts.quality === "low" ? 1.25 : 1.75);
    this._dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.renderRequested = true;
  };

  Galaxy2D.prototype.getFps = function () { return 0; };
  Galaxy2D.prototype.pause = function () { this.running = false; };
  Galaxy2D.prototype.resume = function () {
    if (!this.running) { this.running = true; this.start(); }
  };
  Galaxy2D.prototype.destroy = function () {
    this.running = false;
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  };

  NOXIS.Galaxy2D = Galaxy2D;
})();

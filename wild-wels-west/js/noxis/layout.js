/* ============================================================
 * WILD WELS WEST - layout.js
 * One continuous spiral, at different depths, around the golden core.
 * The legacy free layout remains a safe fallback for other views.
 *
 * The algorithm is deterministic per catalog (seeded by planet
 * id), adapts to any viewport aspect and NEVER lets two planets
 * overlap, including on phones/tablets. It shrinks the whole
 * population gracefully when the universe gets crowded and
 * reports "crowded" so the app can enable free navigation.
 *
 * Pure function (no DOM) => unit-testable in Node.
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    (root.NOXIS = root.NOXIS || {}).layout = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var FOV_DEG = 55;
  var CAM_Z_HOME = 12.5; /* the camera rests here in the galaxy view */

  /**
   * Compute the layout.
   *
   * @param {Array}  planets [{ id, size }]  (size = planet.size factor)
   * @param {number} aspect   viewport width / height
   * @param {Object} opts     { seedSalt, minDepth, maxDepth, titleBand }
   * @returns {{items: Array, crowded: boolean}}
   *   item: { id, worldRadius, z, x, y,          <- world space (three.js)
   *           X, Y, R,                            <- screen space, Y up, half-height units
   *           depthClass }                        <- 'near' | 'mid' | 'far'
   */
  function computeLayout(planets, aspect, opts) {
    opts = opts || {};
    var seedSalt = opts.seedSalt || "wild-wels-west";
    var minD = opts.minDepth || 7.0;
    var maxD = opts.maxDepth || 27.0;
    /* real viewport (px) -> the title exclusion rectangle derives from the
     * actual pixel geometry of the stellar title block */
    var cfg = {
      aspect: aspect,
      vw: opts.viewportWidth || Math.round(aspect * 720),
      vh: opts.viewportHeight || 720
    };
    var n = planets.length;
    var out = [];
    if (!n) return { items: out, crowded: false };

    var tanHalf = Math.tan((FOV_DEG * Math.PI / 180) / 2);

    /* ---------- 1. sample depths, radii, raw positions ---------- */
    var i, p, r;
    var items = [];
    for (i = 0; i < n; i++) {
      p = planets[i];
      var rng = (typeof NOXIS !== "undefined" && NOXIS.makeRng)
        ? NOXIS.makeRng(seedSalt + "::" + p.id)
        : simpleRng(seedSalt + "::" + p.id);
      var size = Math.max(0.35, Math.min(2.2, p.size || 1));
      var worldRadius = 0.48 * Math.pow(size, 0.75);

      /* depth mixture: few close, most mid-field, many very far away ->
       * obvious differences of distance, size and depth */
      var u = rng();
      var z, depthClass;
      if (u < 0.24) { z = 6.5 + rng() * 4.0; depthClass = "near"; }
      else if (u < 0.64) { z = 10.5 + rng() * 7.0; depthClass = "mid"; }
      else { z = 17.5 + rng() * 12.5; depthClass = "far"; }
      z = Math.max(minD, Math.min(maxD, z));

      // Two foreground anchors echo the cover’s lava and ringed worlds.
      // Other worlds retain their seeded depth; phones get a gentler scale.
      if (p.id === "track-01" || p.id === "track-02") {
        z = Math.max(minD, aspect >= 0.9 ? 7.3 : 8.6);
        worldRadius *= aspect >= 0.9 ? (p.id === "track-01" ? 1.36 : 1.22) : 1.10;
        depthClass = "near";
      }

      /* projected radius in half-height units at rest camera distance */
      var Rproj = worldRadius / (tanHalf * z);

      /* golden-angle spiral seed with jitter: even coverage, fast
       * convergence, and never any lattice impression */
      var t = (i + 0.5) / n;
      var ang = i * 2.399963229728653 + rng() * 0.35;
      var rad = Math.sqrt(t) * 0.94 + (rng() - 0.5) * 0.10;
      items.push({
        id: p.id,
        size: size,
        worldRadius: worldRadius,
        z: z,
        depthClass: depthClass,
        X: Math.cos(ang) * rad * 0.98 * Math.max(1, aspect * 1.12),
        Y: Math.sin(ang) * rad * 1.02,
        R: Rproj
      });
    }

    if (opts.spiral && n > 1) return placeSpiral(items, cfg, tanHalf);

    /* ---------- 2. capacity check -> graceful global shrink ------- */
    var frame = boundsFor(cfg);
    var avail = usableArea(cfg, frame);
    var need = 0;
    for (i = 0; i < items.length; i++) {
      need += Math.PI * items[i].R * items[i].R;
    }
    var crowded = false;
    var shrink = Math.sqrt((avail * 0.52) / Math.max(1e-6, need));
    if (shrink < 1) {
      shrink = Math.max(0.55, shrink);
      for (i = 0; i < items.length; i++) items[i].R *= shrink;
      if (shrink <= 0.56) crowded = true;
    }

    /* ---------- 3. constraint relaxation (pairwise repulsion) ----- */
    var PAD = 0.05;
    for (r = 0; r < 4; r++) {
      relax(items, cfg, PAD, Math.min(320, 120 + items.length * 6));
      hardResolve(items, cfg, PAD, 150);
      var worst = worstOverlap(items, PAD);
      if (worst >= 1 - 1e-9) break;
      /* still colliding -> shrink a bit and try again */
      for (i = 0; i < items.length; i++) items[i].R *= 0.8;
      crowded = crowded || r >= 1;
    }
    /* final pass with the DEFINITIVE radii: the shrink above changes the
     * inflated title rectangle, so every planet is re-constrained once
     * more with its final size */
    relax(items, cfg, PAD, 60);
    hardResolve(items, cfg, PAD, 80);

    /* ---------- 4. project to world space, sort far -> near ------- */
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      var halfH = tanHalf * it.z;
      it.worldRadius = it.R * halfH;
      it.x = it.X * halfH;
      it.y = it.Y * halfH;
      out.push(it);
    }
    out.sort(function (a, b) { return b.z - a.z; });

    return { items: out, crowded: crowded };
  }

  // The gold core is the same point in the backplate on every device.
  function goldenCore(aspect) {
    var imageAspect = 1672 / 941;
    var span = Math.max(1, imageAspect / aspect);
    var height = Math.max(1, aspect / imageAspect);
    var offset = aspect <= 0.9 ? 0.73 : 0.56;
    var x = 0.719 * span - (span - 1) * offset;
    var y = 0.68 * height - (height - 1) * 0.55;
    return [x, y];
  }

  function buildSpiral(cfg) {
    var a = cfg.aspect, core = goldenCore(a), x = core[0], y = core[1];
    // Outer arm sweeps down the left, around the bottom, then turns
    // inward from the right. Keep the title and top navigation clear.
    var portrait = a < 0.9;
    var anchors = portrait
      ? [[.13,.415],[.15,.54],[.13,.665],[.22,.792],[.43,.884],[.65,.864],
         [.84,.794],[.91,.652],[.865,.535],[.69,.448],[.51,.463],
         [x-.34,y-.092],[x-.318,y+.035],[x-.19,y+.094],[x-.063,y+.082],
         [x+.029,y+.039],[x,y]]
      : [[.105,.350],[.162,.449],[.176,.566],[.222,.679],[.357,.791],
         [.53,.832],[.704,.855],[.849,.806],[.924,.713],[.921,.599],
         [.87,.496],[.785,.446],[.72,.448],[x-.17,y-.143],
         [x-.193,y-.045],[x-.14,y+.048],[x-.05,y+.092],[x+.043,y+.071],
         [x+.077,y+.019],[x+.049,y-.018],[x,y]];
    if (cfg.vh <= 500 && a > 1.4) {
      // Short landscape view: separate the bottom edge from the inner turn.
      anchors = [[.104,.39],[.157,.59],[.232,.766],[.377,.858],[.555,.888],
        [.76,.88],[.905,.78],[.936,.58],[.868,.42],[.739,.404],
        [x-.154,y-.148],[x-.157,y-.055],[x-.087,y+.032],[x+.008,y+.045],[x,y]];
    }
    var pts = [], length = 0, prev = null;
    for (var k = 0; k < anchors.length - 1; k++) {
      var p0 = anchors[Math.max(0,k-1)], p1 = anchors[k];
      var p2 = anchors[k+1], p3 = anchors[Math.min(k+2,anchors.length-1)];
      for (var j = 0; j <= 10; j++) {
        if (k && j === 0) continue;
        var u = j/10, u2 = u*u, u3 = u2*u;
        var v = [0,1].map(function (d) {
          return .5 * (2*p1[d] + (-p0[d]+p2[d])*u +
            (2*p0[d]-5*p1[d]+4*p2[d]-p3[d])*u2 +
            (-p0[d]+3*p1[d]-3*p2[d]+p3[d])*u3);
        });
        var pt = { X:(v[0]*2-1)*a, Y:1-v[1]*2, s:0 };
        if (prev) length += Math.hypot(pt.X-prev.X,pt.Y-prev.Y);
        pt.s = length; pts.push(pt); prev = pt;
      }
    }
    return { points:pts, length:length };
  }

  function pointOnSpiral(curve, s) {
    var pts = curve.points, lo = 0, hi = pts.length-1;
    s = Math.max(0, Math.min(curve.length, s));
    while (hi-lo > 1) {
      var m = (lo+hi)>>1;
      if (pts[m].s < s) lo=m; else hi=m;
    }
    var a=pts[lo], b=pts[hi], f=(s-a.s)/(b.s-a.s || 1);
    return { X:a.X+(b.X-a.X)*f, Y:a.Y+(b.Y-a.Y)*f };
  }

  function placeSpiral(items, cfg, tanHalf) {
    var n=items.length, c=buildSpiral(cfg), portrait=cfg.aspect<.9;
    var first=c.length*.018, last=c.length*.874;
    var weights=[0], total=0;
    for(var i=1;i<n;i++){
      total += 0.095 + Math.min(.23,items[i-1].R+items[i].R)*.72;
      weights.push(total);
    }
    var drift=Math.min(portrait ? .013 : .024,c.length/(n*11)), small=Infinity;
    for(i=0;i<n;i++){
      var it=items[i], s=first+(last-first)*weights[i]/total, p=pointOnSpiral(c,s);
      it.X=p.X; it.Y=p.Y; it.orbitS=s; it.orbitCurve=c; it.orbitDrift=drift;
      // Leave space for the projected outline, pointer hover scale and
      // the full, bounded drift of both neighboring worlds.
      var maxR=Math.min(cfg.aspect-Math.abs(it.X),1-Math.abs(it.Y))-.032-drift;
      it.R=Math.max(.012,Math.min(it.R*(portrait ? .89 : .91),maxR));
    }
    for(i=0;i<n;i++) for(var j=i+1;j<n;j++){
      var a=items[i], b=items[j];
      var free=Math.hypot(a.X-b.X,a.Y-b.Y)-2*drift-(portrait?.019:.031);
      var need=(a.R+b.R)*1.13;
      if(free<need){
        var f=Math.max(.08,free/need);
        a.R*=f;b.R*=f;
      }
    }
    // Make particularly small worlds readable whenever neighbors leave room.
    var readable=20/cfg.vh;
    for(i=0;i<n;i++){
      var p=items[i];
      if(p.R>=readable)continue;
      var safe=Math.min(readable,(cfg.aspect-Math.abs(p.X)-drift-.032),1-Math.abs(p.Y)-drift-.032);
      for(j=0;j<n;j++){
        if(j===i)continue;
        var q=items[j];
        safe=Math.min(safe,(Math.hypot(p.X-q.X,p.Y-q.Y)-2*drift-.02)/1.13-q.R);
      }
      p.R=Math.max(p.R,safe);
    }
    c.depths=items.map(function(it){return {s:it.orbitS,z:it.z};});
    for(i=0;i<n;i++){
      var w=items[i],h=tanHalf*w.z;
      w.x=w.X*h; w.y=w.Y*h; w.worldRadius=w.R*h;
      small=Math.min(small,w.R*cfg.vh/2);
    }
    items.sort(function(a,b){return b.z-a.z;});
    return {items:items,crowded:small<10};
  }

  function orbitPosition(it, phase) {
    if (!it.orbitCurve) return { X:it.X, Y:it.Y };
    // A very slow coherent slide on the arm, not an endless migration.
    // Motion suspends while hovering, focusing, dragging or in the player.
    var delta = Math.sin(phase*.31) * it.orbitDrift;
    return pointOnSpiral(it.orbitCurve,it.orbitS+delta);
  }

  /* ---------- internals ---------- */

  /**
   * Usable frame + title exclusion RECTANGLE, derived from the real
   * pixel geometry of the stellar title block on the actual viewport,
   * so no planet ever drifts across the letterforms on any device.
   */
  function boundsFor(cfg) {
    var aspect = cfg.aspect, vw = cfg.vw, vh = cfg.vh;
    var portrait = aspect < 0.9;
    var title;
    if (portrait) {
      var tw = Math.min(vw * 0.92, 480);
      var th = Math.min(300, vh * 0.38);
      var cyPx = Math.min(24, vh * 0.03) + th / 2;
      title = { cx: 0, rx: tw * aspect / vw, ry: th / vh, cy: 1 - 2 * cyPx / vh };
    } else {
      var tw2 = Math.min(840, vw * 0.92);
      var th2 = Math.min(340, vh * 0.48);
      var cyPx2 = Math.min(28, vh * 0.035) + th2 / 2;
      title = { cx: 0, rx: tw2 * aspect / vw, ry: th2 / vh, cy: 1 - 2 * cyPx2 / vh };
    }
    if (typeof NOXIS !== "undefined" && NOXIS.CONFIG && NOXIS.CONFIG.titleBand) {
      title = NOXIS.CONFIG.titleBand;
    }
    return {
      x: aspect - Math.min(0.20, aspect * 0.13), /* half-width limit minus padding */
      y: 0.955,          /* half-height limit minus padding */
      title: title
    };
  }

  /** Area of the frame minus the title exclusion zone (approximation). */
  function usableArea(cfg, frame) {
    var total = 2 * frame.x * 2 * frame.y;
    var t = frame.title;
    var rx = Math.min(t.rx, cfg.aspect), ry = Math.min(t.ry, 1);
    return total - 4 * rx * ry;
  }

  /** Keep planets inside the frame and out of the title zone.
   * The title zone is a RECTANGLE inflated by the planet radius, so the
   * letterforms, identity lines and motto stay perfectly readable. */
  function constrain(it, frame) {
    var maxX = frame.x - it.R;
    var maxY = frame.y - it.R;
    if (it.X > maxX) it.X = maxX;
    if (it.X < -maxX) it.X = -maxX;
    if (it.Y > maxY) it.Y = maxY;
    if (it.Y < -maxY) it.Y = -maxY;

    var t = frame.title;
    var vx = it.X - t.cx, vy = it.Y - t.cy;
    var limX = t.rx + it.R * 1.15;
    var limY = t.ry + it.R * 1.15;
    if (Math.abs(vx) < limX && Math.abs(vy) < limY) {
      /* per-planet jitter: planets escaping along the same axis must not
       * land on the exact same line (that would read as a shelf).
       * Values are absolute half-height units, NOT scaled by radius. */
      if (it._jx === undefined) {
        var jr = simpleRng(String(it.id) + "-jitter");
        it._jx = (jr() - 0.5) * 0.2;
        it._jy = (jr() - 0.5) * 0.5;
      }
      /* candidate exits on BOTH sides of each axis - in portrait the
       * upper exit often does not fit, but the lower one always does */
      var cxX = [
        t.cx + (limX + Math.abs(it._jx)),
        t.cx - (limX + Math.abs(it._jx))
      ];
      var cxY = [
        t.cy + (limY + Math.abs(it._jy)),
        t.cy - (limY + Math.abs(it._jy))
      ];
      var fitX = cxX.filter(function (c) { return Math.abs(c) <= maxX; });
      var fitY = cxY.filter(function (c) { return Math.abs(c) <= maxY; });
      var outX = limX - Math.abs(vx);
      var outY = limY - Math.abs(vy);
      if (fitX.length && (outX <= outY || !fitY.length)) {
        /* exit horizontally, keep the nearest side */
        it.X = Math.abs(fitX[0] - it.X) <= Math.abs(fitX[fitX.length - 1] - it.X)
          ? fitX[0] : fitX[fitX.length - 1];
      } else if (fitY.length) {
        it.Y = Math.abs(fitY[0] - it.Y) <= Math.abs(fitY[fitY.length - 1] - it.Y)
          ? fitY[0] : fitY[fitY.length - 1];
      } else {
        /* geometry cannot satisfy the title zone (extreme crowding):
         * slide to the nearest frame edge below the title */
        it.Y = t.cy - limY;
      }
      it.X = Math.max(-maxX, Math.min(maxX, it.X));
      it.Y = Math.max(-maxY, Math.min(maxY, it.Y));
    }
  }

  function relax(items, cfg, PAD, iterations) {
    var frame = boundsFor(cfg);
    var n = items.length;
    for (var iter = 0; iter < iterations; iter++) {
      var moved = 0;
      for (var i = 0; i < n; i++) {
        var a = items[i];
        for (var j = i + 1; j < n; j++) {
          var b = items[j];
          var dx = b.X - a.X, dy = b.Y - a.Y;
          var minD = (a.R + b.R) * 1.45 + PAD;
          var d2 = dx * dx + dy * dy;
          if (d2 >= minD * minD) continue;
          var d = Math.sqrt(d2) || 1e-5;
          var overlap = (minD - d);
          /* smaller planets yield more - keeps big worlds dominant */
          var wa = b.R / (a.R + b.R);
          var wb = a.R / (a.R + b.R);
          var ux = dx / d, uy = dy / d;
          var strength = overlap * 0.42;
          a.X -= ux * strength * wa * 2; a.Y -= uy * strength * wa * 2;
          b.X += ux * strength * wb * 2; b.Y += uy * strength * wb * 2;
          moved++;
        }
      }
      for (i = 0; i < n; i++) constrain(items[i], frame);
      if (moved === 0) break;
    }
  }

  /**
   * Hard separation phase: full-strength pairwise resolution, no
   * damping. Guarantees min distance (with a 1.5% safety margin) as
   * long as the geometry allows it.
   */
  function hardResolve(items, cfg, PAD, maxPasses) {
    var frame = boundsFor(cfg);
    var n = items.length;
    for (var pass = 0; pass < maxPasses; pass++) {
      var violations = 0;
      for (var i = 0; i < n; i++) {
        var a = items[i];
        for (var j = i + 1; j < n; j++) {
          var b = items[j];
          var dx = b.X - a.X, dy = b.Y - a.Y;
          var minD = ((a.R + b.R) * 1.45 + PAD) * 1.015;
          var d2 = dx * dx + dy * dy;
          if (d2 >= minD * minD) continue;
          var d = Math.sqrt(d2) || 1e-6;
          var ux = dx / d, uy = dy / d;
          var wa = b.R / (a.R + b.R), wb = a.R / (a.R + b.R);
          a.X -= ux * (minD - d) * wa; a.Y -= uy * (minD - d) * wa;
          b.X += ux * (minD - d) * wb; b.Y += uy * (minD - d) * wb;
          violations++;
        }
      }
      for (i = 0; i < n; i++) constrain(items[i], frame);
      if (violations === 0) break;
    }
  }

  /** Worst pair ratio dist/minDist (>=1 means no overlap at all). */
  function worstOverlap(items, PAD) {
    var worst = 2;
    for (var i = 0; i < items.length; i++) {
      for (var j = i + 1; j < items.length; j++) {
        var a = items[i], b = items[j];
        var dx = b.X - a.X, dy = b.Y - a.Y;
        var minD = (a.R + b.R) * 1.45 + PAD;
        worst = Math.min(worst, Math.sqrt(dx * dx + dy * dy) / minD);
      }
    }
    return worst;
  }

  /* Fallback RNG for the pure-Node test path (window may not exist). */
  function simpleRng(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    var a = h || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return {
    computeLayout: computeLayout,
    orbitPosition: orbitPosition,
    pointOnSpiral: pointOnSpiral,
    FOV_DEG: FOV_DEG,
    CAM_Z_HOME: CAM_Z_HOME
  };
});

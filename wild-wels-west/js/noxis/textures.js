/* ============================================================
 * WILD WELS WEST - textures.js
 * Procedural planet & space textures (no external images needed).
 *
 * Every planet is generated from its catalog entry:
 *   { seed, color, texture, size, ring, textureImage? }
 * Textures are drawn on canvases (equirectangular 2:1) and are sampled
 * through 3D value-noise ON the unit sphere, which makes them seamless.
 *
 * Also provides sprites: stars, glow halos, nebulae, spiral galaxy,
 * planetary rings, and the 2D shading overlay used by the simplified
 * (non-WebGL) renderer.
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});
  var U = NOXIS;

  /* Preset names (new astronomy-oriented set, as exposed in the Music
   * Manager) plus legacy aliases kept for catalog compatibility. */
  var PRESETS = ["rocky", "terrestrial", "ocean", "desert", "volcanic", "ice", "fractured-ice", "gold-fault", "ash-strata", "silver-scale", "tidal-basins", "shadow-basalt", "veiled-ridges", "mercury", "gasgiant", "ringed", "nebula"];
  var ALIASES = {
    magma: "volcanic",
    gas: "gasgiant",
    earth: "terrestrial",
    moon: "rocky",
    violet: "nebula",
    ringed: "gasgiant" /* ring itself comes from planet.ring */
  };
  function normalizePreset(name) {
    var p = String(name || "").toLowerCase();
    if (ALIASES[p]) p = ALIASES[p];
    return PRESETS.indexOf(p) !== -1 ? p : "rocky";
  }

  /** Natural (NASA-like) base palettes per planet type; the user color is
   * blended in gently so every world keeps its own identity. */
  var NATURAL = {
    rocky:      ["#2b2622", "#4a423a", "#6e6357", "#8c8175", "#a99e90"],
    "shadow-basalt": ["#17191c", "#272a2e", "#44494e", "#686d71", "#a9afb3"],
    "veiled-ridges": ["#1e2c36", "#394e5d", "#617886", "#8d9da8", "#b9c9d0"],
    mercury:    ["#2e2b28", "#504d49", "#79736c", "#a49b90", "#c5bcb1"],
    terrestrial:["#0d2b52", "#123a66", "#3d5a34", "#5d6a3c", "#8a7a52", "#c4bda2"],
    ocean:      ["#06203d", "#0b2e55", "#155a86", "#2a7a9e"],
    desert:     ["#5e3117", "#8a4a26", "#b06a38", "#c9915a", "#e0b878"],
    volcanic:   ["#141010", "#241a16", "#33261e", "#443227"],
    ice:        ["#8fa3b8", "#b9c9d8", "#d9e4ee", "#eef4fa"],
    gasgiant:   ["#8a744f", "#b09a70", "#d6c6a0", "#e9dfc4", "#6e5a3c"],
    nebula:     ["#241a44", "#3a2a68", "#54408e", "#6e57ab"]
  };

  /** Blend a hex color toward the user color (keeps natural luminosity). */
  function tint(hex, userColor, t) {
    var a = U.hexToRgb(hex), b = U.hexToRgb(userColor);
    var r = Math.round(U.lerp(a.r, b.r, t)), g = Math.round(U.lerp(a.g, b.g, t)), bl = Math.round(U.lerp(a.b, b.b, t));
    function hx(x) { var v = x.toString(16); return v.length < 2 ? "0" + v : v; }
    return "#" + hx(r) + hx(g) + hx(bl);
  }

  /** Ramp stops evenly spaced from the natural palette, gently tinted. */
  function paletteRamp(preset, color, t) {
    var pal = NATURAL[preset] || NATURAL.rocky;
    var stops = [];
    for (var i = 0; i < pal.length; i++) {
      stops.push([pal.length === 1 ? 0 : i / (pal.length - 1), tint(pal[i], color, t)]);
    }
    return makeRamp(stops);
  }

  /* ------------------------------------------------------------
   * 3D value noise (seeded, tileable on the sphere by construction)
   * ---------------------------------------------------------- */
  function makeNoise3(rng) {
    var p = new Uint8Array(256);
    for (var i = 0; i < 256; i++) p[i] = i;
    for (i = 255; i > 0; i--) {
      var j = (rng() * (i + 1)) | 0;
      var t = p[i]; p[i] = p[j]; p[j] = t;
    }
    var perm = new Uint8Array(512);
    for (i = 0; i < 512; i++) perm[i] = p[i & 255];

    function lat(ix, iy, iz) {
      return perm[(perm[(perm[ix & 255] + iy) & 255] + iz) & 255] / 255;
    }
    function fade(t) { return t * t * (3 - 2 * t); }

    return function noise(x, y, z) {
      var X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      var fx = fade(x - X), fy = fade(y - Y), fz = fade(z - Z);
      var c000 = lat(X, Y, Z),     c100 = lat(X + 1, Y, Z);
      var c010 = lat(X, Y + 1, Z), c110 = lat(X + 1, Y + 1, Z);
      var c001 = lat(X, Y, Z + 1), c101 = lat(X + 1, Y, Z + 1);
      var c011 = lat(X, Y + 1, Z + 1), c111 = lat(X + 1, Y + 1, Z + 1);
      var x00 = c000 + (c100 - c000) * fx, x10 = c010 + (c110 - c010) * fx;
      var x01 = c001 + (c101 - c001) * fx, x11 = c011 + (c111 - c011) * fx;
      var y0 = x00 + (x10 - x00) * fy, y1 = x01 + (x11 - x01) * fy;
      return y0 + (y1 - y0) * fz;
    };
  }

  /** Fractal Brownian motion, normalized to ~[0,1]. */
  function fbm(noise, x, y, z, octaves, gain) {
    var amp = 1, sum = 0, norm = 0, f = 1;
    gain = gain || 0.5;
    for (var o = 0; o < octaves; o++) {
      sum += amp * noise(x * f, y * f, z * f);
      norm += amp;
      amp *= gain;
      f *= 2;
    }
    return sum / norm;
  }

  /** Ridged multifractal - great for cracks & crevasses, returns ~[0,1]. */
  function ridged(noise, x, y, z, octaves) {
    var amp = 1, sum = 0, norm = 0, f = 1;
    for (var o = 0; o < octaves; o++) {
      var n = 1 - Math.abs(2 * noise(x * f, y * f, z * f) - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      f *= 2.1;
    }
    return sum / norm;
  }

  /* color ramp with a 256-entry LUT */
  function makeRamp(stops) {
    /* stops: [[pos0..1, '#hex'], ...] */
    var lut = new Uint8Array(256 * 3);
    for (var i = 0; i < 256; i++) {
      var t = i / 255, k = 0;
      while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      var a = stops[k], b = stops[k + 1] || stops[k];
      var span = Math.max(1e-6, b[0] - a[0]);
      var lt = U.clamp((t - a[0]) / span, 0, 1);
      var ca = U.hexToRgb(a[1]), cb = U.hexToRgb(b[1]);
      lut[i * 3] = Math.round(U.lerp(ca.r, cb.r, lt));
      lut[i * 3 + 1] = Math.round(U.lerp(ca.g, cb.g, lt));
      lut[i * 3 + 2] = Math.round(U.lerp(ca.b, cb.b, lt));
    }
    return function (t) {
      var idx = (U.clamp(t, 0, 1) * 255) | 0;
      return [lut[idx * 3], lut[idx * 3 + 1], lut[idx * 3 + 2]];
    };
  }

  function mix(c1, c2, t) {
    return [
      Math.round(U.lerp(c1[0], c2[0], t)),
      Math.round(U.lerp(c1[1], c2[1], t)),
      Math.round(U.lerp(c1[2], c2[2], t))
    ];
  }

  /* ------------------------------------------------------------
   * Planet texture generator
   * opts: { seed, color, preset, quality ('high'|'low') }
   * returns { map, bump?, emissive?, shininess, specular }
   * ---------------------------------------------------------- */
  function planetTexture(opts) {
    var rng = U.makeRng(opts.seed);
    var noise = makeNoise3(rng);
    var lowQ = opts.quality === "low";
    var W = lowQ ? 256 : (opts.size >= 1.15 ? 512 : 384);
    var H = W / 2;
    var oct = lowQ ? 3 : 5;
    var color = opts.color || "#8d8fa3";
    var preset = normalizePreset(opts.preset);

    var map = document.createElement("canvas");
    map.width = W; map.height = H;
    var ctx = map.getContext("2d");
    var img = ctx.createImageData(W, H);
    var d = img.data;

    var bump = preset !== "gasgiant" ? document.createElement("canvas") : null;
    var bctx, bd;
    if (bump) {
      bump.width = W; bump.height = H;
      bctx = bump.getContext("2d");
      bd = bctx.createImageData(W, H);
    }
    var emissive = (preset === "volcanic" || preset === "nebula")
      ? document.createElement("canvas") : null;
    var ectx, ed;
    if (emissive) {
      emissive.width = W; emissive.height = H;
      ectx = emissive.getContext("2d");
      ed = ectx.createImageData(W, H);
    }

    /* Per-preset setup: natural palette (gently tinted with the user
     * color), material response and atmospheric hints. */
    var ramp, rampLand, seaLevel, hot, cloudAmt = 0;

    switch (preset) {
      case "volcanic":
        ramp = paletteRamp("volcanic", color, 0.22);
        hot = makeRamp([[0, "#380a04"], [0.35, "#7a2408"], [0.62, "#c2430e"], [0.85, "#e87c1c"], [1, "#f7c96a"]]);
        break;
      case "gasgiant":
        ramp = paletteRamp("gasgiant", color, 0.38);
        break;
      case "tidal-basins":
        ramp = makeRamp([[0, "#10212c"], [0.24, "#1c3f49"], [0.47, "#4c7477"], [0.52, "#b8c2bd"], [0.57, "#918e8c"], [0.73, "#69606b"], [0.88, "#a18f9a"], [1, "#c8babf"]]);
        break;
      case "silver-scale":
        ramp = makeRamp([[0, "#111b33"], [0.23, "#1c3050"], [0.45, "#3d587d"], [0.67, "#7b93b0"], [0.86, "#b2c2d5"], [1, "#e3eaf3"]]);
        break;
      case "ash-strata":
        ramp = makeRamp([[0, "#161416"], [0.26, "#30292a"], [0.47, "#57504d"], [0.72, "#8f8580"], [1, "#bdb1a5"]]);
        break;
      case "gold-fault":
        ramp = makeRamp([[0, "#0e1114"], [0.24, "#292727"], [0.55, "#514b48"], [0.78, "#77716a"], [1, "#a09a8d"]]);
        break;
      case "fractured-ice":
        ramp = makeRamp([[0, "#254861"], [0.24, "#487e9f"], [0.48, "#86b6ce"], [0.72, "#bfdae7"], [1, "#f3fbff"]]);
        break;
      case "ice":
        ramp = paletteRamp("ice", color, 0.26);
        break;
      case "terrestrial":
        seaLevel = 0.52;
        ramp = makeRamp([[0, tint("#08234a", color, 0.35)], [0.5, tint("#0d3a6e", color, 0.35)], [0.53, tint("#1a5d9e", color, 0.3)], [0.56, tint("#c8b97e", color, 0.22)], [0.7, tint("#4e7a3a", color, 0.25)], [0.85, tint("#6b6a3f", color, 0.2)], [1, "#9c9d8f"]]);
        rampLand = makeRamp([[0, tint("#2e4b2a", color, 0.2)], [0.5, tint("#5d6a36", color, 0.22)], [0.8, tint("#8a7a4a", color, 0.2)], [1, "#cfc7a4"]]);
        cloudAmt = 0.42;
        break;
      case "ocean":
        seaLevel = 0.62;
        ramp = makeRamp([[0, tint("#031f3a", color, 0.4)], [0.45, tint("#0d4a74", color, 0.4)], [0.62, tint("#1a6a94", color, 0.35)], [0.65, tint("#2e6e5e", color, 0.25)], [0.8, tint("#3e7a4e", color, 0.22)], [1, "#a9c4a0"]]);
        rampLand = makeRamp([[0, tint("#2e4b2a", color, 0.2)], [0.5, tint("#5d6a36", color, 0.22)], [0.8, tint("#8a7a4a", color, 0.2)], [1, "#cfc7a4"]]);
        cloudAmt = 0.62;
        break;
      case "nebula":
        ramp = paletteRamp("nebula", color, 0.35);
        break;
      case "desert":
        ramp = paletteRamp("desert", color, 0.3);
        break;
      case "veiled-ridges":
        ramp = paletteRamp("veiled-ridges", color, 0.13);
        break;
      case "shadow-basalt":
        ramp = paletteRamp("shadow-basalt", color, 0.10);
        break;
      case "mercury":
        ramp = paletteRamp("mercury", color, 0.14);
        break;
      default: /* rocky - cratered, low saturation */
        ramp = paletteRamp("rocky", color, 0.28);
    }

    var freq = 2.2 + rng() * 1.4;           /* continent scale */
    var warp = 0;
    if (preset === "gasgiant") { freq = 1.2 + rng() * 0.8; warp = 0.6 + rng() * 0.7; }
    if (preset === "desert") { freq = 2.8; }
    var craterCount = preset === "rocky" ? 24 + (rng() * 20 | 0)
      : preset === "mercury" ? 48 + (rng() * 12 | 0)
      : preset === "ice" ? 6 + (rng() * 6 | 0)
      : preset === "desert" ? 4 + (rng() * 5 | 0) : 0;
    var stormCount = preset === "gasgiant" ? 2 + (rng() * 3 | 0) : 0;

    /* pass 1 - per pixel surface */
    for (var y = 0; y < H; y++) {
      var lat = Math.PI * (y + 0.5) / H - Math.PI / 2;
      var cl = Math.cos(lat), sl = Math.sin(lat);
      var latN = sl; /* -1..1 */
      for (var x = 0; x < W; x++) {
        var lon = 2 * Math.PI * (x + 0.5) / W - Math.PI;
        var sx = cl * Math.cos(lon), sy = sl, sz = cl * Math.sin(lon);
        var h, rChan, gChan, bChan, bumpV = h, em = 0, fissure = 1;

        switch (preset) {
          case "gasgiant": {
            var turb = fbm(noise, sx * 2.5, sy * 2.5, sz * 2.5, 3, 0.55);
            var band = Math.sin((sy * 5.5 + turb * warp * 2.4) * Math.PI);
            h = 0.5 + 0.28 * band + 0.22 * (fbm(noise, sx * freq, sy * 9, sz * freq, oct) - 0.5);
            break;
          }
          case "volcanic": {
            var rock = fbm(noise, sx * freq, sy * freq, sz * freq, oct);
            // Narrow molten fault lines follow a warped spherical field,
            // not latitude bands; darker slabs stay dominant between cracks.
            var warpL = fbm(noise, sx * 4.5 + 6, sy * 4.5, sz * 4.5, 3) - 0.5;
            var lavaA = Math.abs(noise(sx * 5.4 + warpL * 1.8, sy * 5.4 + 8, sz * 5.4 - warpL * 1.5) - 0.50);
            var lavaB = Math.abs(noise(sx * 9.0 - 4, sy * 8.6 + warpL, sz * 9.0 + 2.4) - 0.53);
            fissure = Math.min(lavaA, lavaB + 0.022);
            var hotRegion = 0.42 + 0.58 * U.clamp((rock - 0.27) * 2.9, 0, 1);
            em = U.clamp((0.045 - fissure) / 0.040, 0, 1) * hotRegion;
            h = U.clamp(rock * 0.79 + 0.12 * ridged(noise, sx * 19, sy * 19, sz * 19, 3) - 0.17 * em, 0, 1);
            break;
          }
          case "veiled-ridges": {
            // Fragmented mountain chains parting through broad blue mist basins.
            var massif = fbm(noise, sx * 3.4 - 9, sy * 3.8, sz * 3.4, oct, 0.58);
            var ridgeV = ridged(noise, sx * 8.8 + 4, sy * 10, sz * 8.8, 4);
            var mist = fbm(noise, sx * 2.8, sy * 5 + 6, sz * 2.8, 3, 0.55);
            var crestV = Math.pow(U.clamp((ridgeV - 0.35) * 1.75, 0, 1), 2.2);
            var rockFine = noise(sx * 29, sy * 31, sz * 29);
            var relief = U.clamp((massif - 0.36) * 2.55, 0.10, 0.94);
            h = U.clamp(0.42 + (massif - 0.5) * 0.60 + crestV * relief * 0.48
              - 0.09 * mist + (rockFine - 0.5) * 0.035, 0, 1);
            break;
          }
          case "shadow-basalt": {
            // Dark basalt plateaus and eroded faults, silver only on their shoulders.
            var plateau = fbm(noise, sx * 3.6 + 8, sy * 3.5, sz * 3.6, oct, 0.57);
            var tilt = sx * 0.51 + sy * 0.80 - sz * 0.29;
            var flow = fbm(noise, sx * 7.5, sy * 8 + 4, sz * 7.5, 3) - 0.5;
            var scarp = Math.pow(Math.max(0, Math.cos(2 * Math.PI * (tilt * 5.3 + flow * 1.08))), 7);
            var gorge = Math.pow(U.clamp(1 - Math.abs(noise(sx * 7 + 4, sy * 6, sz * 7) - 0.50) * 9, 0, 1), 2);
            var rough = ridged(noise, sx * 26, sy * 26, sz * 26, 3);
            h = U.clamp(plateau * 0.87 + scarp * 0.24 + rough * 0.17 - gorge * 0.19, 0, 1);
            break;
          }
          case "tidal-basins": {
            var basin = fbm(noise, sx * 2.85 + 7, sy * 2.85, sz * 2.85, oct, 0.53);
            var shelves = ridged(noise, sx * 10, sy * 11 + 4, sz * 10, 4);
            var grains = noise(sx * 35, sy * 34, sz * 35);
            // Contrasting broad seas, submerged shelves and weathered stone.
            h = U.clamp(1.37 * basin - 0.21 + 0.13 * shelves + 0.05 * (grains - 0.5), 0, 1);
            break;
          }
          case "silver-scale": {
            var shield = fbm(noise, sx * 3.2, sy * 3.5, sz * 3.2, oct, 0.55);
            var warpS = fbm(noise, sx * 7 + 4, sy * 7, sz * 7, 3) - 0.5;
            var sharp = ridged(noise, sx * 20, sy * 24, sz * 20, 3);
            // Interleaving scallops are continuous at the longitude seam.
            // Fade them at the poles and interrupt them with rocky basins.
            var band = lat * 5 + warpS * 0.68;
            var curveA = Math.cos(12 * lon + 0.55 * Math.sin(sy * 14));
            var curveB = -curveA;
            var crestA = Math.pow(Math.max(0, Math.cos(2 * Math.PI * band + curveA * 1.65)), 11);
            var crestB = Math.pow(Math.max(0, Math.cos(2 * Math.PI * band + Math.PI + curveB * 1.65)), 11);
            var rockRim = Math.max(crestA, crestB) * U.clamp((0.95 - Math.abs(sy)) * 3.8, 0, 1)
              * U.clamp((shield - 0.27) * 2.3, 0.16, 0.89);
            h = U.clamp(0.67 * shield + 0.16 * sharp + 0.44 * rockRim, 0, 1);
            break;
          }
          case "ash-strata": {
            var slope = 0.79 * sy + 0.45 * sx - 0.30 * sz;
            var terrain = fbm(noise, sx * 4.5, sy * 5, sz * 4.5, oct);
            var shear = fbm(noise, sx * 6 + 8, sy * 6, sz * 6, 3) - 0.5;
            var stratum = Math.sin(2 * Math.PI * (slope * 6.5 + shear * 1.15));
            var flake = ridged(noise, sx * 23, sy * 26, sz * 23, 3);
            h = U.clamp(0.52 * terrain + 0.33 * Math.pow((stratum + 1) * 0.5, 2.8) + 0.20 * flake, 0, 1);
            var coal = noise(sx * 29 + 10, sy * 29, sz * 29);
            var patch = noise(sx * 10, sy * 10 - 8, sz * 10);
            em = U.clamp((coal - 0.76) / 0.21, 0, 1) * U.clamp((patch - 0.55) / 0.31, 0, 1);
            break;
          }
          case "gold-fault": {
            var bedrock = fbm(noise, sx * 3.9, sy * 5, sz * 4.1, oct, 0.6);
            var ridge = ridged(noise, sx * 17 + 2, sy * 22, sz * 17, 3);
            h = U.clamp(bedrock * 0.82 + ridge * 0.22, 0, 1);
            // Periodic in longitude so the fault remains continuous during rotation.
            var crest = 0.68 + 0.32 * Math.sin(lon * 2 + 0.5);
            var fold = crest * (0.18 * Math.sin(lon * 3 + 0.6) + 0.11 * Math.sin(lon * 8 + 0.3));
            var strata = 0.067 * (noise(sx * 14 + 5, sy * 19, sz * 14) - 0.5);
            var gap = Math.abs(latN - fold + strata);
            var split = Math.abs(latN - fold - 0.075 * Math.sin(lon * 6 + 0.2) + 0.5 * strata);
            if (Math.sin(lon * 4 - 0.8) < -0.3) gap = Math.min(gap, split + 0.012);
            fissure = gap;
            break;
          }
          case "fractured-ice": {
            var shelf = fbm(noise, sx * 3.2, sy * 3.2, sz * 3.2, oct, 0.56);
            var fine = fbm(noise, sx * 24 + 3, sy * 24, sz * 24, 2);
            var polar = U.clamp((Math.abs(latN) - 0.66 + (shelf - 0.5) * 0.4) * 2.8, 0, 1);
            h = U.clamp(shelf * 1.22 - 0.13 + (fine - 0.5) * 0.22 + 0.26 * polar, 0, 1);
            var bend = (noise(sx * 9 + 12, sy * 9, sz * 9) - 0.5) * 0.7;
            var seam = Math.abs(noise(sx * 5 + bend, sy * 6 + 13, sz * 5 - bend) - 0.47);
            var branch = Math.abs(noise(sx * 9 + 21, sy * 8 + bend, sz * 10) - 0.53);
            fissure = Math.min(seam, 0.55 * seam + 0.58 * branch);
            break;
          }
          case "terrestrial":
          case "ocean": {
            var e = fbm(noise, sx * freq, sy * freq, sz * freq, oct);
            var detail = fbm(noise, sx * freq * 4, sy * freq * 4, sz * freq * 4, 3);
            h = e * 0.82 + detail * 0.18;
            if (Math.abs(latN) > 0.82 + 0.08 * (fbm(noise, sx * 3, sy * 3, sz * 3, 2) - 0.5)) {
              h = 1.05; /* polar cap */
            }
            break;
          }
          case "desert": {
            var dune = fbm(noise, sx * 1.2, sy * 7.5, sz * 1.2, 3);
            var macro = fbm(noise, sx * freq * 0.6, sy * freq * 0.6, sz * freq * 0.6, oct);
            h = macro * 0.62 + dune * 0.38;
            break;
          }
          case "nebula": {
            var n = fbm(noise, sx * freq * 0.9, sy * freq * 0.9, sz * freq * 0.9, oct);
            var glowPatch = ridged(noise, sx * 1.7, sy * 1.7, sz * 1.7, 3);
            h = n;
            em = Math.pow(U.clamp((glowPatch - 0.5) / 0.5, 0, 1), 2) * U.clamp((n - 0.4) / 0.6, 0, 1);
            break;
          }
          default: {
            h = fbm(noise, sx * freq, sy * freq, sz * freq, oct);
          }
        }

        var col = ramp(U.clamp(h, 0, 1));
        if (preset === "terrestrial" || preset === "ocean") {
          if (h > (seaLevel || 0.55) + 0.03 && h < 1.03) {
            col = rampLand(U.clamp((h - seaLevel - 0.03) / 0.4, 0, 1));
          } else if (h >= 1.03) {
            col = [232, 240, 248]; /* polar ice */
          }
        }

        /* Deep blue cracks with bright, frozen lips; paint the detail
         * into the surface so it also reads in simplified graphics. */
        if (preset === "fractured-ice") {
          var rim = U.clamp((0.082 - fissure) / 0.058, 0, 1);
          var trench = U.clamp((0.035 - fissure) / 0.027, 0, 1);
          col = mix(col, [231, 249, 253], rim * 0.88);
          col = mix(col, [22, 72, 110], trench * 0.94);
          h = U.clamp(h + 0.045 * rim - 0.28 * trench, 0, 1);
        }

        if (preset === "volcanic") {
          col = mix(col, [16, 15, 23], 0.48);
          col = mix(col, [171, 45, 17], U.clamp((0.082 - fissure) / 0.078, 0, 1) * 0.64);
          col = mix(col, [255, 108, 24], U.clamp(em * 1.68, 0, 1));
          col = mix(col, [255, 200, 101], Math.pow(em, 2.2));
        }

        if (preset === "ash-strata") {
          col = mix(col, [224, 107, 48], em * 0.91);
        }

        if (preset === "gold-fault") {
          var faultShadow = U.clamp((0.075 - fissure) / 0.045, 0, 1);
          var amber = U.clamp((0.043 - fissure) / 0.038, 0, 1);
          var gold = U.clamp((0.015 - fissure) / 0.011, 0, 1);
          col = mix(col, [19, 13, 10], faultShadow * 0.77);
          col = mix(col, [223, 132, 44], amber);
          col = mix(col, [253, 212, 119], gold * 0.88);
          h = U.clamp(h - faultShadow * 0.11, 0, 1);
        }

        /* cloud formations where the world has an atmosphere */
        if (cloudAmt > 0) {
          var cw = fbm(noise, sx * 2.6 + 7.3, sy * 5.2, sz * 2.6, 4, 0.55);
          var cloud = U.clamp((cw - 0.52) / 0.48, 0, 1);
          cloud = Math.pow(cloud, 1.4) * cloudAmt * (0.55 + 0.45 * U.clamp(1 - Math.abs(latN) * 0.5, 0, 1));
          col = mix(col, [235, 240, 248], cloud * 0.85);
        }

        /* cheap lambert-ish AO from height for depth */
        var shade = 0.86 + 0.28 * (h - 0.5);
        rChan = U.clamp(col[0] * shade, 0, 255);
        gChan = U.clamp(col[1] * shade, 0, 255);
        bChan = U.clamp(col[2] * shade, 0, 255);

        var o = (y * W + x) * 4;
        d[o] = rChan; d[o + 1] = gChan; d[o + 2] = bChan; d[o + 3] = 255;

        if (bd) {
          var bv = preset === "gasgiant" ? 128 : (128 + (h - 0.5) * 220);
          bd[o] = bd[o + 1] = bd[o + 2] = U.clamp(bv, 0, 255); bd[o + 3] = 255;
        }
        if (ed) {
          var ecol = preset === "volcanic"
            ? hot(em)
            : mix([16, 10, 40], U.hexToRgb(U.shiftColor(color, 0, 0.12, 0.3)), 0.75);
          var ev = em * 255;
          ed[o] = ecol[0]; ed[o + 1] = ecol[1]; ed[o + 2] = ecol[2]; ed[o + 3] = U.clamp(ev, 0, 255);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    if (bctx) bctx.putImageData(bd, 0, 0);
    if (ectx) ectx.putImageData(ed, 0, 0);

    /* pass 2 - craters (stamped, latitude-corrected) */
    if (craterCount > 0) {
      for (var c = 0; c < craterCount; c++) {
        var cy = rng() * H;
        var latC = Math.PI * (cy + 0.5) / H - Math.PI / 2;
        var stretch = U.clamp(1 / Math.max(0.25, Math.cos(latC)), 1, 3.4);
        var r0 = (0.012 + rng() * 0.05) * W;
        var cx = rng() * W;
        drawCrater(ctx, cx, cy, r0, stretch, rng);
        if (bctx) drawCrater(bctx, cx, cy, r0, stretch, rng, true);
      }
    }

    /* pass 3 - gas giant storms (vortex stamps, Jupiter-like) */
    if (stormCount > 0) {
      for (var s = 0; s < stormCount; s++) {
        var sy0 = H * (0.3 + rng() * 0.4);
        var sx0 = rng() * W;
        var sr = (0.03 + rng() * 0.05) * W;
        drawStorm(ctx, sx0, sy0, sr, rng() < 0.5);
      }
    }

    /* normal map from the height field (HIGH quality only - crisp relief) */
    var normal = (!lowQ && bump) ? makeNormalMap(bump, 2.2) : null;

    /* Natural, matte material response - no glass, no metal, no neon. */
    var atmo = null;
    if (preset === "ocean" || preset === "terrestrial") {
      atmo = { color: U.shiftColor(color, 0, 0.12, 0.3), opacity: 0.13 };
    } else if (preset === "gasgiant") {
      atmo = { color: U.shiftColor(color, 0, 0.08, 0.24), opacity: 0.09 };
    } else if (preset === "volcanic") {
      atmo = { color: "#c2430e", opacity: 0.05 };
    } else if (preset === "tidal-basins") {
      atmo = { color: "#b3c2c2", opacity: 0.08 };
    } else if (preset === "fractured-ice") {
      atmo = { color: "#bde3f7", opacity: 0.10 };
    } else if (preset === "ice") {
      atmo = { color: "#bcd2ea", opacity: 0.07 };
    }

    return {
      map: map,
      bump: bump,
      normal: normal,
      emissive: emissive,
      atmo: atmo,
      shininess: preset === "fractured-ice" ? 18 : preset === "ice" ? 14 : preset === "ocean" || preset === "terrestrial" ? 9 : preset === "gasgiant" ? 4 : 6,
      specular: preset === "fractured-ice" ? 0.18 : preset === "ice" ? 0.14 : preset === "ocean" || preset === "terrestrial" ? 0.09 : 0.05
    };
  }

  /** Stamp one crater (darken floor, brighten rim) on a 2d context. */
  function drawCrater(ctx, cx, cy, r, stretch, rng, gray) {
    var rx = r * stretch;
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.25);
    g.addColorStop(0, gray ? "rgba(40,40,44,0.55)" : "rgba(0,0,0,0.5)");
    g.addColorStop(0.62, gray ? "rgba(70,70,76,0.25)" : "rgba(0,0,0,0.22)");
    g.addColorStop(0.78, gray ? "rgba(215,215,220,0.5)" : "rgba(255,255,255,0.34)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 1 / stretch);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    void rx;
    void rng;
  }

  /** Vortex storm stamp for gas giants (concentric rotated ellipses). */
  function drawStorm(ctx, cx, cy, r, dark) {
    var base = dark ? "58,46,32" : "238,228,204";
    ctx.save();
    ctx.translate(cx, cy);
    for (var i = 5; i >= 1; i--) {
      var rr = r * (i / 5);
      ctx.beginPath();
      ctx.ellipse(0, 0, rr, rr * 0.55, 0.12, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(" + base + "," + Math.max(0.05, 0.26 - i * 0.035).toFixed(2) + ")";
      ctx.lineWidth = r * 0.14;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.3, r * 0.17, 0.12, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(" + base + ",0.45)";
    ctx.fill();
    ctx.restore();
  }

  /**
   * Normal map computed from the height (bump) canvas with a Sobel-like
   * operator. Used by the HIGH quality renderer instead of bump maps for
   * crisper astronomical relief.
   */
  function makeNormalMap(bumpCanvas, strength) {
    var W = bumpCanvas.width, H = bumpCanvas.height;
    var src = bumpCanvas.getContext("2d").getImageData(0, 0, W, H).data;
    var out = document.createElement("canvas");
    out.width = W; out.height = H;
    var octx = out.getContext("2d");
    var img = octx.createImageData(W, H);
    var d = img.data;
    function hgt(x, y) {
      x = (x + W) % W; /* wrap horizontally (seamless sphere) */
      y = Math.min(H - 1, Math.max(0, y));
      return src[(y * W + x) * 4] / 255;
    }
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var dx = (hgt(x - 1, y) - hgt(x + 1, y)) * strength;
        var dy = (hgt(x, y - 1) - hgt(x, y + 1)) * strength;
        var nz = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        var o = (y * W + x) * 4;
        d[o] = Math.round(U.clamp((dx * nz * 0.5 + 0.5) * 255, 0, 255));
        d[o + 1] = Math.round(U.clamp((dy * nz * 0.5 + 0.5) * 255, 0, 255));
        d[o + 2] = Math.round(U.clamp(nz * 255, 0, 255));
        d[o + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    return out;
  }

  /* ------------------------------------------------------------
   * Ring texture (planar square so THREE.RingGeometry UVs match)
   * ---------------------------------------------------------- */
  function ringTexture(opts) {
    var S = 512;
    var c = document.createElement("canvas");
    c.width = c.height = S;
    var ctx = c.getContext("2d");
    var rng = U.makeRng((opts.seed || 7) ^ 0x9e3779b9);
    var col = U.hexToRgb(opts.color || "#c9a36a");
    ctx.translate(S / 2, S / 2);
    var inner = S * 0.30, outer = S * 0.5;
    var bands = 56;
    /* one or two Cassini-like gaps */
    var gaps = [0.3 + rng() * 0.12, 0.58 + rng() * 0.16];
    for (var i = 0; i < bands; i++) {
      var t = i / bands;
      var rr = inner + (outer - inner) * t;
      /* natural density: layered ringlets + broad variations */
      var density = 0.35 + 0.65 * Math.abs(Math.sin(t * 19 + rng() * 0.8));
      var alpha = (0.06 + rng() * 0.32) * density;
      for (var g = 0; g < gaps.length; g++) {
        if (Math.abs(t - gaps[g]) < 0.022) alpha *= 0.1; /* clear gap */
      }
      if (t < 0.04 || t > 0.96) alpha *= (t < 0.04 ? t / 0.04 : (1 - t) / 0.04); /* soft edges */
      /* slight hue/brightness variance between ringlets */
      var light = 0.7 + rng() * 0.45;
      var bl = rng() * 14;
      ctx.strokeStyle = "rgba(" + Math.round(col.r * light) + "," + Math.round(col.g * light) + "," + Math.round(col.b * light + bl) + "," + alpha.toFixed(3) + ")";
      ctx.lineWidth = (outer - inner) / bands * (0.55 + rng() * 0.9);
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    /* soft fade at inner/outer edges */
    var hole = ctx.createRadialGradient(0, 0, inner * 0.8, 0, 0, inner * 1.1);
    hole.addColorStop(0, "rgba(0,0,0,1)");
    hole.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = hole;
    ctx.beginPath(); ctx.arc(0, 0, inner * 1.1, 0, Math.PI * 2); ctx.fill();
    var rim = ctx.createRadialGradient(0, 0, outer * 0.88, 0, 0, outer);
    rim.addColorStop(0, "rgba(0,0,0,0)");
    rim.addColorStop(1, "rgba(0,0,0,1)");
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.arc(0, 0, outer, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return c;
  }

  /* ------------------------------------------------------------
   * Sprites
   * ---------------------------------------------------------- */
  function glowSprite(color, innerAlpha) {
    var S = 256;
    var c = document.createElement("canvas");
    c.width = c.height = S;
    var ctx = c.getContext("2d");
    var col = U.hexToRgb(color);
    var g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, "rgba(" + col.r + "," + col.g + "," + col.b + "," + (innerAlpha || 0.85) + ")");
    g.addColorStop(0.35, "rgba(" + col.r + "," + col.g + "," + col.b + "," + ((innerAlpha || 0.85) * 0.35).toFixed(3) + ")");
    g.addColorStop(1, "rgba(" + col.r + "," + col.g + "," + col.b + ",0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return c;
  }

  function starSprite() {
    var S = 48;
    var c = document.createElement("canvas");
    c.width = c.height = S;
    var ctx = c.getContext("2d");
    var g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(230,238,255,0.9)");
    g.addColorStop(0.55, "rgba(180,196,255,0.28)");
    g.addColorStop(1, "rgba(140,160,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return c;
  }

  /** Soft nebula blob: overlapping radial gradients + bright speckles. */
  function nebulaSprite(seed, colors) {
    var S = 512;
    var c = document.createElement("canvas");
    c.width = c.height = S;
    var ctx = c.getContext("2d");
    var rng = U.makeRng(seed || 99);
    var palette = colors || ["#5b3fa8", "#2b4bb8", "#8f5fe8", "#c9b2f5", "#d9a441"];
    ctx.globalCompositeOperation = "lighter";
    var blobs = 7 + (rng() * 5 | 0);
    for (var i = 0; i < blobs; i++) {
      var col = U.hexToRgb(U.rngPick(rng, palette));
      var bx = S / 2 + (rng() - 0.5) * S * 0.55;
      var by = S / 2 + (rng() - 0.5) * S * 0.55;
      var r = S * (0.12 + rng() * 0.3);
      var g = ctx.createRadialGradient(bx, by, 0, bx, by, r);
      var a = 0.05 + rng() * 0.12;
      g.addColorStop(0, "rgba(" + col.r + "," + col.g + "," + col.b + "," + a.toFixed(3) + ")");
      g.addColorStop(1, "rgba(" + col.r + "," + col.g + "," + col.b + ",0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
    for (i = 0; i < 90; i++) {
      var s = rng() * 1.6 + 0.4;
      ctx.fillStyle = "rgba(255,255,255," + (0.05 + rng() * 0.5).toFixed(2) + ")";
      var px = rng() * S, py = rng() * S;
      if (Math.hypot(px - S / 2, py - S / 2) < S * 0.48) ctx.fillRect(px, py, s, s);
    }
    return c;
  }

  /** Spiral galaxy (like the one on the official cover). */
  function galaxySprite(seed) {
    var S = 512;
    var c = document.createElement("canvas");
    c.width = c.height = S;
    var ctx = c.getContext("2d");
    var rng = U.makeRng(seed || 42);
    var cx = S / 2, cy = S / 2;
    ctx.globalCompositeOperation = "lighter";
    /* core */
    var core = ctx.createRadialGradient(cx, cy, 0, cx, cy, S * 0.2);
    core.addColorStop(0, "rgba(255,236,190,0.95)");
    core.addColorStop(0.4, "rgba(255,204,130,0.4)");
    core.addColorStop(1, "rgba(255,190,110,0)");
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, S, S);
    /* arms */
    var arms = 2 + (rng() * 2 | 0);
    for (var a = 0; a < arms; a++) {
      var phase = (Math.PI * 2 * a) / arms + rng() * 0.6;
      for (var t = 0; t < 1; t += 0.004) {
        var ang = phase + t * 4.6;
        var rad = 8 + Math.pow(t, 1.6) * S * 0.42;
        var px = cx + Math.cos(ang) * rad;
        var py = cy + Math.sin(ang) * rad * 0.72; /* slight ellipse */
        var spread = 3 + t * 16;
        for (var k = 0; k < 2; k++) {
          var ox = (rng() - 0.5) * spread * 2;
          var oy = (rng() - 0.5) * spread * 1.4;
          var blue = t > 0.45;
          var col = blue ? "150,180,255" : "255,210,150";
          ctx.fillStyle = "rgba(" + col + "," + (0.05 + rng() * 0.16).toFixed(3) + ")";
          var s = 0.8 + rng() * 2.2;
          ctx.fillRect(px + ox, py + oy, s, s);
        }
      }
    }
    return c;
  }

  /* ============================================================
   * 3.0 - PHOTOGRAPHIC PLANET TEXTURES (bundled, CC BY 4.0)
   * Base maps from Solar System Scope (CC BY 4.0, NASA-derived
   * imagery) are bundled in assets/planets/ and gently tinted with
   * the track color, so every world stays photorealistic yet keeps
   * its own identity. Procedural pipeline remains the fallback.
   * ============================================================ */
  var PHOTO_BASE = "assets/planets/";
  var PHOTO_MAPS = {
    gasgiant: { map: "jupiter-1024.jpg", tint: 0.30 },
    ringed: { map: "saturn-inspired.jpg", tint: 0.10 },
    rocky: { map: ["moon-1024.jpg", "mercury-1024.jpg"], tint: 0.20 },
    mercury: { map: "mercury-1024.jpg", tint: 0.13 },
    desert: { map: "mars-1024.jpg", tint: 0.24 },
    terrestrial: { map: "earth-day-1024.jpg", tint: 0.22, clouds: "earth-clouds-1024.jpg", cloudAlpha: 0.5, caps: true },
    ocean: { map: "earth-day-1024.jpg", tint: 0.42, clouds: "earth-clouds-1024.jpg", cloudAlpha: 0.62, caps: true }
  };
  var photoCache = {};

  function loadImage(url, cb) {
    if (photoCache[url]) { cb(photoCache[url], true); return; }
    var img = new Image();
    img.onload = function () { photoCache[url] = img; cb(img, false); };
    img.onerror = function () { cb(null, false); };
    img.src = (window.NOXIS_PHOTOS || {})[url] || PHOTO_BASE + url;
  }

  /** Build one planet texture from a photographic base map. */
  function photoPlanetTexture(opts, cb) {
    var preset = normalizePreset(opts.preset);
    var cfg = opts.preset === "ringed" ? PHOTO_MAPS.ringed : PHOTO_MAPS[preset];
    if (!cfg || !window.Image) { cb(planetTexture(opts)); return; }
    var mapName = Array.isArray(cfg.map)
      ? cfg.map[opts.seed % cfg.map.length]
      : cfg.map;

    function after(img, clouds) {
      if (!img) { cb(planetTexture(opts)); return; }
      var color = opts.color || "#8d8fa3";
      var W = opts.quality === "low" ? 512 : 1024;
      var H = W / 2;
      var map = document.createElement("canvas");
      map.width = W; map.height = H;
      var ctx = map.getContext("2d");
      ctx.drawImage(img, 0, 0, W, H);

      /* gentle tint toward the track color (identity, not paint) */
      ctx.save();
      ctx.globalAlpha = cfg.tint;
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.10;
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = U.shiftColor(color, 0, 0.1, 0.35);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();

      /* polar caps where the world has real oceans/continents */
      if (cfg.caps) {
        var rng = U.makeRng("caps-" + opts.seed);
        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        for (var pole = 0; pole < 2; pole++) {
          var cy0 = pole === 0 ? 0 : H;
          var hCap = H * (0.10 + rng() * 0.05);
          var g = ctx.createLinearGradient(0, cy0 - (pole ? 0 : 0), 0, cy0 + (pole === 0 ? hCap : -hCap));
          g.addColorStop(0, "rgba(238,244,250,0.95)");
          g.addColorStop(0.72, "rgba(230,240,248,0.55)");
          g.addColorStop(1, "rgba(228,238,248,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, pole === 0 ? 0 : H - hCap, W, hCap);
        }
        ctx.restore();
      }

      /* luminous cloud layer (earth cloud luminance map) */
      if (cfg.clouds) {
        loadImage(cfg.clouds, function (cimg) {
          if (cimg) {
            ctx.save();
            ctx.globalAlpha = cfg.cloudAlpha;
            ctx.globalCompositeOperation = "screen";
            ctx.drawImage(cimg, 0, 0, W, H);
            ctx.restore();
          }
          finish();
        });
      } else {
        finish();
      }

      function finish() {
        /* relief: bump from photo luminance (smoothed), normal map on
         * HIGH. On file:// the photo canvas is cross-origin tainted and
         * readback is blocked - fall back to procedural relief. */
        var bw = 512, bh = 256;
        var bump = document.createElement("canvas");
        bump.width = bw; bump.height = bh;
        var bctx = bump.getContext("2d");
        bctx.drawImage(map, 0, 0, bw, bh);
        var normal = null;
        try {
          var id = bctx.getImageData(0, 0, bw, bh);
          var dd = id.data;
          for (var i = 0; i < dd.length; i += 4) {
            var lum = (dd[i] * 0.3 + dd[i + 1] * 0.59 + dd[i + 2] * 0.11);
            dd[i] = dd[i + 1] = dd[i + 2] = lum;
          }
          bctx.putImageData(id, 0, 0);
          if (opts.quality !== "low") normal = makeNormalMap(bump, 1.7);
        } catch (e) {
          /* tainted canvas (file://) -> procedural fbm relief instead */
          bump = proceduralBump(bw, bh, opts.seed);
          if (opts.quality !== "low") normal = makeNormalMap(bump, 1.7);
        }

        cb({
          map: map,
          bump: bump,
          normal: normal,
          emissive: null,
          atmo: preset === "ocean" || preset === "terrestrial"
            ? { color: U.shiftColor(color, 0, 0.12, 0.3), opacity: 0.13 }
            : preset === "gasgiant" || preset === "ringed"
              ? { color: U.shiftColor(color, 0, 0.08, 0.24), opacity: 0.09 }
              : null,
          shininess: preset === "gasgiant" || preset === "ringed" ? 4 : 7,
          specular: preset === "ocean" || preset === "terrestrial" ? 0.09 : 0.05,
          photo: true
        });
      }
    }

    loadImage(mapName, function (img) { after(img, false); });
  }

  /** Procedural fbm relief bump (used when pixel readback is blocked). */
  function proceduralBump(w, h, seed) {
    var rng = U.makeRng("pbump-" + seed);
    var noise = makeNoise3(rng);
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var ctx = c.getContext("2d");
    var img = ctx.createImageData(w, h);
    var d = img.data;
    for (var y = 0; y < h; y++) {
      var cl = Math.cos(Math.PI * (y + 0.5) / h - Math.PI / 2);
      for (var x = 0; x < w; x++) {
        var lon = 2 * Math.PI * (x + 0.5) / w - Math.PI;
        var n = fbm(noise, cl * Math.cos(lon) * 3, (2 * (y + 0.5) / h - 1) * 3, cl * Math.sin(lon) * 3, 4);
        var v = U.clamp(n * 255, 0, 255);
        var o = (y * w + x) * 4;
        d[o] = d[o + 1] = d[o + 2] = v;
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  /* ============================================================
   * NEBULA WISPS - filamentary gas sprites for the 3D volume
   * Soft multi-lobed bodies + bright curved filaments, in the
   * gold / violet / blue-teal / dust palettes of the reference.
   * ============================================================ */
  function wispSprite(seed, rgb, opts) {
    opts = opts || {};
    var S = opts.size || 256;
    var c = document.createElement("canvas");
    c.width = c.height = S;
    var ctx = c.getContext("2d");
    var rng = U.makeRng(seed || 9);
    var filaments = opts.filaments !== undefined ? opts.filaments : true;
    var dust = opts.dust; /* dark dust lane (normal blend) instead of glow */

    /* multi-lobed gas body */
    var lobes = 4 + (rng() * 3 | 0);
    for (var i = 0; i < lobes; i++) {
      var lx = S * (0.30 + rng() * 0.40);
      var ly = S * (0.30 + rng() * 0.40);
      var lr = S * (0.16 + rng() * 0.26);
      var a = (dust ? 0.30 : 0.24) + rng() * (dust ? 0.25 : 0.30);
      var g = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
      var col = rgb;
      if (dust) {
        col = rgb.map(function (v) { return Math.round(v * 0.28); });
        g.addColorStop(0, "rgba(" + col.join(",") + "," + a.toFixed(3) + ")");
        g.addColorStop(0.55, "rgba(" + col.join(",") + "," + (a * 0.55).toFixed(3) + ")");
        g.addColorStop(1, "rgba(" + col.join(",") + ",0)");
      } else {
        g.addColorStop(0, "rgba(" + col.join(",") + "," + a.toFixed(3) + ")");
        g.addColorStop(0.45, "rgba(" + col.join(",") + "," + (a * 0.45).toFixed(3) + ")");
        g.addColorStop(1, "rgba(" + col.join(",") + ",0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(lx, ly, lr, lr * (0.55 + rng() * 0.5), rng() * 3.14, 0, 6.283);
      ctx.fill();
    }

    /* bright cosmic filaments: curved layered strokes */
    if (filaments && !dust) {
      var nF = 6 + (rng() * 5 | 0);
      for (i = 0; i < nF; i++) {
        var x0 = S * (0.12 + rng() * 0.76), y0 = S * (0.12 + rng() * 0.76);
        var x2 = S * (0.12 + rng() * 0.76), y2 = S * (0.12 + rng() * 0.76);
        var x1 = S * (0.15 + rng() * 0.7), y1 = S * (0.15 + rng() * 0.7);
        var wgt = 0.6 + rng() * 1.7;
        var passes = 3;
        for (var p = 0; p < passes; p++) {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(x1, y1, x2, y2);
          var fa = (0.10 + rng() * 0.14) * (p === 2 ? 1.6 : 1) / passes;
          ctx.strokeStyle = "rgba(" + rgb.join(",") + "," + fa.toFixed(3) + ")";
          ctx.lineWidth = wgt * (p === 2 ? 0.7 : (3 - p) * 2.4);
          ctx.stroke();
        }
      }
    }
    return c;
  }

  var WISP_PALETTES = [
    [217, 164, 65],   /* gold dust */
    [129, 83, 232],  /* violet */
    [69, 108, 239],  /* cobalt */
    [176, 120, 92],   /* warm dust */
    [196, 130, 150],  /* ember rose */
    [87, 67, 166]    /* deep violet */
  ];

  /* ------------------------------------------------------------
   * 2D shading overlay for the simplified renderer: strong directional
   * look - bright key-light limb (upper-left), deep terminator, so the
   * planets keep their astronomical feel even without WebGL.
   * ---------------------------------------------------------- */
  function shading2D(sizePx) {
    var S = Math.max(64, Math.min(256, sizePx | 0));
    var c = document.createElement("canvas");
    c.width = c.height = S;
    var ctx = c.getContext("2d");
    var data = ctx.createImageData(S, S);
    var rad = S * 0.5;
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var nx = (x + 0.5 - rad) / rad, ny = (y + 0.5 - rad) / rad;
        var rr = nx * nx + ny * ny;
        if (rr >= 1) continue;
        var nz = Math.sqrt(1 - rr);
        var sun = Math.max(0, -nx * 0.78 - ny * 0.48 + nz * 0.39);
        var shade = 0.78 * (1 - U.clamp(sun * 2.25, 0, 1));
        var rim = Math.pow(1 - nz, 3) * Math.max(0, (-nx - ny * 0.65) * 0.8);
        var highlight = 0.19 * Math.pow(sun, 1.5);
        var a = U.clamp(shade + highlight + rim * 0.24, 0, 0.93);
        var j = 4 * (y * S + x);
        data.data[j] = a ? (6 * shade + 203 * highlight + 100 * rim * 0.24) / a : 0;
        data.data[j+1] = a ? (9 * shade + 176 * highlight + 151 * rim * 0.24) / a : 0;
        data.data[j+2] = a ? (28 * shade + 158 * highlight + 252 * rim * 0.24) / a : 0;
        data.data[j+3] = 255 * a;
      }
    }
    ctx.putImageData(data, 0, 0);
    return c;
  }

  U.textures = {
    PRESETS: PRESETS,
    normalizePreset: normalizePreset,
    planetTexture: planetTexture,
    photoPlanetTexture: photoPlanetTexture,
    ringTexture: ringTexture,
    glowSprite: glowSprite,
    starSprite: starSprite,
    nebulaSprite: nebulaSprite,
    galaxySprite: galaxySprite,
    wispSprite: wispSprite,
    WISP_PALETTES: WISP_PALETTES,
    shading2D: shading2D,
    makeNormalMap: makeNormalMap,
    makeNoise3: makeNoise3,
    fbm: fbm
  };
})();

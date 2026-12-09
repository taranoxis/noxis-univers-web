/* ============================================================
 * WILD WELS WEST - galaxy3d.js
 * WebGL galaxy renderer (three.js, vendored locally).
 *
 * Deep-space scene: layered starfields, drifting nebulae, a spiral
 * galaxy, and one procedurally textured planet per song - freely
 * distributed by NOXIS.layout (never a grid), slowly rotating,
 * softly bobbing, lit by one consistent key light.
 *
 * Cinematic camera: intro sweep, parallax + drag look, zoom, and a
 * fly-to-planet approach used when the visitor selects a world.
 * No labels, no cards, no UI here - planets only. The renderer
 * degrades gracefully: quality presets + render-on-demand when
 * animations are reduced/disabled.
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});
  var U = NOXIS;
  var T = NOXIS.textures;
  var L = NOXIS.layout;
  var THREE = window.THREE;

  function Galaxy3D(container, opts) {
    this.container = container;
    this.opts = opts || {};
    this.quality = this.opts.quality || "high";
    this.animMode = this.opts.animations || "full"; /* full | reduced | off */
    this.onHover = this.opts.onHover || function () {};
    this.onSelect = this.opts.onSelect || function () {};
    this.onLetterbox = this.opts.onLetterbox || function () {};

    this.planets = {};          /* id -> planet record */
    this.hoveredId = null;
    this.focusedId = null;
    this.clock = null;
    this.running = false;
    this.renderRequested = false;
    this.pointerDown = null;
    this.dragTotal = 0;
    this.pinchDist = 0;
    this.pointers = new Map();

    /* camera state (rest = layout assumptions: camera at z=zoom looking -z) */
    this.cam = {
      x: 0, y: 0, z: 0,            /* current */
      tx: 0, ty: 0, tz: 0,         /* targets */
      yaw: 0, pitch: 0,
      yawT: 0, pitchT: 0,
      look: null                    /* three Vector3, current look target */
    };
    this.flight = null;           /* active cinematic move */

    this._initRenderer();
    this.orbitPhase = 0;
    this._initScene();
    this._bindPointer();
  }

  /* ---------------------------------------------------------- */
  Galaxy3D.prototype._initRenderer = function () {
    var low = this.quality === "low";
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !low,
        alpha: true,
        powerPreference: "low-power"
      });
    } catch (e) {
      throw new Error("WebGL unavailable");
    }
    this.dpr = Math.min(window.devicePixelRatio || 1, low ? 1.25 : 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setClearColor(0x040412, 0);
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.renderer.domElement.style.display = "block";
  };

  Galaxy3D.prototype._initScene = function () {
    var low = this.quality === "low";
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(L.FOV_DEG, 1, 0.1, 500);
    this.camera.position.set(0, 0, 0);
    this.cam.look = new THREE.Vector3(0, 0, -8);

    /* Cosmic lighting harmonized with the nebula: warm golden key
     * (the gold dust), cool violet-blue whisper, violet ambient. */
    var key = new THREE.DirectionalLight(0xffd1a0, 1.48);
    key.position.set(-28, 17, 7);
    this.scene.add(key);
    var fill = new THREE.DirectionalLight(0x7b98ff, 0.70);
    fill.position.set(18, 8, -18);
    this.scene.add(fill);
    this.scene.add(new THREE.AmbientLight(0x9aa9d3, 0.18));

    /* star groups */
    this.starSpriteTex = new THREE.CanvasTexture(T.starSprite());
    this.starGroup = new THREE.Group();
    this.scene.add(this.starGroup);
    this._makeStars(low ? 380 : 720, 80, 170, 1.2, 0.72);
    this._makeStars(low ? 90 : 185, 34, 85, 1.8, 0.86, true);
    this.twinkleCloud = this.starGroup.children[this.starGroup.children.length - 1];

    /* nebulae */
    this.nebulae = [];
    var rng = U.makeRng("nebulae-www");
    var palette = [
      ["#5b3fa8", "#2b4bb8", "#8f5fe8"],
      ["#c9b2f5", "#5b3fa8", "#d9a441"],
      ["#1f3a9e", "#8f5fe8", "#c9b2f5"],
      ["#8f5fe8", "#d9a441", "#3a2a9e"]
    ];
    var nebCount = 0;
    for (var i = 0; i < nebCount; i++) {
      var tex = new THREE.CanvasTexture(T.nebulaSprite(1000 + i * 77, palette[i % palette.length]));
      var mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0.34 + rng() * 0.2,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      var sp = new THREE.Sprite(mat);
      sp.position.set(
        (rng() - 0.5) * 130,
        (rng() - 0.5) * 66,
        -60 - rng() * 70
      );
      var s = 42 + rng() * 55;
      sp.scale.set(s, s * (0.6 + rng() * 0.5), 1);
      sp.userData.drift = { amp: 0.8 + rng() * 1.4, speed: 0.05 + rng() * 0.06, phase: rng() * 6.28, base: sp.position.clone() };
      this.scene.add(sp);
      this.nebulae.push(sp);
    }

    /* THE NEBULA VOLUME - the worlds live INSIDE the gas, not in
     * front of a picture: filamentary wisps at every depth, dust
     * lanes between the planets, and drifting cosmic dust */
    this.wisps = [];
    this.dustMotes = null;
    this.cloudPass = [];
    this._makeNebulaVolume();
    this.wisps.forEach(function(w){ if(w.material) w.material.opacity *= w.position.z > -8 ? 0.65 : 0.20; });

    /* spiral galaxy (the one from the cover, far in the sky) */
    var galTex = new THREE.CanvasTexture(T.galaxySprite(777));
    this.galaxySprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: galTex, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false, rotation: 0.6
    }));
    this.galaxySprite.position.set(-46, 21, -125);
    this.galaxySprite.scale.set(56, 42, 1);
    this.scene.add(this.galaxySprite);

    /* shooting star (occasional) */

    this.planetGroup = new THREE.Group();
    this.scene.add(this.planetGroup);
  };

  /* ------------------------------------------------------------
   * Nebula volume: filamentary gas at every depth - deep glow,
   * gas BETWEEN the planets, dark dust lanes, a foreground breath
   * - plus drifting cosmic dust motes. Counts scale with the
   * quality tier so modest machines keep a rich sky gently.
   * ---------------------------------------------------------- */
  Galaxy3D.prototype._makeNebulaVolume = function () {
    var T = NOXIS.textures;
    var low = this.quality === "low";
    var rng = U.makeRng("nebula-volume-www");
    var self = this;

    var textures = [];
    for (var v = 0; v < T.WISP_PALETTES.length; v++) {
      textures.push(new THREE.CanvasTexture(T.wispSprite("wisp-www-" + v, T.WISP_PALETTES[v])));
    }
    var dustTex = new THREE.CanvasTexture(T.wispSprite("wisp-dust-www", [168, 132, 104], { dust: true }));

    function addSprite(tex, x, y, z, size, opacity, blend) {
      var mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: opacity,
        blending: blend, depthWrite: false, rotation: rng() * 6.28
      });
      var sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z);
      sp.scale.set(size, size * (0.62 + rng() * 0.5), 1);
      sp.userData.drift = {
        amp: 0.25 + rng() * 0.75,
        speed: 0.03 + rng() * 0.05,
        spin: (rng() - 0.5) * 0.008,
        phase: rng() * 6.28,
        base: sp.position.clone(),
        baseScale: size
      };
      sp.renderOrder = z > -8 ? 4 : 0; /* far gas behind planets, near gas in front */
      self.scene.add(sp);
      self.wisps.push(sp);
      return sp;
    }

    /* layer 1 - deep glowing clouds (backdrop) */
    var deep = low ? 6 : 9;
    for (var i = 0; i < deep; i++) {
      var tex = textures[(rng() * textures.length) | 0];
      addSprite(tex, (rng() - 0.5) * 90, (rng() - 0.5) * 40, -55 - rng() * 45,
        40 + rng() * 55, 0.20 + rng() * 0.22, THREE.AdditiveBlending);
    }

    /* layer 2 - gas BETWEEN the planets (mid volume): gold dust is
     * the dominant voice of the reference art, violet second */
    var mid = low ? 7 : 13;
    for (i = 0; i < mid; i++) {
      tex = textures[rng() < 0.5 ? 0 : (rng() * textures.length) | 0];
      addSprite(tex, (rng() - 0.5) * 34, (rng() - 0.5) * 17, -26 - rng() * 18,
        6 + rng() * 13, 0.10 + rng() * 0.13, THREE.AdditiveBlending);
    }

    /* layer 3 - dark dust lanes crossing the volume (very subtle) */
    var lanes = low ? 3 : 6;
    for (i = 0; i < lanes; i++) {
      addSprite(dustTex, (rng() - 0.5) * 30, (rng() - 0.5) * 15, -24 - rng() * 20,
        9 + rng() * 16, 0.14 + rng() * 0.14, THREE.NormalBlending);
    }

    /* layer 4 - foreground breath of gas (between camera and worlds) */
    var fore = low ? 2 : 4;
    for (i = 0; i < fore; i++) {
      tex = textures[(rng() * textures.length) | 0];
      addSprite(tex, (rng() - 0.5) * 22, (rng() - 0.5) * 12, -4.2 - rng() * 2.6,
        16 + rng() * 16, 0.045 + rng() * 0.04, THREE.AdditiveBlending);
    }

    /* cosmic dust motes drifting in the volume */
    var motes = low ? 110 : 210;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(motes * 3);
    for (i = 0; i < motes; i++) {
      pos[i * 3] = (rng() - 0.5) * 46;
      pos[i * 3 + 1] = (rng() - 0.5) * 24;
      pos[i * 3 + 2] = -4 - rng() * 28;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    var motesMat = new THREE.PointsMaterial({
      map: this.starSpriteTex,
      color: 0xd9b98a,
      size: 0.34,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.dustMotes = new THREE.Points(geo, motesMat);
    this.scene.add(this.dustMotes);
  };

  /* ------------------------------------------------------------
   * Cinematic cloud pass: during the flight to a planet the camera
   * crosses a sequence of drifting gas wisps placed along the way.
   * Cheap (8 sprites, auto-fading) - volumetrics are not needed.
   * ---------------------------------------------------------- */
  Galaxy3D.prototype.playCloudPass = function (targetPos) {
    if (this.animMode !== "full") return;
    var T = NOXIS.textures;
    var low = this.quality === "low";
    var count = low ? 4 : 8;
    var rng = U.makeRng("cloudpass-" + targetPos.x.toFixed(1));
    var self = this;
    var camPos = this.camera.position.clone();
    var textures = [];
    for (var v = 0; v < 3; v++) {
      textures.push(new THREE.CanvasTexture(T.wispSprite("cloudpass-www-" + ((rng() * 97) | 0), T.WISP_PALETTES[(rng() * T.WISP_PALETTES.length) | 0])));
    }
    var t0 = performance.now();
    for (var i = 0; i < count; i++) {
      var t = 0.18 + (i / count) * 0.6;
      var p = camPos.clone().lerp(targetPos, t);
      p.x += (rng() - 0.5) * 3.2;
      p.y += (rng() - 0.5) * 2.4;
      var tex = textures[(rng() * textures.length) | 0];
      var mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, rotation: rng() * 6.28
      });
      var sp = new THREE.Sprite(mat);
      sp.position.copy(p);
      var s = 3.5 + rng() * 5;
      sp.scale.set(s, s * 0.7, 1);
      sp.renderOrder = 5;
      this.scene.add(sp);
      this.cloudPass.push(sp);
      /* each wisp fades in then out as the camera approaches */
      var delay = t * 1300, life = 1500 + rng() * 500, peak = 0.32 + rng() * 0.22;
      (function (sprite, delayMs, lifeMs, peakA) {
        setTimeout(function () {
          U.tween(sprite.material, {
            to: { opacity: peakA },
            duration: lifeMs * 0.45,
            ease: U.ease.outCubic,
            onUpdate: self.requestRender.bind(self),
            onDone: function () {
              U.tween(sprite.material, {
                to: { opacity: 0 },
                duration: lifeMs * 0.55,
                ease: U.ease.inCubic,
                onUpdate: self.requestRender.bind(self),
                onDone: function () {
                  self.scene.remove(sprite);
                  sprite.material.dispose();
                  var idx = self.cloudPass.indexOf(sprite);
                  if (idx !== -1) self.cloudPass.splice(idx, 1);
                }
              });
            }
          });
        }, delayMs);
      })(sp, delay, life, peak);
    }
    void t0;
  };

  Galaxy3D.prototype._makeStars = function (count, rMin, rMax, size, opacity, colored) {
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    var rng = U.makeRng("stars-" + count + "-" + rMin);
    var c = new THREE.Color();
    for (var i = 0; i < count; i++) {
      /* uniform on shell */
      var u = rng() * 2 - 1;
      var ph = rng() * Math.PI * 2;
      var s = Math.sqrt(1 - u * u);
      var r = rMin + (rMax - rMin) * Math.cbrt(rng());
      pos[i * 3] = s * Math.cos(ph) * r;
      pos[i * 3 + 1] = u * r * 0.9;
      pos[i * 3 + 2] = s * Math.sin(ph) * r;
      if (colored) {
        var pick = rng();
        c.set(pick < 0.18 ? 0xffd9a0 : pick < 0.36 ? 0x9fb8ff : 0xffffff);
      } else {
        c.set(0xffffff);
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    var mat = new THREE.PointsMaterial({
      size: size,
      map: this.starSpriteTex,
      transparent: true,
      opacity: opacity,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    });
    var pts = new THREE.Points(geo, mat);
    this.starGroup.add(pts);
    return pts;
  };

  /* ---------------------------------------------------------- */
  /* Planets                                                    */
  /* ---------------------------------------------------------- */

  /**
   * Add one planet from a catalog track + layout item.
   * tex: {map,bump,normal,emissive,atmo,shininess,specular} (textures.js).
   */
  Galaxy3D.prototype.addPlanet = function (track, item, tex) {
    var low = this.quality === "low";
    var r = item.worldRadius;
    var group = new THREE.Group();
    group.position.set(item.x, item.y, -item.z);

    /* Matte astronomical material: tiny specular, gentle emissive for
     * volcanic/nebula worlds, relief through normal/bump maps. */
    var matOpts = {
      map: new THREE.CanvasTexture(tex.map),
      shininess: tex.shininess,
      specular: new THREE.Color().setScalar(tex.specular),
      bumpScale: tex.bump && !tex.normal ? r * (low ? 0.03 : 0.06) : 0
    };
    if (tex.bump) matOpts.bumpMap = new THREE.CanvasTexture(tex.bump);
    if (tex.normal) {
      matOpts.normalMap = new THREE.CanvasTexture(tex.normal);
      matOpts.normalScale = new THREE.Vector2(0.9, 0.9);
    }
    if (tex.emissive) {
      matOpts.emissive = new THREE.Color(0xffffff);
      matOpts.emissiveMap = new THREE.CanvasTexture(tex.emissive);
      matOpts.emissiveIntensity = 0.8;
    }
    var mapTex = matOpts.map;
    mapTex.wrapS = THREE.RepeatWrapping;
    if (this.renderer.capabilities.getMaxAnisotropy) {
      mapTex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    }
    var surface=new THREE.MeshPhongMaterial(matOpts);
    if(track.id==="track-15"){
      // A back/side-lit phase. Keep terrain showing faintly under the haze;
      // the moon shape comes from lighting on the sphere, not an overlay icon.
      surface.onBeforeCompile=function(shader){
        shader.fragmentShader=shader.fragmentShader.replace(
          "#include <tonemapping_fragment>",
          [
            "vec3 longingN = normalize( vNormal );",
            "float longingRay = dot( longingN, normalize(vec3(-.79,.28,-.45)) );",
            "float longingVeil = .035*cos(longingN.y*14.0-longingN.x*3.2)+.019*sin(longingN.y*39.0+longingN.x*4.4);",
            "float longingDay = smoothstep(-.035,.42,longingRay+longingVeil);",
            "float longingRim = pow(max(0.0,1.0-longingN.z),2.4)*smoothstep(-.02,.52,longingRay);",
            "vec3 longingFog = vec3(.53,.69,.86);",
            "gl_FragColor.rgb = mix(gl_FragColor.rgb*.31+vec3(.008,.015,.031),gl_FragColor.rgb*.80+longingFog*.33,longingDay)+longingFog*longingRim*.12;",
            "#include <tonemapping_fragment>"
          ].join("\n")
        );
      };
      surface.customProgramCacheKey=function(){return "noxis-longing-silver-phase-v24";};
    }
    var mesh = new THREE.Mesh(
      new THREE.SphereGeometry(r, low ? 28 : 48, low ? 20 : 32),
      surface
    );
    mesh.userData.planetId = track.id;
    group.add(mesh);

    /* thin atmospheric shell (back-side, additive, very subtle) */
    if (tex.atmo && !low) {
      var shell = new THREE.Mesh(
        new THREE.SphereGeometry(r * 1.026, low ? 28 : 48, low ? 20 : 32),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(tex.atmo.color),
          transparent: true,
          opacity: tex.atmo.opacity * 0.76,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
          depthWrite: false
        })
      );
      shell.renderOrder = 1;
      group.add(shell);
    }

    /* faint limb glow (much subtler than a decorative halo) */
    var haloTex = new THREE.CanvasTexture(T.glowSprite(U.shiftColor(track.planet.color, 0, 0.05, 0.16), 0.22));
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex, transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.scale.set(r * 2.6, r * 2.6, 1);
    halo.renderOrder = 1;
    group.add(halo);

    /* rings - procedural density first, upgraded in place to the
     * photographic Saturn ring map (CC BY 4.0) once it loads */
    if (track.planet.ring) {
      var gSelf = this;
      var ringTex = new THREE.CanvasTexture(T.ringTexture({ seed: track.planet.seed, color: track.planet.color }));
      var ringMat = new THREE.MeshBasicMaterial({ map: ringTex, color: track.id === "track-02" ? 0xffc28f : 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.82 });
      var ring = new THREE.Mesh(
        new THREE.RingGeometry(r * 1.42, r * 2.3, 72, 1),
        ringMat
      );
      var rng = U.makeRng("ring-" + track.id);
      ring.rotation.x = Math.PI / 2 - (0.35 + rng() * 0.4);
      ring.rotation.y = rng() * 0.6 - 0.3;
      ring.renderOrder = 3;
      group.add(ring);
      var photoRing = new Image();
      photoRing.onload = function () {
        if (!gSelf.renderer) return;
        var t2 = new THREE.CanvasTexture(photoRing);
        ringMat.map = t2;
        ringMat.needsUpdate = true;
        ringTex.dispose();
        gSelf.requestRender();
      };
      photoRing.src = (window.NOXIS_PHOTOS || {})["rings-photo.png"] || "assets/planets/rings-photo.png";
    }

    var rng2 = U.makeRng("motion-" + track.id);
    group.userData = {
      id: track.id,
      mesh: mesh,
      orbitItem: item,
      halo: halo,
      ring: track.planet.ring,
      baseScale: 1,
      hoverScale: 1,
      rotSpeed: (0.05 + rng2() * 0.09) * (rng2() > 0.5 ? 1 : -1),
      tilt: (rng2() - 0.5) * 0.6,
      bobAmp: 0.05 + rng2() * 0.05,
      bobSpeed: 0.14 + rng2() * 0.18,
      bobPhase: rng2() * 6.28,
      baseHaloOpacity: 0.3
    };
    mesh.rotation.z = group.userData.tilt;
    group.scale.setScalar(0.001);
    this.planetGroup.add(group);
    this.planets[track.id] = group;
    return group;
  };

  /** Pop-in animation for one planet (progressive reveal). */
  Galaxy3D.prototype.revealPlanet = function (id, delayMs) {
    var g = this.planets[id];
    if (!g) return;
    setTimeout(function () {
      if (!g.parent) return;
      U.tween(g.scale, {
        to: { x: 1, y: 1, z: 1 },
        duration: 750,
        ease: U.ease.outCubic,
        onUpdate: this.requestRender.bind(this),
        onDone: function () {
          g.userData.revealed = true;
          this.requestRender();
        }.bind(this)
      });
    }.bind(this), delayMs || 0);
  };

  /** Re-apply positions from a fresh layout (resize / catalog change). */
  Galaxy3D.prototype.reposition = function (items) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var g = this.planets[it.id];
      if (!g) continue;
      g.position.set(it.x, it.y, -it.z);
      g.userData.baseY = it.y;
      g.userData.orbitItem = it;
      var mesh = g.userData.mesh;
      var cur = mesh.geometry.parameters.radius;
      if (Math.abs(cur - it.worldRadius) > 1e-4) {
        mesh.geometry.dispose();
        mesh.geometry = new THREE.SphereGeometry(it.worldRadius, this.quality === "low" ? 28 : 48, this.quality === "low" ? 20 : 32);
        g.children.forEach(function (part) { if (part !== mesh) part.scale.multiplyScalar(it.worldRadius / cur); });
      }
      this.requestRender();
    }
  };

  /** Fold all worlds back into darkness (the EP cover gate). */
  Galaxy3D.prototype.hideAllPlanets = function () {
    this.endSpiralEntry();
    for (var k in this.planets) {
      var g = this.planets[k];
      g.userData.revealed = false;
      if (g.userData.scaleTween) g.userData.scaleTween.cancel();
      g.userData.scaleTween = U.tween(g.scale, {
        to: { x: 0.001, y: 0.001, z: 0.001 },
        duration: 480,
        ease: U.ease.inCubic,
        onUpdate: this.requestRender.bind(this)
      });
    }
  };

  /** Unfold the worlds (entry into the galaxy), far ones first. */
  Galaxy3D.prototype.revealAllPlanets = function (staggerMs) {
    var ids = Object.keys(this.planets);
    var self = this;
    ids.sort(function (a, b) {
      return self.planets[b].position.z - self.planets[a].position.z;
    });
    for (var i = 0; i < ids.length; i++) {
      this.revealPlanet(ids[i], (staggerMs || 80) * i);
    }
  };

  Galaxy3D.prototype.beginSpiralEntry = function () {
    var rows=Object.values(this.planets);
    var plan=NOXIS.spiralEntry.plan(rows.map(function(g){return g.userData.orbitItem;}));
    this.orbitPhase=0;
    if(this.animMode!=="full"||!plan){
      rows.forEach(function(g){g.userData.revealed=true;g.scale.setScalar(1);});
      this.requestRender();
      return 0;
    }
    rows.forEach(function(g){
      if(g.userData.scaleTween)g.userData.scaleTween.cancel();
      g.userData.revealed=false;g.scale.setScalar(.001);
    });
    this.spiralEntry={plan:plan,elapsed:0,started:performance.now()};
    document.body.dataset.spiralEntering="active";
    this.requestRender();
    return plan.duration;
  };

  Galaxy3D.prototype.endSpiralEntry = function () {
    if(!this.spiralEntry)return;
    this.spiralEntry=null;
    delete document.body.dataset.spiralEntering;
    Object.values(this.planets).forEach(function(g){
      g.userData.revealed=true;g.scale.setScalar(1);
      var p=g.userData.orbitItem;
      if(p)g.position.set(p.x,p.y,-p.z);
    });
    this.requestRender();
  };

  Galaxy3D.prototype.removePlanet = function (id) {
    var g = this.planets[id];
    if (!g) return;
    this.planetGroup.remove(g);
    g.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    delete this.planets[id];
  };

  Galaxy3D.prototype.setFeaturedPlanet = function (id) {
    this.featuredPlanetId = id || null;
    for (var key in this.planets) this.planets[key].visible = !id || key === id;
    this.requestRender();
  };

  Galaxy3D.prototype.highlightPlanet = function (id, on) {
    if (this.focusedId && this.planets[this.focusedId]) {
      this.planets[this.focusedId].userData.focused = false;
    }
    this.focusedId = on ? id : null;
    if (on && this.planets[id]) this.planets[id].userData.focused = true;
    this.requestRender();
  };

  /* ---------------------------------------------------------- */
  /* Interaction                                                */
  /* ---------------------------------------------------------- */

  Galaxy3D.prototype._bindPointer = function () {
    var el = this.renderer.domElement;
    var self = this;

    el.addEventListener("pointermove", function (e) {
      if (self.pointers.has(e.pointerId)) self.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (self.pointers.size === 2) {
        var pts = Array.from(self.pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (self.pinchDist > 0) {
          self.cam.tz = U.clamp(self.cam.tz - (d - self.pinchDist) * 0.02, -3.5, 9);
        }
        self.pinchDist = d;
        return;
      }
      if (self.pointerDown) {
        var dx = e.clientX - self.pointerDown.x;
        var dy = e.clientY - self.pointerDown.y;
        self.dragTotal += Math.abs(dx) + Math.abs(dy);
        self.cam.yawT = U.clamp(self.cam.yawT - dx * 0.0022, -0.5, 0.5);
        self.cam.pitchT = U.clamp(self.cam.pitchT + dy * 0.0018, -0.35, 0.35);
        self.pointerDown = { x: e.clientX, y: e.clientY, t: self.pointerDown.t };
        self.requestRender();
        return;
      }
      self._pointer = { x: e.clientX, y: e.clientY };
      self._hoverDirty = true;
    });

    el.addEventListener("pointerdown", function (e) {
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      self.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (self.pointers.size === 1) {
        self.pointerDown = { x: e.clientX, y: e.clientY, t: Date.now() };
        self.dragTotal = 0;
        self.pinchDist = 0;
      }
    });

    el.addEventListener("pointerup", function (e) {
      self.pointers.delete(e.pointerId);
      if (self.pointers.size < 2) self.pinchDist = 0;
      var pd = self.pointerDown;
      self.pointerDown = null;
      if (!pd || self.flight) return;
      var moved = Math.abs(e.clientX - pd.x) + Math.abs(e.clientY - pd.y);
      if (moved < 8 && Date.now() - pd.t < 500) {
        var id = self._pick(e.clientX, e.clientY);
        if (id) self.onSelect(id);
      }
    });

    el.addEventListener("pointercancel", function (e) {
      self.pointers.delete(e.pointerId);
      self.pointerDown = null;
    });

    el.addEventListener("wheel", function (e) {
      e.preventDefault();
      self.cam.tz = U.clamp(self.cam.tz + e.deltaY * 0.0035, -3.5, 9);
      self.requestRender();
    }, { passive: false });

    el.addEventListener("pointerleave", function () {
      self._setHover(null);
    });
  };

  Galaxy3D.prototype._pick = function (clientX, clientY) {
    if(this.spiralEntry)return null;
    var rect = this.renderer.domElement.getBoundingClientRect();
    var ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    var ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    var meshes = [];
    for (var k in this.planets) meshes.push(this.planets[k].userData.mesh);
    var hit = ray.intersectObjects(meshes, false);
    return hit.length ? hit[0].object.userData.planetId : null;
  };

  Galaxy3D.prototype._setHover = function (id) {
    if (this.hoveredId === id) return;
    this.hoveredId = id;
    this.container.style.cursor = id ? "pointer" : "";
    this.onHover(id);
    this.requestRender();
  };

  Galaxy3D.prototype._processHover = function () {
    if (!this._hoverDirty || this.flight || !this._pointer) return;
    this._hoverDirty = false;
    this._setHover(this._pick(this._pointer.x, this._pointer.y));
  };

  /* ---------------------------------------------------------- */
  /* Cinematic camera                                           */
  /* ---------------------------------------------------------- */

  /** Intro sweep: high & far -> rest position. */
  Galaxy3D.prototype.playIntro = function () {
    var cam = this.cam;
    cam.x = 0; cam.y = 4.6; cam.z = 13;
    cam.tx = 0; cam.ty = 0; cam.tz = 0;
    cam.yaw = 0.28; cam.yawT = 0;
    var state = { y: 4.6, z: 13, yaw: 0.28 };
    var self = this;
    return new Promise(function (resolve) {
      U.tween(state, {
        to: { y: 0, z: 0, yaw: 0 },
        duration: 2800,
        ease: U.ease.inOutCubic,
        onUpdate: function () {
          cam.y = state.y; cam.z = state.z; cam.yaw = state.yaw;
          self.requestRender();
        },
        onDone: resolve
      });
    });
  };

  /** Cinematic approach of a planet. mode: 'right' | 'top'. */
  Galaxy3D.prototype.flyToPlanet = function (id, mode, instant) {
    var g = this.planets[id];
    if (!g) return Promise.resolve();
    var self = this;
    var P = g.position.clone();
    var aspect = this.camera.aspect;
    var tangent = Math.tan(this.camera.fov * Math.PI / 360);
    var radius = g.userData.mesh.geometry.parameters.radius;
    var ringed = !!g.userData.ring;
    var verticalRadius = mode === "top" ? Math.min(0.16, (ringed ? 0.20 : 0.25) * aspect) :
      Math.min(0.24, (ringed ? 0.095 : 0.14) * aspect);
    var dist = radius / (2 * verticalRadius * tangent);
    var towardCamera = new THREE.Vector3().subVectors(this.camera.position, P).normalize();
    if (towardCamera.lengthSq() < 1e-6) towardCamera.set(0, 0, 1);
    var up = new THREE.Vector3(0, 1, 0);
    var right = new THREE.Vector3().crossVectors(up, towardCamera);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    right.normalize();

    var posTo = P.clone().addScaledVector(towardCamera, dist);
    var lookTo = P.clone();
    var cameraUp = new THREE.Vector3().crossVectors(towardCamera, right).normalize();
    var halfHeight = tangent * dist;
    // Keep the rotating planet in its own side of the composition.
    var offset = new THREE.Vector3();
    if (mode === "top") {
      offset.addScaledVector(cameraUp, -0.51 * halfHeight);
    } else {
      offset.addScaledVector(right, -0.54 * halfHeight * aspect);
    }
    posTo.add(offset);
    lookTo.add(offset);

    if (instant) {
      if (this.flight) this.flight.cancel();
      this.flight = null;
      this.camLocked = true;
      this.camera.position.copy(posTo);
      this.cam.look.copy(lookTo);
      this.camera.lookAt(this.cam.look);
      this._setHover(null);
      this.requestRender();
      return Promise.resolve();
    }

    var state = {
      px: this.camera.position.x, py: this.camera.position.y, pz: this.camera.position.z,
      lx: this.cam.look.x, ly: this.cam.look.y, lz: this.cam.look.z
    };
    this.onLetterbox(true);
    this._setHover(null);
    /* hold the camera: the render loop must not snap it back to rest
     * while the visitor reads inside the song universe */
    this.camLocked = true;
    /* cinematic passage THROUGH the cosmic clouds */
    this.playCloudPass(P);
    return new Promise(function (resolve) {
      self.flight = U.tween(state, {
        to: { px: posTo.x, py: posTo.y, pz: posTo.z, lx: lookTo.x, ly: lookTo.y, lz: lookTo.z },
        duration: 1700,
        ease: U.ease.inOutCubic,
        onUpdate: function () {
          self.camera.position.set(state.px, state.py, state.pz);
          self.cam.look.set(state.lx, state.ly, state.lz);
          self.camera.lookAt(self.cam.look);
          self.requestRender();
        },
        onDone: function () {
          self.flight = null;
          resolve();
        }
      });
    });
  };

  /** Return to the galaxy rest view. */
  Galaxy3D.prototype.flyHome = function () {
    var self = this;
    var state = {
      px: this.camera.position.x, py: this.camera.position.y, pz: this.camera.position.z,
      lx: this.cam.look.x, ly: this.cam.look.y, lz: this.cam.look.z
    };
    this.camLocked = true;
    return new Promise(function (resolve) {
      self.flight = U.tween(state, {
        to: { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: -8 },
        duration: 1400,
        ease: U.ease.inOutCubic,
        onUpdate: function () {
          self.camera.position.set(state.px, state.py, state.pz);
          self.cam.look.set(state.lx, state.ly, state.lz);
          self.camera.lookAt(self.cam.look);
          self.requestRender();
        },
        onDone: function () {
          self.flight = null;
          self.camLocked = false;   /* the loop resumes rest control */
          self.cam.yaw = 0; self.cam.pitch = 0;
          self.cam.yawT = 0; self.cam.pitchT = 0;
          self.onLetterbox(false);
          resolve();
        }
      });
    });
  };

  /* ---------------------------------------------------------- */
  /* Loop                                                       */
  /* ---------------------------------------------------------- */

  Galaxy3D.prototype.start = function () {
    this.clock = new THREE.Clock();
    this.running = true;
    var self = this;
    var lastFrame = performance.now();
    this.frameTimes = [];

    function loop() {
      if (!self.running) return;
      requestAnimationFrame(loop);
      var now = performance.now();
      var dt = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;

      if (self.animMode === "off" && !self.renderRequested && !self.flight) return;
      self.renderRequested = false;

      var t = self.clock.getElapsedTime();
      var animate = self.animMode === "full";

      var entry=self.spiralEntry;
      if(entry){
        entry.elapsed=(performance.now()-entry.started)/1000;
        if(entry.elapsed>=entry.plan.duration){self.endSpiralEntry();entry=null;}
      }
      if (!entry && animate && !self.featuredPlanetId && !self.hoveredId && !self.focusedId &&
          !self.pointerDown && !self.flight && !self.camLocked) self.orbitPhase += dt;
      var half = Math.tan(L.FOV_DEG * Math.PI / 360);
      /* planets: bounded slide on the spiral, rotation and hover response */
      for (var k in self.planets) {
        var g = self.planets[k];
        var ud = g.userData;
        if (animate) ud.mesh.rotation.y += ud.rotSpeed * dt;
        var item = ud.orbitItem;
        if (item && item.orbitCurve) {
          var arrival=entry&&NOXIS.spiralEntry.frame(entry.plan,item,entry.elapsed);
          var pos=arrival||L.orbitPosition(item,self.orbitPhase);
          if(arrival)g.scale.setScalar(arrival.scale);
          g.position.x = pos.X * half * item.z;
          g.position.y = pos.Y * half * item.z;
        }
        var targetScale = ud.baseScale * (self.hoveredId === k ? 1.06 : 1);
        ud.hoverScale += (targetScale - ud.hoverScale) * Math.min(1, dt * 8);
        if (ud.revealed) {
          var s = (animate || self.hoveredId === k) ? ud.hoverScale : ud.baseScale;
          g.scale.setScalar(s);
        }
        var haloO = ud.baseHaloOpacity;
        if (self.hoveredId === k) haloO += 0.3;
        if (ud.focused) haloO += 0.18 + 0.14 * Math.sin(t * 4.5);
        ud.halo.material.opacity += (haloO - ud.halo.material.opacity) * Math.min(1, dt * 7);
      }

      /* stars & nebulae & galaxy */
      if (animate) {
        self.starGroup.rotation.y += dt * 0.0045;
        self.twinkleCloud.material.opacity = 0.72 + 0.22 * Math.sin(t * 0.8);
        for (var i = 0; i < self.nebulae.length; i++) {
          var sp = self.nebulae[i];
          var dr = sp.userData.drift;
          sp.position.x = dr.base.x + Math.sin(t * dr.speed + dr.phase) * dr.amp;
          sp.position.y = dr.base.y + Math.cos(t * dr.speed * 0.8 + dr.phase) * dr.amp * 0.6;
        }
        /* the nebula volume breathes: slow drift + gentle spin */
        for (i = 0; i < self.wisps.length; i++) {
          var w = self.wisps[i];
          var wd = w.userData.drift;
          w.position.x = wd.base.x + Math.sin(t * wd.speed + wd.phase) * wd.amp;
          w.position.y = wd.base.y + Math.cos(t * wd.speed * 0.75 + wd.phase * 1.3) * wd.amp * 0.55;
          w.material.rotation += wd.spin * dt;
          var breathe = 1 + Math.sin(t * wd.speed * 0.6 + wd.phase) * 0.012;
          w.scale.set(wd.baseScale * breathe, wd.baseScale * breathe * (w.scale.y / w.scale.x), 1);
        }
        /* dust motes drift as a slow rotating veil */
        if (self.dustMotes) {
          self.dustMotes.rotation.y += dt * 0.0075;
          self.dustMotes.position.y = Math.sin(t * 0.12) * 0.5;
        }
        self.galaxySprite.material.rotation += dt * 0.008;
      }

      /* camera: parallax + drag + zoom (unless a cinematic move owns it) */
      if (!self.flight && !self.camLocked) {
        var par = self.opts.parallax !== false && animate;
        self._processHover();
        self.cam.x += (self.cam.tx - self.cam.x) * Math.min(1, dt * 5);
        self.cam.y += (self.cam.ty - self.cam.y) * Math.min(1, dt * 5);
        self.cam.z += (self.cam.tz - self.cam.z) * Math.min(1, dt * 5);
        self.cam.yaw += (self.cam.yawT - self.cam.yaw) * Math.min(1, dt * 4);
        self.cam.pitch += (self.cam.pitchT - self.cam.pitch) * Math.min(1, dt * 4);
        var px = par ? (self._parX || 0) : 0;
        var py = par ? (self._parY || 0) : 0;
        self.camera.position.set(self.cam.x + px, self.cam.y + py, self.cam.z);
        var yaw = self.cam.yaw, pitch = self.cam.pitch;
        self.cam.look.set(
          Math.sin(yaw) * 8 * Math.cos(pitch),
          Math.sin(pitch) * 8,
          -Math.cos(yaw) * 8 * Math.cos(pitch)
        );
        self.camera.lookAt(self.cam.look);
      }

      self.renderer.render(self.scene, self.camera);
      /* fps probe */
      self.frameTimes.push(now);
      if (self.frameTimes.length > 90) self.frameTimes.shift();
    }
    requestAnimationFrame(loop);
  };

  /* parallax input from app (normalized -1..1) */
  Galaxy3D.prototype.setParallax = function (nx, ny) {
    this._parX = 0;
    this._parY = 0;
    this._hoverDirty = true;
    this.requestRender();
  };

  /* ---------------------------------------------------------- */
  /* Modes & lifecycle                                          */
  /* ---------------------------------------------------------- */

  Galaxy3D.prototype.requestRender = function () {
    this.renderRequested = true;
  };

  Galaxy3D.prototype.setAnimations = function (mode) {
    this.animMode = mode;
    if(mode!=="full")this.endSpiralEntry();
    this.requestRender();
  };

  Galaxy3D.prototype.resize = function (w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === "low" ? 1.25 : 2));
    this.renderer.setSize(w, h, false);
    this.requestRender();
  };

  /** Average FPS over the collected frames (0 if not enough data). */
  Galaxy3D.prototype.getFps = function () {
    var ft = this.frameTimes || [];
    if (ft.length < 30) return 0;
    var span = (ft[ft.length - 1] - ft[0]) / 1000;
    return span > 0 ? (ft.length - 1) / span : 0;
  };

  Galaxy3D.prototype.pause = function () { this.running = false; };
  Galaxy3D.prototype.resume = function () {
    if (!this.running) {
      this.running = true;
      this.start();
    }
  };

  Galaxy3D.prototype.destroy = function () {
    this.running = false;
    for (var k in this.planets) this.removePlanet(k);
    /* release the nebula volume (wisps, dust motes, cloud pass) */
    var wisps = (this.wisps || []).concat(this.cloudPass || []);
    for (var i = 0; i < wisps.length; i++) {
      this.scene.remove(wisps[i]);
      wisps[i].material.map && wisps[i].material.map.dispose();
      wisps[i].material.dispose();
    }
    this.wisps = [];
    this.cloudPass = [];
    if (this.dustMotes) {
      this.scene.remove(this.dustMotes);
      this.dustMotes.geometry.dispose();
      this.dustMotes.material.dispose();
      this.dustMotes = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  };

  NOXIS.Galaxy3D = Galaxy3D;
})();

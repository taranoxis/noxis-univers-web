/* ============================================================
 * WILD WELS WEST - app.js
 * Portal orchestrator for the final navigation chain:
 *
 *   NOXIS UNIVERS  ->  #/  (official EP cover gateway)
 *                  ->  #/galaxy  (the 3D universe)
 *                  ->  #/track/<id>  (floating cosmic song interface)
 *
 * Owns the hash router (Back button + deep links), the cinematic
 * transitions, the stellar typography, settings (quality / animations),
 * adaptive performance, keyboard navigation and the audio hand-off.
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});
  var U = NOXIS.util;
  var CFG = window.NOXIS_CONFIG;

  var app = {
    catalog: null,
    renderer: null,
    rendererType: null,
    trackView: null,
    stellarTitle: null,
    layout: null,
    planetIds: [],
    focusIdx: -1,
    state: "boot",          /* boot | cover | galaxy | track */
    transitioning: false,
    probePending: false,
    probed: false,
    settings: { quality: "auto", animations: "full" },
    el: {}
  };
  NOXIS.app = app;

  /* ---------------- boot ---------------- */
  document.addEventListener("DOMContentLoaded", function () {
    ["veil", "title-block", "title-canvas-wrap", "title-canvas", "settings-panel",
     "settings-btn", "toast", "loading", "loading-bar", "hint", "track-view",
     "cover-view", "galaxy-ui", "meta-motto", "galaxy-canvas", "sr-nav",
     "cover-parent", "sigil-tracklist", "tracklist-dialog", "tracklist-close", "tracklist-links"].forEach(function (id) {
      app.el[id] = document.getElementById(id);
    });

    app.el["meta-motto"].textContent = "“" + CFG.motto + "”";
    app.el["cover-parent"].href = CFG.parentUrl;
    document.title = CFG.title + " | " + CFG.artist;

    loadSettings();
    applyReducedMotionDefaults();

    NOXIS.catalog.loadCatalog().then(function (cat) {
      app.catalog = cat;
      buildAccessibleNav();
      wireTrackList();
      bootRenderer();
      bootStellarTitle();
      wireSettings();
      wireKeyboard();
      wireVisibility();
      routeFromHash(true);
    }).catch(function (err) {
      console.error(err);
      showLoadingError();
    });

    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("resize", U.debounce(onResize, 220));
    // AREN V4: fixed camera on pointer hover.
  });

  /* helper: simple debounce (kept local to avoid util churn) */
  if (!U.debounce) {
    U.debounce = function (fn, ms) {
      var t = 0;
      return function () {
        clearTimeout(t);
        var args = arguments, self = this;
        t = setTimeout(function () { fn.apply(self, args); }, ms);
      };
    };
  }

  /* ---------------- settings ---------------- */
  function loadSettings() {
    try {
      var raw = localStorage.getItem(CFG.settingsKey);
      if (raw) {
        var s = JSON.parse(raw);
        if (s.quality) app.settings.quality = s.quality;
        if (s.animations) app.settings.animations = s.animations;
      }
    } catch (e) { /* private mode etc. */ }
  }

  function saveSettings() {
    try { localStorage.setItem(CFG.settingsKey, JSON.stringify(app.settings)); } catch (e) { /* ignore */ }
  }

  function applyReducedMotionDefaults() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (app.settings.animations === "full") app.settings.animations = "reduced";
    }
  }

  /** Auto quality: modest devices start in the light mode. */
  function autoQuality() {
    if (app.settings.quality !== "auto") return app.settings.quality;
    var mem = navigator.deviceMemory || navigator.hardwareConcurrency || 8;
    var weak = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
               (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
               /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    return weak || mem <= 4 ? "low" : "high";
  }

  /* ---------------- stellar typography ---------------- */
  function bootStellarTitle() {
    if (!NOXIS.StellarTitle) return;
    var wrap = app.el["title-canvas-wrap"];
    app.stellarTitle = new NOXIS.StellarTitle(wrap, {
      text: CFG.title,
      maxWidth: 900,
      animations: app.settings.animations,
      seed: "nebula-title-www"
    });
  }

  /* ---------------- accessible universe map ---------------- */
  function buildAccessibleNav() {
    /* visually-hidden links: full keyboard + screen-reader access to every
     * world WITHOUT showing any label in the galaxy itself */
    var nav = app.el["sr-nav"];
    nav.innerHTML = "";
    var intro = document.createElement("p");
    intro.textContent = "Music worlds (each link opens one song):";
    nav.appendChild(intro);
    NOXIS.catalog.publishedTracks(app.catalog).forEach(function (t) {
      var a = document.createElement("a");
      a.href = "#/track/" + encodeURIComponent(t.id);
      a.textContent = t.title;
      a.setAttribute("aria-label", "Open the music world of " + t.title + " by " + t.artist);
      a.addEventListener("focus", function () { setFocusPlanet(t.id, true); });
      a.addEventListener("blur", function () { setFocusPlanet(t.id, false); });
      nav.appendChild(a);
    });
  }

  function wireTrackList() {
    var trigger = app.el["sigil-tracklist"];
    var dialog = app.el["tracklist-dialog"];
    var list = app.el["tracklist-links"];
    NOXIS.catalog.publishedTracks(app.catalog).forEach(function (track) {
      var row = document.createElement("li");
      var link = document.createElement("a");
      link.href = "#/track/" + encodeURIComponent(track.id);
      link.textContent = track.title;
      link.addEventListener("click", function (event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
        event.preventDefault();
        dialog.close();
        app.focusTrackFromList = track.id;
        if (app.transitioning) app.queuedTrackFromList = track.id;
        else selectPlanet(track.id);
      });
      row.appendChild(link);
      list.appendChild(row);
    });
    trigger.addEventListener("click", function () {
      if (app.state !== "galaxy" || dialog.open) return;
      var settings = app.el["settings-panel"];
      settings.classList.remove("open");
      app.el["settings-btn"].setAttribute("aria-expanded", "false");
      dialog.showModal();
      trigger.setAttribute("aria-expanded", "true");
    });
    app.el["tracklist-close"].addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", function () { trigger.setAttribute("aria-expanded", "false"); });
  }

  function setFocusPlanet(id, on) {
    if (app.renderer && app.renderer.highlightPlanet) {
      app.renderer.highlightPlanet(id, on);
    }
    if (on) app.focusIdx = app.planetIds.indexOf(id);
  }

  /* ---------------- universe construction ---------------- */
  function bootRenderer() {
    createRenderer(autoQuality());
    /* the universe exists behind the cover gate, planets still folded in
     * darkness - they are revealed when the visitor enters */
    app.universeReady = buildUniverse({ reveal: false });
    app.renderer.pause(); /* the cover needs no GPU work; resumed on entry */
  }

  function createRenderer(quality) {
    var container = app.el["galaxy-canvas"];
    if (app.renderer) { app.renderer.destroy(); app.renderer = null; delete document.body.dataset.spiralEntering; }
    var opts = {
      quality: quality,
      animations: app.settings.animations,
      onHover: function () {},
      onSelect: selectPlanet,
      onLetterbox: function (on) {
        document.body.classList.toggle("letterbox", !!on);
      }
    };
    if (window.THREE && CFG.forceRenderer !== "2d") {
      try {
        app.renderer = new NOXIS.Galaxy3D(container, opts);
        app.rendererType = "3d";
      } catch (e) {
        console.info("[NOXIS] WebGL not available - switching to the simplified universe.");
        app.renderer = new NOXIS.Galaxy2D(container, opts);
        app.rendererType = "2d";
      }
    } else {
      app.renderer = new NOXIS.Galaxy2D(container, opts);
      app.rendererType = "2d";
    }
    app.renderer.resize(window.innerWidth, window.innerHeight);
    app.renderer.start();
  }

  /** (Re)build all planets progressively (also used by quality changes). */
  function buildUniverse(opts) {
    opts = opts || {};
    computeLayout();
    var tracks = NOXIS.catalog.publishedTracks(app.catalog);
    var quality = app.renderer && app.rendererType === "3d" ? (app.settings.quality === "auto" ? autoQuality() : app.settings.quality) : "low";
    var total = tracks.length;
    var done = 0;
    var finishBuild;
    var ready = new Promise(function (resolve) { finishBuild = resolve; });
    app.renderer.planets = app.renderer.planets || {};

    showLoading(true);

    function step(i) {
      if (i >= total) {
        showLoading(false);
        /* a build that finished while the visitor is on the cover gate
         * must leave the worlds folded away */
        if (app.state === "cover" && app.renderer) app.renderer.hideAllPlanets();
        finishBuild();
        maybeProbeFps();
        return;
      }
      var t = tracks[i];
      buildPlanetTextures(t, quality, function (tex) {
        if (!app.renderer) return;
        var item = app.layoutById(t.id);
        if (item) {
          app.renderer.addPlanet(t, item, tex);
          if (opts.reveal && (app.state === "galaxy" || app.state === "track")) {
            app.renderer.revealPlanet(t.id, 40);
          }
          /* otherwise the planet stays folded away until entry */
        }
        done++;
        setLoadingProgress(done, total);
        setTimeout(function () { step(i + 1); }, 36);
      });
    }
    app.planetIds = tracks.map(function (t) { return t.id; });
    step(0);
    return ready;
  }

  function buildPlanetTextures(track, quality, cb) {
    var p = track.planet;
    if (p.textureImage) {
      var img = new Image();
      img.onload = function () { cb({ map: img, bump: null, emissive: null, shininess: 12, specular: 0.1 }); };
      img.onerror = function () {
        NOXIS.textures.photoPlanetTexture({ seed: p.seed, color: p.color, preset: p.ring && p.texture === "gasgiant" ? "ringed" : p.texture, size: p.size, quality: quality }, cb);
      };
      img.src = p.textureImage;
      return;
    }
    /* 3.0: photographic maps (CC BY 4.0) tinted with the track color,
     * procedural pipeline stays as the fallback. A safety timeout
     * guarantees the progressive build can never stall. */
    var settled = false;
    var guarded = function (tex) {
      if (settled) return;
      settled = true;
      try {
        if (NOXIS.planetFinishes) tex=NOXIS.planetFinishes.apply(tex,track);
      } catch (e) { console.warn("[NOXIS] Keeping original surface for",track.id,e); }
      cb(tex);
    };
    NOXIS.textures.photoPlanetTexture({ seed: p.seed, color: p.color, preset: p.ring && p.texture === "gasgiant" ? "ringed" : p.texture, size: p.size, quality: quality }, guarded);
    setTimeout(function () {
      if (settled) return;
      guarded(NOXIS.textures.planetTexture({ seed: p.seed, color: p.color, preset: p.ring && p.texture === "gasgiant" ? "ringed" : p.texture, size: p.size, quality: quality }));
    }, 7000);
  }

  function computeLayout() {
    var tracks = NOXIS.catalog.publishedTracks(app.catalog);
    var vw = window.innerWidth, vh = window.innerHeight;
    var res = NOXIS.layout.computeLayout(
      tracks.map(function (t) { return { id: t.id, size: t.planet.size }; }),
      vw / Math.max(1, vh),
      { seedSalt: "wild-wels-west-v1", viewportWidth: vw, viewportHeight: vh, spiral: true }
    );
    app.layout = {};
    res.items.forEach(function (it) { app.layout[it.id] = it; });
    app.layoutList = res.items;
    app.crowded = res.crowded;
  }

  app.layoutById = function (id) { return app.layout ? app.layout[id] : null; };

  function onResize() {
    if (!app.renderer) return;
    app.renderer.resize(window.innerWidth, window.innerHeight);
    if (app.state !== "boot") {
      computeLayout();
      app.renderer.reposition(app.layoutList);
    }
    if (app.stellarTitle) app.stellarTitle.resize();
  }

  /* ---------------- pointer parallax ---------------- */
  var parRaf = 0, parX = 0, parY = 0;
  function onGlobalPointerMove(e) {
    if (app.settings.animations !== "full" || app.state !== "galaxy") return;
    if (e.pointerType === "touch") return;
    parX = (e.clientX / window.innerWidth) * 2 - 1;
    parY = (e.clientY / window.innerHeight) * 2 - 1;
    if (parRaf) return;
    parRaf = requestAnimationFrame(function () {
      parRaf = 0;
      if (app.renderer) app.renderer.setParallax(parX, parY);
    });
  }

  /* ---------------- router ---------------- */
  function parseRoute() {
    var h = location.hash || "#/";
    var m = /^#\/track\/([\w.-]+)$/.exec(h);
    if (m) return { view: "track", id: m[1] };
    if (h === "#/galaxy") return { view: "galaxy" };
    return { view: "cover" };
  }

  function routeFromHash(first) {
    var r = parseRoute();
    if (r.view === "track" && app.catalog) {
      var t = NOXIS.catalog.byId(app.catalog, r.id);
      if (t) {
        setStateTrack(t, { cinematic: true });
        return;
      }
      /* unknown world (removed / wrong id) -> clean URL, back to the gate */
      location.replace("#/");
      return;
    }
    if (r.view === "galaxy") {
      setStateGalaxy({ intro: first || app.state === "cover" });
      return;
    }
    setStateCover(first);
  }

  function onHashChange() {
    if (app.el["tracklist-dialog"].open) app.el["tracklist-dialog"].close();
    routeFromHash(false);
  }

  app.backToGalaxy = function () {
    if (location.hash !== "#/galaxy") {
      location.hash = "#/galaxy"; /* hashchange performs the transition */
    } else {
      setStateGalaxy({});
    }
  };

  /* ---------------- state transitions ---------------- */
  function selectPlanet(id) {
    if (app.transitioning || app.state === "track") return;
    var t = NOXIS.catalog.byId(app.catalog, id);
    if (!t) return;
    if (location.hash === "#/track/" + id) return;
    location.hash = "#/track/" + id; /* pushes history -> Back works */
  }

  function advancePlanet(track) {
    if (app.transitioning || app.state !== "track" || app.currentTrack !== track.id ||
        location.hash !== "#/track/" + track.id) return;
    var playlist = NOXIS.catalog.publishedTracks(app.catalog);
    var index = playlist.findIndex(function (entry) { return entry.id === track.id; });
    if (index < 0) return;
    var next = playlist.slice(index + 1).find(function (entry) { return !!entry.audio; });
    if (!next) return;
    // Keep Back pointed at the page visited before the manually chosen track.
    history.replaceState(null, "", "#/track/" + next.id);
    setStateTrack(next, { cinematic: true, autoplay: true });
  }

  /* --- COVER (the EP gate) --- */
  function setStateCover(first) {
    if (app.state === "cover") {
      if (first) veilOut();
      return;
    }
    app.transitioning = true;
    var wasTrack = app.state === "track";
    veilIn(function () {
      /* leaving a song: audio stops completely */
      if (app.trackView) app.trackView.releaseAudio();
      app.el["track-view"].classList.remove("visible");
      app.el["track-view"].hidden = true;
      app.el["galaxy-ui"].classList.add("hidden");
      delete document.body.dataset.spiralEntering;
      document.body.dataset.view = "cover";
      app.state = "cover";
      app.currentTrack = null;
      if (app.renderer) app.renderer.setFeaturedPlanet(null);
      document.title = CFG.title + " | " + CFG.artist;
      /* the worlds fold back into darkness behind the cover */
      if (app.renderer) app.renderer.hideAllPlanets();
      veilOut();
      app.transitioning = false;
      document.title = CFG.title + " | " + CFG.artist;
      void wasTrack;
    });
  }

  /* --- GALAXY --- */
  function setStateGalaxy(opts) {
    if (app.state === "galaxy" && !opts.intro) return;
    app.transitioning = true;
    var wasTrack = app.state === "track";
    var wasCover = app.state === "cover" || app.state === "boot";
    veilIn(function () {
      /* leaving a song: audio stops completely */
      if (app.trackView) app.trackView.releaseAudio();
      if (opts.intro && app.renderer && app.settings.animations === "full") {
        document.body.dataset.spiralEntering = "pending";
      } else {
        delete document.body.dataset.spiralEntering;
      }
      document.body.dataset.view = "galaxy";
      app.el["galaxy-ui"].classList.remove("hidden");
      if (app.stellarTitle) app.stellarTitle.resize(); /* container was hidden on the gate */
      app.el["track-view"].classList.remove("visible");
      app.el["track-view"].hidden = true;
      app.state = "galaxy";
      app.currentTrack = null;
      if (app.renderer) app.renderer.setFeaturedPlanet(null);
      document.title = CFG.title + " | " + CFG.artist;
      var finish = function () {
        veilOut();
        app.transitioning = false;
        if (app.queuedTrackFromList && location.hash === "#/galaxy") {
          var queued = app.queuedTrackFromList;
          app.queuedTrackFromList = null;
          selectPlanet(queued);
          return;
        }
        app.queuedTrackFromList = null;
        if (opts.intro && app.renderer) {
          var openingRenderer=app.renderer;
          Promise.resolve(app.universeReady).then(function () {
            if (app.state !== "galaxy" || location.hash !== "#/galaxy" || app.renderer !== openingRenderer) {
              if (document.body.dataset.spiralEntering === "pending") delete document.body.dataset.spiralEntering;
              return;
            }
            var duration=openingRenderer.beginSpiralEntry();
            if (!duration) delete document.body.dataset.spiralEntering;
            setTimeout(function () {
              if(app.state==="galaxy" && app.renderer===openingRenderer) showHintOnce("CLICK A WORLD TO DISCOVER ITS SONG");
            },duration ? duration*1000 : 80);
          });
        } else if (app.renderer) {
          app.renderer.revealAllPlanets();
        }
        maybeProbeFps();
      };
      if (wasTrack && app.renderer) {
        app.renderer.flyHome().then(finish);
      } else if (app.renderer) {
        app.renderer.resume(); /* the universe wakes up from the gate */
        finish();
      } else {
        finish();
      }
      void wasCover;
    });
  }

  /* --- TRACK (floating cosmic interface) --- */
  function setStateTrack(track, opts) {
    if (app.state === "track" && app.currentTrack === track.id) return;
    app.transitioning = true;
    var doOpen = function () {
      if (location.hash !== "#/track/" + track.id) return;
      app.trackView.open(track, app.catalog);
      if (app.renderer) app.renderer.setFeaturedPlanet(track.id);
      document.body.dataset.view = "track";
      document.body.classList.remove("letterbox"); /* bars were for the flight */
      app.el["track-view"].hidden = false;
      requestAnimationFrame(function () {
        app.el["track-view"].classList.add("visible");
        veilOut();
        if (app.focusTrackFromList === track.id) {
          app.focusTrackFromList = null;
          app.trackView.el.title.focus({ preventScroll: true });
        }
      });
      app.state = "track";
      app.currentTrack = track.id;
      app.transitioning = false;
      if (opts.autoplay && app.trackView.el.autoplay.checked) app.trackView.play(true);
      if (app.crowded) showHintOnce("DRAG TO EXPLORE · SCROLL TO ZOOM");
    };
    if (opts.autoplay) {
      var autoplayMode = (window.innerWidth <= 640 || window.innerWidth / window.innerHeight <= 0.9) ? "top" : "right";
      if (app.renderer) app.renderer.flyToPlanet(track.id, autoplayMode, true);
      doOpen();
      return;
    }
    veilIn(function () {
      Promise.resolve(app.universeReady).then(function () {
        delete document.body.dataset.spiralEntering;
        if(app.renderer) app.renderer.endSpiralEntry();
        var mode = (window.innerWidth <= 640 || window.innerWidth / window.innerHeight <= 0.9) ? "top" : "right";
        if (opts.cinematic && app.renderer) {
          app.renderer.resume();
          /* entering from the cover gate: unfold the worlds (the approached
           * one materializes in front of the camera) */
          app.renderer.revealAllPlanets(60);
          app.renderer.flyToPlanet(track.id, mode).then(doOpen);
        } else {
          doOpen();
        }
      });
    });
  }

  /* ---------------- veil (cinematic fade) ---------------- */
  function veilIn(after) {
    var v = app.el["veil"];
    v.classList.add("veil-in");
    var done = false;
    var go = function () {
      if (done) return;
      done = true;
      setTimeout(after || function () {}, 60);
    };
    v.addEventListener("transitionend", go, { once: true });
    setTimeout(go, 620); /* safety */
  }

  function veilOut() {
    var v = app.el["veil"];
    v.classList.remove("veil-in");
  }

  /* ---------------- settings UI ---------------- */
  function wireSettings() {
    var btn = app.el["settings-btn"];
    var panel = app.el["settings-panel"];
    btn.addEventListener("click", function () {
      var open = panel.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", function (e) {
      if (!panel.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
        panel.classList.remove("open");
      }
    });
    var qSel = panel.querySelector("[data-setting='quality']");
    var aSel = panel.querySelector("[data-setting='animations']");
    qSel.value = app.settings.quality;
    aSel.value = app.settings.animations;

    qSel.addEventListener("change", function () {
      app.settings.quality = qSel.value;
      saveSettings();
      rebuildUniverse();
    });
    aSel.addEventListener("change", function () {
      app.settings.animations = aSel.value;
      saveSettings();
      document.body.classList.toggle("anim-off", app.settings.animations !== "full");
      if (app.renderer) app.renderer.setAnimations(app.settings.animations);
      if (app.stellarTitle) app.stellarTitle.setAnimations(app.settings.animations);
    });
    document.body.classList.toggle("anim-off", app.settings.animations !== "full");
  }

  /** Quality change => fresh renderer + fresh planets. */
  function rebuildUniverse() {
    var q = app.settings.quality === "auto" ? autoQuality() : app.settings.quality;
    var wasRunning = app.state !== "cover";
    createRenderer(q);
    app.universeReady = buildUniverse({ reveal: wasRunning });
    if (!wasRunning) app.renderer.pause();
    toast("GRAPHICS REBUILT FOR YOUR DEVICE");
  }

  /* ---------------- keyboard ---------------- */
  function wireKeyboard() {
    document.addEventListener("keydown", function (e) {
      if (app.el["tracklist-dialog"].open || e.defaultPrevented) return;
      if (e.key === "Escape") {
        var panel = app.el["settings-panel"];
        if (panel.classList.contains("open")) { panel.classList.remove("open"); return; }
        if (app.state === "track") app.backToGalaxy();
        else if (app.state === "galaxy") location.hash = "#/";
        return;
      }
      if (app.state !== "galaxy" || (e.target.closest && e.target.closest("button, a, input, select, textarea"))) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!app.planetIds.length) return;
        var dir = (e.key === "ArrowRight" || e.key === "ArrowDown") ? 1 : -1;
        app.focusIdx = (app.focusIdx + dir + app.planetIds.length) % app.planetIds.length;
        var id = app.planetIds[app.focusIdx];
        if (app.renderer) app.renderer.highlightPlanet(id, true);
      } else if (e.key === "Enter" && app.focusIdx >= 0) {
        var t = app.planetIds[app.focusIdx];
        if (t && document.activeElement && document.activeElement.tagName !== "A") {
          selectPlanet(t);
        }
      }
    });
  }

  /* ---------------- visibility & adaptive quality ---------------- */
  function wireVisibility() {
    document.addEventListener("visibilitychange", function () {
      if (!app.renderer) return;
      if (document.hidden) app.renderer.pause();
      else if (app.state !== "cover") app.renderer.resume();
      /* on the cover the universe sleeps (no GPU work behind the gate) */
    });
  }

  function maybeProbeFps() {
    if (app.state !== "galaxy") return;
    if (app.probed || app.settings.quality !== "auto" || app.rendererType !== "3d") return;
    app.probed = true;
    setTimeout(function () {
      if (!app.renderer || app.state !== "galaxy" || app.transitioning) {
        app.probed = false;
        return;
      }
      var fps = app.renderer.getFps();
      if (fps > 0 && fps < 26) {
        app.settings.quality = "low";
        saveSettings();
        var qSel = app.el["settings-panel"].querySelector("[data-setting='quality']");
        if (qSel) qSel.value = "low";
        rebuildUniverse();
        toast("GRAPHICS SIMPLIFIED FOR SMOOTHER VIEWING");
      }
    }, 4200);
  }

  /* ---------------- small UI helpers ---------------- */
  function showLoading(on) {
    app.el["loading"].hidden = !on;
  }
  function setLoadingProgress(done, total) {
    app.el["loading-bar"].style.width = Math.round((done / Math.max(1, total)) * 100) + "%";
    app.el["loading"].querySelector("[data-loading-count]").textContent = done + " / " + total + " WORLDS";
  }
  function showLoadingError() {
    app.el["loading"].hidden = false;
    app.el["loading"].querySelector("[data-loading-count]").textContent = "UNIVERSE COULD NOT LOAD - CHECK data/tracks.json";
  }
  var hintTimer = 0;
  function showHintOnce(text) {
    var h = app.el["hint"];
    h.textContent = text;
    h.classList.add("visible");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { h.classList.remove("visible"); }, 3600);
  }
  var toastTimer = 0;
  function toast(text) {
    var t = app.el["toast"];
    t.textContent = text;
    t.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("visible"); }, 2600);
  }

  /* track view instance + parent button wiring happens last */
  document.addEventListener("DOMContentLoaded", function () {
    var tvRoot = app.el["track-view"];
    if (tvRoot && NOXIS.TrackView) {
      app.trackView = new NOXIS.TrackView(tvRoot, advancePlanet);
    }
  });

  /* documented internal hook (also used by automated tests):
   * NOXIS.app.rebuildUniverse() - rebuilds the universe with the
   * current settings; NOXIS_CONFIG.forceRenderer switches renderer. */
  app.rebuildUniverse = function () { rebuildUniverse(); };
})();

/* ============================================================
 * WILD WELS WEST - trackview.js
 * Individual song universe (opened after the cinematic approach).
 *
 * Contains: title, artist, cover, audio player (play/pause/stop,
 * volume, progress, duration), LYRICS section hidden by default
 * (elegant toggle, music keeps playing), description, Payhip buy
 * link and the two back buttons. One single <audio> element exists
 * in the whole portal -> simultaneous playback is impossible and
 * audio files load only when a track is actually opened.
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});
  var U = NOXIS.util;
  var CFG = window.NOXIS_CONFIG;

  function TrackView(root, onEnded) {
    this.onEnded = onEnded;
    this.root = root;
    this.track = null;
    this.seeking = false;
    this.sleepDeadline = 0;
    this.sleepInterval = null;
    this.sleepEndTrack = null;
    this.sleepExpired = false;
    this.globalSleepBlocked = false;
    this.volume = parseFloat(localStorage.getItem("noxis-www-volume") || "0.9");

    this.audio = new Audio();
    if (window.NoxisEQ) window.NoxisEQ.register(this.audio);
    this.audio.preload = "metadata";
    var el = this.el = {};
    root.querySelectorAll("[data-tv]").forEach(function (n) {
      el[n.getAttribute("data-tv")] = n;
    });

    try { el.autoplay.checked = localStorage.getItem("noxis-www-autoplay") === "on"; } catch (e) { /* default off */ }
    this._wire();
    this._setVolume(this.volume);
    this._setPlayState(false);
  }

  /* ---------------------------------------------------------- */
  TrackView.prototype._wire = function () {
    var self = this;
    var a = this.audio;
    var el = this.el;
    if (window.NoxisSleep) window.NoxisSleep.onExpire(function () {
      self.globalSleepBlocked = true;
      a.pause();
      self._setPlayState(false);
    });

    el.play.addEventListener("click", function () { self.togglePlay(); });
    el.stop.addEventListener("click", function () { self.stop(); });
    if (el.sleep) {
      el.sleep.addEventListener("change", function () { self.setSleepTimer(el.sleep.value); });
      document.addEventListener("visibilitychange", function () { self._checkSleepTimer(); });
      window.addEventListener("pageshow", function () { self._checkSleepTimer(); });
    }
    el.autoplay.addEventListener("change", function () {
      try { localStorage.setItem("noxis-www-autoplay", el.autoplay.checked ? "on" : "off"); } catch (e) { /* session only */ }
    });

    el.progress.addEventListener("input", function () {
      if (!self.track || !a.src) return;
      if (isFinite(a.duration) && a.duration > 0) {
        a.currentTime = (parseFloat(el.progress.value) / 1000) * a.duration;
      }
    });
    a.addEventListener("timeupdate", function () { if (window.NoxisSleep) window.NoxisSleep.check(); self._checkSleepTimer(); self._tick(); });
    a.addEventListener("loadedmetadata", function () {
      el.dur.textContent = U.formatTime(a.duration);
      self._tick();
    });
    a.addEventListener("play", function () { self._setPlayState(true); });
    a.addEventListener("pause", function () { self._setPlayState(false); });
    a.addEventListener("ended", function () {
      a.currentTime = 0;
      self._setPlayState(false);
      if (window.NoxisSleep) window.NoxisSleep.check();
      if (self.globalSleepBlocked || self._checkSleepTimer(true)) return;
      if (self.track && el.autoplay.checked && self.onEnded) self.onEnded(self.track);
    });
    a.addEventListener("error", function () {
      if (!self.track || !self.track.audio) return;
      el.status.textContent = "AUDIO FILE NOT ADDED YET - this world will sound soon.";
      el.status.hidden = false;
      el.play.disabled = true;
      el.stop.disabled = true;
    });

    el.volume.addEventListener("input", function () {
      self._setVolume(parseFloat(el.volume.value));
    });
    el.mute.addEventListener("click", function () {
      self._setVolume(a.volume > 0 ? 0 : self.volume || 0.9);
    });

    el.lyricsBtn.addEventListener("click", function () { self.toggleLyrics(); });

    /* back buttons -> app handles the cinematic return */
    el.backGalaxy.addEventListener("click", function (e) {
      e.preventDefault();
      NOXIS.app.backToGalaxy();
    });
    if (el.backGalaxyTop) {
      el.backGalaxyTop.addEventListener("click", function (e) {
        e.preventDefault();
        NOXIS.app.backToGalaxy();
      });
    }
    el.backParent.href = (CFG && CFG.parentUrl) || "../index.html";
  };

  /* ---------------------------------------------------------- */
  /** Populate the view for a track (called before it becomes visible). */
  TrackView.prototype.open = function (track, catalog) {
    var el = this.el;
    if (this.sleepEndTrack && this.sleepEndTrack !== track) this.setSleepTimer("0");
    this.track = track;
    this._checkSleepTimer();
    var ep = catalog.ep;

    el.title.textContent = track.title;
    el.artist.textContent = track.artist;
    document.title = track.title + " - " + ep.title + " | " + (CFG ? CFG.artist : "TARA NOXIS");

    /* individual cover only - the EP cover is NOT used as a substitute,
     * nothing is invented, no empty rectangle is shown */
    if (track.cover) {
      el.cover.src = track.cover;
      el.cover.alt = "Cover - " + track.title;
      el.coverWrap.hidden = false;
    } else {
      el.cover.removeAttribute("src");
      el.coverWrap.hidden = true;
    }
    el.epLine.textContent = "A world of the EP " + ep.title + " - " + ep.location;

    /* description (hidden when none - nothing is invented) */
    if (track.description) {
      el.descText.textContent = track.description;
      el.descBlock.hidden = false;
    } else {
      el.descBlock.hidden = true;
    }

    /* lyrics: hidden by default; button only when lyrics exist */
    el.lyricsBlock.classList.remove("open");
    el.lyricsText.textContent = "";
    var hasLyrics = !track.instrumental && (track.lyrics || track.lyricsFile);
    el.lyricsBtn.hidden = !hasLyrics;
    el.lyricsBtn.setAttribute("aria-expanded", "false");
    if (hasLyrics && track.lyrics) {
      el.lyricsText.textContent = track.lyrics;
    } else if (hasLyrics && track.lyricsFile) {
      el.lyricsText.textContent = "Loading lyrics...";
      this._loadLyricsFile(track.lyricsFile);
    }

    /* Payhip */
    if (track.payhip) {
      el.buy.href = track.payhip;
      el.buy.target = "_blank";
      el.buy.rel = "noopener noreferrer";
      el.buy.hidden = false;
    } else {
      el.buy.hidden = true;
    }

    /* audio: loaded only now (lazy) */
    el.status.hidden = true;
    el.play.disabled = false;
    el.stop.disabled = false;
    this.stop(); /* clears any previous src & state */
    el.progress.value = 0;
    el.cur.textContent = "0:00";
    el.dur.textContent = "--:--";
    if (track.audio) {
      this.audio.src = track.audio;
      el.status.hidden = true;
    } else {
      el.status.textContent = "AUDIO FILE NOT ADDED YET - this world will sound soon.";
      el.status.hidden = false;
      el.play.disabled = true;
      el.stop.disabled = true;
    }

    this.root.scrollTop = 0;
  };

  TrackView.prototype._loadLyricsFile = function (url) {
    var el = this.el;
    fetch(url).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    }).then(function (txt) {
      if (el.lyricsText.textContent.indexOf("Loading") === 0) {
        el.lyricsText.textContent = txt;
      }
    }).catch(function () {
      el.lyricsText.textContent = "(Lyrics file could not be loaded.)";
    });
  };

  /* ---------------------------------------------------------- */
  TrackView.prototype.play = function (automatic) {
    var self = this;
    if (!this.audio.src) return;
    if (window.NoxisSleep) window.NoxisSleep.check();
    if (automatic && this.globalSleepBlocked) return;
    if (!automatic) this.globalSleepBlocked = false;
    if (this._checkSleepTimer()) {
      if (automatic) return;
      this.sleepExpired = false;
      this._showSleep("");
    }
    if (!this.audio.error) this.el.status.hidden = true;
    var activeTrack = this.track;
    if (window.NoxisEQ) window.NoxisEQ.prepare(this.audio, true);
    var playback = this.audio.play();
    if (playback && playback.catch) playback.catch(function (error) {
      if (!automatic || self.track !== activeTrack || !self.audio.src || error.name !== "NotAllowedError") return;
      self.el.status.textContent = "Press Play to continue on this planet.";
      self.el.status.hidden = false;
    });
  };

  TrackView.prototype.togglePlay = function () {
    if (!this.audio.src) return;
    if (this.audio.paused) this.play(false);
    else this.audio.pause();
  };

  TrackView.prototype.stop = function () {
    if (this.audio.src) {
      this.audio.pause();
      try { this.audio.currentTime = 0; } catch (e) { /* not seekable yet */ }
    }
    this._setPlayState(false);
  };

  /** Full teardown - used when LEAVING the track (releases memory). */
  TrackView.prototype.releaseAudio = function () {
    this.audio.pause();
    this.audio.removeAttribute("src");
    try { this.audio.load(); } catch (e) { /* ignore */ }
    this._setPlayState(false);
  };

  TrackView.prototype._showSleep = function (text, announcement) {
    if (!this.el.sleep) return;
    if (this.el.sleepClock.textContent !== text) this.el.sleepClock.textContent = text;
    if (announcement !== undefined) this.el.sleepStatus.textContent = announcement;
  };

  TrackView.prototype.setSleepTimer = function (value) {
    var self = this;
    if (!this.el.sleep) return;
    if (this.sleepInterval !== null) clearInterval(this.sleepInterval);
    this.sleepInterval = null;
    this.sleepDeadline = 0;
    this.sleepEndTrack = null;
    this.sleepExpired = false;
    if (value === "end" && this.track && this.audio.src) {
      this.sleepEndTrack = this.track;
      this._showSleep("At song end", "Playback will stop after this song.");
    } else if (["15", "30", "45", "60"].indexOf(value) !== -1) {
      this.sleepDeadline = Date.now() + Number(value) * 60000;
      this._showSleep("", "Sleep timer set for " + value + " minutes.");
      this._checkSleepTimer();
      this.sleepInterval = setInterval(function () { self._checkSleepTimer(); }, 500);
    } else {
      this.el.sleep.value = "0";
      this._showSleep("", "Sleep timer off.");
    }
  };

  TrackView.prototype._checkSleepTimer = function (songEnded) {
    if (this.sleepExpired) return true;
    if ((this.sleepDeadline && Date.now() >= this.sleepDeadline) ||
        (songEnded && this.sleepEndTrack && this.sleepEndTrack === this.track)) {
      this.setSleepTimer("0");
      this.sleepExpired = true;
      this.audio.pause();
      this._setPlayState(false);
      this._showSleep("Timer ended", "Sleep timer ended. Playback paused.");
      return true;
    }
    if (this.sleepDeadline) {
      var seconds = Math.ceil((this.sleepDeadline - Date.now()) / 1000);
      var minutes = Math.floor(seconds / 60);
      this._showSleep(minutes + ":" + String(seconds % 60).padStart(2, "0"));
    }
    return false;
  };

  TrackView.prototype._setVolume = function (v) {
    v = U.clamp(isFinite(v) ? v : 0.9, 0, 1);
    this.volume = v;
    this.audio.volume = v;
    this.audio.muted = v === 0;
    this.el.volume.value = String(v);
    /* icon-based mute state (CSS swaps the SVGs) */
    this.el.mute.classList.toggle("is-muted", v === 0);
    this.el.mute.setAttribute("aria-pressed", v === 0 ? "true" : "false");
    localStorage.setItem("noxis-www-volume", String(v));
  };

  TrackView.prototype._setPlayState = function (playing) {
    /* icon-based play/pause (CSS swaps the SVGs) */
    this.el.play.classList.toggle("is-paused", !playing);
    this.el.play.setAttribute("aria-pressed", playing ? "true" : "false");
    this.root.classList.toggle("is-playing", !!playing);
  };

  TrackView.prototype._tick = function () {
    if (this.seeking) return;
    var a = this.audio;
    if (isFinite(a.duration) && a.duration > 0) {
      this.el.progress.value = String((a.currentTime / a.duration) * 1000);
    }
    this.el.cur.textContent = U.formatTime(a.currentTime);
    this.el.dur.textContent = U.formatTime(a.duration);
  };

  /* ---------------------------------------------------------- */
  /** LYRICS toggle - elegant expand/collapse, audio is NOT touched. */
  TrackView.prototype.toggleLyrics = function () {
    var block = this.el.lyricsBlock;
    var open = block.classList.toggle("open");
    this.el.lyricsBtn.setAttribute("aria-expanded", open ? "true" : "false");
    this.el.lyricsBtn.setAttribute("aria-pressed", open ? "true" : "false");
    if (open) {
      /* let CSS animate max-height from 0 to a measured value */
      var inner = this.el.lyricsInner;
      block.style.maxHeight = Math.min(inner.scrollHeight + 40, window.innerHeight * 0.6) + "px";
    } else {
      block.style.maxHeight = "0px";
    }
  };

  NOXIS.TrackView = TrackView;
})();

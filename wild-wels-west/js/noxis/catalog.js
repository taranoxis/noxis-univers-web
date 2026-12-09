/* ============================================================
 * WILD WELS WEST - catalog.js
 * Loads data/tracks.json (relative path - works on GitHub Pages),
 * validates/normalizes it and exposes query helpers.
 * The catalog is fully separated from the design: adding a track
 * to the JSON automatically creates a new planet + track page.
 * ============================================================ */
(function () {
  "use strict";
  var NOXIS = (window.NOXIS = window.NOXIS || {});

  var STATUS = { PUBLISHED: "published", DRAFT: "draft", HIDDEN: "hidden" };

  /**
   * Load the catalog. Returns a Promise<Catalog>.
   * Tries data/tracks.json first; when the page runs from file://
   * (fetch blocked) it falls back to the embedded default copy, so
   * local previews always work.
   */
  function loadCatalog() {
    return fetch("data/tracks.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .catch(function (err) {
        if (window.NOXIS_DEFAULT_CATALOG) {
          console.info("[NOXIS] data/tracks.json unavailable (" + (err && err.message) + ") - using embedded fallback catalog.");
          return window.NOXIS_DEFAULT_CATALOG;
        }
        throw err;
      })
      .then(normalize);
  }

  /** Validate + fill defaults; never throws on a single bad track. */
  function normalize(data) {
    var cat = {
      version: data && data.version ? data.version : 1,
      ep: Object.assign({
        title: (window.NOXIS_CONFIG && window.NOXIS_CONFIG.title) || "WILD WELS WEST",
        artist: (window.NOXIS_CONFIG && window.NOXIS_CONFIG.artist) || "TARA NOXIS",
        location: (window.NOXIS_CONFIG && window.NOXIS_CONFIG.location) || "Wels, Oberösterreich, Austria",
        motto: (window.NOXIS_CONFIG && window.NOXIS_CONFIG.motto) || "Every song is a world of its own.",
        cover: "assets/backgrounds/cover-official.jpg",
        coverCard: "assets/backgrounds/cover-official-card.jpg",
        coverOriginal: "assets/backgrounds/cover-official.png"
      }, (data && data.ep) || {}),
      tracks: []
    };
    var seen = {};
    var order = 0;
    var list = (data && Array.isArray(data.tracks)) ? data.tracks : [];
    list.forEach(function (raw, idx) {
      var t = normalizeTrack(raw, idx);
      if (!t) return;
      if (seen[t.id]) {
        console.warn("[NOXIS] duplicate track id ignored:", t.id);
        return;
      }
      seen[t.id] = true;
      if (!raw.order) t.order = ++order;
      cat.tracks.push(t);
    });
    cat.tracks.sort(function (a, b) { return (a.order || 999) - (b.order || 999); });
    return cat;
  }

  function normalizeTrack(raw, idx) {
    if (!raw || typeof raw !== "object") return null;
    var id = (raw.id && String(raw.id).trim()) || "track-" + pad2(idx + 1);
    var planet = raw.planet || {};
    return {
      id: id,
      title: (raw.title && String(raw.title)) || "Track " + pad2(idx + 1),
      artist: (raw.artist && String(raw.artist)) || "TARA NOXIS",
      order: Number(raw.order) || (idx + 1),
      status: raw.status === STATUS.PUBLISHED || raw.status === STATUS.DRAFT || raw.status === STATUS.HIDDEN
        ? raw.status : STATUS.PUBLISHED,
      instrumental: !!raw.instrumental,
      audio: raw.audio || null,
      cover: raw.cover || null,
      lyrics: raw.lyrics || null,
      lyricsFile: raw.lyricsFile || null,
      description: raw.description || null,
      payhip: raw.payhip || null,
      planet: {
        seed: Number(planet.seed) || (NOXIS.hashString ? NOXIS.hashString(id) % 100000 : idx * 137 + 11),
        color: planet.color || "#8d8fa3",
        texture: planet.texture || "rocky",
        size: Number(planet.size) || 1,
        ring: !!planet.ring,
        textureImage: planet.textureImage || null
      }
    };
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  /* ---------- queries ---------- */

  /** Tracks visible in the public galaxy (drafts & hidden are excluded). */
  function publishedTracks(cat) {
    return cat.tracks.filter(function (t) { return t.status === STATUS.PUBLISHED; });
  }

  /** Any track by id (public deep links resolve drafts for preview). */
  function byId(cat, id) {
    for (var i = 0; i < cat.tracks.length; i++) {
      if (cat.tracks[i].id === id) return cat.tracks[i];
    }
    return null;
  }

  /** Next published track after `id` (wraps around). */
  function neighbors(cat, id) {
    var pub = publishedTracks(cat);
    var idx = pub.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return { prev: null, next: null };
    return {
      prev: pub[(idx - 1 + pub.length) % pub.length] || null,
      next: pub[(idx + 1) % pub.length] || null
    };
  }

  NOXIS.catalog = {
    loadCatalog: loadCatalog,
    normalize: normalize,
    publishedTracks: publishedTracks,
    byId: byId,
    neighbors: neighbors,
    STATUS: STATUS
  };
})();

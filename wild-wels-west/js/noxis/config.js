/* ============================================================
 * NOXIS UNIVERS - WILD WELS WEST
 * config.js - central portal configuration (design concerns).
 * The music catalog itself lives in data/tracks.json.
 * ============================================================ */
window.NOXIS_CONFIG = {
  /* Where "BACK TO NOXIS UNIVERS" points to. The portal lives in a
   * subfolder of the main NOXIS UNIVERS site, hence "../index.html".
   * Adjust if the folder is deployed elsewhere (AREN integration). */
  parentUrl: "../index.html",

  /* Visual identity (kept in one place; catalog stores the music). */
  title: "WILD WELS WEST",
  artist: "TARA NOXIS",
  location: "Wels, Oberösterreich, Austria",
  motto: "Every song is a world of its own.",

  /* Camera / scene tuning */
  camera: { fov: 55, introZ: 34, homeZ: 12.5, minZ: 7.5, maxZ: 30 },

  /* Quality presets. "auto" measures the device once at boot and on the
   * first seconds of runtime, and can be overridden in the settings panel. */
  quality: "auto", /* auto | high | low */

  /* Renderer: "auto" uses WebGL (three.js) and falls back to the
   * simplified 2D universe when unavailable; "2d" always uses the
   * light renderer (same free asymmetric layout, fewer effects). */
  forceRenderer: "auto", /* auto | 2d */

  /* Animations: full | reduced (no rotation/parallax, render on demand) | off */
  animations: "full",

  /* If the universe grows crowded (planets count above this), free camera
   * navigation (drag + zoom) is enabled automatically. */
  navigationThreshold: 20,

  /* Storage key for the visitor's settings (quality / animations). */
  settingsKey: "noxis-www-settings-v1"
};

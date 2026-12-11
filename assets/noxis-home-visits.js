/* NOXIS optional homepage visit counter. No network or storage before consent. */
(() => {
  const panel = document.getElementById("noxisHomeVisits");
  if (!panel?.dataset.endpoint) return;
  const path = location.pathname.replace(/index\.html$/, "");
  if (!["/noxis-univers-web/", "/"].includes(path)) return;
  const key = "noxis-home-visit-v1";
  let enabled = false, controller;
  window.NoxisVisits = {
    async setConsent(allowed) {
      if (!allowed) {
        enabled = false;
        controller?.abort();
        controller = undefined;
        panel.hidden = true;
        panel.querySelector("span").textContent = "";
        try { sessionStorage.removeItem(key); } catch {}
        return;
      }
      if (enabled) return;
      enabled = true;
      const request = new AbortController();
      controller = request;
      const timeout = setTimeout(() => request.abort(), 5000);
      let method = "POST";
      try { if (sessionStorage.getItem(key)) method = "GET"; }
      catch { method = "GET"; }
      try {
        const response = await fetch(panel.dataset.endpoint, {method, cache:"no-store", credentials:"omit", signal:request.signal});
        if (!response.ok || !enabled || controller !== request) return;
        const {total} = await response.json();
        if (!enabled || controller !== request || !Number.isSafeInteger(total) || total < 0) return;
        if (method === "POST") {
          try { sessionStorage.setItem(key, "1"); } catch {}
        }
        panel.querySelector("span").textContent = new Intl.NumberFormat("en").format(total);
        panel.hidden = false;
      } catch {} finally { clearTimeout(timeout); }
    }
  };
})();
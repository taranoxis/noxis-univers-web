(async () => {
  const panel = document.getElementById("noxisHomeVisits");
  if (!panel?.dataset.endpoint) return;
  const path = location.pathname.replace(/index\.html$/, "");
  if (!["/noxis-univers-web/","/"].includes(path)) return;
  const key = "noxis-home-visit-v1";
  let method = "POST";
  try {
    if (sessionStorage.getItem(key)) method = "GET";
  } catch {
    // When storage is unavailable, display the total without incrementing it.
    method = "GET";
  }
  try {
    const response = await fetch(panel.dataset.endpoint, {method,cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(5000)});
    if (!response.ok) return;
    const {total} = await response.json();
    if (!Number.isSafeInteger(total) || total < 0) return;
    if (method === "POST") {
      try { sessionStorage.setItem(key,"1"); } catch {}
    }
    panel.querySelector("span").textContent = new Intl.NumberFormat("en").format(total);
    panel.hidden = false;
  } catch {}
})();

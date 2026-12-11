/* NOXIS CookieConsent v3.3.0 configuration, locally hosted. */
(() => {
  const cc = window.CookieConsent;
  if (!cc) return; // Optional statistics fail closed.
  const sync = () => window.NoxisVisits?.setConsent(cc.acceptedCategory("analytics"));
  const translations = {
    en: {
      consentModal: {title:"Your privacy matters", description:"NOXIS uses essential browser storage for requested features. Homepage visit statistics are optional. Choose what you allow.", acceptAllBtn:"Accept all", acceptNecessaryBtn:"Necessary only", showPreferencesBtn:"Settings"},
      preferencesModal: {title:"Privacy preferences", acceptAllBtn:"Accept all", acceptNecessaryBtn:"Necessary only", savePreferencesBtn:"Save preferences", closeIconLabel:"Close", sections:[
        {title:"Your choice", description:"You can change your preferences at any time using Privacy settings."},
        {title:"Essential features", description:"Stores your consent choice, user-requested sleep timer settings, and supports the Guestbook sign-in and anti-spam protection when you open it.", linkedCategory:"necessary"},
        {title:"Optional visit statistics", description:"Allows the homepage counter to send a request to our Cloudflare worker and use session storage to avoid counting a visit twice. No advertising cookies are configured by this consent manager.", linkedCategory:"analytics"}
      ]}
    },
    de: {
      consentModal: {title:"Deine Privatsphäre zählt", description:"NOXIS nutzt notwendigen Browserspeicher für angeforderte Funktionen. Die Statistik der Startseitenbesuche ist optional. Du entscheidest.", acceptAllBtn:"Alle akzeptieren", acceptNecessaryBtn:"Nur notwendige", showPreferencesBtn:"Einstellungen"},
      preferencesModal: {title:"Datenschutzeinstellungen", acceptAllBtn:"Alle akzeptieren", acceptNecessaryBtn:"Nur notwendige", savePreferencesBtn:"Auswahl speichern", closeIconLabel:"Schließen", sections:[
        {title:"Deine Entscheidung", description:"Du kannst deine Auswahl jederzeit über Datenschutzeinstellungen ändern."},
        {title:"Notwendige Funktionen", description:"Speichert deine Einwilligung und den von dir gewünschten Sleep-Timer; unterstützt Anmeldung und Spamschutz beim Öffnen des Gästebuchs.",linkedCategory:"necessary"},
        {title:"Optionale Besucherstatistik", description:"Erlaubt dem Startseitenzähler eine Anfrage an unseren Cloudflare Worker und Session-Speicher, um Doppelzählungen zu vermeiden. Dieser Einwilligungsmanager konfiguriert keine Werbe-Cookies.",linkedCategory:"analytics"}
      ]}
    },
    ro: {
      consentModal: {title:"Confidențialitatea ta contează", description:"NOXIS utilizează stocarea esențială din browser pentru funcțiile solicitate. Statistica vizitelor pe homepage este opțională. Tu alegi.",acceptAllBtn:"Acceptă toate",acceptNecessaryBtn:"Doar necesare",showPreferencesBtn:"Setări"},
      preferencesModal: {title:"Preferințe de confidențialitate",acceptAllBtn:"Acceptă toate",acceptNecessaryBtn:"Doar necesare",savePreferencesBtn:"Salvează preferințele",closeIconLabel:"Închide",sections:[
        {title:"Alegerea ta",description:"Îți poți modifica oricând alegerea din setările de confidențialitate."},
        {title:"Funcții necesare",description:"Salvează alegerea de consimțământ și temporizatorul solicitat și permite autentificarea și protecția anti-spam când deschizi Guestbook.",linkedCategory:"necessary"},
        {title:"Statistica opțională a vizitelor",description:"Permite contorului să trimită o cerere către Cloudflare Worker și să utilizeze stocarea sesiunii pentru a evita numărarea dublă. Acest manager nu configurează cookies publicitare.",linkedCategory:"analytics"}
      ]}
    }
  };
  const lang = (navigator.language || "en").toLowerCase().split("-")[0];
  const settingsButton = document.getElementById("noxisPrivacySettings");
  if (settingsButton) {
    settingsButton.textContent = {de:"Datenschutz",ro:"Confidențialitate",en:"Privacy settings"}[lang] || "Privacy settings";
    settingsButton.addEventListener("click", () => cc.showPreferences());
    settingsButton.hidden = false;
  }
  document.documentElement.classList.add("cc--darkmode");
  cc.run({
    mode:"opt-in", revision:1,
    cookie:{name:"noxis_consent", path:location.pathname.startsWith("/noxis-univers-web") ? "/noxis-univers-web/" : "/", expiresAfterDays:182, sameSite:"Lax"},
    guiOptions:{consentModal:{layout:"box", position:"bottom right", equalWeightButtons:true},preferencesModal:{layout:"box",equalWeightButtons:true}},
    categories:{necessary:{enabled:true,readOnly:true},analytics:{enabled:false}},
    language:{default:"en",autoDetect:"browser",translations},
    onConsent:sync,onChange:sync
  });
})();
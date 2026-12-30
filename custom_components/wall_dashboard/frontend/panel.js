/* Nucleum Hub: the panel loader (D-051). The integration registers it as the custom panel "Nucleum Hub" in Home
   Assistant's sidebar (frontend_url_path "nucleum-hub", module_url "/nucleum_hub/panel.js?v=<integration version>",
   embed_iframe False), so it is on every screen, for every user, with no file to copy. The same module defines the card
   of the Lovelace dashboard /nucleum-hub-dashboard, which the kiosk apps list (D-087, "the card" below).
   Plain ES module, no build step, no framework, no request outside Home Assistant.

   What it does, once per page of Home Assistant's frontend:
   - When Home Assistant first sets .hass, it asks the integration for the dashboard: GET /api/wall_dashboard/app with
     "Authorization: Bearer <hass.auth's access token>" (a token that has expired is refreshed first; a 401 refreshes
     it once and asks once more). The view answers only an authenticated user; the integration adds nothing to the file.
   - It puts <base href="<Home Assistant's origin>/nucleum_hub/"> first in the file's <head>, so what the dashboard
     ships next to itself (wall-dashboard-weather/) comes from the integration's public folder, and shows the file in a
     borderless iframe that fills the panel. The base is written whole, origin and path: Chrome's preload scanner
     resolves a bare "/nucleum_hub/" in a srcdoc document against the page around it, not against the base (seen in
     the harness: the source file's modules asked for twice, once at the wrong place). The dashboard finds Home Assistant around it as it always has
     (window.parent.document.querySelector('home-assistant').hass): the frontend's own connection, never a socket of
     its own; the same origin, so the same storage and the same synced dashboards as a copy in /config/www.
   - Later .hass updates ask nothing again: the dashboard has its own live layer. The panel is the whole screen (D-088,
     "the whole screen" below): Home Assistant's sidebar a drawer, opened from the dashboard's menu (D-054); narrow and
     route are not used.
   - A failure is a short message in the panel, never a blank page: "Nucleum Hub could not load: <reason>", in
     English and in the Home Assistant user's language when it is one of the dashboard's 12, with a Retry button.

   srcdoc, not a Blob URL (measured in Chrome, 10.10.2026): a document from a revoked Blob URL comes back as an error
   page when it loads again, and it loads again whenever the panel is re-attached (Home Assistant removes and adds
   panels as you navigate) or anything reloads the frame; a <base> with a path does not resolve inside a blob:
   document either. A srcdoc document is drawn again from its attribute, has the parent's origin, its storage and
   its base URL, and leaves nothing to revoke. Its own location is about:srcdoc (location.origin "null"): the
   dashboard takes Home Assistant's origin from its parent (WD_ORIGIN), which is the same in both.

   The file is asked for once per page load (CACHE): a panel shown again, re-attached or reloaded by the dashboard
   (WD_HOST.reload(): the demo, a restore) uses it without asking again. The iframe element carries
   wdHost, which the dashboard reads as WD_HOST (src/modules/boot.js; its side of D-054: src/modules/hostui.js):
     {kind: 'panel', version, files: '/nucleum_hub/', hass() (Home Assistant's hass, as given to the panel), reload(),
      menu(), toggleMenu(),              Home Assistant's menu, on every screen (D-054, D-088: the whole screen)
      update(), applyUpdate(),           a new version installed, and the reload it needs (D-054, "a new version" below)
      check(), renew(cover, ms), drawn(),  the same reload under a cover, on a screen nobody touches (D-203, renew() below)
      on('menu' | 'update', fn) -> off}  told when either changes, until the frame is replaced

   On every page of Home Assistant's frontend, for an administrator only, about once a day per run of Home Assistant
   (the integration gives each refresh to one browser; a restart makes it due again): Home Assistant's update provider
   (the Marketplace, or HACS before 2026.11) is asked to look at our repository now, so a new version shows in
   Settings › Updates and in the dashboard's notice without waiting for its own 48 hours (D-103, "the new version's
   daily check" below; docs/ACTUALIZARE-INTEGRARE.md, contract v2).

   Tested: tests/panel.test.mjs (the pure parts: the language, the reason, the <base>, the build and what changed,
   the menu's rule), tests/panel-update.test.mjs (the daily check, with a stand-in for Home Assistant's frontend),
   WDProbe.scenarioPanel (dev/probe-panel.js, the harness in Home Assistant's place: ?panel=1). */

export const TAG = 'nucleum-hub-panel';
export const APP = '/api/wall_dashboard/app';
export const FILES = '/nucleum_hub/';
export const INFO = '/api/wall_dashboard/info';
/* the header of /api/wall_dashboard/app that carries the served file's sha256 (computed by the integration) */
export const SHA_HEADER = 'X-Nucleum-Hub-Sha256';
/* the integration's version and this file's fingerprint, from this module's own address (?v=, &h=) */
export const VERSION = (() => { try { return new URL(import.meta.url).searchParams.get('v') || ''; } catch (e) { return ''; } })();
export const LOADER = (() => { try { return loaderOf(new URL(import.meta.url).searchParams.get('h')); } catch (e) { return ''; } })();
const WAIT_MS = 30000;   /* no answer from Home Assistant within 30 s: it could not be reached */

/* the dashboard's 12 languages (the order of its catalogue) */
export const LANGS = ['en', 'ro', 'de', 'fr', 'nl', 'es', 'it', 'pl', 'sv', 'cs', 'da', 'pt-BR'];
export const TEXT = {
  en: { title: 'Nucleum Hub could not load', retry: 'Retry',
    update: 'New version', reload: 'Reload',
    auth: 'Home Assistant did not accept your sign-in (sign in again)', missing: 'the dashboard file is missing from the integration (reinstall Nucleum Hub)',
    broken: 'the dashboard file is damaged (reinstall Nucleum Hub)', server: 'Home Assistant answered with an error ({code})', network: 'Home Assistant could not be reached' },
  ro: { title: 'Nucleum Hub nu s-a putut încărca', retry: 'Reîncearcă',
    update: 'Versiune nouă', reload: 'Reîncarcă',
    auth: 'Home Assistant nu a acceptat autentificarea (autentifică-te din nou)', missing: 'fișierul dashboard-ului lipsește din integrare (reinstalează Nucleum Hub)',
    broken: 'fișierul dashboard-ului este deteriorat (reinstalează Nucleum Hub)', server: 'Home Assistant a răspuns cu o eroare ({code})', network: 'Home Assistant nu răspunde' },
  de: { title: 'Nucleum Hub konnte nicht geladen werden', retry: 'Erneut versuchen',
    update: 'Neue Version', reload: 'Neu laden',
    auth: 'Home Assistant hat die Anmeldung nicht angenommen (bitte erneut anmelden)', missing: 'die Dashboard-Datei fehlt in der Integration (Nucleum Hub neu installieren)',
    broken: 'die Dashboard-Datei ist beschädigt (Nucleum Hub neu installieren)', server: 'Home Assistant hat mit einem Fehler geantwortet ({code})', network: 'Home Assistant ist nicht erreichbar' },
  fr: { title: 'Nucleum Hub n’a pas pu se charger', retry: 'Réessayer',
    update: 'Nouvelle version', reload: 'Recharger',
    auth: 'Home Assistant n’a pas accepté votre connexion (reconnectez-vous)', missing: 'le fichier du tableau de bord manque dans l’intégration (réinstallez Nucleum Hub)',
    broken: 'le fichier du tableau de bord est endommagé (réinstallez Nucleum Hub)', server: 'Home Assistant a répondu par une erreur ({code})', network: 'Home Assistant est injoignable' },
  nl: { title: 'Nucleum Hub kon niet worden geladen', retry: 'Opnieuw proberen',
    update: 'Nieuwe versie', reload: 'Herladen',
    auth: 'Home Assistant heeft je aanmelding niet geaccepteerd (meld je opnieuw aan)', missing: 'het dashboardbestand ontbreekt in de integratie (installeer Nucleum Hub opnieuw)',
    broken: 'het dashboardbestand is beschadigd (installeer Nucleum Hub opnieuw)', server: 'Home Assistant antwoordde met een fout ({code})', network: 'Home Assistant is niet bereikbaar' },
  es: { title: 'No se pudo cargar Nucleum Hub', retry: 'Reintentar',
    update: 'Nueva versión', reload: 'Recargar',
    auth: 'Home Assistant no aceptó tu inicio de sesión (vuelve a iniciar sesión)', missing: 'falta el archivo del panel en la integración (reinstala Nucleum Hub)',
    broken: 'el archivo del panel está dañado (reinstala Nucleum Hub)', server: 'Home Assistant respondió con un error ({code})', network: 'no se puede conectar con Home Assistant' },
  it: { title: 'Impossibile caricare Nucleum Hub', retry: 'Riprova',
    update: 'Nuova versione', reload: 'Ricarica',
    auth: 'Home Assistant non ha accettato l’accesso (accedi di nuovo)', missing: 'nell’integrazione manca il file della dashboard (reinstalla Nucleum Hub)',
    broken: 'il file della dashboard è danneggiato (reinstalla Nucleum Hub)', server: 'Home Assistant ha risposto con un errore ({code})', network: 'Home Assistant non è raggiungibile' },
  pl: { title: 'Nie udało się wczytać Nucleum Hub', retry: 'Spróbuj ponownie',
    update: 'Nowa wersja', reload: 'Odśwież',
    auth: 'Home Assistant nie przyjął logowania (zaloguj się ponownie)', missing: 'w integracji brakuje pliku pulpitu (zainstaluj ponownie Nucleum Hub)',
    broken: 'plik pulpitu jest uszkodzony (zainstaluj ponownie Nucleum Hub)', server: 'Home Assistant odpowiedział błędem ({code})', network: 'brak połączenia z Home Assistant' },
  sv: { title: 'Nucleum Hub kunde inte läsas in', retry: 'Försök igen',
    update: 'Ny version', reload: 'Ladda om',
    auth: 'Home Assistant godkände inte din inloggning (logga in igen)', missing: 'instrumentpanelens fil saknas i integrationen (installera om Nucleum Hub)',
    broken: 'instrumentpanelens fil är skadad (installera om Nucleum Hub)', server: 'Home Assistant svarade med ett fel ({code})', network: 'Home Assistant går inte att nå' },
  cs: { title: 'Nucleum Hub se nepodařilo načíst', retry: 'Zkusit znovu',
    update: 'Nová verze', reload: 'Načíst znovu',
    auth: 'Home Assistant nepřijal přihlášení (přihlaste se znovu)', missing: 'v integraci chybí soubor panelu (přeinstalujte Nucleum Hub)',
    broken: 'soubor panelu je poškozený (přeinstalujte Nucleum Hub)', server: 'Home Assistant odpověděl chybou ({code})', network: 'Home Assistant není dostupný' },
  da: { title: 'Nucleum Hub kunne ikke indlæses', retry: 'Prøv igen',
    update: 'Ny version', reload: 'Genindlæs',
    auth: 'Home Assistant godkendte ikke dit login (log ind igen)', missing: 'dashboardets fil mangler i integrationen (geninstallér Nucleum Hub)',
    broken: 'dashboardets fil er beskadiget (geninstallér Nucleum Hub)', server: 'Home Assistant svarede med en fejl ({code})', network: 'Home Assistant kan ikke nås' },
  'pt-BR': { title: 'Não foi possível carregar o Nucleum Hub', retry: 'Tentar novamente',
    update: 'Nova versão', reload: 'Recarregar',
    auth: 'o Home Assistant não aceitou seu login (entre novamente)', missing: 'o arquivo do painel está faltando na integração (reinstale o Nucleum Hub)',
    broken: 'o arquivo do painel está danificado (reinstale o Nucleum Hub)', server: 'o Home Assistant respondeu com um erro ({code})', network: 'não foi possível conectar ao Home Assistant' },
};

/* why a load failed: the texts that are reasons (the others are labels) */
export const REASONS = ['auth', 'missing', 'broken', 'server', 'network'];

/* ------------------------------------------------------------------ pure */
/* the Home Assistant user's language among the 12: exactly (pt-BR), then by its language (de-AT -> de, pt -> pt-BR) */
export function langOf(hass) {
  const raw = String((hass && (hass.language || (hass.locale && hass.locale.language))) || '').trim().replace('_', '-');
  if (!raw) return 'en';
  const exact = LANGS.find(l => l.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  const base = raw.split('-')[0].toLowerCase();
  return LANGS.find(l => l.split('-')[0].toLowerCase() === base) || 'en';
}
/* why it failed, from an HTTP status or a thrown error: {key: auth | missing | broken | server | network, code} */
export function reasonOf(e) {
  const code = e && typeof e === 'object' && +e.status > 0 ? +e.status : 0;
  if (e && typeof e === 'object' && REASONS.includes(e.key)) return { key: e.key, code: code || e.code || 0 };
  if (code === 401 || code === 403) return { key: 'auth', code };
  if (code === 404) return { key: 'missing', code };
  if (code) return { key: 'server', code };
  return { key: 'network', code: 0 };
}
/* the message's lines: English, then the user's language when it is another one of the 12 */
export function lines(reason, lang) {
  const r = reason && REASONS.includes(reason.key) ? reason : { key: 'network', code: 0 };
  const one = l => TEXT[l].title + ': ' + TEXT[l][r.key].replace('{code}', String(r.code || ''));
  const out = [{ lang: 'en', text: one('en') }];
  if (lang && lang !== 'en' && TEXT[lang]) out.push({ lang, text: one(lang) });
  return out;
}
export function retryLabel(lang) { return lang && lang !== 'en' && TEXT[lang] ? TEXT[lang].retry + ' · ' + TEXT.en.retry : TEXT.en.retry; }
/* the file with <base href="..."> as the first element of its <head> (a <head> is made when it has none) */
export function withBase(html, href) {
  const s = String(html == null ? '' : html), tag = '<base href="' + String(href).replace(/"/g, '&quot;') + '">';
  const head = /<head(?=[\s>])[^>]*>/i.exec(s);
  if (head) return s.slice(0, head.index + head[0].length) + tag + s.slice(head.index + head[0].length);
  const root = /<html(?=[\s>])[^>]*>/i.exec(s);
  if (root) return s.slice(0, root.index + root[0].length) + '<head>' + tag + '</head>' + s.slice(root.index + root[0].length);
  const dt = /^﻿?\s*<!doctype[^>]*>/i.exec(s);
  if (dt) return s.slice(0, dt[0].length) + '<head>' + tag + '</head>' + s.slice(dt[0].length);
  return '<head>' + tag + '</head>' + s;
}
/* a page of HTML, not an error page or an empty answer */
export function looksLikePage(html) { return /<html[\s>]|<!doctype html/i.test(String(html || '').slice(0, 4096)); }
/* a sha256 as the integration writes it (64 lowercase hex digits), or '' */
export function shaOf(v) { const s = String(v == null ? '' : v).trim().toLowerCase(); return /^[0-9a-f]{64}$/.test(s) ? s : ''; }
/* the loader's fingerprint as the integration writes it (the first 10 hex digits of its sha256), or '' */
export function loaderOf(v) { const s = String(v == null ? '' : v); return /^[0-9a-f]{10}$/.test(s) ? s : ''; }
/* what an /api/wall_dashboard/info answer says is installed now, or null when it says nothing usable: {version, sha256
   (of the file the dashboard's view serves now, its "file")} and, only when said (D-202): loader (the fingerprint of the
   loader a page load would bring), restart: true (another code waits on the disk for Home Assistant's restart) and
   whole: true (the file is the one its package was made with, so not one half copied) */
export function buildOf(info) {
  if (!info || typeof info !== 'object') return null;
  const version = typeof info.version === 'string' ? info.version.trim() : '', sha256 = shaOf(info.file);
  if (!version && !sha256) return null;
  const out = { version, sha256 }, loader = loaderOf(info.loader);
  if (loader) out.loader = loader;
  if (info.restart === true) out.restart = true;
  if (sha256 && info.dashboard && shaOf(info.dashboard.sha256) === sha256) out.whole = true;
  return out;
}
/* what changed between the build this page runs (base) and the one installed now: 'page' (the loader, which only a page
   load can bring, the element being defined once per page; an integration that does not say its loader: its version),
   'file' (only the dashboard's file: this loader can show the new one), or '' (nothing, nothing known on one side, or a
   version that starts with Home Assistant's restart: its file comes with its code) */
export function changeOf(base, now) {
  if (!base || !now || now.restart) return '';
  if (base.loader && now.loader ? base.loader !== now.loader : base.version && now.version && base.version !== now.version) return 'page';
  if (base.sha256 && now.sha256 && base.sha256 !== now.sha256) return 'file';
  return '';
}
/* The whole screen (D-087 for the card, D-088 for the sidebar's panel, the owner's choice of 24.10.2026): while a
   panel of ours is on screen, Home Assistant's kiosk mode ("hass-kiosk-mode" on window, which its sidebar mixin turns
   into hass.kioskMode, never stored), so home-assistant-main keeps its sidebar in a drawer over the page, whatever the
   screen's width or the user's choice to dock it, and opens it only on "hass-toggle-menu": the dashboard's own menu
   button (D-054's row and tile) on every screen. Turned off again when the last panel leaves, and only when ours had
   turned it on (a kiosk app's own kiosk mode is left as it was). */
export const KIOSK_EVENT = 'hass-kiosk-mode';
const KIOSK = { owners: new Set(), mine: false };
function kioskMode(on) {
  try { window.dispatchEvent(new CustomEvent(KIOSK_EVENT, { detail: { enable: on } })); } catch (e) {}
}
function kioskHold(owner, hass) {
  if (KIOSK.owners.has(owner)) return;
  KIOSK.owners.add(owner);
  try { holdUpdate(document.querySelector('home-assistant')); } catch (e) {}
  if (!hass) { try { hass = document.querySelector('home-assistant').hass; } catch (e) {} }
  if (!KIOSK.mine && !(hass && hass.kioskMode === true)) { KIOSK.mine = true; kioskMode(true); }
}
function kioskRelease(owner) {
  if (!KIOSK.owners.delete(owner)) return;
  if (!KIOSK.owners.size && KIOSK.mine) { KIOSK.mine = false; kioskMode(false); }
}
export function kioskState() { return { owners: KIOSK.owners.size, mine: KIOSK.mine }; }
/* whether someone else has put Home Assistant's sidebar out of reach: a kiosk app's style in home-assistant-main
   (Kiosk Satellite's "Hide the sidebar", read on the owner's tablet 24.10.2026: ha-sidebar display:none and a drawer
   0 px wide). The menu button then is not offered: it could open nothing. */
export function sidebarBlocked(doc) {
  try {
    const ha = doc && doc.querySelector('home-assistant');
    const main = ha && ha.shadowRoot && ha.shadowRoot.querySelector('home-assistant-main');
    const sb = main && main.shadowRoot && main.shadowRoot.querySelector('ha-sidebar');
    if (!sb) return false;
    const view = doc.defaultView || window;
    if (view.getComputedStyle(sb).display === 'none') return true;
    const dr = main.shadowRoot.querySelector('ha-drawer');
    return !!dr && /^0(px)?$/.test(view.getComputedStyle(dr).getPropertyValue('--mdc-drawer-width').trim());
  } catch (e) { return false; }
}

/* ------------------------------------------------------------------ Home Assistant updated itself */
/* Home Assistant's page reloads itself as soon as the connection is back with another version of Home Assistant
   (<home-assistant>._checkUpdate, the same method from 2026.3 to 2027.1; over http at once). Home Assistant is then still
   starting and its integrations come last, this one among them: the address of Nucleum Hub answers "404: Not Found", from
   2027.1 the page goes to the main dashboard instead, and a page taken that early has no Nucleum Hub in it ("Configuration
   error" on a dashboard with our card). Nobody stands by a tablet on a wall to reload it.
   So, while Nucleum Hub is on screen, that method waits until Nucleum Hub is back among Home Assistant's panels (get_panels,
   every 2 s, for at most 10 minutes); meanwhile the page is as after any restart. Gone to another page, or the time over:
   Home Assistant's own way. Nothing else of its page is touched, and without that method everything is as before. */
export const BACK = { every: 2000, longest: 600000 };
export const PATHS = ['nucleum-hub', 'nucleum-hub-dashboard'];
const firstOf = () => String(location.pathname || '').split('/')[1] || '';
async function panelsBack(conn, at) {
  const till = Date.now() + BACK.longest;
  while (Date.now() < till && firstOf() === at) {
    let p = null; try { p = await conn.sendMessagePromise({ type: 'get_panels' }); } catch (e) {}
    if (p && p[PATHS[0]] && (!at || p[at])) return;
    await new Promise(ok => setTimeout(ok, BACK.every));
  }
}
export function holdUpdate(ha) {
  const own = ha && ha._checkUpdate;
  if (typeof own !== 'function' || own.nucleumHub) return false;
  let waiting = false;
  ha._checkUpdate = function (conn) {
    const at = firstOf(), other = !!ha._haVersion && !!conn && conn.haVersion !== ha._haVersion;
    if (waiting) return undefined;                                  /* the connection gone and back once more */
    if (!other || !(KIOSK.owners.size || PATHS.includes(at))) return own.call(ha, conn);
    waiting = true;
    panelsBack(conn, at).then(() => { waiting = false; own.call(ha, conn); }).catch(() => {});
    return undefined;
  };
  ha._checkUpdate.nucleumHub = true;
  return true;
}

/* ------------------------------------------------------------------ Home Assistant */
/* the dashboard as Home Assistant gave it, once per page load, with the sha256 the integration sent with it;
   p: the request on its way, shared */
/* the page's safe-area insets (an iPhone's island and corners): an invisible element padded by env(), read back; 0 where the
   browser has none or the page is not viewport-fit=cover */
let SA_EL = null;
function safeArea() {
  try {
    if (!SA_EL || !SA_EL.isConnected) {
      SA_EL = document.createElement('div');
      SA_EL.setAttribute('aria-hidden', 'true');
      SA_EL.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
        'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
      document.body.appendChild(SA_EL);
    }
    const c = getComputedStyle(SA_EL), n = x => parseFloat(x) || 0;
    return { t: n(c.paddingTop), r: n(c.paddingRight), b: n(c.paddingBottom), l: n(c.paddingLeft) };
  } catch (e) { return { t: 0, r: 0, b: 0, l: 0 }; }
}
const CACHE = { html: null, sha: '', p: null };
export function forget() { CACHE.html = null; CACHE.sha = ''; CACHE.p = null; }
/* the integration's public folder, as a whole address on Home Assistant's origin */
/* the panel's height (_fit), pure: own = the height its container gives it, toBox = from its top to the bottom of the
   first box above it with a height, room = from its top to the bottom of the screen. A height of a strip is not a
   height (customers' phones, 28.11.2026: the dashboard in a band 20 px high, the rest of the screen Home Assistant's
   white): less than FIT_LEAST px, or half the room on a short screen, and the panel takes the room left on the screen.
   Returns the height to set, 0 to keep the container's; check = true only asks whether a height is needed at all. */
export const FIT_LEAST = 240;
export function fitHeight(own, toBox, room, check) {
  const least = Math.max(1, Math.min(FIT_LEAST, Math.round(room * 0.5)));
  if (own >= least) return 0;
  if (check) return 1;
  const h = toBox >= least ? toBox : Math.max(toBox, room);
  return h > 0 ? Math.round(h) : 0;
}
export function filesHref(loc) { try { return new URL(FILES, (loc || location).href).href; } catch (e) { return FILES; } }
function tokenOf(auth) { try { return String(auth.accessToken || (auth.data && auth.data.access_token) || ''); } catch (e) { return ''; } }
async function refresh(auth) {
  if (!auth || typeof auth.refreshAccessToken !== 'function') return false;
  try { await auth.refreshAccessToken(); return true; } catch (e) { throw { key: 'auth' }; }
}
function ask(hass, token, path) {
  const url = hass && typeof hass.hassUrl === 'function' ? hass.hassUrl(path) : path;
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { try { if (ac) ac.abort(); } catch (e) {} }, WAIT_MS);
  return fetch(url, { method: 'GET', headers: { Authorization: 'Bearer ' + token }, credentials: 'same-origin', cache: 'no-store', signal: ac ? ac.signal : undefined })
    .then(r => { clearTimeout(timer); return r; }, () => { clearTimeout(timer); throw { key: 'network' }; });
}
/* one of the integration's two views, with the user's token: refreshed first when it has expired, and once more after
   a 401 (once: no loop) */
async function authed(hass, path) {
  const auth = hass && hass.auth;
  if (!auth) throw { key: 'auth' };
  let expired = false; try { expired = !!auth.expired; } catch (e) {}
  if (expired) await refresh(auth);
  let r = await ask(hass, tokenOf(auth), path);
  if (r.status === 401 && await refresh(auth)) r = await ask(hass, tokenOf(auth), path);
  if (!r.ok) throw { status: r.status };
  return r;
}
async function fetchApp(hass) {
  const r = await authed(hass, APP);
  let html = '', sha = '';
  try { sha = shaOf(r.headers.get(SHA_HEADER)); } catch (e) {}
  try { html = await r.text(); } catch (e) { throw { key: 'network' }; }
  if (!looksLikePage(html)) throw { key: 'broken' };
  return { html, sha };
}
function appHtml(hass) {
  if (CACHE.html) return Promise.resolve(CACHE.html);
  if (!CACHE.p) {
    const p = CACHE.p = fetchApp(hass).then(a => {
      if (CACHE.p === p) { CACHE.html = a.html; CACHE.sha = a.sha; CACHE.p = null; loaded(a.sha); }
      return a.html;
    }, e => { if (CACHE.p === p) CACHE.p = null; throw e; });
  }
  return CACHE.p;
}

/* ------------------------------------------------------------------ a new version (D-054) */
/* After the integration is updated (a new package, Home Assistant restarted), a screen left open still runs the old
   loader and the old dashboard. The page compares what it runs with what /api/wall_dashboard/info says is installed:
   - what it runs (base): this module's own fingerprint and the integration's version (its &h= and ?v=) and the sha256
     of the dashboard's file it was given (the header SHA_HEADER of /api/wall_dashboard/app, computed by the integration
     from the very bytes it served: no window between two requests, no hashing here, which plain http would not
     allow: crypto.subtle needs a secure context);
   - what is installed (now): /info's loader and version, and its "file", the sha256 of the file the dashboard's view
     serves now.
   It asks again when the frontend's connection comes back (Home Assistant restarted: 'ready'; while it is still
   starting, the view may not be there yet, so it tries again after 30 s, 1, 2 and 5 min) and every 30 minutes
   while a panel is on screen (and when one comes back on screen after that long). One small authenticated GET, on
   Home Assistant's origin, nothing else. The dashboard shows "New version: reload" (WD_HOST.update / on('update')) and,
   once nobody has touched the screen for 5 minutes and nothing is open on it, reloads by itself (D-203, its
   src/modules/renew.js, through renew() below). What a reload is:
   - the loader changed ('page'): Home Assistant's whole page (location.reload(), as Home Assistant's own
     "reload" notices do), because the new loader is a new module and the custom element is defined once per page;
   - only the dashboard's file changed ('file'): just the panel's frame, with the new file (the same loader), which
     keeps Home Assistant's page as it is and takes about a second. A version that needs no restart (D-202) is always this.
   One checker per page (the panel element is made again each time you come back to it). */
export const CHECK_MS = 30 * 60 * 1000;
export const RETRY_MS = [30000, 60000, 120000, 300000];
/* the cover of a reload (renew() below): at least so long on screen, so it is never a blink, and at most so long, should
   the new dashboard never say it is drawn */
export const COVER_LEAST = 1000;
export const COVER_MOST = 15000;
/* the page reload, a hook so the harness (which stands where Home Assistant's page is) can count it */
export const HOOKS = { reloadPage() { location.reload(); } };
const UP = { base: null, now: null, change: '', hass: null, conn: null, timer: 0, every: CHECK_MS, retry: 0, retryTimer: 0,
  busy: null, last: 0, asked: 0, els: new Set() };
/* a file was given (the first one of this page, or a new one after applyUpdate): it is what this page runs now */
function loaded(sha) {
  UP.base = { version: VERSION, sha256: sha || '' };
  if (LOADER) UP.base.loader = LOADER;
  if (UP.now) apply(UP.now); else if (UP.change) { UP.change = ''; emit(); }
}
function apply(now) {
  const b = UP.base; if (!b || !now) return;
  if (!b.version && now.version) b.version = now.version;                      /* a loader without ?v= (development) */
  if (!b.sha256 && now.sha256 && !changeOf(b, now)) b.sha256 = now.sha256;     /* a file given without its sha256 */
  UP.now = now;
  const c = changeOf(b, now);
  if (c !== UP.change) { UP.change = c; emit(); }
}
function emit() { UP.els.forEach(el => { try { el._updated(); } catch (e) {} }); }
/* the update the dashboard is told about: {change: 'page' | 'file', version, sha256, from, whole (buildOf)} or null */
export function updateInfo() {
  return UP.change && UP.now ? { change: UP.change, version: UP.now.version, sha256: UP.now.sha256, from: (UP.base && UP.base.version) || '', whole: !!UP.now.whole } : null;
}
/* ask /api/wall_dashboard/info once (one request at a time); why: 'ready' (the connection came back), 'retry',
   'timer', 'shown', 'asked' (the dashboard: a version was just installed), 'renew' or 'probe' -> the change ('page' |
   'file' | '') or null when it could not be asked */
export function checkNow(why) {
  if (!UP.hass || !UP.base) return Promise.resolve(null);
  if (UP.busy) return UP.busy;
  UP.asked++; UP.last = Date.now();
  const p = UP.busy = authed(UP.hass, INFO).then(r => r.json()).then(j => {
    clearTimeout(UP.retryTimer); UP.retry = 0;
    apply(buildOf(j));
    return UP.change;
  }, () => {
    /* Home Assistant still starting after a restart (the view not there yet, or the integration not set up): later */
    if ((why === 'ready' || why === 'retry') && UP.retry < RETRY_MS.length) {
      clearTimeout(UP.retryTimer); UP.retryTimer = setTimeout(() => checkNow('retry'), RETRY_MS[UP.retry++]);
    }
    return null;
  }).finally(() => { if (UP.busy === p) UP.busy = null; });
  return p;
}
/* every `ms` while a panel is on screen (the probe makes it short; 0 or nothing: back to CHECK_MS) -> the period */
export function checkEvery(ms) {
  UP.every = +ms > 0 ? +ms : CHECK_MS;
  if (UP.timer) { clearInterval(UP.timer); UP.timer = 0; start(); }
  return UP.every;
}
/* what the checker knows (the probe) */
export function updateState() {
  return { base: UP.base && Object.assign({}, UP.base), now: UP.now && Object.assign({}, UP.now), change: UP.change,
    asked: UP.asked, last: UP.last, every: UP.every, retry: UP.retry, shown: UP.els.size };
}
function start() {
  if (UP.timer) return;
  UP.timer = setInterval(() => { if (UP.els.size) checkNow('timer'); }, UP.every);
}
function onReady() { UP.retry = 0; clearTimeout(UP.retryTimer); checkNow('ready'); }
/* the latest .hass (its token, its connection); the connection's 'ready' follows the frontend's connection */
function watch(hass) {
  UP.hass = hass;
  start();
  let conn = null; try { conn = hass.connection || null; } catch (e) {}
  if (conn === UP.conn) return;
  try { if (UP.conn && typeof UP.conn.removeEventListener === 'function') UP.conn.removeEventListener('ready', onReady); } catch (e) {}
  UP.conn = conn;
  try { if (conn && typeof conn.addEventListener === 'function') conn.addEventListener('ready', onReady); } catch (e) {}
}
/* back to the start (the probe): what this page runs and what is installed forgotten, timers stopped */
export function forgetUpdate() {
  clearInterval(UP.timer); clearTimeout(UP.retryTimer);
  try { if (UP.conn) UP.conn.removeEventListener('ready', onReady); } catch (e) {}
  Object.assign(UP, { base: null, now: null, change: '', conn: null, timer: 0, every: CHECK_MS, retry: 0, retryTimer: 0, busy: null, last: 0, asked: 0 });
  emit();
}

/* ------------------------------------------------------------------ the new version's daily check (D-103) */
/* Nucleum Hub comes from a custom repository of HACS, which Home Assistant 2026.11 ships built in as the Marketplace.
   HACS 2.0.5 looks at a custom repository only 48 hours after Home Assistant started (never, on a Home Assistant
   restarted more often); the Marketplace at each start and every 48 hours, and only with GitHub connected. So this
   module, which Home Assistant loads on every page of its frontend (D-087), does what the provider's own "Refresh
   information" does, about once a day per run of Home Assistant (due again after each restart) and only for an
   administrator (the commands are admin-only).
   The day is the integration's (contract v2, docs/ACTUALIZARE-INTEGRARE.md §2), not this browser's: a kiosk that
   clears its storage, or every admin's phone and tablet, would each refresh again, and on the Marketplace a refresh
   that meets a GitHub hiccup leaves the repository unavailable until the next one.
   1. wall_dashboard/update/status {claim_refresh: true}: the integration answers whether a refresh is due and, when
      it is, gives it to this caller alone (refresh_claimed: true); every other browser or device is told it is not
      due, until a day has passed, or an hour while the update entity is unavailable (at most 6 such times in a run of
      Home Assistant); a restart of Home Assistant starts afresh, due at once. Never due without a provider (Nucleum
      Hub installed from its zip, or no HACS), during an install or while a restart waits (updates.py);
   2. only after refresh_claimed: marketplace/repository/refresh or hacs/repository/refresh {repository: "1431103586"}
      (Home Assistant 2026.11.0b1 homeassistant/components/marketplace/websocket/repository.py; HACS 2.0.5
      custom_components/hacs/websocket/repository.py): the provider reads our GitHub releases with the user's account
      and its update entity has the new version, in Settings › Updates and in the dashboard's notice.
   A look sends nothing at all unless the user is an admin, Home Assistant runs (hass.config.state 'RUNNING': while it
   starts, the integration may not answer yet and HACS may not have its repositories), the dashboard's demo is not on
   screen and no look is on its way. Nothing shown, nothing kept in the browser, nothing asked outside Home Assistant,
   and any error is silent (an older integration: unknown_command; a provider that refuses). Looked at 5 s, 20 s and
   60 s after the page loads, then every hour while it stays open: each look is one small message, which the
   integration answers "not due" all day but once. */
export const UPDATE_STATUS = 'wall_dashboard/update/status';
export const REPOSITORY = '1431103586';
export const REFRESH = Object.freeze({ marketplace: 'marketplace/repository/refresh', hacs: 'hacs/repository/refresh' });
export const DAILY_AT = [5000, 20000, 60000];
export const DAILY_EVERY = 60 * 60 * 1000;
const DAILY = { busy: null, runs: 0 };
/* a Home Assistant user who is an administrator (hass.user, which the frontend sets once it knows the user) */
export function isAdmin(hass) { try { return !!(hass && hass.user && hass.user.is_admin === true); } catch (e) { return false; } }
/* Home Assistant has started (hass.config.state, kept current by the frontend: NOT_RUNNING, STARTING, RUNNING, ...) */
export function haRunning(hass) { try { return !!(hass && hass.config && hass.config.state === 'RUNNING'); } catch (e) { return false; } }
/* the provider's refresh for an answer of wall_dashboard/update/status: {type, repository} when the answer gave this
   caller the refresh (refresh_claimed: true) and names a provider this loader knows, else null */
export function refreshOf(status) {
  if (!status || typeof status !== 'object' || status.refresh_claimed !== true) return null;
  const type = Object.prototype.hasOwnProperty.call(REFRESH, status.provider) ? REFRESH[status.provider] : null;
  if (!type) return null;
  const id = typeof status.repository_id === 'string' && /^[0-9]{1,20}$/.test(status.repository_id) ? status.repository_id : REPOSITORY;
  return { type, repository: id };
}
/* one message on the frontend's connection (hass.callWS, else the connection's own) -> its answer */
function callWS(hass, msg) {
  try {
    if (typeof hass.callWS === 'function') return Promise.resolve(hass.callWS(msg));
    if (hass.connection && typeof hass.connection.sendMessagePromise === 'function') return Promise.resolve(hass.connection.sendMessagePromise(msg));
  } catch (e) { return Promise.reject(e); }
  return Promise.reject(new Error('no connection'));
}
/* the dashboard's demo in a panel of ours on this page (its frame is ours: same origin). The page declares WD_DEMO as
   a const of its script, never a property of its window, so the flag its WD_DEMO.active reads is read here: wd2_demo
   "1" in the frame's storage (only read) */
export const DEMO_KEY = 'wd2_demo';
function demoOn() {
  for (const el of UP.els) {
    try {
      const w = el._frame && el._frame.contentWindow;
      if (w && w.localStorage && w.localStorage.getItem(DEMO_KEY) === '1') return true;
      if (w && w.WD_DEMO && w.WD_DEMO.active) return true;
    } catch (e) {}
  }
  return false;
}
/* One look (o: {demo} for the tests: a boolean, read before the status and again before the refresh) -> what it
   came to: 'not-admin' | 'starting' | 'busy' | 'demo' (nothing sent) | 'none' (the status only: the refresh not
   claimed, or a provider this loader does not know) | 'refreshed' | 'failed' (an error, silent). Never throws. */
export function dailyCheck(hass, o) {
  o = o || {};
  const demo = () => { const d = o.demo; return d !== undefined ? !!d : demoOn(); };
  if (!isAdmin(hass)) return Promise.resolve('not-admin');
  if (!haRunning(hass)) return Promise.resolve('starting');
  if (DAILY.busy) return Promise.resolve('busy');
  if (demo()) return Promise.resolve('demo');
  DAILY.runs++;
  const p = DAILY.busy = callWS(hass, { type: UPDATE_STATUS, claim_refresh: true }).then(status => {
    const msg = refreshOf(status);
    if (!msg) return 'none';
    if (demo()) return 'demo';   /* the demo begun meanwhile: the day's refresh is left (claimed, not sent) */
    return callWS(hass, msg).then(() => 'refreshed');
  }).catch(() => 'failed').finally(() => { if (DAILY.busy === p) DAILY.busy = null; });
  return p;
}
/* what the looks know (the tests, the probe): {busy, runs: statuses asked}; forgetDaily(): as at a page load */
export function dailyState() { return { busy: !!DAILY.busy, runs: DAILY.runs }; }
export function forgetDaily() { DAILY.busy = null; DAILY.runs = 0; }
/* the frontend's hass: Home Assistant's own element, on every page; else the one a panel of ours was given */
function frontendHass() {
  try { const ha = document.querySelector('home-assistant'); if (ha && ha.hass) return ha.hass; } catch (e) {}
  return UP.hass;
}
function dailyLook() { const h = frontendHass(); if (h) dailyCheck(h).catch(() => {}); }

/* ------------------------------------------------------------------ the panel */
const CSS = `
:host{display:block;position:relative;width:100%;height:100%;overflow:hidden;
  background:var(--primary-background-color,#111);color:var(--primary-text-color,#e1e1e1);
  font-family:var(--ha-font-family-body,var(--paper-font-body1_-_font-family,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif))}
.box{position:absolute;inset:0}
iframe{position:absolute;inset:0;display:block;width:100%;height:100%;border:0;margin:0;padding:0;background:transparent}
.wait{position:absolute;left:50%;top:50%;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;
  border:3px solid var(--divider-color,rgba(127,127,127,.25));border-top-color:var(--primary-color,#03a9f4);
  animation:nh-spin 1s linear infinite;opacity:0;transition:opacity .2s}
.wait.on{opacity:1}
@keyframes nh-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.wait{animation-duration:3s}}
.msg{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
  padding:24px 16px;box-sizing:border-box;text-align:center;overflow:auto}
.msg svg{width:40px;height:40px;flex:0 0 auto;color:var(--error-color,#db4437)}
.msg p{margin:0;max-width:34em;font-size:16px;line-height:1.45;overflow-wrap:anywhere}
.msg p.loc{color:var(--secondary-text-color,#9e9e9e);font-size:15px}
.msg button{margin-top:8px;min-height:44px;min-width:120px;padding:0 22px;border:2px solid var(--primary-color,#03a9f4);border-radius:10px;
  cursor:pointer;font:inherit;font-size:15px;font-weight:600;background:transparent;color:var(--primary-text-color,#e1e1e1)}
.msg button:hover{background:rgba(127,127,127,.12)}
.msg button:focus-visible{outline:2px solid var(--primary-text-color,#e1e1e1);outline-offset:3px}
.upd{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:1;display:flex;align-items:center;gap:8px;
  max-width:calc(100% - 32px);min-height:44px;padding:0 18px;box-sizing:border-box;border:0;border-radius:22px;cursor:pointer;
  font:inherit;font-size:14px;font-weight:600;line-height:1.3;text-align:center;
  background:var(--primary-color,#03a9f4);color:var(--text-primary-color,#fff);box-shadow:0 4px 16px rgba(0,0,0,.35)}
.upd[hidden]{display:none}
.upd svg{width:18px;height:18px;flex:0 0 auto}
.upd:focus-visible{outline:2px solid var(--primary-text-color,#e1e1e1);outline-offset:3px}
.cover{z-index:2;opacity:0;transition:opacity .3s ease}
.cover.on{opacity:1}
`;
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 15h2v2h-2zm0-8h2v6h-2zm1-5C6.47 2 2 6.5 2 12a10 10 0 0 0 10 10a10 10 0 0 0 10-10A10 10 0 0 0 12 2m0 18a8 8 0 0 1-8-8a8 8 0 0 1 8-8a8 8 0 0 1 8 8a8 8 0 0 1-8 8"/></svg>';
const RELOAD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z"/></svg>';
const Base = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

export class NucleumHubPanel extends Base {
  constructor() {
    super();
    this._hass = null;
    this._state = 'idle';            /* idle | loading | shown | error */
    this._frame = null;
    this._timer = null;
    this._ls = null;                 /* the listeners the dashboard in the current frame gave WD_HOST.on: {menu, update} */
    this._narrow = false;
    this._menu = false;              /* the dashboard's menu button opens Home Assistant's sidebar (sidebarBlocked) */
    this._blockedAt = 0; this._blocked = false;
    this._cov = null;                /* the cover of a reload: {el, ms, at, timer} */
    this._renewing = false;
    this.loads = 0;                  /* documents the iframe has loaded (the probe reads it) */
    this.route = null; this.panel = null;   /* set by Home Assistant, not used */
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    root.innerHTML = '<style>' + CSS + '</style><div class="box"></div><button class="upd" type="button" hidden></button>';
    this._box = root.querySelector('.box');
    this._upd = root.querySelector('.upd');
    this._upd.addEventListener('click', () => this.applyUpdate());
  }
  /* the dashboard is asked for when .hass is first set; later updates do nothing (its own live layer) but keep the
     token, the connection and the menu's rule current */
  get hass() { return this._hass; }
  set hass(h) {
    const first = !this._hass && !!h;
    if (h) { this._hass = h; watch(h); this._menuSync(); }
    if (first) this._go();
  }
  /* set by Home Assistant: true at 870 px or less, its sidebar hidden in a drawer */
  get narrow() { return this._narrow; }
  set narrow(v) { this._narrow = !!v; this._menuSync(); }
  connectedCallback() {
    UP.els.add(this);
    kioskHold(this, this._hass);
    this._fit();
    if (!this._onResize && typeof window !== 'undefined') {
      this._onResize = () => this._fit(); window.addEventListener('resize', this._onResize);
      if (window.visualViewport) window.visualViewport.addEventListener('resize', this._onResize);
    }
    this._go();
    this._updated();
    /* back on screen after the period: ask once now rather than wait for the timer */
    if (UP.base && UP.last && Date.now() - UP.last > UP.every) checkNow('shown');
  }
  /* the screen's safe area for the dashboard (11.11.2026, the owner's iPhone: the clock under the island, the title cut in
     the corner): iOS gives an iframe no inset, so the page's own are measured here, less what lies between the frame and
     the screen's edge (Home Assistant's bar, when it shows, already keeps the top), and passed as --wd-sat / -sar / -sab /
     -sal on the dashboard's root (header.css pads the app by them) */
  _insets() {
    try {
      const f = this._frame, d = f && f.contentDocument; if (!d || !d.documentElement) return;
      const a = safeArea(), r = f.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
      const v = { t: a.t - r.top, r: a.r - (W - r.right), b: a.b - (H - r.bottom), l: a.l - r.left };
      Object.keys(v).forEach(k => d.documentElement.style.setProperty('--wd-sa' + k, Math.max(0, Math.round(v[k])) + 'px'));
    } catch (e) {}
  }
  disconnectedCallback() {
    clearTimeout(this._timer); UP.els.delete(this);
    this._uncover(true);
    kioskRelease(this);
    if (this._onResize) {
      window.removeEventListener('resize', this._onResize);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', this._onResize);
      this._onResize = null;
    }
    if (this._ro) { this._ro.disconnect(); this._ro = null; this._roBox = null; }
  }
  /* Home Assistant 2026.10 puts the panel in an inline partial-panel-resolver and a ha-panel-custom of auto height, so
     height:100% was 0 and the dashboard sat in a frame 0 px high: a black page. Without a height from its container the
     panel reaches from its top to the bottom of the first box above it that has one (Home Assistant's drawer: the
     screen beside the sidebar), measured again when the window or that box changes size (its own height cleared first,
     or the boxes it fills would measure themselves). A container with a height of its own keeps height:100%, unless that
     height is a strip (fitHeight: customers' phones, 28.11.2026, the dashboard drawn in a band 20 px high). */
  _fit() {
    this._insets();
    if (!this.isConnected || typeof ShadowRoot === 'undefined') return;
    if (this._fitted) { this.style.height = ''; this._fitted = false; }
    const top = this.getBoundingClientRect().top, room = Math.round((window.innerHeight || 0) - top);
    if (!fitHeight(this.offsetHeight, 0, room, true)) return;
    let box = null;
    for (let n = this.parentNode; n && !box;) {
      const el = n instanceof ShadowRoot ? n.host : n;
      if (el.nodeType === 1 && el.clientHeight > 0) box = el;
      else n = el.parentNode;
    }
    const h = fitHeight(this.offsetHeight, box ? Math.round(box.getBoundingClientRect().bottom - top) : 0, room);
    if (h > 0) { this.style.height = h + 'px'; this._fitted = true; }
    if (box && box !== this._roBox && typeof ResizeObserver !== 'undefined') {
      if (this._ro) this._ro.disconnect();
      this._roBox = box;
      this._ro = new ResizeObserver(() => this._fit());
      this._ro.observe(box);
    }
  }
  /* re-attached with its iframe: the iframe draws its srcdoc again by itself, nothing is asked */
  _go() {
    if (!this.isConnected || !this._hass || this._state !== 'idle') return;
    this._load();
  }
  _load() {
    this._state = 'loading';
    const w = document.createElement('div'); w.className = 'wait'; w.setAttribute('role', 'progressbar'); w.setAttribute('aria-label', 'Nucleum Hub');
    this._box.replaceChildren(w); this._frame = null; this._ls = null;
    clearTimeout(this._timer); this._timer = setTimeout(() => w.classList.add('on'), 400);
    this._updated();
    appHtml(this._hass).then(html => this._show(html), e => this._fail(reasonOf(e)));
  }
  _show(html) {
    if (this._state !== 'loading') return;
    this._render(html);
  }
  /* a new iframe each time (a new document, and no entry in the browser's history) */
  _render(html) {
    clearTimeout(this._timer);
    const f = document.createElement('iframe');
    f.setAttribute('title', 'Nucleum Hub');
    f.setAttribute('allow', 'fullscreen');
    f.allowFullscreen = true;
    /* what the dashboard in this frame may hear about, until the frame is replaced */
    const ls = this._ls = { menu: new Set(), update: new Set() };
    f.wdHost = Object.freeze({
      kind: 'panel', version: VERSION, files: FILES,
      /* Home Assistant's own hass, as it gives it to this panel (D-178, P2-7): the dashboard reads the house, the
         language and the connection from it, not from Home Assistant's page around */
      hass: () => this._hass || null,
      reload: () => { setTimeout(() => this._reload(), 0); },
      /* Home Assistant's menu (D-054): whether its own menu button would show here, and a tap on it */
      menu: () => this._menu,
      toggleMenu: () => this.toggleMenu(),
      /* a new version installed: {change, version, sha256, from} or null; applyUpdate(): the reload it needs */
      update: () => updateInfo(),
      applyUpdate: () => this.applyUpdate(),
      /* the reload the dashboard starts itself (D-203): ask now what is installed (after the request on its way, whose
         answer may be from before); renew() below; this document is drawn */
      check: () => (UP.busy || Promise.resolve()).then(() => checkNow('asked')),
      renew: (cover, ms) => this.renew(cover, ms),
      drawn: () => { if (f === this._frame) this._uncover(); },
      /* on('menu' | 'update', fn) -> off(): fn(menu()) / fn(update()) when it changes */
      on: (type, fn) => {
        const set = ls[type]; if (!set || typeof fn !== 'function') return () => {};
        set.add(fn); if (type === 'update') this._updated();
        return () => { set.delete(fn); if (type === 'update') this._updated(); };
      },
    });
    f.addEventListener('load', () => {
      if (f !== this._frame) return;
      this.loads++;
      const w = this._box.querySelector('.wait'); if (w) w.remove();
      this._state = 'shown';
      this._insets();
      this._focus();
      this._updated();
    });
    f.srcdoc = withBase(html, filesHref());
    const w = this._box.querySelector('.wait');
    this._box.replaceChildren(...(w ? [w, f] : [f]));
    this._frame = f;
    this._updated();
  }
  /* keyboard focus goes into the dashboard */
  _focus() { try { if (this.isConnected && this._frame) { this._frame.focus({ preventScroll: true }); if (this._frame.contentWindow) this._frame.contentWindow.focus(); } } catch (e) {} }
  /* WD_HOST.reload(): the same file again, from memory */
  _reload() {
    if (!this.isConnected) { this._state = 'idle'; this._frame = null; this._ls = null; this._box.replaceChildren(); return; }
    if (CACHE.html) { this._state = 'loading'; this._render(CACHE.html); return; }
    this._state = 'idle'; this._go();
  }
  _fail(reason) {
    if (this._state !== 'loading') return;
    clearTimeout(this._timer);
    this._state = 'error'; this._frame = null; this._ls = null;
    const lang = langOf(this._hass), m = document.createElement('div');
    m.className = 'msg'; m.setAttribute('role', 'alert'); m.setAttribute('data-reason', reason.key);
    m.innerHTML = ICON;
    lines(reason, lang).forEach((l, i) => { const p = document.createElement('p'); p.textContent = l.text; p.lang = l.lang; if (i) p.className = 'loc'; m.appendChild(p); });
    const b = document.createElement('button'); b.type = 'button'; b.textContent = retryLabel(lang);
    b.addEventListener('click', () => this.retry());
    m.appendChild(b);
    this._box.replaceChildren(m);
    this._updated();
    try { if (this.isConnected) b.focus({ preventScroll: true }); } catch (e) {}
  }
  /* Retry: ask Home Assistant again (a failed request is never kept) */
  retry() {
    if (this._state === 'loading') return;
    this._state = 'idle'; this._go();
  }
  /* what the dashboard in the frame listens to; a call into a document that is gone is skipped */
  _emit(type, v) { const ls = this._ls; if (ls) ls[type].forEach(fn => { try { fn(v); } catch (e) {} }); }
  /* the menu on every screen, unless the sidebar is out of reach (read again at most every 2 s: .hass comes often) */
  _menuSync() {
    const now = Date.now();
    if (now - this._blockedAt > 2000) { this._blockedAt = now; this._blocked = typeof document !== 'undefined' && sidebarBlocked(document); }
    const m = !this._blocked;
    if (m !== this._menu) { this._menu = m; this._emit('menu', m); }
  }
  /* Home Assistant's sidebar, opened or closed as its own menu button does it (ha-menu-button: fireEvent(this,
     'hass-toggle-menu'), an Event that bubbles and is composed, with detail {}): fired on this element, in Home
     Assistant's document, so it leaves the shadow roots and reaches home-assistant-main, which listens on itself */
  toggleMenu() {
    try {
      const ev = new Event('hass-toggle-menu', { bubbles: true, composed: true, cancelable: false });
      ev.detail = {};
      this.dispatchEvent(ev);
      return true;
    } catch (e) { return false; }
  }
  /* the checker's news: the dashboard is told; when no dashboard listens (one that could not start, the error
     message), the panel shows its own small button, in Home Assistant's colours and its user's language */
  _updated() {
    const info = updateInfo();
    this._emit('update', info);
    /* decided once the frame has loaded (its dashboard subscribes while it starts, before that), or on the message */
    const own = !!info && (this._state === 'error' || (this._state === 'shown' && !(this._ls && this._ls.update.size)));
    if (!own) { this._upd.hidden = true; return; }
    const tx = TEXT[langOf(this._hass)] || TEXT.en;
    this._upd.innerHTML = RELOAD;
    const s = document.createElement('span'); s.textContent = tx.update + ' · ' + tx.reload; this._upd.appendChild(s);
    this._upd.hidden = false;
  }
  /* the tap on "New version: reload": the page when the integration changed, else just the frame with the new file */
  applyUpdate() {
    const c = UP.change;
    if (!c) return '';
    if (c === 'page' || !this.isConnected) { HOOKS.reloadPage(); return 'page'; }
    forget(); this._state = 'idle'; this._go();
    return 'file';
  }
  /* The reload the dashboard starts (D-203, its src/modules/renew.js): by itself, on a screen nobody touches, or from the
     tap on "New version: reload". What it needs is asked for first, so a Home Assistant that does not answer leaves the
     screen as it is: for 'file' the new file itself, for 'page' one more look at /info. Then the cover (a whole page of the
     dashboard's own making, its look is not this file's business), the swap under it, and the cover goes once the new
     dashboard says it is drawn. ms: its fade. -> 'page' | 'file' | '' (nothing done: no answer, or nothing new after all) */
  async renew(cover, ms) {
    if (this._renewing || !UP.change || this._state !== 'shown') return '';
    this._renewing = true;
    try {
      if (UP.change === 'file') {
        const a = await fetchApp(this._hass);
        if (a.sha !== UP.now.sha256) { checkNow('renew'); return ''; }   /* another file already: asked again first */
        await this._cover(cover, ms);
        if (!this.isConnected) return '';
        CACHE.html = a.html; CACHE.sha = a.sha; CACHE.p = null;
        this._state = 'loading'; this._render(a.html);
        loaded(a.sha);
        return 'file';
      }
      if (await checkNow('renew') !== 'page') return '';
      await this._cover(cover, ms);
      HOOKS.reloadPage();
      return 'page';
    } catch (e) { return ''; } finally { this._renewing = false; }
  }
  /* the cover on, in a frame of its own above the dashboard's -> once it is whole on screen */
  _cover(html, ms) {
    this._uncover(true);
    if (typeof html !== 'string' || !html) return Promise.resolve();
    const el = document.createElement('iframe'), c = this._cov = { el, ms: ms >= 0 ? Math.min(+ms, 1000) : 300, at: 0, timer: 0 };
    el.className = 'cover'; el.tabIndex = -1; el.setAttribute('title', 'Nucleum Hub'); el.style.transitionDuration = c.ms + 'ms';
    c.timer = setTimeout(() => this._uncover(), COVER_MOST);
    return new Promise(done => {
      const on = () => { if (c.at) return; c.at = Date.now() + c.ms; el.classList.add('on'); setTimeout(done, c.ms + 30); };
      el.addEventListener('load', on);
      setTimeout(on, 1500);          /* a cover that never says it loaded does not hold the reload */
      el.srcdoc = html;
      this.shadowRoot.appendChild(el);
    });
  }
  _uncover(now) {
    const c = this._cov; if (!c) return;
    const left = now ? 0 : c.at + COVER_LEAST - Date.now();
    clearTimeout(c.timer);
    if (left > 0) { c.timer = setTimeout(() => this._uncover(), left); return; }
    this._cov = null; c.el.classList.remove('on');
    setTimeout(() => c.el.remove(), now ? 0 : c.ms + 30);
  }
  /* what the panel shows: {state, reason, loads, update} (the probe) */
  get status() { const m = this._box.querySelector('.msg'); return { state: this._state, reason: m ? m.getAttribute('data-reason') : null, loads: this.loads, update: !this._upd.hidden }; }
  get frame() { return this._frame; }
  static forget() { forget(); }
}

/* ------------------------------------------------------------------ the card (D-087) */
/* The same dashboard as a Lovelace dashboard too: the kiosk apps list only those, so the integration also registers
   /nucleum-hub-dashboard (hidden from the sidebar, read-only: one panel view with this card; dashboard.py), and loads
   this module on every page of Home Assistant's frontend, at the panel's own address (one module, one CACHE). The card
   holds a panel element (the file, the frame, WD_HOST, a new version: all of the above) and makes it the whole screen,
   the owner's choice (24.10.2026): nothing of Home Assistant's around it, its sidebar only when the dashboard's menu
   button is tapped.
   - Lovelace's toolbar: while the card is on screen, a style in hui-root's shadow root hides it and the room it keeps
     (ROOT_CSS, hui-root's own selectors, read in the frontend of Home Assistant 2026.10, 20260930), taken out again
     when the card leaves, hui-root being the dashboard's and not only this view's. The panel element then takes its
     height from the view, as it does in the sidebar (_fit). A toolbar that another Home Assistant's selectors miss
     stays on screen, its menu button working: never a dashboard cut off or a blank page.
   - Home Assistant's sidebar and the menu button: the panel element inside does it, as in the sidebar (kioskHold,
     sidebarBlocked above). */
export const CARD_TAG = 'nucleum-hub-card';
export const ROOT_CSS = '.header{display:none!important}hui-view-container{padding-top:0!important;padding-bottom:0!important}';
export const ROOT_MARK = 'data-nucleum-hub';
/* the hui-root a node sits in, across shadow roots, or null */
export function rootOf(node) {
  for (let n = node; n;) {
    if (n.localName === 'hui-root') return n;
    n = n.parentNode || (n.host && n.nodeType === 11 ? n.host : null);
  }
  return null;
}
/* the cards on screen in each hui-root (its style goes when the last one leaves: Lovelace may add a new card before it
   takes the old one out) */
const ROOTS = new WeakMap();

export class NucleumHubCard extends Base {
  constructor() {
    super();
    this._hass = null; this._config = {}; this._root = null;
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    root.innerHTML = '<style>:host{display:block;position:relative}</style>';
    this._panel = document.createElement(TAG);
    root.appendChild(this._panel);
  }
  setConfig(config) { this._config = config || {}; }
  getCardSize() { return 12; }
  get hass() { return this._hass; }
  set hass(h) {
    this._hass = h;
    if (this.isConnected) this._full(true);
    this._panel.hass = h;
  }
  connectedCallback() { this._full(true); }
  disconnectedCallback() { this._full(false); }
  /* Lovelace's toolbar hidden while this card is on screen, back when no card of ours is left in that hui-root */
  _full(on) {
    if (on) {
      const root = rootOf(this);
      if (!root || !root.shadowRoot || root === this._root) return;
      this._root = root;
      const cards = ROOTS.get(root) || new Set(); cards.add(this); ROOTS.set(root, cards);
      if (!root.shadowRoot.querySelector('style[' + ROOT_MARK + ']')) {
        const s = document.createElement('style'); s.setAttribute(ROOT_MARK, ''); s.textContent = ROOT_CSS;
        root.shadowRoot.appendChild(s);
      }
      return;
    }
    const root = this._root; this._root = null;
    if (!root) return;
    const cards = ROOTS.get(root);
    if (cards) { cards.delete(this); if (cards.size) return; ROOTS.delete(root); }
    const s = root.shadowRoot && root.shadowRoot.querySelector('style[' + ROOT_MARK + ']');
    if (s) s.remove();
  }
  /* the panel element inside (the probe) */
  get panelEl() { return this._panel; }
}

/* Both elements, defined in the registry of the moment. A scoped custom element registry polyfill that a Lovelace
   resource installs after this module (seen on the owner's tablet, Android WebView 155, 24.10.2026) replaces
   window.customElements with a registry of its own that knows nothing defined before it, so Lovelace found no card
   ("Configuration error") and panel_custom's whenDefined would wait for ever. Defined again there (the polyfill takes
   the element the browser already has for the tag), at once, every 250 ms for the first 30 s and at every navigation
   of Home Assistant's (location-changed); Lovelace then draws the card again by itself (its whenDefined). */
export function ensureDefined() {
  if (typeof customElements === 'undefined') return false;
  let ok = true;
  [[TAG, NucleumHubPanel], [CARD_TAG, NucleumHubCard]].forEach(([tag, cls]) => {
    try { if (!customElements.get(tag)) customElements.define(tag, cls); } catch (e) { ok = false; }
  });
  return ok;
}
ensureDefined();
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  let n = 0;
  const every = setInterval(() => { ensureDefined(); if (++n >= 120) clearInterval(every); }, 250);
  window.addEventListener('location-changed', () => ensureDefined());
  /* the new version's daily check (D-103, above): a few looks after the page loads, then one an hour; the
     integration lets one of them, in one browser, refresh once a day per run of Home Assistant (sooner while the
     update entity is unavailable) */
  if (typeof document !== 'undefined') {
    DAILY_AT.forEach(ms => setTimeout(dailyLook, ms));
    setInterval(dailyLook, DAILY_EVERY);
  }
}

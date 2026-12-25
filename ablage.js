/* Sortument – Ablage: der Ort, an dem die verschluesselten Dateien liegen.
   Zwei Wege mit gleicher Schnittstelle:
     liste(unterordner, seit) -> [{name, geaendert}]     lade(unterordner, name) -> Uint8Array
     schreibe(unterordner, name, daten)                  loesche(unterordner, name)
   (a) Test-Ablage bei ?test=1: spricht mit dem Testserver auf derselben Adresse.
   (b) Google Drive, nur mit dem Recht drive.file.
       Anmeldung ohne fremdes Skript: Die App schickt den Browser zur Anmeldeseite von Google und liest bei der Rueckkehr
       das Zugriffs-Zeichen aus dem Teil hinter "#". Es liegt nur im Arbeitsspeicher und in sessionStorage (stirbt mit dem Tab).
       Die App legt in Drive nie einen Ordner an. Das macht nur der PC.
   Hier gehen ausschliesslich SRT1-Bytes durch.
   Fehler tragen eine Art: netz, anmelden, fehlt, google, einrichten, ablage_fehlt (Ordner in der Ablage fehlen). */
(() => {
  'use strict';
  const SRT = window.SRT;
  const istSrt1 = d => d && d.length > 32 && d[0] === 0x53 && d[1] === 0x52 && d[2] === 0x54 && d[3] === 0x31;
  const nurSrt1 = d => { const b = d instanceof Uint8Array ? d : new Uint8Array(d); if (!istSrt1(b)) throw SRT.fehler('unverschluesselt'); return b; };
  async function hole(url, opt) {
    try { return await fetch(url, opt); } catch (e) { throw SRT.fehler('netz'); }
  }
  const hier = location.origin + location.pathname.replace(/index\.html$/, '');   // Adresse der App ohne ? und #
  /* Nur im Test-Modus: ?test=1&drive=1 benutzt den Google-Weg (b), aber gegen den Nachbau im Testserver. */
  const nachbau = SRT.test && new URLSearchParams(location.search).get('drive') === '1';

  /* ================= (a) Test-Ablage ================= */
  const basis = hier + 'ablage/';
  const testFehler = r => SRT.fehler(r.status === 404 ? 'ablage_fehlt' : 'ablage', { status: r.status });
  const Test = {
    art: 'test',
    zustand: () => navigator.onLine === false ? 'netz' : 'ok',
    angemeldet: () => true,
    anmelden: async () => true,
    abmelden: async () => {},
    rueckkehr: () => null,
    stillGeht: () => false,
    async liste(unter, seit) {
      const r = await hole(basis + unter + (seit ? '?seit=' + encodeURIComponent(seit) : ''), { cache: 'no-store' });
      if (!r.ok) throw testFehler(r);
      return r.json();
    },
    async lade(unter, name) {
      const r = await hole(basis + unter + '/' + encodeURIComponent(name), { cache: 'no-store' });
      if (r.status === 404) throw SRT.fehler('fehlt');
      if (!r.ok) throw SRT.fehler('ablage', { status: r.status });
      return new Uint8Array(await r.arrayBuffer());
    },
    async schreibe(unter, name, daten) {
      const r = await hole(basis + unter + '/' + encodeURIComponent(name), { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: nurSrt1(daten) });
      if (!r.ok) throw testFehler(r);
    },
    async loesche(unter, name) {
      const r = await hole(basis + unter + '/' + encodeURIComponent(name), { method: 'DELETE' });
      if (!r.ok && r.status !== 404) throw SRT.fehler('ablage', { status: r.status });
    }
  };

  /* ================= (b) Google Drive ================= */
  const RECHT = 'https://www.googleapis.com/auth/drive.file';
  const ANMELDEN = nachbau ? hier + 'test/anmelden' : 'https://accounts.google.com/o/oauth2/v2/auth';
  const DA = nachbau ? hier + 'test/drive/v3/files' : 'https://www.googleapis.com/drive/v3/files';
  const DU = nachbau ? hier + 'test/upload/drive/v3/files' : 'https://www.googleapis.com/upload/drive/v3/files';
  const NETZPROBE = nachbau ? hier + 'test/netzprobe' : 'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest?fields=kind';
  const ORDNER = 'application/vnd.google-apps.folder';
  const OBER = 'Sortument';
  const clientId = () => nachbau ? 'test-client' : (typeof GOOGLE_CLIENT_ID === 'string' ? GOOGLE_CLIENT_ID.trim() : '');
  const q = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  /* Kleines Lager im Tab (sessionStorage): Zugriffs-Zeichen, laufende Anmeldung, "stille Anmeldung hat nicht geklappt" */
  const TEIL = nachbau ? '_test' : '';
  const M_ZUGANG = 'sortument_zugang' + TEIL, M_ANFRAGE = 'sortument_anmeldung' + TEIL, M_STILL = 'sortument_still_aus' + TEIL;
  const tab = {
    hol(k) { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    setz(k, w) { try { if (w == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(w)); } catch (e) { /* dann gilt es nur bis zum Neuladen */ } }
  };
  let zeichen = null, ablauf = 0, rueck = null;
  const hatZeichen = () => !!zeichen && Date.now() < ablauf - 60000;
  const vergissZeichen = () => { zeichen = null; ablauf = 0; tab.setz(M_ZUGANG, null); };

  /* Haengt jemand der offenen App so eine Antwort an die Adresse (Link mit "#access_token=..."), wird sie nur entfernt, nie benutzt. */
  addEventListener('hashchange', () => {
    if (!/(^|[#&])(access_token|error|state)=/.test(location.hash)) return;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  });

  /* Rueckkehr von der Anmeldung: Die Antwort steht hinter "#". Sofort aus der Adresszeile nehmen, dann pruefen. */
  (function rueckkehrLesen() {
    const roh = location.hash.replace(/^#/, '');
    if (!/(^|&)(access_token|error|state)=/.test(roh)) return;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    if (SRT.test && !nachbau) return;                                   // die Test-Ablage kennt keine Anmeldung
    const p = new URLSearchParams(roh), anfrage = tab.hol(M_ANFRAGE);
    tab.setz(M_ANFRAGE, null);
    const frisch = anfrage && typeof anfrage.state === 'string' && Date.now() - anfrage.zeit < 15 * 60000;
    if (!frisch || p.get('state') !== anfrage.state) { rueck = { fehler: 'state' }; return; }
    const f = p.get('error');
    if (f) {
      const brauchtDich = ['interaction_required', 'login_required', 'consent_required', 'account_selection_required'].includes(f);
      if (anfrage.still && brauchtDich) tab.setz(M_STILL, 1);
      rueck = { fehler: anfrage.still && brauchtDich ? 'still' : f === 'access_denied' ? 'abbruch' : 'google' };
      return;
    }
    const z = p.get('access_token'), rechte = p.get('scope');
    if (!z || (p.get('token_type') || 'Bearer').toLowerCase() !== 'bearer') { rueck = { fehler: 'google' }; return; }
    if (rechte != null && !rechte.split(/\s+/).includes(RECHT)) { rueck = { fehler: 'recht' }; return; }
    zeichen = z;
    ablauf = Date.now() + Math.min(Math.max(+p.get('expires_in') || 3600, 0), 86400) * 1000;
    tab.setz(M_ZUGANG, { z: zeichen, bis: ablauf });
    tab.setz(M_STILL, null);
    rueck = { ok: true };
  })();
  /* Neu geladen im selben Tab: das Zeichen gilt weiter, bis es ablaeuft */
  if (!zeichen) {
    const g = tab.hol(M_ZUGANG);
    if (g && typeof g.z === 'string' && g.bis > Date.now() + 60000) { zeichen = g.z; ablauf = g.bis; }
    else if (g) tab.setz(M_ZUGANG, null);
  }

  const ordner = new Map();             // Name ('' = Oberordner) -> Promise<ID>. Nur im Arbeitsspeicher, bei jedem App-Start neu bestimmt.
  const dateiIds = {};                  // unterordner -> Map(name -> id)
  const vergissOrdner = () => { ordner.clear(); for (const k of Object.keys(dateiIds)) delete dateiIds[k]; };

  async function api(url, opt = {}) {
    if (!hatZeichen()) throw SRT.fehler('anmelden');
    const r = await hole(url, Object.assign({}, opt, { headers: Object.assign({ Authorization: 'Bearer ' + zeichen }, opt.headers || {}) }));
    if (r.status === 401) { vergissZeichen(); SRT.los('ablage'); throw SRT.fehler('anmelden'); }
    if (r.status === 404) throw SRT.fehler('fehlt');
    if (!r.ok) throw SRT.fehler('google', { status: r.status });
    return r;
  }
  async function suche(bedingung, felder, ordnung) {
    const alle = [];
    let seite = '';
    do {
      const r = await api(DA + '?pageSize=1000&spaces=drive&orderBy=' + encodeURIComponent(ordnung || 'createdTime') + '&q=' + encodeURIComponent(bedingung) +
        '&fields=' + encodeURIComponent('nextPageToken,files(' + (felder || 'id,name,modifiedTime') + ')') + (seite ? '&pageToken=' + encodeURIComponent(seite) : ''));
      const j = await r.json();
      alle.push(...(j.files || []));
      seite = j.nextPageToken || '';
    } while (seite);
    return alle;
  }
  /* Einen Ordner finden (nie anlegen). Gibt es mehrere mit dem Namen, gilt der aelteste. Fehlt er: Fehler 'ablage_fehlt'. */
  function ordnerSuchen(name, eltern) {
    return suche(`name = '${q(name)}' and mimeType = '${ORDNER}' and '${eltern}' in parents and trashed = false`, 'id,name,createdTime', 'createdTime').then(f => {
      if (!f.length) throw SRT.fehler('ablage_fehlt');
      return f.reduce((a, b) => String(b.createdTime || '') < String(a.createdTime || '') ? b : a).id;
    });
  }
  function ordnerId(unter) {
    const merke = (k, fn) => {
      if (!ordner.has(k)) { const p = fn(); ordner.set(k, p); p.catch(() => { if (ordner.get(k) === p) ordner.delete(k); }); }
      return ordner.get(k);
    };
    return merke(unter, async () => ordnerSuchen(unter, await merke('', () => ordnerSuchen(OBER, 'root'))));
  }
  /* Ist ein gemerkter Ordner verschwunden, einmal neu suchen */
  async function mitOrdner(unter, fn) {
    const oid = await ordnerId(unter);
    try { return await fn(oid); }
    catch (e) {
      if (e.art !== 'fehlt' || e.datei) throw e;
      vergissOrdner();
      const neu = await ordnerId(unter);
      if (neu === oid) throw e;
      return fn(neu);
    }
  }
  /* Datei ueber den Namen finden. Gibt es den Namen doppelt, gilt die zuletzt geaenderte. */
  async function dateiId(unter, name, oid) {
    const m = dateiIds[unter] = dateiIds[unter] || new Map();
    if (m.has(name)) return m.get(name);
    const f = await suche(`name = '${q(name)}' and '${oid}' in parents and trashed = false`, 'id,name,modifiedTime', 'modifiedTime desc');
    if (!f.length) return null;
    const id = f.reduce((a, b) => String(b.modifiedTime || '') > String(a.modifiedTime || '') ? b : a).id;
    m.set(name, id);
    return id;
  }
  /* Vor dem Weiterleiten kurz pruefen, ob Google erreichbar ist. Sonst stuende man ohne Netz vor einer Fehlerseite. */
  async function erreichbar() {
    const halt = new AbortController(), uhr = setTimeout(() => halt.abort(), 6000);
    try { await fetch(NETZPROBE, { mode: 'no-cors', cache: 'no-store', signal: halt.signal }); }
    catch (e) { throw SRT.fehler('netz'); }
    finally { clearTimeout(uhr); }
  }

  const Drive = {
    art: 'drive',
    /* ok | netz | anmelden | einrichten */
    zustand: () => !clientId() ? 'einrichten' : navigator.onLine === false ? 'netz' : hatZeichen() ? 'ok' : 'anmelden',
    angemeldet: hatZeichen,
    /* Ergebnis der Rueckkehr von der Anmeldung in diesem Seitenaufruf: {ok: true} | {fehler: still|abbruch|state|recht|google} | null */
    rueckkehr: () => { const r = rueck; rueck = null; return r; },
    /* Lohnt ein stiller Versuch (ohne Anmeldeseite)? Nicht mehr, wenn er in diesem Tab schon gescheitert ist. */
    stillGeht: () => !tab.hol(M_STILL),

    /* Zur Anmeldung bei Google weiterleiten. Die Seite wird dabei verlassen; nach der Rueckkehr startet die App neu
       und findet das Zeichen. still = Google soll nichts fragen (klappt, wenn dort noch alles gilt), sonst kommt ein Fehler zurueck. */
    async anmelden(still) {
      if (!clientId()) throw SRT.fehler('einrichten');
      if (hatZeichen()) return true;
      if (navigator.onLine === false) throw SRT.fehler('netz');
      await erreichbar();
      const state = SRT.zufallHex(16);
      tab.setz(M_ANFRAGE, { state, still: !!still, zeit: Date.now() });
      const p = new URLSearchParams({ client_id: clientId(), redirect_uri: hier, response_type: 'token', scope: RECHT, state });
      if (still) p.set('prompt', 'none');
      location.assign(ANMELDEN + '?' + p);
      /* Kommt jemand mit "Zurueck" auf die noch lebende Seite, gilt das als abgebrochen */
      return new Promise((_, nein) => window.addEventListener('pageshow', () => nein(SRT.fehler('abbruch')), { once: true }));
    },
    async abmelden() {
      vergissZeichen(); vergissOrdner();
      tab.setz(M_STILL, 1);                 // nach dem Abmelden immer die richtige Anmeldeseite zeigen
      await SRT.speicher.eSetz('googleAn', false);
      SRT.los('ablage');
    },

    liste: (unter, seit) => mitOrdner(unter, async oid => {
      const f = await suche(`'${oid}' in parents and trashed = false and mimeType != '${ORDNER}'` + (seit ? ` and modifiedTime > '${q(seit)}'` : ''));
      const m = dateiIds[unter] = dateiIds[unter] || new Map();
      if (!seit) m.clear();
      const namen = new Map();   // doppelte Namen: die zuletzt geaenderte Datei gilt
      for (const x of f) { const a = namen.get(x.name); if (!a || a.modifiedTime < x.modifiedTime) namen.set(x.name, x); }
      for (const x of namen.values()) m.set(x.name, x.id);
      return [...namen.values()].map(x => ({ name: x.name, geaendert: x.modifiedTime }));
    }),
    lade: (unter, name) => mitOrdner(unter, async oid => {
      const id = await dateiId(unter, name, oid);
      if (!id) throw SRT.fehler('fehlt', { datei: true });
      try { return new Uint8Array(await (await api(DA + '/' + id + '?alt=media')).arrayBuffer()); }
      catch (e) { if (e.art === 'fehlt') { dateiIds[unter].delete(name); e.datei = true; } throw e; }
    }),
    /* neu = true: die Datei gibt es sicher noch nicht (spart eine Nachfrage) */
    schreibe: (unter, name, daten, neu) => mitOrdner(unter, async oid => {
      const bytes = nurSrt1(daten);
      const id = neu ? null : await dateiId(unter, name, oid);
      if (id) {
        try {
          await api(DU + '/' + id + '?uploadType=media&fields=id', { method: 'PATCH', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes });
          return;
        } catch (e) { if (e.art !== 'fehlt') throw e; dateiIds[unter].delete(name); }   // Datei inzwischen weg: neu anlegen
      }
      const grenze = 'srt' + SRT.zufallHex(12);
      const koerper = new Blob([
        `--${grenze}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [oid] })}\r\n--${grenze}\r\nContent-Type: application/octet-stream\r\n\r\n`,
        bytes, `\r\n--${grenze}--`]);
      const r = await api(DU + '?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + grenze }, body: koerper });
      (dateiIds[unter] = dateiIds[unter] || new Map()).set(name, (await r.json()).id);
    }),
    loesche: (unter, name) => mitOrdner(unter, async oid => {
      const id = await dateiId(unter, name, oid);
      if (!id) return;
      try { await api(DA + '/' + id, { method: 'DELETE' }); } catch (e) { if (e.art !== 'fehlt') throw e; }
      dateiIds[unter].delete(name);
    })
  };

  SRT.ablage = SRT.test && !nachbau ? Test : Drive;
})();

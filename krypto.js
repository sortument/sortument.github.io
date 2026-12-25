/* Sortument – Verschluesselung im Format SRT1.
   Datei = "SRT1" + Schluessel-Nummer (1 Byte) + Nonce (12 Bytes) + Geheimtext mit 16-Byte-Tag. AES-256-GCM.
   Zusatzdaten (AAD) = die ersten 5 Bytes.
   Koppel-Text = SORTUMENT1:<Nummer>:<Schluessel base64url ohne =>:<Pruefzeichen>
   Pruefzeichen = die ersten 6 Hex-Zeichen von SHA-256 ueber alles vor dem letzten Doppelpunkt.
   Der Schluessel wird sofort als nicht auslesbarer WebCrypto-Schluessel abgelegt und nie angezeigt oder geloggt. */
(() => {
  'use strict';
  const SRT = window.SRT;
  const KOPF = [0x53, 0x52, 0x54, 0x31]; // S R T 1
  const bekannt = new Map();             // Nummer -> CryptoKey (der gueltige Schluessel dieser Nummer)
  const alte = new Map();                // Nummer -> [CryptoKey ...] abgeloeste Schluessel mit derselben Nummer, nur noch zum Lesen
  let aktuell = 0;

  function b64urlZuBytes(s) {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
    const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  const alsBytes = d => d instanceof Uint8Array ? d : new Uint8Array(d);
  const sauber = t => String(t || '').replace(/\s+/g, '');

  async function pruefzeichen(vorn) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(vorn)));
    return Array.from(h.subarray(0, 3), b => b.toString(16).padStart(2, '0')).join('');
  }
  /* Koppel-Text zerlegen und pruefen. Fehler-Arten: koppel_form (kein Koppel-Text), koppel_ohne_pruef (alte Form ohne Pruefzeichen),
     koppel_tippfehler (Pruefzeichen stimmt nicht). */
  async function lies(text) {
    const t = sauber(text);
    const m = /^SORTUMENT1:(\d{1,3}):([A-Za-z0-9_-]{43})(?::([0-9A-Za-z]*))?$/i.exec(t);
    if (!m) throw SRT.fehler(/^SORTUMENT1:\d{1,3}:[A-Za-z0-9_-]{30,60}(:|$)/i.test(t) ? 'koppel_tippfehler' : 'koppel_form');
    if (!m[3]) throw SRT.fehler('koppel_ohne_pruef');
    const nr = +m[1];
    if (m[3].toLowerCase() !== await pruefzeichen('SORTUMENT1:' + m[1] + ':' + m[2])) throw SRT.fehler('koppel_tippfehler');
    if (nr < 1 || nr > 255) throw SRT.fehler('koppel_form');
    let roh;
    try { roh = b64urlZuBytes(m[2]); } catch (e) { throw SRT.fehler('koppel_form'); }
    if (roh.length !== 32) { roh.fill(0); throw SRT.fehler('koppel_form'); }
    return { nr, roh };
  }

  async function packe(key, nr, daten) {
    const klar = alsBytes(daten);
    const kopf = new Uint8Array([...KOPF, nr]);
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const geheim = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: kopf }, key, klar));
    const aus = new Uint8Array(17 + geheim.length);
    aus.set(kopf, 0); aus.set(nonce, 5); aus.set(geheim, 17);
    return aus;
  }
  const entpacke = async (key, d) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(5, 17), additionalData: d.subarray(0, 5) }, key, d.subarray(17)));
  /* Sind zwei Schluessel gleich? Auslesen geht nicht, also: mit dem einen ein paar Bytes verpacken, mit dem anderen oeffnen. */
  async function gleich(a, b) {
    try { await entpacke(b, await packe(a, 1, new Uint8Array(8))); return true; } catch (e) { return false; }
  }

  const K = SRT.krypto = {
    gekoppelt: () => aktuell > 0 && bekannt.has(aktuell),
    nummer: () => aktuell,

    /* Beim Start: Schluessel aus dem Handy-Speicher holen */
    async laden() {
      bekannt.clear(); alte.clear();
      for (const s of await SRT.speicher.alle('schluessel')) {
        if (typeof s.nr === 'number') bekannt.set(s.nr, s.key);
        else if (s.fuer) { if (!alte.has(s.fuer)) alte.set(s.fuer, []); alte.get(s.fuer).push(s.key); }
      }
      aktuell = await SRT.speicher.e('schluesselNr', 0);
      if (!bekannt.has(aktuell)) aktuell = 0;
    },

    /* Sieht der Text nach einem Koppel-Text aus? (fuer den QR-Leser; geprueft wird erst beim Koppeln) */
    istKoppeltext: t => /^SORTUMENT1:\d{1,3}:[A-Za-z0-9_-]{30,60}(:[0-9A-Za-z]*)?$/i.test(sauber(t)),
    pruefzeichen,

    /* Koppel-Text annehmen. Gibt es zu der Nummer schon einen ANDEREN Schluessel, wird nur mit ersetzen = true getauscht
       (sonst Fehler 'schluessel_anders'). Der abgeloeste Schluessel bleibt zum Lesen im Handy. */
    async koppeln(text, opt) {
      const { nr, roh } = await lies(text);
      let key;
      try { key = await crypto.subtle.importKey('raw', roh, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }
      finally { roh.fill(0); }
      const vorher = bekannt.get(nr);
      const anders = !!vorher && !(await gleich(vorher, key));
      if (anders && !(opt && opt.ersetzen)) throw SRT.fehler('schluessel_anders', { nr });
      if (anders) {
        await SRT.speicher.rutsch('schluessel', true, f => { f.put({ nr: `alt:${nr}:${Date.now()}`, fuer: nr, key: vorher }); f.put({ nr, key }); });
        if (!alte.has(nr)) alte.set(nr, []);
        alte.get(nr).unshift(vorher);
      } else if (!vorher) await SRT.speicher.setz('schluessel', { nr, key });
      await SRT.speicher.eSetz('schluesselNr', nr);
      if (anders || !vorher) bekannt.set(nr, key);
      aktuell = nr;
      return { nr, ersetzt: anders };
    },

    async verschluessle(daten) {
      const key = bekannt.get(aktuell);
      if (!key) throw SRT.fehler('nicht_gekoppelt');
      return packe(key, aktuell, daten);
    },

    /* Oeffnen. Gibt { klar, alt } zurueck: alt = true heisst, nur ein abgeloester Schluessel hat gepasst
       oder die Datei traegt nicht die Nummer des gueltigen Schluessels. */
    async oeffne(daten) {
      const d = alsBytes(daten);
      if (d.length < 33 || KOPF.some((b, i) => d[i] !== b)) throw SRT.fehler('kein_srt1');
      const key = bekannt.get(d[4]), reihe = [key, ...(alte.get(d[4]) || [])].filter(Boolean);
      if (!reihe.length) throw SRT.fehler('anderer_schluessel');
      for (const k of reihe) {
        try { return { klar: await entpacke(k, d), alt: k !== key || d[4] !== aktuell }; } catch (e) { /* naechsten versuchen */ }
      }
      throw SRT.fehler('nicht_lesbar');
    },
    entschluessle: async daten => (await K.oeffne(daten)).klar,

    verschluessleJson: obj => K.verschluessle(new TextEncoder().encode(JSON.stringify(obj))),
    entschluessleJson: async daten => JSON.parse(new TextDecoder().decode(await K.entschluessle(daten)))
  };
})();

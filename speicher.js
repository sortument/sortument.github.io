/* Sortument – Speicher im Handy (IndexedDB).
   Faecher:
     einst      kleine Einstellungen {k, w}           (Geraetename, letzter Abgleich ...; nichts Geheimes im Klartext)
     schluessel {nr, key}                             WebCrypto-Schluessel, nicht auslesbar (abgeloeste: nr = "alt:...", fuer = Nummer)
     dok        {id, stand, geaendert, daten}         Dokument-Satz, daten = SRT1-Bytes
     bild       name -> SRT1-Bytes                    Vorschau v_<id> und Seiten s_<id>_<nn>
     bildstand  {name, id, geaendert, fehlt}          was von den Bildern schon da ist
     warte      {k, id, typ, ...}                     Warteschlange: eigene Aufnahmen, alles verschluesselt */
(() => {
  'use strict';
  const SRT = window.SRT;
  let db = null;

  function oeffnen() {
    if (db) return Promise.resolve(db);
    return new Promise((ok, nein) => {
      const a = indexedDB.open(SRT.test ? 'sortument-test' : 'sortument', 1);   // Test und echt liegen getrennt
      a.onupgradeneeded = () => {
        const d = a.result;
        d.createObjectStore('einst', { keyPath: 'k' });
        d.createObjectStore('schluessel', { keyPath: 'nr' });
        d.createObjectStore('dok', { keyPath: 'id' });
        d.createObjectStore('bild');
        d.createObjectStore('bildstand', { keyPath: 'name' }).createIndex('id', 'id');
        d.createObjectStore('warte', { keyPath: 'k' }).createIndex('id', 'id');
      };
      a.onsuccess = () => { db = a.result; db.onversionchange = () => { db.close(); db = null; }; ok(db); };
      a.onerror = () => nein(SRT.fehler('speicher'));
      a.onblocked = () => nein(SRT.fehler('speicher'));
    });
  }
  const frage = r => new Promise((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error || SRT.fehler('speicher')); });
  /* Mehrere Schritte in einem Rutsch. fn bekommt die Faecher und darf nur Anfragen stellen. */
  async function rutsch(faecher, schreiben, fn) {
    const d = await oeffnen();
    return new Promise((ok, nein) => {
      const t = d.transaction(faecher, schreiben ? 'readwrite' : 'readonly');
      let erg;
      t.oncomplete = () => ok(erg);
      t.onerror = t.onabort = () => nein(t.error && t.error.name === 'QuotaExceededError' ? SRT.fehler('voll') : (t.error || SRT.fehler('speicher')));
      erg = fn(...[].concat(faecher).map(f => t.objectStore(f)));
    });
  }

  const S = SRT.speicher = {
    oeffnen,
    hol: async (fach, k) => frage((await oeffnen()).transaction(fach).objectStore(fach).get(k)),
    alle: async fach => frage((await oeffnen()).transaction(fach).objectStore(fach).getAll()),
    namen: async fach => frage((await oeffnen()).transaction(fach).objectStore(fach).getAllKeys()),
    ausIndex: async (fach, index, wert) => frage((await oeffnen()).transaction(fach).objectStore(fach).index(index).getAll(wert)),
    /* alle Saetze, deren Name zwischen von und bis liegt (z. B. nur die kleinen Begleitsaetze 'd:...') */
    bereich: async (fach, von, bis) => frage((await oeffnen()).transaction(fach).objectStore(fach).getAll(IDBKeyRange.bound(von, bis))),
    namenAusIndex: async (fach, index, wert) => frage((await oeffnen()).transaction(fach).objectStore(fach).index(index).getAllKeys(wert)),
    /* Ein Fach Satz fuer Satz durchgehen, ohne alles auf einmal in den Arbeitsspeicher zu holen */
    jeder: async (fach, fn) => {
      const d = await oeffnen();
      return new Promise((ok, nein) => {
        const r = d.transaction(fach).objectStore(fach).openCursor();
        r.onsuccess = () => { const c = r.result; if (!c) return ok(); fn(c.value); c.continue(); };
        r.onerror = () => nein(r.error || SRT.fehler('speicher'));
      });
    },
    setz: (fach, wert, k) => rutsch(fach, true, f => { k === undefined ? f.put(wert) : f.put(wert, k); }),
    weg: (fach, k) => rutsch(fach, true, f => { f.delete(k); }),
    rutsch,
    /* kleine Einstellungen */
    e: async (k, sonst) => { const r = await S.hol('einst', k); return r ? r.w : sonst; },
    eSetz: (k, w) => S.setz('einst', { k, w }),
    /* Bild samt Vermerk in einem Rutsch */
    bildSetz: (name, id, geaendert, daten) => rutsch(['bild', 'bildstand'], true, (b, s) => { b.put(daten, name); s.put({ name, id, geaendert }); }),
    bildFehlt: (name, id) => S.setz('bildstand', { name, id, geaendert: null, fehlt: Date.now() }),
    /* Dokument mit allen Bildern loeschen */
    dokWeg: async id => {
      const namen = (await S.ausIndex('bildstand', 'id', id)).map(x => x.name);
      await rutsch(['dok', 'bild', 'bildstand'], true, (d, b, s) => { d.delete(id); for (const n of namen) { b.delete(n); s.delete(n); } });
    },
    /* Belegter Platz und Zusage von Android */
    platz: async () => {
      const erg = { belegt: null, frei: null, dauerhaft: null };
      try {
        if (navigator.storage && navigator.storage.estimate) { const s = await navigator.storage.estimate(); erg.belegt = s.usage || 0; erg.frei = s.quota || 0; }
        if (navigator.storage && navigator.storage.persisted) erg.dauerhaft = await navigator.storage.persisted();
      } catch (e) { /* dann eben ohne Zahlen */ }
      return erg;
    },
    dauerhaftAnfragen: async () => {
      try { return !!(navigator.storage && navigator.storage.persist && await navigator.storage.persist()); } catch (e) { return false; }
    }
  };
})();

/* Sortument – Bestand, Hochladen und Abgleich.
   - Bestand: alle Dokument-Saetze liegen verschluesselt im Handy und werden beim Start in den Arbeitsspeicher entschluesselt.
   - Warteschlange: eigene Aufnahmen. Erst alle Seiten hochladen, zuletzt der Lieferschein. Uebersteht Schliessen und Funkloch.
     Die verschluesselten Seiten bleiben nach dem Hochladen im Handy, bis der PC das Dokument fertig hat (d_<id> ist angekommen).
     Hoechstens 60 Seiten je Dokument.
   - Abgleich: neue und geaenderte Saetze holen, verschwundene loeschen, Vorschau und Seiten im Hintergrund nachladen.
   Nachrichten: 'doks' (Bestand anders), 'wartend' (Warteschlange anders), 'stand' (Abgleich-Anzeige), 'bild' (ein Bild ist da). */
(() => {
  'use strict';
  const SRT = window.SRT;
  const S = SRT.speicher, K = SRT.krypto;
  const A = () => SRT.ablage;
  const NAME = /^([dsv])_(d[0-9a-f]{8,32})(?:_(\d\d))?\.enc$/;
  const zwei = n => String(n).padStart(2, '0');
  const MAX_SEITEN = 60;

  const doks = new Map();          // Kennung -> Dokument-Satz
  const dokStand = new Map();      // Kennung -> geaendert (Zeit der Datei in der Ablage)
  let wartend = [];                // eigene Aufnahmen: {id, status, seiten, oben, erstellt, aufgenommen, ordner, geraet, angefangen, alt}
  let unlesbar = [];               // Aufnahmen, die sich mit dem Schluessel im Handy nicht oeffnen lassen: {id, erstellt}
  const fern = new Map();          // Bild-Name -> geaendert, aus den Listen der Ablage
  const stand = { zeit: 0, laeuft: false, fehler: null, bilderOffen: 0, hinweis: null };

  /* ================= Start ================= */
  async function laden() {
    hochHalt = true;                                   // ein laufendes Hochladen erst zu Ende kommen lassen
    while (hochLaeuft || umzugLaeuft) await SRT.warte(60);
    hochHalt = false;
    doks.clear(); dokStand.clear(); wartend = []; unlesbar = [];
    stand.zeit = await S.e('abgleichZeit', 0);
    const saetze = await S.alle('dok');
    await Promise.all(saetze.map(async r => {
      try { doks.set(r.id, await K.entschluessleJson(r.daten)); dokStand.set(r.id, r.geaendert); }
      catch (e) { /* mit diesem Schluessel nicht lesbar: beim naechsten Abgleich neu holen */ }
    }));
    for (const r of await S.bereich('warte', 'd:', 'd:\uffff')) {   // nur die kleinen Begleitsaetze, nicht die Seiten
      try {
        const { klar, alt } = await K.oeffne(r.daten);
        const w = Object.assign(JSON.parse(new TextDecoder().decode(klar)), { id: r.id, status: r.status, erstellt: r.erstellt, alt });
        if (w.status === 'aufnahme') { w.status = 'bereit'; if (!alt) await merke(w); }   // App wurde mitten in der Runde geschlossen
        wartend.push(w);
      } catch (e) { unlesbar.push({ id: r.id, erstellt: r.erstellt }); }   // nicht stumm ueberspringen: die Oberflaeche zeigt sie an
    }
    wartend.sort((a, b) => a.erstellt - b.erstellt);
    unlesbar.sort((a, b) => a.erstellt - b.erstellt);
    if (wartend.some(w => w.alt)) umziehen();
  }

  /* Nach einem Schluesselwechsel: wartende Aufnahmen, die noch mit einem frueheren Schluessel verpackt sind,
     mit dem gueltigen Schluessel neu verpacken und noch einmal hochladen. Erst die Seiten, zuletzt der Begleitsatz:
     Bricht es mittendrin ab, geht es beim naechsten Start an derselben Stelle weiter. */
  let umzugLaeuft = false;
  async function umziehen() {
    if (umzugLaeuft) return;
    umzugLaeuft = true;
    try {
      for (const w of wartend.filter(x => x.alt)) {
        for (const k of await S.namenAusIndex('warte', 'id', w.id)) {
          if (hochHalt) return;
          const x = await S.hol('warte', k);
          if (!x || x.typ === 'dok') continue;
          const { klar, alt } = await K.oeffne(x.daten);
          if (alt) { x.daten = await K.verschluessle(klar); await S.setz('warte', x); }
        }
        w.oben = []; w.obenSeit = null;
        if (w.status === 'oben') w.status = 'bereit';
        w.alt = false;
        await merke(w);
      }
    } catch (e) { SRT.melde('umzug', e); }
    finally { umzugLaeuft = false; SRT.los('wartend'); if (!hochHalt) hochladen(); }
  }

  /* ================= Warteschlange: eigene Aufnahmen ================= */
  /* Begleitsatz einer Aufnahme (liegt verschluesselt im Handy). bytes = Platz, den Seiten und Vorschau belegen. */
  const begleit = w => ({ seiten: w.seiten, oben: w.oben, aufgenommen: w.aufgenommen, ordner: w.ordner, geraet: w.geraet, angefangen: !!w.angefangen, obenSeit: w.obenSeit || null, bytes: w.bytes || 0 });
  async function merke(w) {
    const daten = await K.verschluessleJson(begleit(w));
    await S.setz('warte', { k: 'd:' + w.id, id: w.id, typ: 'dok', status: w.status, erstellt: w.erstellt, daten });
  }
  async function vergiss(w) {
    const k = await S.namenAusIndex('warte', 'id', w.id);
    await S.rutsch('warte', true, f => { for (const x of k) f.delete(x); });
    wartend = wartend.filter(x => x !== w);
    unlesbar = unlesbar.filter(x => x !== w);
    vorschauWeg(w.id);
  }
  /* Nicht lesbare Aufnahmen endgueltig aus dem Handy nehmen (nur nach ausdruecklicher Frage in den Einstellungen) */
  async function unlesbareWeg() {
    for (const u of unlesbar.slice()) await vergiss(u);
    SRT.los('wartend');
  }
  /* Was liegt an eigenen Aufnahmen noch im Handy? Fuer die Einstellungen. */
  async function warteInfo() {
    const erg = { aufPc: 0, aufPcSeiten: 0, hoch: 0, hochSeiten: 0, unlesbar: unlesbar.length, bytes: 0 };
    for (const w of wartend) {
      if (w.seiten < 1) continue;
      erg.bytes += w.bytes || 0;
      if (w.status === 'oben') { erg.aufPc++; erg.aufPcSeiten += w.seiten; } else { erg.hoch++; erg.hochSeiten += w.seiten; }
    }
    /* nicht lesbare Aufnahmen: Groesse einzeln nachmessen (kommt selten vor) */
    for (const u of unlesbar) for (const k of await S.namenAusIndex('warte', 'id', u.id)) { const x = await S.hol('warte', k); erg.bytes += (x && x.daten && x.daten.length) || 0; }
    return erg;
  }
  /* Was haengt am Schluessel mit dieser Nummer? Fuer die Frage beim Neu-Koppeln. */
  async function mitNummer(nr) {
    let dokZahl = 0, aufnahmen = 0;
    await S.jeder('dok', x => { if (x.daten && x.daten[4] === nr) dokZahl++; });
    for (const x of await S.bereich('warte', 'd:', 'd:\uffff')) if (x.daten && x.daten[4] === nr) aufnahmen++;
    return { doks: dokZahl, aufnahmen };
  }
  function neuesDok(ordner, geraet) {
    return { id: 'd' + SRT.zufallHex(8), status: 'aufnahme', seiten: 0, oben: [], erstellt: Date.now(), aufgenommen: SRT.jetztIso(), ordner: ordner || null, geraet: geraet || 'Handy' };
  }
  /* Seite sofort verschluesseln und ablegen */
  async function seiteDazu(w, jpeg, vorschauBlob) {
    const nr = w.seiten + 1;
    if (nr > MAX_SEITEN) throw SRT.fehler('dok_voll');
    const daten = await K.verschluessle(jpeg);
    const klein = nr === 1 && vorschauBlob ? await K.verschluessle(await vorschauBlob.arrayBuffer()) : null;
    const dazu = daten.length + (klein ? klein.length : 0);
    w.seiten = nr; w.bytes = (w.bytes || 0) + dazu;
    const satz = await K.verschluessleJson(begleit(w));
    await S.rutsch('warte', true, f => {
      f.put({ k: `s:${w.id}:${zwei(nr)}`, id: w.id, typ: 'seite', nr, daten });
      if (klein) f.put({ k: 'v:' + w.id, id: w.id, typ: 'vorschau', daten: klein });
      f.put({ k: 'd:' + w.id, id: w.id, typ: 'dok', status: w.status, erstellt: w.erstellt, daten: satz });
    }).catch(e => { w.seiten = nr - 1; w.bytes -= dazu; throw e; });
    if (!wartend.includes(w)) wartend.push(w);
    return nr;
  }
  /* Letzte Seite verwerfen ("Nochmal") */
  async function seiteWeg(w) {
    if (w.seiten < 1 || w.status !== 'aufnahme') return;
    const nr = w.seiten;
    const weg = [await S.hol('warte', `s:${w.id}:${zwei(nr)}`), nr === 1 ? await S.hol('warte', 'v:' + w.id) : null];
    w.seiten = nr - 1;
    w.bytes = Math.max(0, (w.bytes || 0) - weg.reduce((n, x) => n + ((x && x.daten && x.daten.length) || 0), 0));
    await S.rutsch('warte', true, f => { f.delete(`s:${w.id}:${zwei(nr)}`); if (nr === 1) f.delete('v:' + w.id); });
    if (nr === 1) vorschauWeg(w.id);
    if (w.seiten > 0) await merke(w); else await S.weg('warte', 'd:' + w.id);
  }
  /* Dokument abschliessen: ab jetzt darf es hochgeladen werden */
  async function dokFertig(w) {
    if (!w || w.status !== 'aufnahme') return;
    if (w.seiten < 1) { wartend = wartend.filter(x => x !== w); await S.weg('warte', 'd:' + w.id); return; }
    w.status = 'bereit';
    await merke(w);
    SRT.los('wartend');
    hochladen();
  }

  /* ================= Hochladen ================= */
  const PAUSEN = [5000, 15000, 45000, 120000, 300000];
  let hochLaeuft = false, hochNochmal = false, hochUhr = null, hochVersuch = 0, hochHalt = false, hochGrund = null;
  function hochSpaeter() {
    clearTimeout(hochUhr);
    hochUhr = setTimeout(hochladen, PAUSEN[Math.min(hochVersuch++, PAUSEN.length - 1)]);
  }
  async function hochladen() {
    if (hochLaeuft) { hochNochmal = true; return; }
    if (hochHalt || !K.gekoppelt() || !wartend.some(w => w.status === 'bereit' && !w.alt)) return;
    clearTimeout(hochUhr);
    if (A().zustand() !== 'ok') { if (A().zustand() === 'netz') hochSpaeter(); SRT.los('wartend'); return; }
    hochLaeuft = true;
    let etwas = false;
    try {
      for (const w of wartend.filter(x => x.status === 'bereit' && !x.alt)) {
        const neu = !w.angefangen;
        if (neu) { w.angefangen = true; await merke(w); }
        for (let nr = 1; nr <= w.seiten; nr++) {
          if (hochHalt) return;
          if (w.oben.includes(nr)) continue;
          const s = await S.hol('warte', `s:${w.id}:${zwei(nr)}`);
          if (!s) { w.status = 'fehler'; await merke(w); break; }
          w.laedt = nr; SRT.los('wartend');
          await A().schreibe('eingang', `e_${w.id}_${zwei(nr)}.enc`, s.daten, neu);
          w.oben.push(nr);
          await merke(w);   // die Seite selbst bleibt im Handy, bis der PC das Dokument fertig hat
          etwas = true;
        }
        w.laedt = 0;
        if (w.status !== 'bereit') continue;
        /* Zuletzt der Lieferschein (Reihenfolge der Felder wie im Bauplan) */
        const schein = { v: 1, id: w.id, seiten: w.seiten, aufgenommen: w.aufgenommen, geraet: w.geraet, quelle: 'foto', ordner: w.ordner || null };
        await A().schreibe('eingang', `e_${w.id}.fertig.enc`, await K.verschluessleJson(schein), neu);
        w.status = 'oben'; w.obenSeit = Date.now();
        await merke(w);
        etwas = true;
        SRT.los('wartend');
      }
      hochVersuch = 0; hochGrund = null;
    } catch (e) {
      SRT.melde('hochladen', e);
      for (const w of wartend) w.laedt = 0;
      hochGrund = e.art || 'fehler';
      if (e.art === 'ablage_fehlt') { stand.fehler = 'ablage_fehlt'; SRT.los('stand'); }
      if (e.art !== 'anmelden' && e.art !== 'einrichten') hochSpaeter();
    } finally {
      hochLaeuft = false;
      SRT.los('wartend');
      if (hochHalt) hochNochmal = false;
      else if (hochNochmal) { hochNochmal = false; hochladen(); }
      else if (etwas) abgleichBald(4000);
    }
  }

  /* ================= Abgleich ================= */
  let abLaeuft = null, abUhr = null, ersterLauf = true;   // der erste Abgleich nach dem Oeffnen holt immer die ganze Liste
  function abgleichBald(ms) { clearTimeout(abUhr); abUhr = setTimeout(() => abgleichen(), ms); }
  function abgleichen(opt) { return abLaeuft || (abLaeuft = abgleich(opt || {}).finally(() => { abLaeuft = null; })); }

  async function abgleich(opt) {
    if (!K.gekoppelt()) return false;
    const z = A().zustand();
    if (z !== 'ok') { stand.fehler = z; SRT.los('stand'); return false; }
    stand.laeuft = true; stand.fehler = null; SRT.los('stand');
    let anders = false;
    try {
      let seit = await S.e('abgleichSeit', null);
      const voll = !!opt.voll || ersterLauf || !seit || Date.now() - await S.e('vollZeit', 0) > 10 * 60000;
      const liste = await A().liste('dok', voll ? null : seit);
      const saetze = new Map(), bilder = [];
      for (const x of liste) {
        const m = NAME.exec(x.name);
        if (!m) continue;
        if (!seit || x.geaendert > seit) seit = x.geaendert;
        if (m[1] === 'd' && !m[3]) saetze.set(m[2], x.geaendert);
        else if ((m[1] === 's' && m[3]) || (m[1] === 'v' && !m[3])) { bilder.push([x.name, m[2], x.geaendert]); fern.set(x.name, x.geaendert); }
      }
      /* neue und geaenderte Saetze */
      let unlesbar = 0;
      const holen = [...saetze].filter(([id, g]) => dokStand.get(id) !== g);
      await inBahnen(holen, 4, async ([id, g]) => {
        let roh, satz;
        try { roh = await A().lade('dok', `d_${id}.enc`); }
        catch (e) { if (e.art === 'fehlt') return; throw e; }
        try { satz = await K.entschluessleJson(roh); } catch (e) { unlesbar++; return; }
        if (!satz || satz.id !== id) { unlesbar++; return; }
        const alt = doks.get(id);
        if (!alt || !alt.stand || !satz.stand || satz.stand >= alt.stand) {
          await S.setz('dok', { id, stand: satz.stand || null, geaendert: g, daten: roh });
          doks.set(id, satz); anders = true;
        }
        dokStand.set(id, g);
      });
      /* Bilder, die sich in der Ablage geaendert haben, neu holen lassen */
      if (bilder.length) {
        const da = new Map((await S.alle('bildstand')).map(x => [x.name, x]));
        for (const [name, id, g] of bilder) {
          const st = da.get(name);
          if (!st) continue;
          if (st.fehlt) await S.weg('bildstand', name);
          else if (st.geaendert == null) await S.setz('bildstand', { name, id, geaendert: g });
          else if (st.geaendert !== g) { await S.rutsch(['bild', 'bildstand'], true, (b, s) => { b.delete(name); s.delete(name); }); urlWeg(name); }
        }
      }
      /* verschwundene Dokumente loeschen (nur wenn die ganze Liste da ist) */
      stand.hinweis = null;
      if (voll) {
        const fehlen = [...doks.keys()].filter(id => !saetze.has(id));
        if (fehlen.length && !saetze.size && doks.size >= 5) stand.hinweis = 'leer';   // sieht nach falschem Konto aus: lieber nichts loeschen
        else for (const id of fehlen) { await S.dokWeg(id); doks.delete(id); dokStand.delete(id); anders = true; }
        await S.eSetz('vollZeit', Date.now());
        ersterLauf = false;
      }
      if (unlesbar) stand.hinweis = 'unlesbar';
      /* eigene Aufnahmen, die der PC fertig hat, aus der Warteliste nehmen */
      for (const w of wartend.filter(x => x.status === 'oben' && doks.has(x.id))) await vergiss(w);
      if (seit) await S.eSetz('abgleichSeit', new Date(new Date(seit).getTime() - 1000).toISOString());
      stand.zeit = Date.now();
      await S.eSetz('abgleichZeit', stand.zeit);
      return true;
    } catch (e) {
      SRT.melde('abgleich', e);
      stand.fehler = ['netz', 'anmelden', 'einrichten', 'ablage_fehlt'].includes(e.art) ? e.art : 'fehler';
      return false;
    } finally {
      stand.laeuft = false;
      if (anders) SRT.los('doks');
      SRT.los('wartend'); SRT.los('stand');
      if (!stand.fehler) bilderNachladen();
      if (wartend.some(w => w.status === 'oben') && document.visibilityState === 'visible') abgleichBald(45000);
    }
  }
  async function inBahnen(liste, bahnen, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(bahnen, liste.length) }, async () => { while (i < liste.length) await fn(liste[i++]); }));
  }

  /* ================= Vorschau und Seiten im Hintergrund nachladen ================= */
  let bildLaeuft = false, bildNochmal = false;
  const vorrang = [];   // Kennungen, deren Bilder zuerst kommen (das gerade offene Dokument)
  const sortTag = d => d.briefdatum || SRT.tagVonZeit(d.aufgenommen) || '';
  async function bilderNachladen(zuerst) {
    if (zuerst) { const i = vorrang.indexOf(zuerst); if (i >= 0) vorrang.splice(i, 1); vorrang.unshift(zuerst); }
    if (bildLaeuft) { bildNochmal = true; return; }
    if (!K.gekoppelt() || A().zustand() !== 'ok') return;
    bildLaeuft = true;
    try {
      const da = new Map((await S.alle('bildstand')).map(x => [x.name, x]));
      const fehltNoch = n => { const st = da.get(n); return !st || (st.fehlt && Date.now() - st.fehlt > 10 * 60000); };
      const reihe = [...doks.values()].filter(d => !d.geloescht).sort((a, b) => sortTag(b).localeCompare(sortTag(a)));
      const namenVon = d => ['v_' + d.id + '.enc', ...Array.from({ length: Math.min(+d.seiten || 0, 99) }, (_, i) => `s_${d.id}_${zwei(i + 1)}.enc`)];
      const offen = [];
      for (const d of reihe) { const n = 'v_' + d.id + '.enc'; if (fehltNoch(n)) offen.push([n, d.id]); }
      for (const d of reihe) for (const n of namenVon(d).slice(1)) if (fehltNoch(n)) offen.push([n, d.id]);
      stand.bilderOffen = offen.length; SRT.los('stand');
      let halt = false;
      const naechstes = () => {
        while (vorrang.length) {
          const i = offen.findIndex(x => x[1] === vorrang[0]);
          if (i >= 0) return offen.splice(i, 1)[0];
          vorrang.shift();
        }
        return offen.shift();
      };
      await Promise.all(Array.from({ length: 3 }, async () => {
        for (let auf; !halt && (auf = naechstes());) {
          const [name, id] = auf;
          try {
            const roh = await A().lade('dok', name);
            await K.entschluessle(roh);                       // nur pruefen, gespeichert wird verschluesselt
            await S.bildSetz(name, id, fern.get(name) || null, roh);
            urlWeg(name);
            SRT.los('bild', { name, id });
          } catch (e) {
            if (e.art === 'netz' || e.art === 'anmelden' || e.art === 'voll') { halt = true; if (e.art === 'voll') stand.hinweis = 'voll'; }
            else { try { await S.bildFehlt(name, id); } catch (x) { halt = true; } }
          }
          stand.bilderOffen = offen.length;
          if (offen.length % 5 === 0) SRT.los('stand');
        }
      }));
      if (halt) stand.bilderOffen = 0;
    } catch (e) { SRT.melde('bilder', e); stand.bilderOffen = 0; }
    finally {
      bildLaeuft = false; SRT.los('stand');
      if (bildNochmal) { bildNochmal = false; bilderNachladen(); }
    }
  }

  /* ================= Bilder fuer die Anzeige (entschluesselt nur im Arbeitsspeicher) ================= */
  const urls = new Map();   // Name -> Promise<Adresse | null>
  const sofort = new Map(); // Name -> Adresse, sobald sie fertig ist (damit die Liste beim Tippen nicht flackert)
  /* Eine Adresse erst kurz danach ungueltig machen: Ein Bild, das sie gerade erst bekommen hat, darf noch fertig laden. */
  const adresseWeg = u => { if (u) setTimeout(() => URL.revokeObjectURL(u), 4000); };
  function urlWeg(name) {
    const p = urls.get(name);
    if (!p) return;
    urls.delete(name); sofort.delete(name);
    p.then(adresseWeg);
  }
  function bildUrl(name) {
    if (urls.has(name)) { const p = urls.get(name); urls.delete(name); urls.set(name, p); return p; }
    const p = (async () => {
      try {
        const roh = await S.hol('bild', name);
        if (!roh) return null;
        return URL.createObjectURL(new Blob([await K.entschluessle(roh)], { type: 'image/jpeg' }));
      } catch (e) { return null; }
    })();
    urls.set(name, p);
    p.then(u => { if (urls.get(name) !== p) return; if (u) sofort.set(name, u); else urls.delete(name); });
    /* nicht zu viele gleichzeitig im Arbeitsspeicher halten (Seiten sind gross) */
    let kleine = 0, grosse = 0;
    for (const n of [...urls.keys()].reverse()) {
      if (n[0] === 's' ? ++grosse > 16 : ++kleine > 160) urlWeg(n);
    }
    return p;
  }
  const bildSofort = name => { if (!sofort.has(name)) return null; bildUrl(name); return sofort.get(name) || null; };
  const vorschauen = new Map();   // Kennung -> Promise<Adresse | null> fuer eigene, noch nicht sortierte Aufnahmen
  function vorschauWeg(id) { const p = vorschauen.get(id); if (p) { vorschauen.delete(id); p.then(adresseWeg); } }
  function vorschauUrl(id) {
    if (!vorschauen.has(id)) vorschauen.set(id, (async () => {
      try {
        const r = await S.hol('warte', 'v:' + id);
        return r ? URL.createObjectURL(new Blob([await K.entschluessle(r.daten)], { type: 'image/jpeg' })) : null;
      } catch (e) { return null; }
    })());
    return vorschauen.get(id);
  }

  SRT.daten = {
    MAX_SEITEN, doks, stand, wartend: () => wartend, unlesbar: () => unlesbar, sortTag,
    hochHaengt: () => hochVersuch > 0, hochGrund: () => hochVersuch > 0 ? hochGrund : null,
    laden, neuesDok, seiteDazu, seiteWeg, dokFertig, warteInfo, mitNummer, unlesbareWeg,
    hochladen, abgleichen, abgleichBald, bilderNachladen, bildUrl, bildSofort, vorschauUrl,
    ordnerNamen: () => SRT.ordnerSortiert([...doks.values()].map(d => d.ordner).concat(wartend.map(w => w.ordner)))
  };
})();

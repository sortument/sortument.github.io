/* Sortument – Suche, komplett auf dem Handy.
   - sucht in allen Feldern und im ganzen Text
   - Umlaute egal (ä = ae), Gross/Klein egal
   - mehrere Woerter: alle muessen passen
   - verzeiht Tippfehler (nur wenn ein Wort sonst gar nichts findet)
   - Treffer in Absender, Art, Kurzfassung, Alltagswoertern zaehlen mehr als im Fliesstext */
(() => {
  'use strict';
  const SRT = window.SRT;
  const GEWICHT = { absender: 10, art: 9, alltagswoerter: 8, schlagworte: 7, kurzfassung: 6, themen: 6, person: 5, ordner: 5, betrag: 4, datum: 4, frist_art: 3, geraet: 1, text: 1 };

  const norm = s => String(s == null ? '' : s).toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const woerter = s => norm(s).match(/[a-z0-9]+/g) || [];

  let ids = [];            // Platz -> Dokument-Kennung
  let wortliste = [];      // alle Woerter, die irgendwo vorkommen
  let fundstellen = [];    // gleiche Reihenfolge: [Platz, Gewicht, Platz, Gewicht, ...]
  let merk = new Map();    // Suchwort -> Ergebnis (fuer fluessiges Tippen)
  let koepfe = [];         // Platz -> die wichtigen Felder am Stueck (fuer Treffer mit mehreren Woertern hintereinander, z. B. "Ordner 1")

  function baue(doks) {
    const karte = new Map();
    ids = []; koepfe = [];
    let platz = 0;
    /* Wer "gemeinsam" ist, soll auch unter jedem einzelnen Namen gefunden werden. Die Namen kommen aus den Dokumenten selbst. */
    const alleNamen = [...new Set(doks.map(d => d.person).filter(p => typeof p === 'string' && p && p !== 'gemeinsam'))].join(' ');
    for (const d of doks) {
      ids.push(d.id);
      const eigene = new Map();
      const nimm = (wert, gewicht) => { for (const w of woerter(wert)) if ((eigene.get(w) || 0) < gewicht) eigene.set(w, gewicht); };
      nimm(d.text, GEWICHT.text);
      nimm(d.geraet, GEWICHT.geraet);
      nimm(d.frist_art, GEWICHT.frist_art);
      for (const tag of [d.briefdatum, d.frist]) if (tag) {
        nimm(SRT.datumZahl(tag), GEWICHT.datum);
        const m = +String(tag).slice(5, 7);
        if (m >= 1 && m <= 12) nimm(SRT.MONATE[m - 1], GEWICHT.datum);
      }
      if (typeof d.betrag === 'number') { nimm(d.betrag.toFixed(2), GEWICHT.betrag); nimm('euro', 1); }
      nimm(d.ordner, GEWICHT.ordner);
      nimm(d.person === 'gemeinsam' ? 'gemeinsam beide ' + alleNamen : d.person, GEWICHT.person);
      nimm((d.themen || []).join(' '), GEWICHT.themen);
      nimm(d.kurzfassung, GEWICHT.kurzfassung);
      nimm((d.schlagworte || []).join(' '), GEWICHT.schlagworte);
      nimm((d.alltagswoerter || []).join(' '), GEWICHT.alltagswoerter);
      nimm(d.art, GEWICHT.art);
      nimm(d.absender, GEWICHT.absender);
      koepfe.push(' ' + [d.ordner, d.absender, d.art, d.kurzfassung, ...(d.alltagswoerter || []), ...(d.schlagworte || []), ...(d.themen || [])].map(x => woerter(x).join(' ')).join(' | '));
      for (const [w, g] of eigene) {
        let f = karte.get(w);
        if (!f) karte.set(w, f = []);
        f.push(platz, g);
      }
      platz++;
    }
    wortliste = [...karte.keys()];
    fundstellen = [...karte.values()];
    merk = new Map();
  }

  /* Tippfehler-Abstand (vertauschte Nachbarn zaehlen als ein Fehler). Bricht ab, sobald mehr als k Fehler sicher sind.
     anfang = true: das Suchwort darf auch nur der Anfang des Wortes sein. */
  function abstand(a, b, k, anfang) {
    const la = a.length, lb = anfang ? Math.min(b.length, la + k) : b.length;
    if (!anfang && Math.abs(la - lb) > k) return k + 1;
    let vv = null, v = new Array(lb + 1), n = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) v[j] = j;
    for (let i = 1; i <= la; i++) {
      n[0] = i;
      let klein = n[0];
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= lb; j++) {
        const cb = b.charCodeAt(j - 1);
        let x = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (ca === cb ? 0 : 1));
        if (vv && i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) x = Math.min(x, vv[j - 2] + 1);
        n[j] = x;
        if (x < klein) klein = x;
      }
      if (klein > k) return k + 1;
      const t = vv || new Array(lb + 1); vv = v; v = n; n = t;
    }
    if (!anfang) return v[lb];
    let best = k + 1;
    for (let j = Math.max(0, la - k); j <= lb; j++) if (v[j] < best) best = v[j];
    return best;
  }

  /* Ein Suchwort -> Map(Platz -> [Punkte, Gewicht, gefundenes Wort]) */
  function einWort(t) {
    if (merk.has(t)) return merk.get(t);
    const erg = new Map();
    const trag = (i, guete) => {
      const f = fundstellen[i], w = wortliste[i];
      for (let j = 0; j < f.length; j += 2) {
        const p = guete * f[j + 1], a = erg.get(f[j]);
        if (!a || a[0] < p) erg.set(f[j], [p, f[j + 1], w]);
      }
    };
    const n = wortliste.length, lang = t.length, kurzeZahl = lang < 3 && /^\d+$/.test(t);
    for (let i = 0; i < n; i++) {
      const w = wortliste[i];
      if (w === t) trag(i, 1);
      else if (kurzeZahl) continue;                      // "1" soll nicht auch "12" und "186" finden
      else if (w.startsWith(t)) trag(i, 0.85);
      else if (lang >= 3 && w.length > lang && w.includes(t)) trag(i, 0.6);
    }
    /* Nichts gefunden: Tippfehler verzeihen (nicht bei Zahlen und ganz kurzen Woertern) */
    if (!erg.size && lang >= 4 && !/\d/.test(t)) {
      const k = lang >= 8 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const w = wortliste[i];
        if (w.length < lang - k) continue;
        const ganz = abstand(t, w, k, false);
        if (ganz <= k) { trag(i, ganz === 1 ? 0.55 : 0.45); continue; }
        if (lang >= 5 && w.length > lang && abstand(t, w, k, true) <= k) trag(i, 0.35);
      }
    }
    if (merk.size > 300) merk = new Map();
    merk.set(t, erg);
    return erg;
  }

  /* Suchtext -> [{id, punkte, textwort}] beste zuerst. textwort ist gesetzt, wenn ein Treffer nur im Fliesstext steht. */
  function finde(text) {
    const teile = [...new Set(woerter(text))];
    if (!teile.length) return null;
    const amStueck = teile.length > 1 ? ' ' + woerter(text).join(' ') : null;
    const je = teile.map(einWort).sort((a, b) => a.size - b.size);
    const aus = [];
    for (const [platz, erster] of je[0]) {
      let punkte = erster[0], textwort = erster[1] <= GEWICHT.text ? erster[2] : null, passt = true;
      for (let i = 1; i < je.length; i++) {
        const x = je[i].get(platz);
        if (!x) { passt = false; break; }
        punkte += x[0];
        if (!textwort && x[1] <= GEWICHT.text) textwort = x[2];
      }
      if (passt && amStueck && koepfe[platz].includes(amStueck)) punkte += 20;
      if (passt) aus.push({ id: ids[platz], punkte, textwort });
    }
    return aus.sort((a, b) => b.punkte - a.punkte);
  }

  /* Kurzer Ausschnitt aus dem Text rund um ein gefundenes Wort */
  function ausschnitt(text, wort) {
    if (!text || !wort) return '';
    const re = /[\p{L}\p{N}]+/gu;
    let m;
    while ((m = re.exec(text))) {
      if (norm(m[0]).includes(wort)) {
        /* ein paar Woerter davor, an einer Wortgrenze beginnen, damit das gefundene Wort vorn sichtbar bleibt */
        let von = Math.max(0, m.index - 16);
        if (von > 0) { const luecke = text.slice(von, m.index).search(/\s/); von = luecke >= 0 ? von + luecke + 1 : m.index; }
        const bis = Math.min(text.length, m.index + m[0].length + 44);
        return (von > 0 ? '… ' : '') + text.slice(von, bis).replace(/\s+/g, ' ').trim() + (bis < text.length ? ' …' : '');
      }
    }
    return '';
  }

  SRT.suche = { norm, woerter, baue, finde, ausschnitt, _abstand: abstand };
})();

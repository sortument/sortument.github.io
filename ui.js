/* Sortument – Oberflaeche: Liste, Filter, Suche, Dokument, Scannen, Einrichtung, Einstellungen.
   Inhalte aus Dokumenten kommen immer ueber textContent auf den Bildschirm, nie als HTML. */
(() => {
  'use strict';
  const SRT = window.SRT, { h, $, bildchen } = SRT;
  const D = SRT.daten, K = SRT.krypto, S = SRT.speicher;
  const A = () => SRT.ablage;
  const zwei = n => String(n).padStart(2, '0');
  const breit = () => matchMedia('(min-width:700px)').matches;

  const filter = { person: '', thema: '', suche: '' };
  let offenId = null, geraet = 'Handy';
  let warAn = false;   // war dieses Handy schon einmal mit Google verbunden?
  const mehr = (n, ein, viele) => n === 1 ? ein : `${n} ${viele}`;

  /* ---------- Kurze Meldung ---------- */
  let toastUhr;
  function sag(text, ms) {
    const t = $('toast');
    t.textContent = text; t.classList.add('zeigt');
    clearTimeout(toastUhr);
    toastUhr = setTimeout(() => t.classList.remove('zeigt'), ms || 2800);
  }

  /* ---------- Rueckfrage mit zwei Knoepfen. Der sichere Knopf (Abbrechen) ist der grosse. ---------- */
  function frage(titel, absaetze, ja) {
    const d = $('frage');
    $('frageTitel').textContent = titel;
    $('frageText').replaceChildren(...absaetze.map(t => h('p', { text: t })));
    $('frageJa').textContent = ja;
    return new Promise(ok => {
      const fertig = w => { d.removeEventListener('close', zu); $('frageJa').onclick = $('frageNein').onclick = null; if (d.open) d.close(); ok(w); };
      const zu = () => fertig(false);
      d.addEventListener('close', zu);
      $('frageJa').onclick = () => fertig(true);
      $('frageNein').onclick = () => fertig(false);
      d.showModal();
      d.scrollTop = 0;
      $('frageNein').focus();
    });
  }

  /* ---------- Seiten uebereinander: die Zurueck-Taste vom Handy schliesst die oberste ---------- */
  const stapel = [];
  function auf(name, zu) { stapel.push({ name, zu }); history.pushState({ srt: stapel.length }, ''); }
  function zurueck() { if (stapel.length) history.back(); }
  window.addEventListener('popstate', () => { const s = stapel.pop(); if (s) s.zu(); });

  /* ---------- Geheime Kleinigkeiten (Ordnernamen) liegen verschluesselt in den Einstellungen ---------- */
  async function geheim(k, sonst) { try { const r = await S.e(k, null); return r ? await K.entschluessleJson(r) : sonst; } catch (e) { return sonst; } }
  async function geheimSetz(k, w) { await S.eSetz(k, await K.verschluessleJson(w)); }

  /* kurzes Brummen als Rueckmeldung (nur nach einem echten Tippen, sonst meckert der Browser) */
  function brumm(ms) {
    if (!navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
    try { navigator.vibrate(ms); } catch (e) { /* egal */ }
  }

  /* ================= Liste ================= */
  /* Die Personen stehen nicht im Code. Sie kommen aus den Dokumenten: jeder Name, der dort als "person" vorkommt.
     Reihenfolge nach dem ABC; die Stelle in der Reihe bestimmt die Farbmarke. "gemeinsam" gehoert zu allen. */
  let personen = [];
  const istPerson = p => typeof p === 'string' && !!p.trim() && p !== 'gemeinsam';
  function lesePersonen() {
    personen = [...new Set([...D.doks.values()].filter(d => !d.geloescht && istPerson(d.person)).map(d => d.person))]
      .sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' }));
  }
  const personKlasse = p => p === 'gemeinsam' ? 'beide' : personen.includes(p) ? 'p' + personen.indexOf(p) % 4 : 'ohne';
  const personName = p => p === 'gemeinsam' ? (personen.length === 2 ? 'beide' : 'gemeinsam') : istPerson(p) ? p : '';
  const personLang = p => p === 'gemeinsam' ? (personen.length === 2 ? personen.join(' und ') : 'gemeinsam') : istPerson(p) ? p : 'unbekannt';
  const bildSeher = new IntersectionObserver(eintraege => {
    for (const e of eintraege) if (e.isIntersecting) fuelleBildchen(e.target);
  }, { root: $('rolle'), rootMargin: '500px 0px' });
  async function fuelleBildchen(el) {
    const u = el.dataset.bild ? await D.bildUrl(el.dataset.bild) : await D.vorschauUrl(el.dataset.eigen);
    const img = el.querySelector('img');
    if (u && img && img.getAttribute('src') !== u) { img.onload = () => img.classList.add('da'); img.src = u; }
  }

  function sichtbare() {
    let reihe = [...D.doks.values()].filter(d => !d.geloescht);
    if (filter.person) reihe = reihe.filter(d => d.person === filter.person || d.person === 'gemeinsam');
    if (filter.thema) reihe = reihe.filter(d => (d.themen || []).includes(filter.thema));
    const erg = SRT.suche.finde(filter.suche);
    if (!erg) {
      reihe.sort((a, b) => D.sortTag(b).localeCompare(D.sortTag(a)) || String(b.aufgenommen).localeCompare(String(a.aufgenommen)));
      return { reihe, treffer: null };
    }
    const erlaubt = new Set(reihe.map(d => d.id)), treffer = new Map();
    reihe = [];
    for (const e of erg) if (erlaubt.has(e.id)) { reihe.push(D.doks.get(e.id)); treffer.set(e.id, e); }
    return { reihe, treffer };
  }

  function zeile(d, i, fund) {
    const tag = d.briefdatum ? (fund ? SRT.datumZahl(d.briefdatum) : SRT.datumKurz(d.briefdatum))
      : 'Foto vom ' + SRT.datumKurz(SRT.tagVonZeit(d.aufgenommen));
    const schnipsel = fund && fund.textwort ? SRT.suche.ausschnitt(d.text, fund.textwort) : '';
    const schon = D.bildSofort(`v_${d.id}.enc`);
    return h('button', { class: 'zeile' + (d.id === offenId ? ' offen' : ''), type: 'button', data: { id: d.id }, style: i < 14 ? `--i:${i}` : null },
      h('span', { class: 'bildchen', data: { bild: `v_${d.id}.enc` } }, bildchen('blatt'), h('img', { alt: '', src: schon, class: schon ? 'da' : null })),
      h('span', { class: 'zmitte' },
        h('b', { text: d.absender || 'Unbekannter Absender' }),
        h('span', { text: (d.art || 'Dokument') + ' · ' + tag }),
        schnipsel ? h('em', { text: schnipsel }) : null),
      h('span', { class: 'zrechts' },
        typeof d.betrag === 'number' ? h('span', { class: 'betrag', text: SRT.geld(d.betrag) }) : null,
        personName(d.person) ? h('span', { class: 'person ' + personKlasse(d.person) }, h('i'), personName(d.person)) : null));
  }

  /* Lange Listen: die ersten Zeilen sofort, der Rest in Haeppchen danach. So bleibt das Tippen fluessig. */
  let listenLauf = 0, listenUhr = null;
  function maleListe(frisch, hoch) {
    const box = $('liste'), { reihe, treffer } = sichtbare();
    const eigene = D.wartend().filter(w => w.seiten > 0).length;
    const lauf = ++listenLauf;
    clearTimeout(listenUhr);
    if (hoch) $('rolle').scrollTop = 0;
    const sofort = $('rolle').scrollTop > 300 ? Infinity : 60;   // wer weiter unten liest, behaelt seine Stelle
    let rest = null;
    bildSeher.disconnect();
    box.classList.toggle('frisch', !!frisch);
    const neu = [];
    if (!D.doks.size) {
      if (!eigene) neu.push(h('div', { class: 'leerbild' }, bildchen('blatt', 'gross'), h('b', { text: 'Noch keine Dokumente' }),
        h('p', { text: 'Tippe unten auf den runden Knopf und fotografiere dein erstes Blatt.' })));
    } else if (!reihe.length) {
      const aktiv = filter.person || filter.thema;
      neu.push(h('div', { class: 'leerbild' }, bildchen('suche', 'gross'), h('b', { text: 'Nichts gefunden' }),
        h('p', { text: filter.suche ? `Für „${filter.suche}“ gibt es keinen Treffer${aktiv ? ' mit diesem Filter' : ''}.` : 'Zu diesem Filter gibt es noch kein Dokument.' }),
        aktiv || filter.suche ? h('button', { class: 'zweit', type: 'button', text: 'Alles zeigen', onclick: allesZeigen }) : null));
    } else {
      const jeMonat = new Map();
      let monat = null, gruppe = null, i = 0;
      if (treffer) {
        neu.push(h('div', { class: 'monat' }, reihe.length === 1 ? '1 Treffer' : reihe.length + ' Treffer', h('small', { text: 'beste zuerst' })));
        neu.push(gruppe = h('div', { class: 'gruppe' }));
      } else for (const d of reihe) { const m = D.sortTag(d).slice(0, 7); jeMonat.set(m, (jeMonat.get(m) || 0) + 1); }
      const stueck = (ziel, bis) => {
        const zeilen = [];
        for (; i < bis && i < reihe.length; i++) {
          const d = reihe[i];
          if (!treffer) {
            const m = D.sortTag(d).slice(0, 7);
            if (m !== monat) {
              monat = m;
              const n = jeMonat.get(m);
              ziel.push(h('div', { class: 'monat' }, SRT.monatName(m), h('small', { text: n === 1 ? '1 Dokument' : n + ' Dokumente' })));
              ziel.push(gruppe = h('div', { class: 'gruppe' }));
            }
          }
          const z = zeile(d, i, treffer ? treffer.get(d.id) : null);
          gruppe.append(z);
          zeilen.push(z);
        }
        return zeilen;
      };
      stueck(neu, sofort);
      if (i < reihe.length) rest = () => {
        if (lauf !== listenLauf) return;
        const dazu = [], zeilen = stueck(dazu, i + 150);
        box.append(...dazu);
        for (const z of zeilen) bildSeher.observe(z.querySelector('.bildchen'));
        if (i < reihe.length) listenUhr = setTimeout(rest, 40);
      };
    }
    box.replaceChildren(...neu);
    for (const el of box.querySelectorAll('.bildchen')) bildSeher.observe(el);
    if (rest) listenUhr = setTimeout(rest, 120);
    $('scanBtn').classList.toggle('lockt', !D.doks.size && !eigene);
  }
  function allesZeigen() {
    filter.person = ''; filter.thema = ''; filter.suche = '';
    $('suche').value = ''; $('sucheLeer').hidden = true;
    malePersonen(); maleThemen(true); maleListe(true);
  }

  /* Eigene Aufnahmen, die noch unterwegs sind */
  function maleWartend() {
    const box = $('wartend');
    const reihe = D.wartend().filter(w => w.seiten > 0).slice().reverse();
    const kaputt = D.unlesbar();
    if (!reihe.length && !kaputt.length) { box.replaceChildren(); return; }
    const z = A().zustand();
    const alt = new Map([...box.querySelectorAll('.zeile[data-wid]')].map(el => [el.dataset.wid, el]));
    const zahl = reihe.length + kaputt.length;
    const neu = [h('div', { class: 'wkopf', text: zahl === 1 ? 'Neu aufgenommen' : `Neu aufgenommen (${zahl})` })];
    const gruppe = h('div', { class: 'gruppe' });
    /* Aufnahmen, die sich mit dem Schluessel im Handy nicht oeffnen lassen: zeigen, nicht verschweigen */
    for (const u of kaputt) gruppe.append(h('div', { class: 'zeile wartet', data: { uid: u.id } },
      h('span', { class: 'bildchen' }, bildchen('kette')),
      h('span', { class: 'zmitte' },
        h('b', { text: 'Aufnahme nicht lesbar' }),
        h('span', { text: 'Der Schlüssel im Handy passt nicht' }),
        h('span', { class: 'zustand haengt' }, bildchen('info'), 'mehr in den Einstellungen')),
      h('span', { class: 'zrechts' })));
    for (const w of reihe) {
      let art = 'hoch', bild = 'hoch', text = 'wird hochgeladen';
      if (w.status === 'oben') { art = 'pc'; bild = 'uhr'; text = 'wartet auf den PC'; }
      else if (w.status === 'fehler') { art = 'haengt'; bild = 'info'; text = 'Fehler, bitte neu fotografieren'; }
      else if (w.status === 'aufnahme') { art = 'pc'; bild = 'kamera'; text = 'wird gerade aufgenommen'; }
      else if (w.alt) { bild = 'kette'; text = 'wird neu verpackt'; }
      else if (z === 'ok' && D.hochGrund() === 'ablage_fehlt') { art = 'haengt'; bild = 'ordner'; text = 'wartet auf die Ablage vom PC'; }
      else if (z === 'netz' || (z === 'ok' && D.hochHaengt())) { art = 'haengt'; bild = 'kein-netz'; text = 'wartet auf Netz'; }
      else if (z !== 'ok') { art = 'haengt'; bild = 'wolke'; text = 'wartet auf Google'; }
      else if (w.laedt) text = `lädt hoch: Seite ${w.laedt} von ${w.seiten}`;
      const zeit = new Date(w.aufgenommen);
      const da = alt.get(w.id);
      if (da) {   // Zeile gibt es schon: nur die Texte auffrischen, das Bild bleibt stehen
        da.querySelector('.zmitte b').textContent = w.seiten === 1 ? 'Neue Aufnahme, 1 Seite' : `Neue Aufnahme, ${w.seiten} Seiten`;
        da.querySelector('.zustand').replaceWith(h('span', { class: 'zustand ' + art }, bildchen(bild), text));
        gruppe.append(da);
        continue;
      }
      gruppe.append(h('div', { class: 'zeile wartet', data: { wid: w.id } },
        h('span', { class: 'bildchen', data: { eigen: w.id } }, bildchen('blatt'), h('img', { alt: '' })),
        h('span', { class: 'zmitte' },
          h('b', { text: w.seiten === 1 ? 'Neue Aufnahme, 1 Seite' : `Neue Aufnahme, ${w.seiten} Seiten` }),
          h('span', { text: w.ordner ? 'Ordner ' + w.ordner : 'ohne Ordner' }),
          h('span', { class: 'zustand ' + art }, bildchen(bild), text)),
        h('span', { class: 'zrechts' }, h('span', { class: 'leise', text: isNaN(zeit) ? '' : `${zwei(zeit.getHours())}:${zwei(zeit.getMinutes())}` }))));
    }
    neu.push(gruppe);
    box.replaceChildren(...neu);
    for (const el of box.querySelectorAll('.bildchen')) if (!el.querySelector('img.da')) fuelleBildchen(el);
  }

  /* "Alle" und je Person ein Knopf */
  let personenMerk = null;
  function malePersonen() {
    const box = $('personen');
    if (filter.person && !personen.includes(filter.person)) filter.person = '';
    const merk = personen.join('|');
    if (merk !== personenMerk) {
      personenMerk = merk;
      box.hidden = !personen.length;
      box.classList.toggle('viele', personen.length > 3);
      box.style.setProperty('--zahl', personen.length + 1);
      box.replaceChildren(
        h('button', { type: 'button', data: { person: '' } }, h('span', { text: 'Alle' })),
        ...personen.map((p, i) => h('button', { type: 'button', data: { person: p } }, h('i', { class: 'p' + i % 4 }), h('span', { text: p }))),
        h('i', { class: 'schieber', 'aria-hidden': 'true' }));
    }
    [...box.querySelectorAll('button')].forEach((b, i) => {
      const an = b.dataset.person === filter.person;
      b.setAttribute('aria-pressed', an);
      if (an) box.style.setProperty('--platz', i);
    });
  }
  /* Themen als Chips, haeufigste zuerst */
  let themenMerk = '';
  function maleThemen(zwingend) {
    const zahl = new Map();
    for (const d of D.doks.values()) if (!d.geloescht) for (const t of d.themen || []) zahl.set(t, (zahl.get(t) || 0) + 1);
    const reihe = [...zahl].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'));
    if (filter.thema && !zahl.has(filter.thema)) filter.thema = '';
    const merk = reihe.map(x => x.join(':')).join('|') + '#' + filter.thema;
    if (merk === themenMerk && !zwingend) return;
    themenMerk = merk;
    const box = $('themen');
    box.hidden = !reihe.length;
    box.replaceChildren(
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!filter.thema), data: { thema: '' }, text: 'Alle Themen' }),
      ...reihe.map(([t, n]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter.thema === t), data: { thema: t } }, t, h('small', { text: String(n) }))));
  }

  /* Stand-Anzeige und Hinweise */
  function maleStand() {
    const st = D.stand, z = A().zustand(), box = $('hinweis');
    const alt = !st.zeit || Date.now() - st.zeit > 36 * 3600 * 1000;
    const kopf = h('div', { class: 'standzeile' + (st.laeuft ? ' laeuft' : alt || st.fehler ? ' alt' : '') }, h('i', { class: 'punkt' }));
    if (st.laeuft) kopf.append('Gleiche ab …');
    else {
      kopf.append('Stand: ', h('b', { text: SRT.vorWieLang(st.zeit) }));
      if (st.bilderOffen > 0) kopf.append(` · lädt noch ${st.bilderOffen} ${st.bilderOffen === 1 ? 'Bild' : 'Bilder'}`);
      else if (D.doks.size) kopf.append(` · ${D.doks.size} ${D.doks.size === 1 ? 'Dokument' : 'Dokumente'}`);
      if (SRT.test) kopf.append(' · Test-Modus');
    }
    const neu = [kopf];
    const meldung = (bild, titel, text, knopf, tun) => neu.push(h('div', { class: 'meldung' }, bildchen(bild),
      h('div', null, h('b', { text: titel }), h('p', { text }), knopf ? h('button', { class: 'zweit klein', type: 'button', text: knopf, onclick: tun }) : null)));
    if (z === 'netz') meldung('kein-netz', 'Kein Netz', 'Lesen und Suchen geht trotzdem. Neue Fotos werden hochgeladen, sobald wieder Netz da ist.');
    else if (z === 'anmelden') {
      if (!warAn) meldung('wolke', 'Nicht mit Google verbunden', 'Du siehst den Stand vom Handy. Zum Abgleichen und Hochladen einmal mit Google verbinden.', 'Mit Google verbinden', verbinden);
      else if (A().stillGeht()) meldung('wolke', 'Verbindung zu Google erneuern', 'Die Verbindung hält immer nur etwa eine Stunde. Ein Tipp genügt. Deine Fotos bleiben so lange im Handy.', 'Erneuern', verbinden);
      else meldung('wolke', 'Bitte neu bei Google anmelden', 'Google möchte, dass du dich noch einmal anmeldest. Deine Fotos bleiben so lange im Handy.', 'Mit Google verbinden', verbinden);
    }
    else if (st.fehler === 'ablage_fehlt') meldung('ordner', 'Die Ablage ist noch nicht eingerichtet.', 'Zuerst Sortument am PC starten. Deine Fotos bleiben so lange im Handy.', 'Nochmal versuchen', abgleichVonHand);
    else if (z === 'einrichten') meldung('wolke', 'Google-Zugang ist noch nicht eingerichtet', 'Du kannst schon fotografieren. Hochgeladen und abgeglichen wird, sobald der Zugang eingetragen ist.');
    else if (st.fehler === 'netz') meldung('kein-netz', 'Keine Verbindung zur Ablage', 'Lesen und Suchen geht trotzdem. Die App versucht es von allein wieder.', 'Nochmal versuchen', abgleichVonHand);
    else if (st.fehler === 'fehler') meldung('info', 'Der Abgleich hat nicht geklappt', 'Die App versucht es später noch einmal. Dein Stand im Handy bleibt.', 'Nochmal versuchen', abgleichVonHand);
    if (st.hinweis === 'leer') meldung('info', 'Die Ablage sieht leer aus', 'Ist das richtige Google-Konto angemeldet? Im Handy wurde nichts gelöscht.');
    if (st.hinweis === 'unlesbar') meldung('kette', 'Manche Dokumente sind nicht lesbar', 'Der Schlüssel im Handy passt nicht zu allen Dokumenten. Bitte in den Einstellungen neu koppeln.');
    if (st.hinweis === 'voll') meldung('speicher', 'Der Speicher im Handy ist voll', 'Bilder werden erst wieder geladen, wenn Platz frei ist.');
    box.replaceChildren(...neu);
    $('standBtn').classList.toggle('dreht', !!st.laeuft);
    $('standBtn').setAttribute('aria-label', 'Abgleichen. Stand: ' + SRT.vorWieLang(st.zeit));
  }

  /* Mit Google verbinden: schickt den Browser zur Anmeldeseite von Google. Die App startet danach neu.
     Das passiert nur nach einem Tipp, nie von allein und nie waehrend des Fotografierens.
     War das Handy schon einmal verbunden, wird es zuerst ohne Anmeldeseite versucht. */
  let verbindet = false;
  async function verbinden() {
    if (verbindet) return;
    verbindet = true;
    try {
      const z = A().zustand();
      if (z === 'einrichten') return sag('Google-Zugang ist noch nicht eingerichtet.');
      if (z === 'netz') return sag('Kein Netz. Verbinden geht, sobald wieder Netz da ist.');
      sag('Weiter zu Google …');
      await A().anmelden(warAn && A().stillGeht());
    } catch (e) {
      sag(e.art === 'netz' ? 'Google ist gerade nicht erreichbar. Bitte später noch einmal.' : 'Die Anmeldung wurde abgebrochen.');
    } finally { verbindet = false; }
  }
  const RUECK_TEXT = {
    still: 'Google möchte, dass du dich noch einmal anmeldest.',
    abbruch: 'Die Anmeldung wurde abgebrochen.',
    state: 'Die Antwort passte nicht zu dieser Anmeldung. Bitte noch einmal verbinden.',
    recht: 'Google hat der App das nötige Recht nicht gegeben. Bitte noch einmal verbinden und zustimmen.'
  };
  const rueckText = r => RUECK_TEXT[r.fehler] || 'Die Anmeldung bei Google hat nicht geklappt.';

  let vonHandLaeuft = false;
  async function abgleichVonHand() {
    if (vonHandLaeuft) return;
    vonHandLaeuft = true;
    try {
      const z = A().zustand();
      if (z === 'einrichten') return sag('Google-Zugang ist noch nicht eingerichtet.');
      if (z === 'netz') return sag('Kein Netz. Du siehst den Stand von ' + SRT.vorWieLang(D.stand.zeit) + '.');
      if (z === 'anmelden') return sag(warAn ? 'Erst die Verbindung zu Google erneuern. Der Knopf steht oben in der Liste.' : 'Erst mit Google verbinden. Der Knopf steht oben in der Liste.', 4200);
      D.hochladen();
      const ok = await D.abgleichen({ voll: true });
      sag(ok ? 'Alles auf dem neuesten Stand.' : D.stand.fehler === 'ablage_fehlt' ? 'Die Ablage ist noch nicht eingerichtet. Zuerst Sortument am PC starten.'
        : A().zustand() === 'netz' || D.stand.fehler === 'netz' ? 'Keine Verbindung.' : 'Der Abgleich hat nicht geklappt.', ok ? 0 : 4200);
    } finally { vonHandLaeuft = false; maleStand(); }
  }

  /* Ziehen zum Abgleichen */
  function ziehGeste() {
    const rolle = $('rolle'), z = $('zieh'), text = z.querySelector('span');
    let startY = null, weit = 0;
    const setz = (px, sanft) => {
      z.style.transition = sanft ? 'height .25s, opacity .25s' : 'none';
      z.style.height = px + 'px';
      z.classList.toggle('zeigt', px > 8);
      z.classList.toggle('bereit', px >= 60);
      text.textContent = px >= 60 ? 'Loslassen zum Abgleichen' : 'Zum Abgleichen ziehen';
    };
    rolle.addEventListener('touchstart', e => { startY = rolle.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null; weit = 0; }, { passive: true });
    rolle.addEventListener('touchmove', e => {
      if (startY == null) return;
      const dy = e.touches[0].clientY - startY;
      weit = dy > 0 && rolle.scrollTop <= 0 ? Math.min(84, dy * 0.45) : 0;
      setz(weit, false);
    }, { passive: true });
    const ende = () => { if (weit >= 60) abgleichVonHand(); weit = 0; startY = null; setz(0, true); };
    rolle.addEventListener('touchend', ende);
    rolle.addEventListener('touchcancel', ende);
  }

  /* ================= Dokument ansehen ================= */
  let seitenSeher = null;
  function markiere() {
    for (const el of $('liste').querySelectorAll('.zeile.offen')) el.classList.remove('offen');
    if (offenId) { const el = $('liste').querySelector(`.zeile[data-id="${offenId}"]`); if (el) el.classList.add('offen'); }
  }
  function oeffneDok(id) {
    const d = D.doks.get(id);
    if (!d) return;
    offenId = id;
    maleDok(d);
    $('dokLeer').hidden = true; $('dok').hidden = false;
    markiere();
    if (!breit() && !$('app').classList.contains('dok-offen')) { $('app').classList.add('dok-offen'); auf('dok', schliesseDok); }
    D.bilderNachladen(id);
  }
  function schliesseDok() {
    $('app').classList.remove('dok-offen');
    offenId = null;
    markiere();
    if (breit()) { $('dok').hidden = true; $('dokLeer').hidden = false; }
  }
  async function fuelleSeite(f, d) {
    const nr = +f.dataset.seite, u = await D.bildUrl(f.dataset.bild);
    if (!f.isConnected) return;
    if (u) {
      f.dataset.da = '1';
      f.replaceChildren(h('img', { src: u, alt: 'Seite ' + nr }), h('span', { class: 'gross-tipp' }, bildchen('lupe')));
      return;
    }
    delete f.dataset.da;
    const klein = nr === 1 ? await D.bildUrl(`v_${d.id}.enc`) : null;
    if (!f.isConnected || f.dataset.da) return;
    f.replaceChildren(klein ? h('img', { src: klein, class: 'unscharf', alt: '' }) : bildchen('blatt', 'gross'),
      h('span', { class: 'warten', text: A().zustand() === 'ok' ? 'Seite wird geladen …' : 'Diese Seite ist noch nicht auf dem Handy. Sie kommt beim nächsten Abgleich.' }));
  }
  function maleDok(d) {
    const box = $('dokInhalt');
    $('dokTitel').textContent = d.absender || 'Dokument';
    const n = Math.max(1, Math.min(+d.seiten || 1, 99));
    const reihe = h('div', { class: 'seiten' + (n > 1 ? ' mehr' : '') });
    for (let i = 1; i <= n; i++) reihe.append(h('button', { class: 'seite', type: 'button', 'aria-label': `Seite ${i} groß ansehen`, data: { seite: i, bild: `s_${d.id}_${zwei(i)}.enc` } }, bildchen('blatt', 'gross')));
    const punkte = h('div', { class: 'seitenzahl' });
    const zahlText = h('span', { text: n > 1 ? `Seite 1 von ${n}` : 'Tippen zum Vergrößern' });
    if (n > 1) for (let i = 0; i < n && n <= 12; i++) punkte.append(h('i', { class: i ? '' : 'an' }));
    punkte.append(zahlText);
    if (seitenSeher) seitenSeher.disconnect();
    seitenSeher = new IntersectionObserver(ein => { for (const e of ein) if (e.isIntersecting && !e.target.dataset.fragt) { e.target.dataset.fragt = '1'; fuelleSeite(e.target, d); } }, { root: reihe, rootMargin: '0px 120% 0px 120%' });
    for (const f of reihe.children) seitenSeher.observe(f);
    let warte = false;
    reihe.addEventListener('scroll', () => {
      if (warte || n < 2) return;
      warte = true;
      requestAnimationFrame(() => {
        warte = false;
        const schritt = reihe.children[1].offsetLeft - reihe.children[0].offsetLeft;
        const i = Math.max(0, Math.min(n - 1, Math.round(reihe.scrollLeft / schritt)));
        [...punkte.querySelectorAll('i')].forEach((p, k) => p.classList.toggle('an', k === i));
        zahlText.textContent = `Seite ${i + 1} von ${n}`;
      });
    }, { passive: true });
    reihe.addEventListener('click', e => { const f = e.target.closest('.seite'); if (f) oeffneLupe(d, +f.dataset.seite, n); });

    const angabe = (name, wert, klein, breitFeld) => h('div', { class: 'angabe' + (breitFeld ? ' breit' : '') }, h('dt', { text: name }), h('dd', null, wert, klein ? h('small', { text: klein }) : null));
    const tagAuf = SRT.tagVonZeit(d.aufgenommen);
    box.replaceChildren(
      reihe, punkte,
      h('div', { class: 'dkopf' },
        h('h1', { text: d.absender || 'Unbekannter Absender' }),
        h('p', { text: (d.art || 'Dokument') + (d.briefdatum ? ' vom ' + SRT.datumLang(d.briefdatum) : '') })),
      h('div', { class: 'marken' },
        h('span', { class: 'marke-klein ' + personKlasse(d.person) }, h('i'), personLang(d.person)),
        (d.themen || []).map(t => h('span', { class: 'marke-klein', text: t }))),
      h('dl', { class: 'angaben' },
        angabe('Art', d.art || 'nicht erkannt'),
        angabe('Briefdatum', d.briefdatum ? SRT.datumZahl(d.briefdatum) : 'nicht erkannt'),
        angabe('Betrag', typeof d.betrag === 'number' ? SRT.geld(d.betrag) : 'kein Betrag'),
        angabe('Frist', d.frist ? SRT.datumZahl(d.frist) : 'keine Frist', d.frist ? (d.frist_art || '') : '')),
      d.kurzfassung ? h('div', { class: 'kurz' }, h('h3', { text: 'Kurzfassung' }), h('p', { text: d.kurzfassung })) : null,
      h('div', { class: 'original' }, bildchen('ordner'),
        d.ordner ? h('div', null, h('span', { text: 'Original liegt in:' }), h('b', { text: d.ordner }))
          : h('div', null, h('b', { text: 'Kein Ordner angegeben' }), h('span', { text: 'Beim Fotografieren wurde kein Ordner gewählt.' }))),
      d.original === 'aufbewahren'
        ? h('div', { class: 'behalten' }, bildchen('schild'), h('div', null, h('b', { text: 'Original aufbewahren' }), h('span', { text: 'Dieses Papier solltest du behalten.' })))
        : h('div', { class: 'behalten weg' }, bildchen('tonne'), h('div', null, h('b', { text: 'Papier darf weg' }), h('span', { text: 'Bei dieser Art von Post reicht das Foto.' }))),
      h('details', { class: 'klapp' }, h('summary', null, 'Erkannter Text', bildchen('unten')), h('pre', { text: d.text || 'Es wurde kein Text erkannt.' })),
      h('p', { class: 'fussnote', text: `Aufgenommen${tagAuf ? ' am ' + SRT.datumZahl(tagAuf) : ''}${d.geraet ? ' mit ' + d.geraet : ''} · ${n === 1 ? '1\u00a0Seite' : n + '\u00a0Seiten'}` }));
    box.scrollTop = 0;
  }

  /* ---------- Seite gross: zoomen mit zwei Fingern, Doppeltipp, wischen zur naechsten Seite ---------- */
  const lupe = { d: null, nr: 1, n: 1, s: 1, x: 0, y: 0 };
  function lupeWende() { $('lupeBild').style.transform = `translate(${lupe.x}px,${lupe.y}px) scale(${lupe.s})`; }
  function lupeKlemme() {
    const img = $('lupeBild'), b = $('lupeBuehne');
    for (const [achse, platz, gross, rand] of [['x', b.clientWidth, img.offsetWidth, img.offsetLeft], ['y', b.clientHeight, img.offsetHeight, img.offsetTop]]) {
      const breite = gross * lupe.s;
      lupe[achse] = breite <= platz ? (platz - breite) / 2 - rand : Math.min(-rand, Math.max(platz - breite - rand, lupe[achse]));
    }
  }
  /* Zoom um einen Punkt der Buehne; von = Ausgangslage */
  function lupeZoom(px, py, s, von) {
    const img = $('lupeBild'), v = von || lupe;
    s = Math.min(6, Math.max(1, s));
    lupe.x = px - img.offsetLeft - (px - img.offsetLeft - v.x) * s / v.s;
    lupe.y = py - img.offsetTop - (py - img.offsetTop - v.y) * s / v.s;
    lupe.s = s;
    lupeKlemme(); lupeWende();
  }
  async function lupeZeige(nr) {
    lupe.nr = nr; lupe.s = 1; lupe.x = 0; lupe.y = 0;
    const img = $('lupeBild');
    $('lupeBuehne').classList.remove('sanft');
    img.style.transform = '';
    $('lupeZahl').textContent = lupe.n > 1 ? `Seite ${nr} von ${lupe.n}` : 'Zwei Finger zum Vergrößern';
    $('lupeVor').disabled = nr <= 1; $('lupeNach').disabled = nr >= lupe.n;
    const u = await D.bildUrl(`s_${lupe.d.id}_${zwei(nr)}.enc`);
    if (lupe.nr !== nr) return;
    if (u) img.src = u; else { img.removeAttribute('src'); sag('Diese Seite ist noch nicht auf dem Handy.'); }
  }
  function oeffneLupe(d, nr, n) {
    lupe.d = d; lupe.n = n;
    $('lupe').hidden = false;
    auf('lupe', () => { $('lupe').hidden = true; $('lupeBild').removeAttribute('src'); });
    lupeZeige(nr);
  }
  function lupeBlaettern(schritt) { const nr = lupe.nr + schritt; if (nr >= 1 && nr <= lupe.n) lupeZeige(nr); else { lupe.x = 0; lupeKlemme(); lupeWende(); } }
  function lupeGesten() {
    const b = $('lupeBuehne'), zeiger = new Map();
    let start = null, bewegt = false, letzterTipp = 0;
    const ort = e => { const r = b.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const beginne = () => {
      const p = [...zeiger.values()];
      if (p.length === 1) start = { art: 1, x: p[0].x, y: p[0].y, tx: lupe.x, ty: lupe.y, s: lupe.s };
      else if (p.length >= 2) start = { art: 2, weite: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, mx: (p[0].x + p[1].x) / 2, my: (p[0].y + p[1].y) / 2, x: lupe.x, y: lupe.y, s: lupe.s };
      else start = null;
    };
    b.addEventListener('pointerdown', e => {
      try { b.setPointerCapture(e.pointerId); } catch (x) { /* egal */ }
      zeiger.set(e.pointerId, ort(e));
      b.classList.remove('sanft');
      if (zeiger.size === 1) bewegt = false;
      beginne();
    });
    b.addEventListener('pointermove', e => {
      if (!zeiger.has(e.pointerId) || !start) return;
      zeiger.set(e.pointerId, ort(e));
      const p = [...zeiger.values()];
      if (start.art === 2 && p.length >= 2) {
        bewegt = true;
        const weite = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2;
        lupeZoom(start.mx, start.my, start.s * weite / start.weite, start);
        lupe.x += mx - start.mx; lupe.y += my - start.my;
        lupeKlemme(); lupeWende();
      } else if (start.art === 1) {
        const dx = p[0].x - start.x, dy = p[0].y - start.y;
        if (Math.abs(dx) + Math.abs(dy) > 8) bewegt = true;
        if (lupe.s > 1) { lupe.x = start.tx + dx; lupe.y = start.ty + dy; lupeKlemme(); }
        else lupe.x = start.tx + dx;
        lupeWende();
      }
    });
    const ende = e => {
      if (!zeiger.has(e.pointerId)) return;
      const p = zeiger.get(e.pointerId), war = start;
      zeiger.delete(e.pointerId);
      if (zeiger.size) { beginne(); return; }
      start = null;
      b.classList.add('sanft');
      if (war && war.art === 1 && lupe.s === 1) {
        const dx = p.x - war.x, dy = p.y - war.y;
        if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) lupeBlaettern(dx < 0 ? 1 : -1);
        else { lupeKlemme(); lupeWende(); }
      }
      if (!bewegt && e.type === 'pointerup') {
        const jetzt = Date.now();
        if (jetzt - letzterTipp < 320) { lupeZoom(p.x, p.y, lupe.s > 1.2 ? 1 : 2.6); letzterTipp = 0; } else letzterTipp = jetzt;
      }
    };
    b.addEventListener('pointerup', ende);
    b.addEventListener('pointercancel', ende);
    b.addEventListener('wheel', e => { e.preventDefault(); b.classList.remove('sanft'); const o = ort(e); lupeZoom(o.x, o.y, lupe.s * Math.exp(-e.deltaY * 0.0022)); }, { passive: false });
    $('lupeBild').addEventListener('load', () => { lupeKlemme(); lupeWende(); });
    $('lupeZu').onclick = zurueck;
    $('lupeVor').onclick = () => lupeBlaettern(-1);
    $('lupeNach').onclick = () => lupeBlaettern(1);
  }

  /* ================= Scannen ================= */
  let runde = null, ordnerWahl;   // ordnerWahl: Name | null (ohne Ordner) | '+' (neuer Ordner) | undefined (noch nichts)
  let wachSperre = null;
  async function wachBleiben(an) {
    try {
      if (an && navigator.wakeLock && !wachSperre) { wachSperre = await navigator.wakeLock.request('screen'); wachSperre.addEventListener('release', () => { wachSperre = null; }); }
      else if (!an && wachSperre) { await wachSperre.release(); wachSperre = null; }
    } catch (e) { wachSperre = null; }
  }
  async function oeffneScan() {
    if (!K.gekoppelt()) return;
    runde = null;
    $('scan').hidden = false; $('scanOrdner').hidden = false; $('scanKamera').hidden = true;
    document.body.classList.add('scannt');
    auf('scan', schliesseScan);
    const letzter = await geheim('letzterOrdner', null);
    const namen = SRT.ordnerSortiert([...D.ordnerNamen(), ...(await geheim('eigeneOrdner', []))]);
    ordnerWahl = letzter ? (letzter.name === null || namen.includes(letzter.name) ? letzter.name : undefined) : undefined;
    if (ordnerWahl === undefined && !namen.length) ordnerWahl = '+';
    maleOrdner(namen);
  }
  function maleOrdner(namen) {
    const chip = (wert, inhalt) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ordnerWahl === wert), onclick: () => { ordnerWahl = wert; maleOrdner(namen); if (wert === '+') $('ordnerNeu').focus(); } }, inhalt);
    $('ordnerChips').replaceChildren(
      ...namen.map(n => chip(n, [bildchen('ordner'), n])),
      chip('+', [bildchen('plus'), 'Neuer Ordner']),
      chip(null, 'ohne Ordner'));
    $('ordnerNeuFeld').hidden = ordnerWahl !== '+';
    $('scanLos').disabled = ordnerWahl === undefined;
  }
  async function scanLos() {
    let ordner = ordnerWahl;
    if (ordner === undefined) return;
    if (ordner === '+') {
      const name = $('ordnerNeu').value.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!name) { $('ordnerNeu').focus(); return sag('Gib dem neuen Ordner einen Namen.'); }
      const eigene = await geheim('eigeneOrdner', []);
      const alle = SRT.ordnerSortiert([...D.ordnerNamen(), ...eigene]);
      ordner = alle.find(n => n.toLowerCase() === name.toLowerCase()) || name;
      if (!alle.includes(ordner)) await geheimSetz('eigeneOrdner', [...eigene, ordner]);
      $('ordnerNeu').value = '';
    }
    await geheimSetz('letzterOrdner', { name: ordner });
    runde = { ordner, dok: null, dokNr: 0, fertige: 0, beschaeftigt: false, modus: null, miniUrl: null, arbeit: null };
    $('scanOrdner').hidden = true; $('scanKamera').hidden = false;
    $('scanOrdnerName').textContent = ordner || 'ohne Ordner';
    $('scanLetzte').hidden = true;
    $('testDateiFeld').hidden = !SRT.test;
    $('scanTestbild').hidden = true;
    zeigeSlot('erst');
    await starteKamera();
    wachBleiben(true);
  }
  async function starteKamera() {
    try {
      await SRT.kamera.start($('scanVideo'), true);
      $('scanKeine').hidden = true;
    } catch (e) {
      const gesperrt = e.art === 'kamera_verboten' && !SRT.test;
      $('scanKeine').hidden = SRT.kamera.hatTestQuelle();
      $('scanKeine').classList.toggle('lang', !SRT.test);
      $('scanKeineTitel').textContent = e.art === 'kamera_verboten' ? 'Die Kamera ist gesperrt' : 'Keine Kamera gefunden';
      $('scanKeineText').textContent = SRT.test ? 'Test-Modus: Wähle oben „Foto aus Datei“. Die Knöpfe unten fotografieren dann dieses Bild.'
        : gesperrt ? 'So erlaubst du sie in Chrome auf dem Handy:'
          : 'Die App kommt gerade nicht an die Kamera vom Handy.';
      /* Der Weg in Chrome auf Android, Schritt fuer Schritt */
      $('scanKeineWeg').hidden = !gesperrt;
      if (gesperrt) $('scanKeineWeg').replaceChildren(...[
        'Chrome öffnen. Oben rechts auf die drei Punkte tippen, dann auf „Einstellungen“.',
        'Auf „Website-Einstellungen“ tippen, dann auf „Kamera“.',
        `Bei „Blockiert“ auf ${location.host} tippen und „Zulassen“ wählen.`,
        'Hierher zurückkommen und auf „Nochmal versuchen“ tippen.'].map(t => h('li', { text: t })));
      $('scanKeineNochmal').hidden = SRT.test;
      $('scanKeineGalerie').hidden = SRT.test;
    }
  }
  function zeigeSlot(art) {
    $('scanErst').hidden = art === 'wahl';
    $('scanWahl').hidden = art !== 'wahl';
    if (art === 'erst') $('scanErstText').textContent = 'Erstes Blatt fotografieren';
    if (art === 'nochmal') $('scanErstText').textContent = `Dokument ${runde.dokNr}, Seite ${runde.dok ? runde.dok.seiten + 1 : 1} nochmal fotografieren`;
  }
  function beschaeftigt(an) { if (runde) runde.beschaeftigt = an; $('scanKamera').querySelector('.sfuss').classList.toggle('beschaeftigt', an); }
  function blitz() { const b = $('blitz'); b.classList.remove('an'); void b.offsetWidth; b.classList.add('an'); }

  /* modus: 'slot' (erstes Foto oder Wiederholung), 'seite' (gleiches Dokument), 'dokument' (neues Dokument) */
  async function aufnehmen(modus) {
    if (!runde || runde.beschaeftigt) return;
    if (!SRT.kamera.hatTestQuelle() && !SRT.kamera.laeuft()) {
      if (SRT.test) return sag('Wähle oben zuerst „Foto aus Datei“.');
      runde.modus = modus;
      $('scanDatei').value = ''; $('scanDatei').click();   // Ausweg: Kamera-App vom Handy
      return;
    }
    beschaeftigt(true);
    let roh;
    try { roh = await SRT.kamera.foto(); }
    catch (e) { beschaeftigt(false); return sag('Das Foto hat nicht geklappt. Bitte nochmal.'); }
    blitz();
    runde.arbeit = verarbeite(roh, modus);
  }
  async function verarbeite(roh, modus) {
    const r = runde;
    beschaeftigt(true);
    try {
      const bild = await SRT.kamera.verkleinern(roh);
      if (modus === 'dokument' && r.dok) { await D.dokFertig(r.dok); r.dok = null; }
      /* Ein Dokument hat hoechstens 60 Seiten: danach beginnt von selbst ein neues */
      let voll = false;
      if (r.dok && r.dok.seiten >= D.MAX_SEITEN) { await D.dokFertig(r.dok); r.dok = null; voll = true; }
      if (!r.dok) { r.dok = D.neuesDok(r.ordner, geraet); r.dokNr++; }
      const nr = await D.seiteDazu(r.dok, bild.jpeg, bild.vorschau);
      if (nr === 1) r.fertige++;
      const alteMini = r.miniUrl;
      r.miniUrl = URL.createObjectURL(bild.vorschau);
      $('scanMini').src = r.miniUrl;
      if (alteMini) URL.revokeObjectURL(alteMini);
      $('scanZaehler').textContent = `Dokument ${r.dokNr}, Seite ${nr}`;
      $('scanInfo').textContent = nr >= D.MAX_SEITEN ? 'gespeichert · Dokument ist voll' : 'gespeichert';
      $('scanLetzte').hidden = false;
      zeigeSlot('wahl');
      brumm(18);
      if (voll) sag(`Ein Dokument hat höchstens ${D.MAX_SEITEN} Seiten. Dieses Blatt beginnt ein neues Dokument.`, 4600);
    } catch (e) {
      SRT.melde('aufnahme', e);
      sag(e.art === 'voll' ? 'Der Speicher im Handy ist voll.' : e.art === 'bild' ? 'Das Bild konnte nicht gelesen werden.' : 'Das Foto konnte nicht gespeichert werden.');
    } finally { beschaeftigt(false); }
  }
  async function nochmal() {
    if (!runde || runde.beschaeftigt || !runde.dok || runde.dok.seiten < 1) return;
    beschaeftigt(true);
    try {
      if (runde.dok.seiten === 1) runde.fertige--;
      await D.seiteWeg(runde.dok);
      $('scanLetzte').hidden = true;
      zeigeSlot('nochmal');
      sag('Foto verworfen.');
    } finally { beschaeftigt(false); }
  }
  function schliesseScan() {
    const r = runde;
    runde = null;
    SRT.kamera.stopp(); SRT.kamera.testQuelle(null);
    wachBleiben(false);
    $('scan').hidden = true;
    document.body.classList.remove('scannt');
    $('scanVideo').removeAttribute('src');
    if (!r) return;
    $('scanMini').removeAttribute('src'); $('scanTestbild').removeAttribute('src');
    if (r.miniUrl) URL.revokeObjectURL(r.miniUrl);
    Promise.resolve(r.arbeit).then(() => D.dokFertig(r.dok)).catch(e => SRT.melde('scanende', e)).then(() => {
      maleWartend(); maleListe(false); maleStand();
      D.hochladen();
      if (r.fertige > 0) {
        const geht = A().zustand() === 'ok' && D.stand.fehler !== 'ablage_fehlt';
        sag((r.fertige === 1 ? '1 Dokument aufgenommen. ' : `${r.fertige} Dokumente aufgenommen. `) + (geht
          ? (r.fertige === 1 ? 'Es wird im Hintergrund hochgeladen.' : 'Sie werden im Hintergrund hochgeladen.')
          : (r.fertige === 1 ? 'Es bleibt im Handy, bis das Hochladen wieder geht.' : 'Sie bleiben im Handy, bis das Hochladen wieder geht.')), 3600);
      }
    });
  }

  /* ================= Einrichtung und Koppeln ================= */
  let einModus = 'erst', qrHalt = null;
  function einSchritt(n) {
    for (const i of [1, 2, 3]) $('ein' + i).hidden = i !== n;
    [...$('einPunkte').children].forEach((p, i) => p.classList.toggle('an', i < n));
    if (n !== 2) qrAus();
    if (n === 3) {
      const ohne = A().zustand() === 'einrichten';
      $('ein3Text').textContent = ohne
        ? 'Google-Zugang ist noch nicht eingerichtet. Das ist nicht schlimm: Du kannst die App schon benutzen und fotografieren. Sobald der Zugang eingetragen ist, verbindest du die App in den Einstellungen.'
        : 'Eure Dokumente liegen verschlüsselt in Google Drive. Verbinde die App mit eurem gemeinsamen Konto. Dafür geht es kurz zur Anmeldeseite von Google und danach von selbst hierher zurück. Die App sieht bei Google nur ihre eigenen Dateien.';
      $('einGoogle').hidden = ohne;
      $('einSpaeter').textContent = ohne ? 'Weiter' : 'Später';
      $('einSpaeter').className = ohne ? 'haupt' : 'zweit';
    }
  }
  function qrAus() { if (qrHalt) { qrHalt(); qrHalt = null; } SRT.kamera.stopp(); $('qrBox').hidden = true; $('qrStart').hidden = false; }
  async function qrAn() {
    $('koppelFehler').hidden = true;
    if (!SRT.kamera.kannQr()) { $('koppelKlapp').open = true; return koppelFehler('Dieses Gerät kann hier keinen QR-Code lesen. Bitte den Text eintippen.'); }
    $('qrBox').hidden = false;
    try { await SRT.kamera.start($('qrVideo'), false); }
    catch (e) { $('qrBox').hidden = true; $('koppelKlapp').open = true; return koppelFehler(e.art === 'kamera_verboten' ? 'Die Kamera ist gesperrt. Erlauben geht in Chrome so: drei Punkte oben rechts, „Einstellungen“, „Website-Einstellungen“, „Kamera“, dann diese Seite zulassen. Oder tippe den Text ein.' : 'Keine Kamera gefunden. Bitte den Text eintippen.'); }
    $('qrStart').hidden = true;
    qrHalt = SRT.kamera.qrLesen($('qrVideo'), K.istKoppeltext, koppeln);
  }
  function koppelFehler(text) { const f = $('koppelFehler'); f.textContent = text; f.hidden = false; }
  const KOPPEL_FEHLER = {
    koppel_tippfehler: 'Der Koppel-Text hat einen Tippfehler. Bitte Zeichen für Zeichen mit dem PC oder dem Ausdruck vergleichen.',
    koppel_ohne_pruef: 'Diesem Koppel-Text fehlt das Prüfzeichen am Ende. Bitte den Koppel-Text nehmen, den Sortument am PC jetzt anzeigt.',
    koppel_form: 'Das ist kein Koppel-Text. Er beginnt mit SORTUMENT1: und endet mit einem Doppelpunkt und sechs Prüfzeichen.'
  };
  /* Gleiche Nummer, anderer Schluessel: nicht still tauschen, solange noch etwas am alten Schluessel haengt */
  function frageSchluessel(nr, dran) {
    const teile = [];
    if (dran.aufnahmen) teile.push(mehr(dran.aufnahmen, '1 Aufnahme, die der PC noch nicht einsortiert hat', 'Aufnahmen, die der PC noch nicht einsortiert hat'));
    if (dran.doks) teile.push(mehr(dran.doks, '1 Dokument', 'Dokumente'));
    return frage('Anderer Schlüssel mit derselben Nummer', [
      `Im Handy liegt schon ein anderer Schlüssel mit der Nummer ${nr}. Das kommt vor, wenn am PC ein neuer Schlüssel erzeugt wurde.`,
      `Am bisherigen Schlüssel hängen noch: ${teile.join(' und ')}.`,
      'Nimmst du den neuen Schlüssel, werden wartende Aufnahmen neu verpackt und noch einmal hochgeladen. Die Dokumente bleiben lesbar: Das Handy behält den alten Schlüssel zum Lesen.',
      'Bist du unsicher, brich ab und vergleiche den Koppel-Text mit dem am PC.'], 'Neuen Schlüssel nehmen');
  }
  let koppelt = false;
  async function koppeln(text) {
    if (koppelt) return;
    koppelt = true;
    try {
      try { await K.koppeln(text); }
      catch (e) {
        qrAus();
        if (e.art !== 'schluessel_anders') return koppelFehler(KOPPEL_FEHLER[e.art] || 'Das Koppeln hat nicht geklappt. Bitte noch einmal versuchen.');
        const dran = await D.mitNummer(e.nr);
        if ((dran.doks || dran.aufnahmen) && !(await frageSchluessel(e.nr, dran))) return koppelFehler('Nicht gekoppelt. Im Handy gilt weiter der bisherige Schlüssel.');
        try { await K.koppeln(text, { ersetzen: true }); }
        catch (x) { return koppelFehler('Das Koppeln hat nicht geklappt. Bitte noch einmal versuchen.'); }
      }
      $('koppelText').value = ''; $('koppelFehler').hidden = true;
      qrAus();
      brumm(30);
      S.dauerhaftAnfragen();
      if (einModus === 'neu') { zurueck(); await D.laden(); bestandNeu(true); sag('Neu gekoppelt.'); D.abgleichen({ voll: true }); return; }
      sag('Gekoppelt.');
      if (A().art === 'test') return einFertig();
      einSchritt(3);
    } finally { koppelt = false; }
  }
  async function einFertig() {
    await S.eSetz('eingerichtet', true);
    qrAus();
    $('einrichtung').hidden = true;
    SRT.los('eingerichtet');
  }
  function zeigeEinrichtung(modus, rueck) {
    einModus = modus;
    $('einrichtung').hidden = false;
    $('einZu').hidden = modus !== 'neu';
    $('einPunkte').hidden = modus === 'neu';
    $('testKoppeln').hidden = !SRT.test;
    $('koppelFehler').hidden = true; $('koppelText').value = '';
    S.e('geraet', '').then(n => { if (n && !$('einName').value) $('einName').value = n; });
    if (modus === 'neu') { auf('koppeln', () => { qrAus(); $('einrichtung').hidden = true; }); einSchritt(2); }
    else einSchritt(K.gekoppelt() ? 3 : 1);
    /* zurueck von der Anmeldung bei Google, aber es hat nicht geklappt */
    if (modus === 'erst' && K.gekoppelt() && rueck && rueck.fehler) { $('ein3Fehler').textContent = rueckText(rueck) + ' Du kannst es nochmal versuchen oder auf „Später“ tippen.'; $('ein3Fehler').hidden = false; }
  }
  function einrichtungAnschliessen() {
    const weiter1 = async () => {
      const name = $('einName').value.replace(/\s+/g, ' ').trim();
      if (!name) { $('einName').focus(); return sag('Gib dem Handy einen Namen, z. B. „Mein Handy“.'); }
      geraet = name; await S.eSetz('geraet', name);
      einSchritt(2);
    };
    $('einWeiter1').onclick = weiter1;
    $('einName').addEventListener('keydown', e => { if (e.key === 'Enter') weiter1(); });
    $('qrStart').onclick = qrAn;
    $('koppelOk').onclick = () => koppeln($('koppelText').value);
    $('testKoppeln').onclick = async () => {
      try { const r = await fetch('test/koppeltext', { cache: 'no-store' }); if (!r.ok) throw 0; await koppeln(await r.text()); }
      catch (e) { koppelFehler('Der Testserver antwortet nicht.'); }
    };
    $('einGoogle').onclick = async () => {
      $('ein3Fehler').hidden = true;
      /* leitet zur Anmeldeseite von Google; nach der Rueckkehr startet die App neu und ist fertig eingerichtet */
      try { if (await A().anmelden(false) === true) einFertig(); }
      catch (e) { $('ein3Fehler').textContent = e.art === 'netz' ? 'Google ist gerade nicht erreichbar. Versuch es später noch einmal oder tippe auf „Später“.' : 'Die Anmeldung hat nicht geklappt. Du kannst es nochmal versuchen oder auf „Später“ tippen.'; $('ein3Fehler').hidden = false; }
    };
    $('einSpaeter').onclick = einFertig;
    $('einZu').onclick = zurueck;
  }

  /* ================= Einstellungen ================= */
  let installFrage = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installFrage = e; $('installBtn').hidden = false; });
  async function maleEinst() {
    $('geraetName').value = geraet;
    $('koppelStand').textContent = K.gekoppelt() ? `Gekoppelt. Der Schlüssel (Nummer ${K.nummer()}) liegt sicher im Handy. Er lässt sich nicht auslesen oder anzeigen.` : 'Nicht gekoppelt.';
    const kaputt = D.unlesbar().length;
    $('unlesbarStand').hidden = $('unlesbarBtn').hidden = !kaputt;
    $('unlesbarStand').textContent = kaputt ? `${mehr(kaputt, '1 Aufnahme lässt', 'Aufnahmen lassen')} sich mit dem Schlüssel im Handy nicht öffnen. Sie wurden mit einem anderen Schlüssel verpackt. Am besten diese Blätter neu fotografieren und die alten Aufnahmen hier löschen.` : '';
    const z = A().zustand(), g = $('googleBtn');
    g.hidden = A().art === 'test' || z === 'einrichten';
    g.textContent = A().angemeldet() ? 'Abmelden' : 'Mit Google verbinden';
    $('googleStand').textContent = A().art === 'test' ? 'Test-Modus: Die App spricht mit der Test-Ablage auf diesem PC, nicht mit Google.'
      : z === 'einrichten' ? 'Google-Zugang ist noch nicht eingerichtet. Bis dahin bleibt alles im Handy.'
        : A().angemeldet() ? 'Verbunden. Die App sieht bei Google nur ihre eigenen, verschlüsselten Dateien. Die Verbindung hält etwa eine Stunde. Danach genügt ein Tipp in der Liste, um sie zu erneuern.'
          : z === 'netz' ? 'Kein Netz. Verbinden geht, sobald wieder Netz da ist.'
            : 'Nicht verbunden. Lesen und Suchen geht trotzdem. Zum Verbinden geht es kurz zur Anmeldeseite von Google und danach von selbst hierher zurück.';
    $('appStand').textContent = `Sortument ${SRT.version}${SRT.test ? ' · Test-Modus' : ''} · ${D.doks.size} ${D.doks.size === 1 ? 'Dokument' : 'Dokumente'} im Handy`;
    $('installBtn').hidden = !installFrage;
    /* Eigene Aufnahmen, die das Handy noch aufhebt */
    const wi = await D.warteInfo(), teile = [];
    if (wi.aufPc) teile.push(`${mehr(wi.aufPc, '1 Aufnahme wartet', 'Aufnahmen warten')} noch auf den PC (${mehr(wi.aufPcSeiten, '1 Seite', 'Seiten')})`);
    if (wi.hoch) teile.push(`${mehr(wi.hoch, '1 Aufnahme wartet', 'Aufnahmen warten')} noch aufs Hochladen (${mehr(wi.hochSeiten, '1 Seite', 'Seiten')})`);
    if (wi.unlesbar) teile.push(`${mehr(wi.unlesbar, '1 Aufnahme ist', 'Aufnahmen sind')} nicht lesbar`);
    $('warteStand').textContent = teile.length
      ? `Eigene Aufnahmen: ${teile.join(', ')}. Zusammen belegen sie ${SRT.groesse(wi.bytes)}. Das Handy behält jede Aufnahme, bis der PC sie einsortiert hat.`
      : 'Eigene Aufnahmen: Keine wartet mehr auf den PC.';
    const p = await S.platz();
    $('speicherStand').textContent = p.belegt == null ? 'Dieses Gerät verrät nicht, wie viel Platz belegt ist.'
      : `Belegt: ${SRT.groesse(p.belegt)} von ${SRT.groesse(p.frei)}, die der Browser der App höchstens gibt.`;
    $('speicherMass').style.width = p.belegt && p.frei ? Math.max(2, Math.min(100, p.belegt / p.frei * 100)) + '%' : '0';
    $('speicherDauer').textContent = p.dauerhaft === true ? 'Dauerhaft: ja. Android hat zugesagt, den Speicher nicht von selbst zu leeren.'
      : p.dauerhaft === false ? 'Dauerhaft: noch nicht. Wird der Platz im Handy knapp, darf Android den Speicher der App leeren.'
        : 'Dieses Gerät sagt nicht, ob der Speicher dauerhaft bleibt.';
    $('speicherBtn').hidden = p.dauerhaft !== false;
  }
  function einstAnschliessen() {
    $('einstBtn').onclick = () => { $('einst').hidden = false; $('einst').scrollTop = 0; auf('einst', () => { $('einst').hidden = true; }); maleEinst(); };
    $('einstZu').onclick = zurueck;
    $('geraetName').addEventListener('change', async () => {
      const name = $('geraetName').value.replace(/\s+/g, ' ').trim();
      if (!name) { $('geraetName').value = geraet; return; }
      geraet = name; await S.eSetz('geraet', name); sag('Name gespeichert.');
    });
    $('koppelNeu').onclick = () => zeigeEinrichtung('neu');
    $('googleBtn').onclick = async () => {
      if (A().angemeldet()) { await A().abmelden(); warAn = false; sag('Abgemeldet. Das Handy hat die Verbindung vergessen.'); maleEinst(); maleStand(); }
      else verbinden();
    };
    $('unlesbarBtn').onclick = async () => {
      const n = D.unlesbar().length;
      if (!n || !(await frage('Nicht lesbare Aufnahmen löschen?', [
        `${mehr(n, '1 Aufnahme wird', 'Aufnahmen werden')} aus dem Handy gelöscht. Das lässt sich nicht rückgängig machen.`,
        'Fotografiere die Blätter danach bitte neu, falls der PC sie noch nicht einsortiert hat.'], 'Endgültig löschen'))) return;
      await D.unlesbareWeg();
      sag('Gelöscht.');
      maleEinst();
    };
    $('speicherBtn').onclick = async () => {
      const ok = await S.dauerhaftAnfragen();
      sag(ok ? 'Android behält den Speicher jetzt dauerhaft.' : 'Android hat noch nicht zugesagt. Das klappt meist, sobald die App auf dem Startbildschirm liegt.', 4200);
      maleEinst();
    };
    $('installBtn').onclick = async () => { if (!installFrage) return; installFrage.prompt(); try { await installFrage.userChoice; } catch (e) { /* egal */ } installFrage = null; $('installBtn').hidden = true; };
  }

  /* ================= Verdrahten ================= */
  function bestandNeu(frisch) {
    SRT.suche.baue([...D.doks.values()].filter(d => !d.geloescht));
    lesePersonen(); malePersonen();
    maleThemen(); maleListe(frisch); maleWartend(); maleStand();
    if (offenId) { const d = D.doks.get(offenId); if (d) { maleDok(d); markiere(); } else if (breit()) schliesseDok(); else zurueck(); }
  }
  function anschliessen() {
    let tippUhr;
    $('suche').addEventListener('input', () => {
      $('sucheLeer').hidden = !$('suche').value;
      clearTimeout(tippUhr);
      tippUhr = setTimeout(() => { filter.suche = $('suche').value.trim(); maleListe(false, true); }, 70);
    });
    $('suche').addEventListener('keydown', e => { if (e.key === 'Enter') $('suche').blur(); });
    $('sucheLeer').onclick = () => { $('suche').value = ''; $('sucheLeer').hidden = true; filter.suche = ''; maleListe(true); $('suche').focus(); };
    $('personen').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; filter.person = b.dataset.person; malePersonen(); maleListe(true, true); });
    $('themen').addEventListener('click', e => {
      const b = e.target.closest('.chip');
      if (!b) return;
      filter.thema = filter.thema === b.dataset.thema ? '' : b.dataset.thema;
      for (const c of $('themen').children) c.setAttribute('aria-pressed', String(c.dataset.thema === filter.thema));
      themenMerk = '';
      maleListe(true, true);
    });
    $('liste').addEventListener('click', e => { const z = e.target.closest('.zeile[data-id]'); if (z) oeffneDok(z.dataset.id); });
    $('dokZu').onclick = zurueck;
    $('standBtn').onclick = abgleichVonHand;
    setInterval(() => { if (document.visibilityState === 'visible') maleStand(); }, 30000);   // "Stand: vor 5 Min." soll mitlaufen
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') maleStand(); });
    $('scanBtn').onclick = oeffneScan;
    $('scanZu').onclick = zurueck;
    $('scanLos').onclick = scanLos;
    $('ordnerNeu').addEventListener('keydown', e => { if (e.key === 'Enter') scanLos(); });
    $('scanKnipsen').onclick = () => aufnehmen('slot');
    $('scanSeite').onclick = () => aufnehmen('seite');
    $('scanDok').onclick = () => aufnehmen('dokument');
    $('scanNochmal').onclick = nochmal;
    $('scanFertig').onclick = zurueck;
    $('scanKeineNochmal').onclick = starteKamera;
    $('scanDatei').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f && runde) { blitz(); runde.arbeit = verarbeite(f, runde.modus || 'slot'); } });
    $('testDatei').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      SRT.kamera.testQuelle(f);
      const img = $('scanTestbild');
      const alt = img.src;
      img.src = URL.createObjectURL(f); img.hidden = false; $('scanKeine').hidden = true;
      if (alt) URL.revokeObjectURL(alt);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !runde) return;
      wachBleiben(true);
      if (!SRT.kamera.laeuft() && !SRT.kamera.hatTestQuelle()) starteKamera();
    });
    ziehGeste(); lupeGesten(); einrichtungAnschliessen(); einstAnschliessen();

    SRT.an('doks', () => bestandNeu(false));
    SRT.an('wartend', () => { maleWartend(); if (!D.doks.size) maleListe(false); });
    SRT.an('stand', maleStand);
    SRT.an('ablage', () => { maleStand(); maleWartend(); if (!$('einst').hidden) maleEinst(); });
    SRT.an('bild', b => {
      for (const el of document.querySelectorAll(`.bildchen[data-bild="${b.name}"]`)) fuelleBildchen(el);
      if (b.id === offenId) { const f = $('dokInhalt').querySelector(`.seite[data-bild="${b.name}"]`); if (f && f.dataset.fragt) fuelleSeite(f, D.doks.get(offenId)); }
    });
    setInterval(maleStand, 30000);
    window.addEventListener('online', maleStand);
    window.addEventListener('offline', () => { maleStand(); maleWartend(); });
    matchMedia('(min-width:700px)').addEventListener('change', () => { if (breit() && !offenId) { $('dok').hidden = true; $('dokLeer').hidden = false; } });

    /* Farbe der Handy-Leiste oben folgt dem Design */
    const leistenFarbe = () => { const f = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); if (f) document.querySelector('meta[name=theme-color]').content = f; };
    new MutationObserver(leistenFarbe).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
    leistenFarbe();
  }

  SRT.ui = {
    sag, zeigeEinrichtung, anschliessen,
    /* rueck: Ergebnis einer Rueckkehr von der Anmeldung bei Google (oder nichts) */
    async start(rueck) {
      geraet = await S.e('geraet', 'Handy');
      warAn = !!(await S.e('googleAn', false));
      bestandNeu(true);
      $('app').hidden = false;
      if (rueck) sag(rueck.ok ? 'Mit Google verbunden.' : rueckText(rueck), rueck.ok ? 0 : 5200);
    }
  };
})();

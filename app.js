/* Sortument – Start der App.
   Reihenfolge: Speicher oeffnen, Schluessel holen, (beim ersten Mal) einrichten, Bestand entschluesseln, anzeigen, abgleichen.
   Kommt der Browser gerade von der Anmeldung bei Google zurueck, hat ablage.js die Antwort schon gelesen (rueckkehr). */
(() => {
  'use strict';
  const SRT = window.SRT, S = SRT.speicher, K = SRT.krypto, D = SRT.daten, $ = SRT.$;
  const A = () => SRT.ablage;

  /* App-Dateien fuer den Betrieb ohne Netz vorhalten */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(e => SRT.melde('sw', e)); });
  }

  async function start() {
    try {
      await S.oeffnen();
      await K.laden();
    } catch (e) {
      SRT.melde('start', e);
      $('lade').querySelector('b').textContent = 'Der Speicher im Handy lässt sich nicht öffnen. Bitte die App neu starten.';
      return;
    }
    SRT.ui.anschliessen();
    S.weg('einst', 'driveOrdner').catch(() => {});   // frueher gemerkte Ordner-Kennungen: gelten nicht mehr, werden je Start neu bestimmt

    let rueck = A().rueckkehr();
    if (rueck && rueck.ok) {
      await S.eSetz('googleAn', true);
      if (K.gekoppelt()) await S.eSetz('eingerichtet', true);   // die Anmeldung war der letzte Schritt der Einrichtung
    }
    if (!K.gekoppelt() || !(await S.e('eingerichtet', false))) {
      $('lade').classList.add('weg');
      const fertig = new Promise(ok => SRT.an('eingerichtet', ok));
      SRT.ui.zeigeEinrichtung('erst', rueck);
      rueck = null;
      await fertig;
    }

    await D.laden();
    await SRT.ui.start(rueck);
    $('lade').classList.add('weg');
    S.dauerhaftAnfragen();

    /* Abgleich und Hochladen: beim Oeffnen, wenn Netz wiederkommt, wenn die App wieder nach vorn kommt */
    const los = () => { D.hochladen(); D.abgleichen(); };
    SRT.an('ablage', () => { if (A().zustand() === 'ok') los(); });
    window.addEventListener('online', los);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      D.hochladen();
      if (Date.now() - D.stand.zeit > 60000) D.abgleichen();
    });

    /* Ist die Verbindung zu Google abgelaufen, leitet die App nie von allein weiter. Die Liste zeigt dann einen Hinweis mit Knopf. */
    los();
  }
  start();
})();

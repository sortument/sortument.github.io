/* Sortument – Kamera.
   - Rueckkamera in der App (getUserMedia), Foto moeglichst in voller Aufloesung (ImageCapture.takePhoto)
   - Ausweg: Standbild aus dem Kamerabild, oder die Kamera-App des Handys ueber ein Datei-Feld
   - Foto verkleinern (lange Seite hoechstens 3000 Pixel, JPEG etwa 0,85). Dabei fallen Kamera-Angaben wie der Ort weg.
   - QR-Code lesen mit BarcodeDetector (fuer das Koppeln)
   Im Test-Modus kann ein Bild aus einer Datei die Kamera ersetzen ("Foto aus Datei"). */
(() => {
  'use strict';
  const SRT = window.SRT;
  const LANG = 3000, GUETE = 0.85;
  let strom = null, spur = null, knipser = null, video = null, testBild = null;

  function leinwand(b, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(b, h);
    const c = document.createElement('canvas'); c.width = b; c.height = h; return c;
  }
  const alsJpeg = (c, guete) => c.convertToBlob ? c.convertToBlob({ type: 'image/jpeg', quality: guete })
    : new Promise((ok, nein) => c.toBlob(b => b ? ok(b) : nein(SRT.fehler('bild')), 'image/jpeg', guete));
  async function oeffneBild(blob) {
    try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { /* aelterer Weg */ }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async'; img.src = url;
      await img.decode();
      return img;
    } catch (e) { throw SRT.fehler('bild'); } finally { URL.revokeObjectURL(url); }
  }
  function malen(quelle, lang, guete) {
    const qb = quelle.naturalWidth || quelle.videoWidth || quelle.width, qh = quelle.naturalHeight || quelle.videoHeight || quelle.height;
    if (!qb || !qh) throw SRT.fehler('bild');
    const f = Math.min(1, lang / Math.max(qb, qh));
    const b = Math.max(1, Math.round(qb * f)), h = Math.max(1, Math.round(qh * f));
    const c = leinwand(b, h), z = c.getContext('2d');
    z.imageSmoothingQuality = 'high';
    z.drawImage(quelle, 0, 0, b, h);
    return alsJpeg(c, guete);
  }

  const K = SRT.kamera = {
    laeuft: () => !!spur && spur.readyState === 'live',
    kannKamera: () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    kannQr: () => 'BarcodeDetector' in window,

    /* Kamera starten und im Video-Element zeigen. fein = volle Aufloesung fuers Fotografieren. */
    async start(videoElement, fein) {
      K.stopp();
      if (!K.kannKamera()) throw SRT.fehler('keine_kamera');
      const wunsch = { facingMode: { ideal: 'environment' }, width: { ideal: fein ? 4096 : 1280 }, height: { ideal: fein ? 3072 : 960 } };
      try { strom = await navigator.mediaDevices.getUserMedia({ audio: false, video: wunsch }); }
      catch (e) { throw SRT.fehler(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'kamera_verboten' : 'keine_kamera'); }
      spur = strom.getVideoTracks()[0];
      try { await spur.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) { /* nicht jedes Handy kann das */ }
      knipser = null;
      if (fein && 'ImageCapture' in window) { try { knipser = new ImageCapture(spur); } catch (e) { knipser = null; } }
      video = videoElement;
      video.srcObject = strom;
      video.muted = true; video.playsInline = true;
      try { await video.play(); } catch (e) { /* startet beim naechsten Tippen */ }
    },
    stopp() {
      if (strom) for (const t of strom.getTracks()) { try { t.stop(); } catch (e) { /* egal */ } }
      if (video) { try { video.srcObject = null; } catch (e) { /* egal */ } }
      strom = spur = knipser = video = null;
    },

    /* Test-Modus: ein Bild aus einer Datei steht fuer das, was die Kamera sieht */
    testQuelle(blob) { testBild = blob || null; },
    hatTestQuelle: () => !!testBild,

    /* Ein Foto machen. Gibt das rohe Bild zurueck (noch nicht verkleinert). */
    async foto() {
      if (testBild) return testBild;
      if (!K.laeuft()) throw SRT.fehler('keine_kamera');
      if (knipser) {
        const mitZeit = p => Promise.race([p, SRT.warte(6000).then(() => { throw SRT.fehler('zeit'); })]);
        try { return await mitZeit(knipser.takePhoto()); } catch (e) { knipser = null; }   // Ausweg: Standbild
      }
      if (!video || !video.videoWidth) throw SRT.fehler('keine_kamera');
      return malen(video, 99999, 0.95);
    },

    /* Rohes Bild -> {jpeg: Uint8Array, vorschau: Blob, breite, hoehe} */
    async verkleinern(blob) {
      const bild = await oeffneBild(blob);
      try {
        const [gross, klein] = await Promise.all([malen(bild, LANG, GUETE), malen(bild, 360, 0.72)]);
        const qb = bild.naturalWidth || bild.width, qh = bild.naturalHeight || bild.height, f = Math.min(1, LANG / Math.max(qb, qh));
        return { jpeg: new Uint8Array(await gross.arrayBuffer()), vorschau: klein, breite: Math.round(qb * f), hoehe: Math.round(qh * f) };
      } finally { if (bild.close) bild.close(); }
    },

    /* QR-Code suchen, bis einer passt. Gibt eine Funktion zum Anhalten zurueck. */
    qrLesen(videoElement, passt, gefunden) {
      let an = true, sucher;
      try { sucher = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { return () => {}; }
      (async function runde() {
        while (an) {
          try {
            if (videoElement.readyState >= 2) {
              for (const c of await sucher.detect(videoElement)) {
                if (an && passt(c.rawValue)) { an = false; gefunden(c.rawValue); return; }
              }
            }
          } catch (e) { /* naechster Versuch */ }
          await SRT.warte(220);
        }
      })();
      return () => { an = false; };
    }
  };
})();

/* Sortument – haelt die App-Dateien im Handy vor, damit Lesen und Suchen ohne Netz geht.
   Hier liegen nur die Dateien der App (HTML, CSS, JS, Bildchen). Dokumente fasst diese Datei nie an:
   Aufrufe der Ablage (ablage/, test/) und alles zu Google laufen an ihr vorbei.
   Neue Fassung der App: VERSION hochzaehlen. */
const VERSION = 'sortument-1.1.0';
const DATEIEN = ['./', 'index.html', 'datenschutz.html', 'design.css', 'app.css', 'design.js', 'einstellung.js', 'kern.js', 'speicher.js', 'krypto.js',
  'ablage.js', 'suche.js', 'kamera.js', 'abgleich.js', 'ui.js', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];
const BEREICH = new URL('./', self.location.href).href;
const BEKANNT = new Set(DATEIEN.map(d => d === './' ? '' : d));
const START = ['', 'index.html'];   // dieselbe Seite unter zwei Namen: immer beide zusammen auffrischen

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('sortument-') && x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(BEREICH)) return;
  const weg = r.url.slice(BEREICH.length).split(/[?#]/)[0];
  if (weg.startsWith('ablage/') || weg.startsWith('test/')) return;
  /* Erst das Netz fragen (damit neue Fassungen ankommen), nach 3 Sekunden oder ohne Netz die Kopie im Handy nehmen.
     Jede Datei liegt unter ihrem eigenen Namen im Vorrat, auch Seiten. */
  e.respondWith((async () => {
    const lager = await caches.open(VERSION);
    try {
      const frisch = await Promise.race([fetch(r), new Promise((_, nein) => setTimeout(nein, 3000))]);
      if (frisch && frisch.ok && frisch.type === 'basic' && !frisch.redirected && BEKANNT.has(weg)) {
        const namen = START.includes(weg) ? START : [weg];
        e.waitUntil(Promise.all(namen.map(n => lager.put(BEREICH + n, frisch.clone()))).catch(() => {}));
      }
      return frisch;
    } catch (x) {
      return (await lager.match(BEREICH + weg)) || Response.error();
    }
  })());
});

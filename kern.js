/* Sortument – Kern: gemeinsamer Namensraum, kleine Helfer, Nachrichten zwischen den Teilen.
   Wichtig fuer alle Dateien: In die Konsole kommen nie Inhalte, nur Fehler-Arten. */
(() => {
  'use strict';
  const SRT = window.SRT = window.SRT || {};
  SRT.version = '1.1';
  /* Test-Modus: nur mit ?test=1 UND nur auf diesem Rechner (127.0.0.1). Auf der echten Adresse laesst er sich nicht einschalten. */
  SRT.test = new URLSearchParams(location.search).get('test') === '1' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);

  /* ---------- Nachrichten ---------- */
  const hoerer = {};
  SRT.an = (name, fn) => { (hoerer[name] = hoerer[name] || []).push(fn); };
  SRT.los = (name, daten) => { for (const fn of hoerer[name] || []) { try { fn(daten); } catch (e) { SRT.melde('hoerer', e); } } };

  /* Fehler melden, ohne Inhalte: nur Stelle und Fehler-Art */
  SRT.melde = (stelle, e) => { try { console.warn('Sortument:', stelle, (e && (e.art || e.name)) || 'Fehler'); } catch (x) { /* egal */ } };

  /* Fehler mit einer Art, die die Oberflaeche versteht */
  SRT.fehler = (art, mehr) => Object.assign(new Error(art), { art }, mehr || {});

  /* ---------- Elemente bauen (immer ueber textContent, nie HTML aus Dokumenten) ---------- */
  SRT.h = (tag, eig, ...kinder) => {
    const e = document.createElement(tag);
    if (eig) for (const [k, v] of Object.entries(eig)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'data') Object.assign(e.dataset, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kinder.flat()) if (k != null && k !== false) e.append(k);
    return e;
  };
  const NS = 'http://www.w3.org/2000/svg';
  SRT.bildchen = (name, klasse) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', 'ic' + (klasse ? ' ' + klasse : ''));
    s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS(NS, 'use');
    u.setAttribute('href', '#i-' + name);
    s.append(u);
    return s;
  };
  SRT.$ = id => document.getElementById(id);

  /* ---------- Zeit und Geld ---------- */
  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const KURZ = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
  SRT.MONATE = MONATE;
  /* '2026-11-12' -> Teile, ohne Zeitzonen-Aerger */
  const teile = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? { j: +m[1], m: +m[2], t: +m[3] } : null; };
  SRT.datumLang = d => { const t = teile(d); return t ? `${t.t}. ${MONATE[t.m - 1]} ${t.j}` : ''; };
  SRT.datumKurz = d => { const t = teile(d); return t ? `${t.t}. ${KURZ[t.m - 1]}` : ''; };
  SRT.datumZahl = d => { const t = teile(d); return t ? `${String(t.t).padStart(2, '0')}.${String(t.m).padStart(2, '0')}.${t.j}` : ''; };
  SRT.monatName = schluessel => { const t = teile(schluessel + '-01'); return t ? `${MONATE[t.m - 1]} ${t.j}` : 'Ohne Datum'; };
  /* Zeitpunkt (UTC) -> Tag am Ort des Handys als 'JJJJ-MM-TT' */
  SRT.tagVonZeit = iso => {
    const d = new Date(iso);
    if (isNaN(d)) return null;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  SRT.jetztIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const geld = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  SRT.geld = b => (typeof b === 'number' && isFinite(b)) ? geld.format(b) : '';
  SRT.vorWieLang = ms => {
    if (!ms) return 'noch nie';
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 90) return 'gerade eben';
    if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
    if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
    if (s < 172800) return 'gestern';
    return `vor ${Math.round(s / 86400)} Tagen`;
  };
  SRT.groesse = n => {
    if (!(n > 0)) return '0 MB';
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' kB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',') + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(1).replace('.', ',') + ' GB';
  };
  SRT.warte = ms => new Promise(r => setTimeout(r, ms));
  SRT.zufallHex = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
  SRT.ordnerSortiert = namen => [...new Set(namen.filter(n => typeof n === 'string' && n.trim()).map(n => n.trim()))]
    .sort((a, b) => a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' }));
})();

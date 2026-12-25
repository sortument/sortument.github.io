/* Sortument – Design-Schalter. Merkt sich nur den Namen des gewaehlten Designs (localStorage, Schluessel "sortument_design").
   Laeuft vor dem ersten Bild, damit die Seite gleich in den richtigen Farben erscheint. */
(() => {
  'use strict';
  const SKINS = [
    ['gold', 'Gold Night', 'Dunkel mit Gold', ['#0b0906', '#1d170d', '#e6b84a', '#df8f45', '#f4ecd8']],
    ['pink', 'Pink', 'Dunkel mit Pink und Türkis', ['#0e0e10', '#1c1c1f', '#ff4f9a', '#33c4ea', '#f3f3f5']],
    ['blau', 'Blau', 'Ruhiges, dunkles Blau', ['#040a0e', '#121c22', '#4db7df', '#87b8a8', '#e8f1f4']],
    ['labor', 'Labor', 'Dunkelgrün mit Türkis', ['#06100e', '#12241f', '#35e0b4', '#b98aff', '#e6f3ee']],
    ['notiz', 'Notizblock', 'Hell wie liniertes Papier', ['#ece6d6', '#faf6ea', '#c9356c', '#1f63c9', '#1b2230']],
    ['notiznacht', 'Notizblock Nacht', 'Liniertes Papier im Dunkeln', ['#0f131b', '#1b212d', '#ff6fa5', '#6ea8ff', '#ece6d6']],
    ['uv', 'Schwarzlicht', 'Leuchtendes Violett', ['#07040f', '#170e2a', '#c95bff', '#29f0ff', '#f3ecff']],
    ['acid', 'Acid', 'Kräftiges Neon-Grün', ['#050805', '#111a10', '#b6ff3b', '#ff5edb', '#eef8e8']],
    ['sunrise', 'Sunrise', 'Warmes Orange', ['#120806', '#26140e', '#ff8a3d', '#ff5b92', '#fbeee4']],
    ['violett', 'Violett', 'Weiches, dunkles Violett', ['#05040b', '#130e22', '#c46bff', '#9c8dff', '#f1ecfc']],
    ['ice', 'Ice', 'Kühl und ruhig', ['#05090d', '#131c24', '#9fd8ff', '#c7e6f5', '#eef6fb']],
    ['neon', 'Neon', 'Pink und Türkis auf Dunkel', ['#0c0a12', '#1b1726', '#ff4fa3', '#2de2e6', '#f3f0fa']]];
  const MERK = 'sortument_design';
  const R = document.documentElement, gibts = s => SKINS.some(x => x[0] === s);
  let skin = 'gold';
  try { const g = localStorage.getItem(MERK); if (gibts(g)) skin = g; } catch (e) { /* dann eben Gold Night */ }
  const setze = () => { R.dataset.skin = skin; };
  setze();

  function start() {
    const b = document.getElementById('designBtn');
    if (!b) return;
    const el = (tag, klasse, text) => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text) e.textContent = text; return e; };
    const punkte = () => {
      const p = SKINS.find(x => x[0] === skin)[3], i = el('i');
      i.setAttribute('aria-hidden', 'true');
      for (const f of [p[2], p[3]]) { const s = el('span'); s.style.background = f; i.append(s); }
      b.replaceChildren(i, 'Design');
    };
    punkte();
    const d = el('dialog');
    d.id = 'designWahl'; d.setAttribute('aria-labelledby', 'designTitel');
    const kopf = el('header'), titel = el('h2', null, 'Design wählen'), zu = el('button', null, 'Schließen');
    titel.id = 'designTitel'; zu.type = 'button'; zu.dataset.zu = '';
    kopf.append(titel, zu);
    const gitter = el('div', 'dgrid');
    for (const [id, name, text, farben] of SKINS) {
      const k = el('button', 'dk'), bild = el('span', 'dv'), innen = el('span'), unter = el('span', 'dt', name);
      k.type = 'button'; k.dataset.skinId = id;
      farben.forEach((f, i) => bild.style.setProperty('--d' + (i + 1), f));
      innen.append(el('i'), el('i')); bild.append(innen);
      unter.append(el('small', null, text));
      k.append(bild, unter); gitter.append(k);
    }
    d.append(kopf, el('p', null, 'Tippe auf ein Design. Es gilt sofort und bleibt auf diesem Gerät gespeichert.'), gitter);
    document.body.append(d);
    const mark = () => d.querySelectorAll('.dk').forEach(k => k.setAttribute('aria-pressed', k.dataset.skinId === skin));
    mark();
    b.addEventListener('click', e => { e.stopPropagation(); d.showModal(); });
    d.addEventListener('click', e => {
      e.stopPropagation();
      const k = e.target.closest('.dk');
      if (k) { skin = k.dataset.skinId; try { localStorage.setItem(MERK, skin); } catch (x) { /* gilt dann nur bis zum Schliessen */ } setze(); mark(); punkte(); }
      else if (e.target === d || e.target.closest('[data-zu]')) d.close();
    });
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();

/* Finds validator codes in pasted text and shows the matching explanations. No network use. */
(function () {
  'use strict';
  const q = document.getElementById('q'), hits = document.getElementById('hits'), arts = [...document.querySelectorAll('article[data-codes]')];
  const norm = (c) => c.toUpperCase().replace(/-0+(?=\d)/g, '-'), known = new Map();
  for (const a of arts) for (const c of a.dataset.codes.split(' ')) known.set(c, a);
  const find = (c) => known.get(c) || known.get(c.replace(/-\d+$/, '-*')) || known.get(c + '-A') || (/^PEPPOL-/.test(c) ? known.get(c.replace(/(R\d+)-\d+$/, '$1')) : undefined);
  function run() {
    const t = q.value.trim(), found = [...new Set((t.match(/\b(?:BR|PEPPOL)-[A-Z0-9]+(?:-[A-Z0-9]+)*/gi) || []).map(norm))];
    const show = new Set(), miss = [];
    if (found.length) for (const c of found) { const a = find(c); if (a) show.add(a); else miss.push(c); }
    else if (t.length > 2) { const w = t.toLowerCase(); for (const a of arts) if (a.textContent.toLowerCase().includes(w)) show.add(a); }
    const on = found.length > 0 || t.length > 2;
    for (const a of arts) a.hidden = on && !show.has(a);
    for (const g of document.querySelectorAll('.grp')) g.hidden = on && ![...g.querySelectorAll('article')].some((a) => !a.hidden);
    hits.textContent = !on ? '' : (show.size ? (show.size === 1 ? '1 Erklärung gefunden.' : show.size + ' Erklärungen gefunden.') : found.length ? '' : 'Nichts gefunden. Versuchen Sie es mit dem Code aus der Meldung, zum Beispiel BR-DE-15.') + (miss.length ? ' Nicht in dieser Liste: ' + miss.join(', ') + '.' : '');
  }
  q.addEventListener('input', run);
  document.getElementById('find').hidden = false; run();
})();

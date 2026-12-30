#!/usr/bin/env node
// Command line: rechnungstabelle <files or folders...> -o invoices.xlsx [--lang de|en]
'use strict';
const C = require('./core');
const HELP = `rechnungstabelle <Dateien oder Ordner ...> -o rechnungen.xlsx [--lang de|en]

Liest XRechnung, ZUGFeRD und Factur-X (XML oder PDF) und speichert eine Tabelle.
Reads XRechnung, ZUGFeRD and Factur-X (XML or PDF) and saves one table.

  -o, --out <file>   .xlsx (invoices, line items, VAT) or .csv (invoices only)
  --lang de|en       language of the table and messages (default: de)
  --help             this text

Without -o it only lists the invoices. Existing files are never replaced.
Exit code: 0 all read, 2 some files could not be read, 1 nothing done.
`;
(async () => {
  const a = process.argv.slice(2), paths = []; let out = '', lang = 'de', usage = !a.length;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--help' || a[i] === '-h') { process.stdout.write(HELP); return; }
    if (a[i] === '-o' || a[i] === '--out') { out = a[++i] || ''; usage = usage || !out; } else if (a[i] === '--lang') { lang = a[++i]; usage = usage || !/^(de|en)$/.test(lang || ''); }
    else if (a[i].startsWith('-')) usage = true; else paths.push(a[i]);
  }
  if (usage || !paths.length) { process.stderr.write(HELP); process.exitCode = 1; return; }
  const de = lang === 'de', T = C.E.text(de), dirs = new C.Folders(null);
  try {
    const target = out && dirs.target(out), { list, bad } = await C.readAll(dirs.find(paths));
    for (const b of bad) console.error(`${b.file}: ${C.say(de)[b.code]}`);
    if (target && list.length) { await C.write(target, list, de); }
    else for (const v of list) console.log([v.number || '-', v.issued, v.seller.name, T.m(v.gross, v.currency), v.file].join('\t'));
    if (list.length) for (const v of list) for (const n of T.notes(v)) console.error(`${v.file}: ${n}`);
    console.error(T.L(`${list.length} gelesen, ${bad.length} nicht lesbar.`, `${list.length} read, ${bad.length} not readable.`) + (target && list.length ? ' ' + target : ''));
    process.exitCode = !list.length ? 1 : bad.length ? 2 : 0;
  } catch (e) { const m = C.explain(e, de); if (!m) throw e; console.error(m); process.exitCode = 1; }
})();

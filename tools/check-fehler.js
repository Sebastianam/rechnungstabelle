// Compares src/fehler.js with the official rules. Usage: node check-fehler.js <dir with x/, en-ubl/, en-cii/ from the KoSIT and EN 16931 releases>
const fs = require('fs'), path = require('path'), assert = require('assert/strict'), D = process.argv[2], F = require('../src/fehler');
const rd = (f) => fs.readFileSync(path.join(D, f), 'utf8'), norm = (c) => c.toUpperCase().replace(/-0+(?=\d)/g, '-').replace(/^(PEPPOL-EN16931-R\d+)-\d$/, '$1');
const src = { ubl: [rd('x/schematron/ubl/XRechnung-UBL-validation.sch'), rd('en-ubl/schematron/preprocessed/EN16931-UBL-validation-preprocessed.sch')], cii: [rd('x/schematron/cii/XRechnung-CII-validation.sch'), rd('en-cii/schematron/preprocessed/EN16931-CII-validation-preprocessed.sch')] };
const rules = { ubl: new Map(), cii: new Map() };
for (const k of ['ubl', 'cii']) for (const t of src[k]) for (const r of t.matchAll(/<rule\b[^>]*context="([^"]*)"[^>]*>([\s\S]*?)<\/rule>/g)) for (const a of r[2].matchAll(/<assert\b([^>]*(?:"[^"]*"[^>]*)*)>/g)) {
  const id = norm(/\bid="([^"]+)"/.exec(a[1])[1]), v = rules[k].get(id) || { flag: /flag="(\w+)"/.exec(a[1])[1], text: '' }; v.text += r[1] + ' ' + a[1]; for (const l of t.matchAll(/<let\b[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) if (a[1].includes('$' + l[1])) v.text += ' ' + l[2]; rules[k].set(id, v); }
let n = 0, paths = 0; const seen = new Set(), ids = new Set(), bad = [];
for (const [, , es] of F.groups) for (const [cs, title, , , ubl, cii] of es) {
  assert.ok(!ids.has(F.id(cs)), 'duplicate id ' + F.id(cs)); ids.add(F.id(cs));
  for (const c of cs) { if (c.endsWith('*')) continue; n++; assert.ok(!seen.has(c), 'twice: ' + c); seen.add(c);
    const u = rules.ubl.get(c), i = rules.cii.get(c); if (!u || !i) { bad.push(`${c}: not in ${!u ? 'UBL ' : ''}${!i ? 'CII' : ''}`); continue; }
    const want = { fatal: undefined, warning: 'Warnung', information: 'Hinweis' }; for (const r of [u, i]) if (want[r.flag] !== F.soft[c]) bad.push(`${c}: flag ${r.flag}, page says ${F.soft[c] || 'Fehler'}`); }
  for (const [k, p] of [['ubl', ubl], ['cii', cii]]) if (p) { paths++; const leaf = p.split('/').pop(), all = cs.map((c) => (rules[k].get(c) || { text: '' }).text).join(' '); if (!all.includes(leaf)) bad.push(`${cs[0]} ${k}: ${leaf} not in the rule`);
    for (const e of p.split('/')) if (!src[k].join().includes(e)) bad.push(`${cs[0]} ${k}: ${e} unknown element`); }
}
console.log(n, 'codes and', paths, 'paths checked'); if (bad.length) { console.log(bad.join('\n')); process.exit(1); }

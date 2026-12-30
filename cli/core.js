// Finds, reads and exports invoices on this computer. No network use.
'use strict';
const fs = require('fs'), path = require('path');
const { DOMParser, onWarningStopParsing } = require('@xmldom/xmldom');

// The reader was written for browsers. Give it the two browser features Node does not have.
globalThis.window = globalThis.window || globalThis;
globalThis.DOMParser = class {
  parseFromString(s, type) { // the text is already decoded, so its encoding label no longer matters
    let doc; try { doc = new DOMParser({ onError: onWarningStopParsing }).parseFromString(s.replace(/^<\?xml[^>]*\?>/, ''), type); } catch (e) { throw new Error('badxml'); }
    const proto = Object.getPrototypeOf(doc.documentElement);
    if (!('children' in proto)) Object.defineProperty(proto, 'children', { get() { const a = []; for (let n = this.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) a.push(n); return a; } });
    return doc;
  }
};
const beside = path.join(__dirname, 'invoice.js');
require(fs.existsSync(beside) ? beside : '../src/assets/invoice.js');
const E = globalThis.EInvoice;

const MAX_FILES = 5000, MAX_BYTES = 25e6;
const fail = (code, detail) => Object.assign(new Error(code), { code, detail });
const inside = (root, p) => { const r = path.relative(root, p); return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r)); };

class Folders { // null = no limit (command line); a list = only these folders (AI assistants)
  constructor(roots) { this.roots = roots && roots.map((r) => { try { return fs.realpathSync(r); } catch (e) { return null; } }).filter(Boolean); }
  check(real, shown) { if (this.roots && !this.roots.some((r) => inside(r, real))) throw fail('denied', shown); return real; }
  resolve(p) { return path.resolve(this.roots && this.roots.length ? this.roots[0] : process.cwd(), p); }
  existing(p) {
    const full = this.resolve(p); let real;
    try { real = fs.realpathSync(full); } catch (e) { if (this.roots && !this.roots.some((r) => inside(r, full))) throw fail('denied', p); throw fail('notfound', p); }
    return this.check(real, p);
  }
  target(p) {
    const full = this.resolve(p); let dir;
    try { dir = fs.realpathSync(path.dirname(full)); } catch (e) { throw fail(this.roots && !this.roots.some((r) => inside(r, full)) ? 'denied' : 'notfound', path.dirname(p)); }
    return path.join(this.check(dir, p), path.basename(full));
  }
  find(paths) { // links inside folders are not followed
    const out = new Set();
    const add = (f) => { out.add(f); if (out.size > MAX_FILES) throw fail('toomany', String(MAX_FILES)); };
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const f = path.join(d, e.name);
      if (e.isDirectory()) { if (!e.name.startsWith('.')) walk(f); } else if (e.isFile() && /\.(xml|pdf)$/i.test(e.name)) add(f); } };
    for (const p of paths) { const real = this.existing(p), st = fs.statSync(real); if (st.isDirectory()) walk(real); else if (st.isFile()) add(real); else throw fail('notfound', p); }
    return [...out];
  }
}

async function readAll(files) {
  const list = [], bad = [];
  let base = files.length ? path.dirname(files[0]) : ''; while (files.some((f) => !inside(base, f))) { const up = path.dirname(base); if (up === base) break; base = up; }
  for (const f of files) {
    const name = path.relative(base, f) || f;
    try { if (fs.statSync(f).size > MAX_BYTES) throw new Error('big'); list.push(await E.read(name, new Uint8Array(fs.readFileSync(f)))); }
    catch (e) { bad.push({ file: name, code: ['encrypted', 'noxml', 'badxml', 'notinvoice', 'big'].includes(e.message) ? e.message : 'unreadable' }); }
  }
  E.compare(list); return { base, list, bad };
}

function totals(list) { // credit notes are subtracted, as on the website
  const t = {};
  for (const v of list) { const s = v.credit && (v.gross || 0) > 0 ? -1 : 1, c = (t[v.currency || '?'] = t[v.currency || '?'] || { net: 0, vat: 0, gross: 0 }); c.net += s * (v.net || 0); c.vat += s * (v.tax || 0); c.gross += s * (v.gross || 0); }
  for (const c of Object.values(t)) for (const k in c) c[k] = E.r2(c[k]);
  return t;
}

async function write(file, list, de) { // never replaces an existing file
  const s = E.text(de).sheets(list), kind = path.extname(file).toLowerCase();
  if (kind !== '.xlsx' && kind !== '.csv') throw fail('ext', path.basename(file));
  const blob = kind === '.xlsx' ? E.xlsx(s) : E.csv(s[0], de);
  try { fs.writeFileSync(file, Buffer.from(await blob.arrayBuffer()), { flag: 'wx' }); } catch (e) { throw e.code === 'EEXIST' ? fail('exists', file) : fail('write', `${file} (${e.code})`); }
}

const say = (de) => { const L = (d, e) => (de ? d : e); return {
  encrypted: L('Das PDF ist verschlüsselt.', 'The PDF is encrypted.'), noxml: L('Das PDF enthält keine Rechnungsdaten. Es ist vermutlich keine E-Rechnung.', 'The PDF has no invoice data. It is probably not an e-invoice.'),
  badxml: L('Die XML-Datei ist beschädigt oder unvollständig.', 'The XML file is damaged or incomplete.'), notinvoice: L('Keine Rechnung im Format UBL, CII oder ZUGFeRD.', 'Not a UBL, CII or ZUGFeRD invoice.'),
  big: L('Die Datei ist größer als 25 MB.', 'The file is larger than 25 MB.'), unreadable: L('Die Datei konnte nicht gelesen werden.', 'The file could not be read.'),
  denied: L('Außerhalb der freigegebenen Ordner', 'Outside the allowed folders'), notfound: L('Nicht gefunden', 'Not found'), toomany: L('Zu viele Dateien, höchstens', 'Too many files, the limit is'),
  ext: L('Der Name muss auf .xlsx oder .csv enden', 'The name must end in .xlsx or .csv'), exists: L('Datei gibt es schon, sie wurde nicht ersetzt', 'File already exists and was not replaced'), write: L('Speichern nicht möglich', 'Could not save'),
}; };
const explain = (e, de) => (e.code && say(de)[e.code] ? `${say(de)[e.code]}: ${e.detail}` : null);

module.exports = { Folders, readAll, totals, write, say, explain, E };

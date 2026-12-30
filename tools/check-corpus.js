// Runs the reader on every public sample. Usage: NODE_PATH=/usr/lib/node_modules node check-corpus.js <dir>...
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === '.git' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
(async () => {
  const files = process.argv.slice(2).flatMap(walk).filter((f) => /\.(xml|pdf)$/i.test(f) && !/_vendor|fatturaPA|r\/[^/]+\.xml$/.test(f));
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/snap/bin/chromium', args: ['--no-sandbox'] }), p = await b.newPage();
  await p.goto('about:blank'); await p.addScriptTag({ path: path.join(__dirname, '../site/assets/invoice.js') });
  const tally = {}; let ok = 0;
  for (const f of files) {
    const r = await p.evaluate(async ([n, b64]) => { const u = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      try { const v = await EInvoice.read(n, u); return { v }; } catch (e) { return { err: e.message }; } }, [path.basename(f), fs.readFileSync(f).toString('base64')]);
    const rel = f.replace(/^\/tmp\/c\d\/r\//, '');
    if (r.err) { console.log('ERR', r.err, rel); tally[r.err] = (tally[r.err] || 0) + 1; continue; }
    ok++; if (r.v.issues.length) console.log('CHK', rel, r.v.format, r.v.profile.split(':').pop(), JSON.stringify(r.v.issues.map((i) => [i.code, i.a, i.b])));
  }
  console.log({ files: files.length, ok, ...tally }); await b.close();
})();

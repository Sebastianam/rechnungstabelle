// Usage: NODE_PATH=/usr/lib/node_modules node check-ui.js <base> [dir with XML-Rechnung samples]
const { chromium } = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const B = process.argv[2], S = process.argv[3];
(async () => {
  fs.mkdirSync('/tmp/rt', { recursive: true });
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/snap/bin/chromium', args: ['--no-sandbox'] }), errs = [];
  const open = async (width, colorScheme = 'light') => { const c = await br.newContext({ viewport: { width, height: 900 }, colorScheme, acceptDownloads: true }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); return p; };
  const fits = async (p, w) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' overflows');
  const save = async (p, id) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(id)]); const f = '/tmp/rt/' + d.suggestedFilename(); // snap Chromium has its own /tmp, so take the bytes from the page
    const b = await p.evaluate(async () => { const u = new Uint8Array(await window.__blob.arrayBuffer()); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); }); fs.writeFileSync(f, Buffer.from(b, 'base64')); return f; };
  const p = await open(1200); const reqs = []; await p.addInitScript(() => { const c = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blob = b; return c.call(URL, b); }; }); await p.goto(B + '/', { waitUntil: 'networkidle' }); p.on('request', (r) => { if (!r.url().startsWith('blob:')) reqs.push(r.url()); });
  await p.context().setOffline(true); // everything below must work without a network
  await p.click('#sample'); await p.waitForSelector('#rows tr:nth-child(4)');
  assert.match(await p.textContent('#sum'), /439,3083,47522,77/); // net 119.50+149.80+255-85, credit note subtracted
  assert.match(await p.textContent('#rows tr:nth-child(2)'), /1 Hinweis/); assert.match(await p.textContent('#rows tr:nth-child(1)'), /stimmig/);
  await p.screenshot({ path: '/tmp/rt/wide.png', fullPage: true });
  await p.click('#rows tr:nth-child(2) button'); assert.match(await p.textContent('#detail'), /Andere Bankverbindung als in B-1001/); await p.screenshot({ path: '/tmp/rt/detail.png' }); await p.click('#close');
  await p.setInputFiles('#files', { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 nothing') }); await p.waitForSelector('#bad li'); assert.match(await p.textContent('#bad'), /keine lesbaren Rechnungsdaten/);
  const evil = `<?xml version="1.0"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:b="urn:b"><b:ID>=HYPERLINK("http://x")</b:ID><b:Note>&lt;img src=x onerror=alert(1)&gt;</b:Note></Invoice>`;
  await p.setInputFiles('#files', { name: 'evil.xml', mimeType: 'text/xml', buffer: Buffer.from(evil) }); await p.waitForSelector('#rows tr:nth-child(5)');
  const csv = fs.readFileSync(await save(p, '#csv'), 'utf8'); assert.ok(csv.startsWith('\uFEFFRechnungsnummer;')); assert.match(csv, /119,5;22,71;142,21/); assert.ok(csv.includes(`"'=HYPERLINK(`)); await save(p, '#csv2');
  const x = await save(p, '#xlsx');
  const out = execFileSync('python3', ['-I', '-c', `import zipfile,sys,xml.dom.minidom as m
z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None
[m.parseString(z.read(n)) for n in z.namelist()];s=z.read('xl/worksheets/sheet1.xml').decode()
assert '<f>' not in s;assert '<v>142.21</v>' in s;print(len(z.namelist()))`, x]).toString(); assert.equal(out.trim(), '8');
  assert.deepEqual(reqs, []); await p.context().setOffline(false);
  await p.click('#clear'); assert.ok(await p.isHidden('#result'));
  if (S) { // the same invoice in three formats must read the same
    const base = (d, x) => fs.readdirSync(path.join(S, d)).filter((f) => f.endsWith(x)).map((f) => f.slice(0, -x.length)); const cii = new Set(base('CII', '.cii.xml')), fx = new Set(base('FX', '.pdf'));
    let n = 0; for (const f of base('UBL', '.ubl.xml').filter((x) => cii.has(x) && fx.has(x))) {
      const r = await p.evaluate(async (a) => { const o = []; for (const b of a) { const v = await EInvoice.read('f', Uint8Array.from(atob(b), (c) => c.charCodeAt(0))); o.push(JSON.stringify([v.number, v.issued, v.seller.name, v.seller.vat, v.buyer.name, v.currency, v.net, v.tax, v.gross, v.prepaid || 0, v.payable, v.ibans.map((i) => i.replace(/\s/g, '')), v.vat.map((t) => [t.rate, t.basis, t.tax]), v.lines.map((l) => [l.name, l.qty, l.net])])); } return o; }, [`UBL/${f}.ubl.xml`, `CII/${f}.cii.xml`, `FX/${f}.pdf`].map((q) => fs.readFileSync(path.join(S, q)).toString('base64')));
      if (r[0] === r[1] && r[1] === r[2]) n++; else console.log('DIFF', f, '\n ', r.join('\n  '));
    } console.log('same in all three formats:', n);
    const fs2 = [...fx].map((f) => ({ name: f + '.pdf', mimeType: 'application/pdf', buffer: fs.readFileSync(path.join(S, 'FX', f + '.pdf')) })), t = Date.now(); await p.setInputFiles('#files', fs2); await p.waitForSelector(`#rows tr:nth-child(${fs2.length})`); console.log(fs2.length, 'PDFs read in', Date.now() - t, 'ms');
  }
  const m = await open(360, 'dark');
  for (const u of ['/', '/en/', '/xml-rechnung-oeffnen/', '/xrechnung-fehler/', '/ki-assistent/', '/en/ai-assistant/', '/e-rechnung-2027/', '/datenschutz/', '/en/privacy/']) { await m.goto(B + u); await fits(m, u); }
  await m.goto(B + '/xml-rechnung-oeffnen/'); await m.click('#sample'); await m.waitForSelector('#rows tr:nth-child(4)'); await fits(m, 'xml page results'); await m.screenshot({ path: '/tmp/rt/xml.png', fullPage: true }); await m.click('#rows button'); assert.match(await m.textContent('#detail'), /B-1001/);
  { await m.goto(B + '/xrechnung-fehler/'); const vis = () => m.$$eval('article', (a) => a.filter((x) => x.offsetParent).map((x) => x.id)), all = await vis(); assert.ok(all.length > 60);
    const ask = async (t) => { await m.fill('#q', t); return vis(); };
    assert.deepEqual(await ask('Error [BR-DE-15] Das Element fehlt\n[BR-CO-10]-Sum of ... val: BR-S-08, br-de-23-a; PEPPOL-EN16931-R043-1 BR-DEC-12 BR-XX-99 BR-02'), ['br-de-15', 'br-de-23-a', 'br-co-10', 'br-dec', 'br-s-08', 'br-01']);
    assert.match(await m.textContent('#hits'), /6 Erklärungen gefunden\. Nicht in dieser Liste: PEPPOL-EN16931-R043-1, BR-XX-99\./); await fits(m, 'error search'); await m.screenshot({ path: '/tmp/rt/fehler.png' });
    assert.deepEqual(await ask('leitweg'), ['br-de-15']); assert.deepEqual(await ask('qqqq'), []); assert.match(await m.textContent('#hits'), /Nichts gefunden/); assert.equal((await ask('')).length, all.length);
    await p.goto(B + '/xrechnung-fehler/'); await p.screenshot({ path: '/tmp/rt/fehler-wide.png' }); }
  await m.goto(B + '/en/'); await m.click('#sample'); await m.waitForSelector('#rows tr'); await fits(m, 'results'); await m.screenshot({ path: '/tmp/rt/phone.png' }); await m.click('#rows button'); await m.screenshot({ path: '/tmp/rt/phone-detail.png' });
  { assert.ok(await p.evaluate(() => fetch('/robots.txt').then(() => false, () => true)), 'CSP must block requests'); errs.splice(0, errs.length, ...errs.filter((e) => !/robots\.txt|Refused to connect|Content Security Policy|Fetch API/.test(e))); }
  assert.deepEqual(errs, []); console.log('ui ok'); await br.close();
})().catch((e) => { console.error(e); process.exit(1); });

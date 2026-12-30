// Opens the single-file versions from disk. Usage: NODE_PATH=/usr/lib/node_modules node check-offline.js
const { chromium } = require('playwright'), assert = require('assert/strict'), path = require('path'), zlib = require('zlib'), { pathToFileURL } = require('url');
const xml = `<?xml version="1.0"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:b="urn:b"><b:ID>PDF-1</b:ID></Invoice>`;
const z = zlib.deflateSync(Buffer.from(xml)), pdf = Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<</Type /EmbeddedFile /Filter /FlateDecode /Length ${z.length}>>\nstream\n`), z, Buffer.from('\nendstream\nendobj\n')]);
(async () => {
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/snap/bin/chromium', args: ['--no-sandbox'] });
  for (const f of ['rechnungstabelle-offline.html', 'rechnungstabelle-offline-en.html']) {
    const c = await br.newContext({ viewport: { width: 360, height: 800 }, acceptDownloads: true }), p = await c.newPage(), errs = [], reqs = []; p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    const url = pathToFileURL(path.join(__dirname, '../site/download', f)).href;
    p.on('request', (r) => { if (r.url() !== url && !r.url().startsWith('blob:')) reqs.push(r.url()); });
    await p.goto(url); await p.click('#sample'); await p.waitForSelector('#rows tr:nth-child(4)');
    await p.setInputFiles('#files', { name: 'a.pdf', mimeType: 'application/pdf', buffer: pdf }); await p.waitForSelector('#rows tr:nth-child(5)');
    assert.match(await p.textContent('#rows tr:nth-child(5)'), /PDF-1/);
    for (const id of ['#xlsx', '#csv', '#csv2']) { const [d] = await Promise.all([p.waitForEvent('download'), p.click(id)]); assert.match(d.suggestedFilename(), /\.(xlsx|csv)$/); }
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('header')).display) !== '', true);
    assert.ok(await p.evaluate(() => document.styleSheets.length === 1 && document.styleSheets[0].cssRules.length > 5), 'style blocked');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflows');
    await p.click('#rows button'); assert.match(await p.textContent('#detail'), /B-1001/);
    assert.deepEqual([errs, reqs], [[], []]); await c.close(); console.log(f, 'ok');
  }
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });

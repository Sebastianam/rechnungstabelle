// Tests the command line and the MCP server. Usage: node check-cli.js [folder with mcp.js and rechnungstabelle.js]
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const S = path.resolve(process.argv[2] || path.join(__dirname, '../cli')), tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-')));
const inv = (n, iban, gross = '119.00', name = 'Muster & Söhne') => `<?xml version="1.0" encoding="UTF-8"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:a="urn:a" xmlns:b="urn:b"><b:ID>${n}</b:ID><b:IssueDate>2027-01-04</b:IssueDate><b:DocumentCurrencyCode>EUR</b:DocumentCurrencyCode><a:AccountingSupplierParty><a:Party><a:PartyTaxScheme><b:CompanyID>DE000000001</b:CompanyID><a:TaxScheme><b:ID>VAT</b:ID></a:TaxScheme></a:PartyTaxScheme><a:PartyLegalEntity><b:RegistrationName>${name.replace('&', '&amp;')}</b:RegistrationName></a:PartyLegalEntity></a:Party></a:AccountingSupplierParty><a:AccountingCustomerParty><a:Party><a:PartyName><b:Name>Beispiel GmbH</b:Name></a:PartyName></a:Party></a:AccountingCustomerParty><a:PaymentMeans><a:PayeeFinancialAccount><b:ID>${iban}</b:ID></a:PayeeFinancialAccount></a:PaymentMeans><a:TaxTotal><b:TaxAmount currencyID="EUR">19.00</b:TaxAmount></a:TaxTotal><a:LegalMonetaryTotal><b:LineExtensionAmount>100.00</b:LineExtensionAmount><b:TaxExclusiveAmount>100.00</b:TaxExclusiveAmount><b:TaxInclusiveAmount>${gross}</b:TaxInclusiveAmount><b:PayableAmount>${gross}</b:PayableAmount></a:LegalMonetaryTotal></Invoice>`;
const box = path.join(tmp, 'Rechnungen März'), w = (f, s) => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), s); };
w('Rechnungen März/a.xml', inv('A-1', 'DE79000000001234567890')); w('Rechnungen März/sub/b.xml', inv('A-2', 'DE89370400440532013000')); w('Rechnungen März/sub/c.XML', inv('=1+1', 'DE79000000001234567890', '120.00'));
w('Rechnungen März/broken.xml', '<Invoice><a></Invoice>'); w('Rechnungen März/bomb.xml', '<!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2">&b;</Invoice>'); w('Rechnungen März/scan.pdf', '%PDF-1.4 nothing'); w('Rechnungen März/note.txt', 'x');
w('secret/s.xml', inv('SECRET', 'DE79000000001234567890')); w('Rechnungen März2/s.xml', inv('SECRET', 'DE79000000001234567890'));
fs.symlinkSync(path.join(tmp, 'secret'), path.join(box, 'link')); fs.symlinkSync(path.join(tmp, 'secret/s.xml'), path.join(box, 'link.xml')); fs.symlinkSync(path.join(tmp, 'secret/new.xlsx'), path.join(box, 'dangling.xlsx'));
const cli = (...a) => { const r = spawnSync(process.execPath, [path.join(S, 'rechnungstabelle.js'), ...a], { encoding: 'utf8', cwd: tmp }); return { code: r.status, out: r.stdout, err: r.stderr }; };

function server(...folders) {
  const p = spawn(process.execPath, [path.join(S, 'mcp.js'), ...folders], { cwd: '/' }), wait = []; let buf = '', id = 0;
  p.stderr.on('data', (d) => assert.fail('stderr: ' + d));
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); wait.shift()(m); } });
  const raw = (s) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('no answer to ' + s)), 8000); wait.push((m) => { clearTimeout(t); ok(m); }); p.stdin.write(s + '\n'); });
  const rpc = (method, params) => raw(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }));
  const tool = async (name, args) => { const r = (await rpc('tools/call', { name, arguments: args })).result; return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text); };
  return { p, raw, rpc, tool };
}
(async () => {
  let r = cli('Rechnungen März', '-o', 'out.xlsx'); assert.equal(r.code, 2, r.err); assert.match(r.err, /3 gelesen, 3 nicht lesbar/); assert.match(r.err, /beschädigt/); assert.match(r.err, /Andere Bankverbindung/);
  assert.equal(fs.readFileSync(path.join(tmp, 'out.xlsx')).readUInt32LE(0), 0x04034b50);
  const before = fs.readFileSync(path.join(tmp, 'out.xlsx')); r = cli('Rechnungen März', '-o', 'out.xlsx'); assert.equal(r.code, 1); assert.match(r.err, /nicht ersetzt/); assert.deepEqual(fs.readFileSync(path.join(tmp, 'out.xlsx')), before);
  r = cli('Rechnungen März/a.xml', '-o', 'out.csv', '--lang', 'en'); assert.equal(r.code, 0); assert.match(fs.readFileSync(path.join(tmp, 'out.csv'), 'utf8'), /^\uFEFFInvoice number,/);
  r = cli('Rechnungen März/a.xml'); assert.equal(r.code, 0); assert.match(r.out, /A-1\t2027-01-04\tMuster & Söhne\t119,00 EUR/);
  assert.equal(cli('missing').code, 1); assert.equal(cli().code, 1); assert.equal(cli('--help').code, 0); assert.equal(cli('Rechnungen März', '-o').code, 1); assert.equal(cli('Rechnungen März', '-o', 'x.exe').code, 1);

  const s = server(box); let m = await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }); assert.equal(m.result.protocolVersion, '2025-06-18');
  s.p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  m = await s.rpc('tools/list'); assert.deepEqual(m.result.tools.map((t) => t.name), ['export_invoices', 'list_invoices', 'read_invoice']);
  assert.equal((await s.rpc('nope')).error.code, -32601); assert.equal((await s.raw('{bad')).error.code, -32700); assert.equal((await s.rpc('tools/call', { name: 'x' })).error.code, -32602);
  let t = await s.tool('list_invoices', { paths: ['.'], language: 'en' }); assert.equal(t.invoices, 3); assert.equal(t.unreadable, 3); assert.deepEqual(t.totals_all_invoices, { EUR: { net: 300, vat: 57, gross: 358 } }); assert.ok(!JSON.stringify(t).includes('SECRET'));
  assert.equal((await s.tool('list_invoices', { paths: ['.'], only_with_notes: true })).matching, 2);
  t = await s.tool('read_invoice', { path: 'a.xml' }); assert.equal(t.seller.name, 'Muster & Söhne'); assert.equal(t.number, 'A-1');
  t = await s.tool('export_invoices', { paths: ['.'], output: 'liste.xlsx' }); assert.equal(t.invoices, 3); assert.equal(t.with_check_notes, 2); assert.ok(fs.existsSync(path.join(box, 'liste.xlsx'))); assert.ok(!/Muster|A-1/.test(JSON.stringify(t)));
  assert.match((await s.tool('export_invoices', { paths: ['.'], output: 'liste.xlsx' })).error, /nicht ersetzt/);
  for (const p of ['..', '../secret/s.xml', path.join(tmp, 'secret'), 'link', 'link.xml', '../Rechnungen März2', '/etc', '../nothing-here']) assert.match((await s.tool('list_invoices', { paths: [p] })).error || 'READ', /freigegebenen/, p);
  for (const o of ['../x.xlsx', 'link/x.xlsx', '/tmp/x.csv']) assert.match((await s.tool('export_invoices', { paths: ['a.xml'], output: o })).error || 'WROTE', /freigegebenen/, o);
  assert.match((await s.tool('export_invoices', { paths: ['a.xml'], output: 'dangling.xlsx' })).error, /nicht ersetzt/); assert.ok(!fs.existsSync(path.join(tmp, 'secret/new.xlsx')));
  for (const a of [{}, { paths: [] }, { paths: [1] }, { paths: ['.'], offset: -1 }, { paths: ['.'], foo: 1 }, { paths: ['.'], language: 'fr' }]) assert.ok((await s.tool('list_invoices', a)).error);
  assert.ok((await s.tool('export_invoices', { paths: ['.'], output: 'x.sh' })).error); assert.ok((await s.tool('read_invoice', { path: '.' })).error);
  s.p.stdin.end(); assert.equal(await new Promise((ok) => s.p.on('exit', ok)), 0);
  const none = server(); assert.match((await none.tool('list_invoices', { paths: ['/'] })).error, /No allowed folder/); none.p.kill();
  fs.rmSync(tmp, { recursive: true }); console.log('cli and mcp ok');
})().catch((e) => { console.error(e); process.exit(1); });

// Builds dist/rechnungstabelle.mcpb (a zip that AI apps can install) and .tgz (for npx), and copies both to site/download. Needs npx.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const R = path.join(__dirname, '..'), D = path.join(R, 'dist'), S = path.join(D, 'bundle'), { version } = require('../package.json');
fs.writeFileSync(path.join(__dirname, 'version.json'), `{ "version": "${version}" }\n`);
fs.rmSync(S, { recursive: true, force: true }); fs.mkdirSync(path.join(S, 'server'), { recursive: true });
for (const f of ['core.js', 'mcp.js', 'rechnungstabelle.js', 'version.json']) fs.copyFileSync(path.join(__dirname, f), path.join(S, 'server', f));
fs.copyFileSync(path.join(R, 'src/assets/invoice.js'), path.join(S, 'server/invoice.js'));
const X = 'node_modules/@xmldom/xmldom'; for (const f of ['package.json', 'LICENSE', 'lib']) fs.cpSync(path.join(R, X, f), path.join(S, X, f), { recursive: true });
fs.writeFileSync(path.join(S, 'LICENSE'), fs.readFileSync(fs.existsSync(path.join(R, 'LICENSE')) ? path.join(R, 'LICENSE') : path.join(R, 'work/repo/LICENSE')));
fs.writeFileSync(path.join(S, 'manifest.json'), JSON.stringify({
  manifest_version: '0.3', name: 'rechnungstabelle', display_name: 'Rechnungstabelle', version,
  description: 'Reads XRechnung, ZUGFeRD and Factur-X e-invoices from your folders and saves them as one Excel table.',
  long_description: 'Lists, checks and exports many e-invoices at once (XML, or PDF with embedded data). Files are read on your computer, only in the folder you choose. What a tool returns, such as amounts and supplier names, is sent to the AI service you use. The export tool returns only counts and the path of the saved table. Not an official EN 16931 validation and not tax advice.',
  author: { name: 'Rechnungstabelle', email: 'rechnungstabelle@intirama.com', url: 'https://rechnungstabelle.intirama.com' }, homepage: 'https://rechnungstabelle.intirama.com', support: 'https://rechnungstabelle.intirama.com/en/ai-assistant/',
  privacy_policies: ['https://rechnungstabelle.intirama.com/en/privacy/'], license: 'MIT',
  keywords: ['xrechnung', 'zugferd', 'factur-x', 'e-invoice', 'excel'],
  server: { type: 'node', entry_point: 'server/mcp.js', mcp_config: { command: 'node', args: ['${__dirname}/server/mcp.js', '${user_config.folder}'] } },
  user_config: { folder: { type: 'directory', title: 'Invoice folder / Rechnungsordner', description: 'The only folder this extension may read from and save tables to.', required: true } },
  tools: [{ name: 'export_invoices', description: 'Save e-invoices as one Excel or CSV table' }, { name: 'list_invoices', description: 'List and check e-invoices' }, { name: 'read_invoice', description: 'Read one e-invoice in full' }],
  compatibility: { platforms: ['darwin', 'win32', 'linux'], runtimes: { node: '>=20' } },
}, null, 2));
const out = path.join(D, 'rechnungstabelle.mcpb'), npx = (...a) => execFileSync('npx', ['-y', '@anthropic-ai/mcpb@2.1.2', ...a], { stdio: 'inherit' });
npx('validate', path.join(S, 'manifest.json')); npx('pack', S, out);
const tgz = execFileSync('npm', ['pack', '--silent', '--pack-destination', D], { cwd: R, encoding: 'utf8' }).trim(); fs.renameSync(path.join(D, tgz), path.join(D, 'rechnungstabelle.tgz'));
fs.mkdirSync(path.join(R, 'site/download'), { recursive: true }); for (const f of ['rechnungstabelle.mcpb', 'rechnungstabelle.tgz']) fs.copyFileSync(path.join(D, f), path.join(R, 'site/download', f));
console.log(require('crypto').createHash('sha256').update(fs.readFileSync(out)).digest('hex'), out);

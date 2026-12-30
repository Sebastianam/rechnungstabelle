// Packs each language into one HTML file that runs from disk. Called by build.js.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
module.exports = (O, B, version) => {
  const rd = (f) => fs.readFileSync(path.join(O, f), 'utf8'), hash = (s) => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;
  const css = rd('assets/style.css'), js = [rd('assets/invoice.js'), rd('assets/app.js')];
  for (const s of js) if (/<\/script|<!--/i.test(s)) throw new Error('script cannot be inlined');
  fs.mkdirSync(path.join(O, 'download'), { recursive: true });
  for (const [src, out, note] of [['index.html', 'rechnungstabelle-offline.html', 'Offline-Version'], ['en/index.html', 'rechnungstabelle-offline-en.html', 'Offline version']]) {
    let h = rd(src);
    const sub = (re, to) => { if (!re.test(h)) throw new Error('not found: ' + re); h = h.replace(re, () => to); };
    sub(/<p class="off">.*?<\/p>/, '');
    sub(/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${js.map(hash).join(' ')}; style-src ${hash(css)}; connect-src 'none'; form-action 'none'; base-uri 'none'"><meta name="robots" content="noindex">`);
    sub(/<link rel="icon"[^>]*><link rel="stylesheet"[^>]*>/, `<style>${css}</style>`);
    sub(/<script src=.*<\/script>/s, js.map((s) => `<script>${s}</script>`).join(''));
    h = h.replace(/href="\/(?!\/)/g, () => `href="${B}/`);
    sub(/<footer>/, `<footer><span>${note} ${version}</span>`);
    fs.writeFileSync(path.join(O, 'download', out), h);
  }
};

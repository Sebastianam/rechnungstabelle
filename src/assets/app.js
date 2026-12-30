(function () {
  'use strict';
  const E = window.EInvoice, de = document.documentElement.lang === 'de', $ = (id) => document.getElementById(id);
  const L = (d, e) => (de ? d : e), loc = de ? 'de-DE' : 'en-GB';
  const el = (t, p, ...c) => { const n = document.createElement(t); for (const k in p || {}) k in n && k !== 'colSpan' ? (n[k] = p[k]) : n.setAttribute(k, p[k]); n.append(...c.filter((x) => x !== null && x !== undefined && x !== '')); return n; };
  const F = { number: L('Rechnungsnummer', 'invoice number'), issued: L('Rechnungsdatum', 'invoice date'), seller: L('Name des Verkäufers', 'seller name'), buyer: L('Name des Käufers', 'buyer name'), currency: L('Währung', 'currency'), gross: L('Bruttobetrag', 'gross amount'), sellerTax: L('USt-IdNr. oder Steuernummer des Verkäufers', 'seller VAT ID or tax number') };
  const ERR = { encrypted: L('Das PDF ist verschlüsselt und kann nicht gelesen werden.', 'The PDF is encrypted and cannot be read.'), noxml: L('Dieses PDF enthält keine lesbaren Rechnungsdaten. Es ist vermutlich ein normales PDF und keine E-Rechnung.', 'This PDF has no readable invoice data. It is probably an ordinary PDF, not an e-invoice.'), badxml: L('Die XML-Datei ist beschädigt oder unvollständig.', 'The XML file is damaged or incomplete.'), notinvoice: L('Die Datei ist keine Rechnung im Format UBL, CII oder ZUGFeRD.', 'The file is not a UBL, CII or ZUGFeRD invoice.'), big: L('Die Datei ist größer als 25 MB.', 'The file is larger than 25 MB.') };
  const m = (n, cur) => { if (n === null || n === undefined) return '–'; const s = E.r2(n).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return cur ? s + ' ' + cur : s; };
  const d = (s) => (s ? s.split('-').reverse().join(de ? '.' : '/') : '–');
  const q = (n) => (n === null ? '' : n.toLocaleString(loc, { maximumFractionDigits: 6 }));
  const say = (i) => ({
    missing: () => L('Angabe fehlt: ', 'Missing: ') + F[i.a],
    lines: () => L(`Die Positionen ergeben ${m(i.a)}, angegeben sind ${m(i.b)}.`, `Line items add up to ${m(i.a)}, but the invoice says ${m(i.b)}.`),
    net: () => L(`Positionen mit Zu- und Abschlägen ergeben netto ${m(i.a)}, angegeben sind ${m(i.b)}.`, `Lines with allowances and charges give a net of ${m(i.a)}, but the invoice says ${m(i.b)}.`),
    gross: () => L(`Netto plus Steuer ergibt ${m(i.a)}, angegeben sind brutto ${m(i.b)}.`, `Net plus tax is ${m(i.a)}, but the invoice says ${m(i.b)} gross.`),
    vat: () => L(`Die Steuerbeträge ergeben ${m(i.a)}, angegeben sind ${m(i.b)}.`, `The tax amounts add up to ${m(i.a)}, but the invoice says ${m(i.b)}.`),
    payable: () => L(`Als Zahlbetrag ergibt sich ${m(i.a)}, angegeben sind ${m(i.b)}.`, `The amount due works out as ${m(i.a)}, but the invoice says ${m(i.b)}.`),
    iban: () => L(`Die Prüfziffer der IBAN ${i.a} stimmt nicht.`, `The check digits of IBAN ${i.a} are wrong.`),
    dup: () => L(`Gleicher Verkäufer und gleiche Nummer wie in ${i.a}. Möglicherweise doppelt.`, `Same seller and number as ${i.a}. Possibly a duplicate.`),
    bank: () => L(`Andere Bankverbindung als in ${i.a}. Vor der Zahlung beim Lieferanten nachfragen, über eine bekannte Telefonnummer.`, `Different bank account from ${i.a}. Check with the supplier before paying, using a phone number you already have.`),
  }[i.code]());
  const notes = (v) => [...v.issues, ...v.cross].map(say);
  const kind = (v) => (v.credit ? L('Gutschrift/Korrektur', 'Credit note') : L('Rechnung', 'Invoice'));
  let list = [], bad = [], busy = false;

  async function add(files) {
    if (busy) return; busy = true; let n = 0; files = Array.from(files);
    for (const f of files) {
      n++; $('status').textContent = L(`Lese ${n} von ${files.length} …`, `Reading ${n} of ${files.length} …`);
      try { if (f.size > 25e6) throw new Error('big'); list.push(await E.read(f.name, new Uint8Array(await f.arrayBuffer()))); } catch (e) { bad.push([f.name, ERR[e.message] || L('Die Datei konnte nicht gelesen werden.', 'The file could not be read.')]); }
    }
    busy = false; E.compare(list); draw();
  }

  function draw() {
    const any = list.length > 0; $('result').hidden = !any && !bad.length; $('out').hidden = !any;
    $('status').textContent = any ? L(`${list.length} ${list.length === 1 ? 'Rechnung' : 'Rechnungen'} gelesen.`, `${list.length} ${list.length === 1 ? 'invoice' : 'invoices'} read.`) : '';
    $('bad').replaceChildren(...bad.map(([n, w]) => el('li', {}, el('strong', {}, n), ' ' + w)));
    $('rows').replaceChildren(...list.map((v) => { const k = notes(v).length; const open = el('button', { type: 'button', className: 'link' }, v.number || L('ohne Nummer', 'no number')); open.onclick = () => show(v);
      return el('tr', {}, el('td', {}, open, v.credit ? el('small', {}, kind(v)) : ''), el('td', {}, d(v.issued)), el('td', { className: 'who' }, v.seller.name || '–'), el('td', { className: 'n' }, m(v.net)), el('td', { className: 'n' }, m(v.tax)), el('td', { className: 'n' }, m(v.gross, v.currency)), el('td', {}, d(v.due)), el('td', {}, k ? el('span', { className: 'warn' }, L(`${k} ${k === 1 ? 'Hinweis' : 'Hinweise'}`, `${k} ${k === 1 ? 'note' : 'notes'}`)) : el('span', { className: 'ok' }, L('stimmig', 'adds up')))); }));
    const t = {}; for (const v of list) { const s = v.credit && (v.gross || 0) > 0 ? -1 : 1, c = (t[v.currency] = t[v.currency] || [0, 0, 0]); [v.net, v.tax, v.gross].forEach((x, i) => (c[i] += s * (x || 0))); }
    $('sum').replaceChildren(...Object.entries(t).map(([c, x]) => el('tr', {}, el('th', { scope: 'row', colSpan: 3 }, L('Summe ', 'Total ') + c), ...x.map((y) => el('td', { className: 'n' }, m(y))), el('td', { colSpan: 2 }))));
  }

  function show(v) {
    const addr = (h, p) => el('div', {}, el('h3', {}, h), el('p', {}, el('strong', {}, p.name || '–'), el('br'), p.street, p.street ? el('br') : '', [p.country, p.zip, p.city].filter(Boolean).join(' '), p.vat ? el('br') : '', p.vat ? L('USt-IdNr. ', 'VAT ID ') + p.vat : '', p.taxno ? el('br') : '', p.taxno ? L('Steuernr. ', 'Tax no. ') + p.taxno : ''));
    const row = (a, b) => (b ? [el('dt', {}, a), el('dd', {}, b)] : []);
    const amt = (a, n, c) => (n === null ? null : el('tr', { className: c || '' }, el('th', { scope: 'row' }, a), el('td', { className: 'n' }, m(n, v.currency))));
    const w = notes(v);
    $('detail').replaceChildren(el('h2', {}, `${kind(v)} ${v.number}`), w.length ? el('ul', { className: 'notes' }, ...w.map((x) => el('li', {}, x))) : '',
      el('div', { className: 'two' }, addr(L('Verkäufer', 'Seller'), v.seller), addr(L('Käufer', 'Buyer'), v.buyer)),
      el('dl', {}, ...row(L('Rechnungsdatum', 'Invoice date'), v.issued && d(v.issued)), ...row(L('Lieferdatum', 'Delivery date'), v.delivered && d(v.delivered)), ...row(L('Zeitraum', 'Period'), v.periodStart && d(v.periodStart) + ' – ' + d(v.periodEnd)), ...row(L('Fällig am', 'Due'), v.due && d(v.due)), ...row(L('Zahlungsbedingungen', 'Payment terms'), v.terms), ...row('IBAN', v.ibans.join(', ')), ...row(L('Verwendungszweck', 'Payment reference'), v.payRef), ...row(L('Leitweg-ID/Käuferreferenz', 'Buyer reference'), v.buyerRef), ...row(L('Bestellnummer', 'Order number'), v.orderRef), ...row(L('Datei', 'File'), v.file)),
      v.lines.length ? el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...[L('Pos.', 'No.'), L('Bezeichnung', 'Item'), L('Menge', 'Qty'), L('Preis', 'Price'), L('USt.', 'VAT'), L('Netto', 'Net')].map((h, i) => el('th', { scope: 'col', className: i > 1 ? 'n' : '' }, h)))), el('tbody', {}, ...v.lines.map((l) => el('tr', {}, el('td', {}, l.id), el('td', { className: 'who' }, l.name, l.desc && l.desc !== l.name ? el('small', {}, l.desc) : ''), el('td', { className: 'n' }, q(l.qty)), el('td', { className: 'n' }, l.price === null ? '' : l.price.toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 6 })), el('td', { className: 'n' }, l.rate === null ? '' : q(l.rate) + ' %'), el('td', { className: 'n' }, m(l.net))))))) : '',
      el('table', { className: 'tot' }, el('tbody', {}, ...[amt(L('Netto', 'Net'), v.net), ...v.vat.map((t) => amt(L('USt. ', 'VAT ') + (t.rate === null ? '' : q(t.rate) + ' % ') + L('auf ', 'on ') + m(t.basis), t.tax)), amt(L('Brutto', 'Gross'), v.gross), v.prepaid ? amt(L('Bereits gezahlt', 'Already paid'), v.prepaid) : null, amt(L('Zahlbetrag', 'Amount due'), v.payable, 'big')].filter(Boolean))),
      ...v.notes.map((x) => el('p', { className: 'note' }, x)));
    $('dlg').showModal(); $('dlg').scrollTop = 0;
  }

  function sheets() {
    const c = (t, k, w) => ({ t, k: k || 's', w });
    return [
      { name: L('Rechnungen', 'Invoices'), cols: [c(L('Rechnungsnummer', 'Invoice number'), 's', 20), c(L('Art', 'Kind'), 's', 20), c(L('Rechnungsdatum', 'Invoice date'), 'd'), c(L('Lieferdatum', 'Delivery date'), 'd'), c(L('Fällig am', 'Due date'), 'd'), c(L('Verkäufer', 'Seller'), 's', 32), c(L('USt-IdNr. Verkäufer', 'Seller VAT ID'), 's', 20), c(L('Steuernr. Verkäufer', 'Seller tax no.'), 's', 20), c(L('Käufer', 'Buyer'), 's', 32), c(L('Währung', 'Currency')), c(L('Netto', 'Net'), 'n'), c(L('Umsatzsteuer', 'VAT'), 'n'), c(L('Brutto', 'Gross'), 'n'), c(L('Bereits gezahlt', 'Already paid'), 'n'), c(L('Zahlbetrag', 'Amount due'), 'n'), c('IBAN', 's', 28), c(L('Verwendungszweck', 'Payment reference'), 's', 24), c(L('Käuferreferenz', 'Buyer reference'), 's', 20), c(L('Bestellnummer', 'Order number'), 's', 18), c(L('Hinweise', 'Notes'), 's', 50), c(L('Datei', 'File'), 's', 36)],
        rows: list.map((v) => [v.number, kind(v), v.issued, v.delivered, v.due, v.seller.name, v.seller.vat, v.seller.taxno, v.buyer.name, v.currency, v.net, v.tax, v.gross, v.prepaid, v.payable, v.ibans.join(', '), v.payRef, v.buyerRef, v.orderRef, notes(v).join(' '), v.file]) },
      { name: L('Positionen', 'Line items'), cols: [c(L('Rechnungsnummer', 'Invoice number'), 's', 20), c(L('Verkäufer', 'Seller'), 's', 32), c(L('Rechnungsdatum', 'Invoice date'), 'd'), c(L('Pos.', 'No.')), c(L('Artikelnr.', 'Item no.')), c(L('Bezeichnung', 'Item'), 's', 40), c(L('Beschreibung', 'Description'), 's', 40), c(L('Menge', 'Quantity'), 'q'), c(L('Einheit', 'Unit code')), c(L('Einzelpreis', 'Unit price'), 'q'), c(L('Preis je Menge', 'Price per quantity'), 'q'), c(L('USt. %', 'VAT %'), 'q'), c(L('Netto', 'Net'), 'n'), c(L('Währung', 'Currency')), c(L('Datei', 'File'), 's', 36)],
        rows: list.flatMap((v) => v.lines.map((l) => [v.number, v.seller.name, v.issued, l.id, l.art, l.name, l.desc, l.qty, l.unit, l.price, l.base, l.rate, l.net, v.currency, v.file])) },
      { name: L('Umsatzsteuer', 'VAT'), cols: [c(L('Rechnungsnummer', 'Invoice number'), 's', 20), c(L('Verkäufer', 'Seller'), 's', 32), c(L('Rechnungsdatum', 'Invoice date'), 'd'), c(L('Kategorie', 'Category')), c(L('USt. %', 'VAT %'), 'q'), c(L('Bemessungsgrundlage', 'Taxable amount'), 'n', 20), c(L('Steuer', 'Tax'), 'n'), c(L('Währung', 'Currency')), c(L('Datei', 'File'), 's', 36)],
        rows: list.flatMap((v) => v.vat.map((t) => [v.number, v.seller.name, v.issued, t.cat, t.rate, t.basis, t.tax, v.currency, v.file])) },
    ];
  }
  function save(blob, name) { const u = URL.createObjectURL(blob), a = el('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); }
  const stamp = () => new Date().toLocaleDateString('sv-SE');

  const X = (n, date, due, name, vat, iban, lines, credit) => { const net = lines.reduce((a, l) => a + l[1] * l[2], 0), tax = E.r2(net * 0.19), f = (x) => x.toFixed(2), P = (t, nm, v) => `<cac:${t}><cac:Party><cac:PostalAddress><cbc:StreetName>Musterweg 1</cbc:StreetName><cbc:CityName>Musterstadt</cbc:CityName><cbc:PostalZone>12345</cbc:PostalZone><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>${v ? `<cac:PartyTaxScheme><cbc:CompanyID>${v}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : ''}<cac:PartyLegalEntity><cbc:RegistrationName>${nm}</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:${t}>`;
    return new File([`<?xml version="1.0" encoding="UTF-8"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:ID>${n}</cbc:ID><cbc:IssueDate>${date}</cbc:IssueDate><cbc:DueDate>${due}</cbc:DueDate><cbc:InvoiceTypeCode>${credit ? 381 : 380}</cbc:InvoiceTypeCode><cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>${P('AccountingSupplierParty', name, vat)}${P('AccountingCustomerParty', 'Beispiel GmbH')}<cac:PaymentMeans><cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cac:PayeeFinancialAccount><cbc:ID>${iban}</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans><cac:TaxTotal><cbc:TaxAmount currencyID="EUR">${f(tax)}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">${f(net)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">${f(tax)}</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal><cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="EUR">${f(net)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">${f(net)}</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">${f(net + tax)}</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">${f(net + tax)}</cbc:PayableAmount></cac:LegalMonetaryTotal>${lines.map((l, i) => `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="H87">${l[1]}</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">${f(l[1] * l[2])}</cbc:LineExtensionAmount><cac:Item><cbc:Name>${l[0]}</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent></cac:ClassifiedTaxCategory></cac:Item><cac:Price><cbc:PriceAmount currencyID="EUR">${f(l[2])}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`).join('')}</Invoice>`], n + '.xml'); };
  $('sample').onclick = () => add([X('B-1001', '2027-01-04', '2027-01-18', 'Bürobedarf Muster', 'DE000000001', 'DE79000000001234567890', [['Kopierpapier A4', 20, 4.5], ['Ordner breit', 10, 2.95]]), X('B-1002', '2027-01-11', '2027-01-25', 'Bürobedarf Muster', 'DE000000001', 'DE89370400440532013000', [['Toner schwarz', 2, 74.9]]), X('W-77', '2027-01-08', '2027-01-22', 'Werkstatt Beispiel', 'DE000000002', 'DE79000000001234567890', [['Wartung', 3, 85]]), X('W-78', '2027-01-12', '2027-01-26', 'Werkstatt Beispiel', 'DE000000002', 'DE79000000001234567890', [['Wartung, zu viel berechnet', 1, 85]], true)]);
  $('files').onchange = (e) => { add(e.target.files).then(() => { e.target.value = ''; }); };
  const Z = $('drop'); ['dragover', 'dragenter'].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); Z.classList.add('on'); }));
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) Z.classList.remove('on'); });
  document.addEventListener('drop', (e) => { e.preventDefault(); Z.classList.remove('on'); if (e.dataTransfer.files.length) add(e.dataTransfer.files); });
  $('xlsx').onclick = () => save(E.xlsx(sheets()), `${L('rechnungen', 'invoices')}-${stamp()}.xlsx`);
  $('csv').onclick = () => save(E.csv(sheets()[0], de), `${L('rechnungen', 'invoices')}-${stamp()}.csv`);
  $('csv2').onclick = () => save(E.csv(sheets()[1], de), `${L('positionen', 'line-items')}-${stamp()}.csv`);
  $('clear').onclick = () => { list = []; bad = []; draw(); $('files').focus(); };
  $('close').onclick = () => $('dlg').close(); $('print').onclick = () => window.print();
})();

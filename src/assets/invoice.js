/* Reads UBL, CII, ZUGFeRD 1/2 and Factur-X invoices in the browser, or in Node through cli/. No network use. */
(function () {
  'use strict';
  const MAX_OUT = 40e6;
  const kids = (n, name) => n ? Array.from(n.children).filter((c) => c.localName === name) : [];
  // at(node, 'A/B/C') -> first match, walking every branch
  const all = (n, path) => path.split('/').reduce((ns, p) => ns.flatMap((x) => kids(x, p)), n ? [n] : []);
  const at = (n, path) => all(n, path)[0] || null;
  const tx = (n, ...paths) => { for (const p of paths) for (const e of all(n, p)) { const t = e.textContent.replace(/\s+/g, ' ').trim(); if (t) return t; } return ''; };
  const num = (s) => { s = String(s || '').trim(); return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null; };
  const nx = (n, ...p) => num(tx(n, ...p));
  const date = (s) => { let m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s || ''); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
  const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  function decode(bytes) {
    let enc = 'utf-8';
    if (bytes[0] === 0xff && bytes[1] === 0xfe) enc = 'utf-16le';
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) enc = 'utf-16be';
    else {
      const m = /^[^<]{0,3}<\?xml[^>]*encoding=["']([\w.-]+)["']/.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 200)));
      if (m) enc = m[1];
    }
    try { return new TextDecoder(enc).decode(bytes); } catch (e) { return new TextDecoder().decode(bytes); }
  }

  async function inflate(bytes, fmt) {
    const out = []; let size = 0;
    const ds = new DecompressionStream(fmt); const w = ds.writable.getWriter();
    w.write(bytes).catch(() => {}); w.close().catch(() => {});
    const rd = ds.readable.getReader();
    try { for (;;) { const { done, value } = await rd.read(); if (done) break; size += value.length; if (size > MAX_OUT) { rd.cancel().catch(() => {}); return null; } out.push(value); } } catch (e) { /* bytes after the end of the stream: keep what was read */ }
    const all = new Uint8Array(size); let o = 0; for (const c of out) { all.set(c, o); o += c.length; }
    return all;
  }

  const ROOT = /<(?:[\w.-]+:)?(CrossIndustryInvoice|CrossIndustryDocument|Invoice|CreditNote)[\s>]/;
  const looksInvoice = (b) => ROOT.test(decode(b.subarray(0, 20000)));

  async function xmlFromPdf(bytes) {
    const s = new TextDecoder('latin1').decode(bytes); // one byte per character, so offsets match
    const found = []; const re = /stream(\r\n|\n|\r)/g; let m;
    while ((m = re.exec(s))) {
      if (s.slice(m.index - 3, m.index) === 'end') continue;
      const start = m.index + m[0].length;
      const objAt = Math.max(s.lastIndexOf(' obj', m.index), m.index - 4000);
      const dict = s.slice(objAt, m.index);
      const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
      let end = len ? start + Number(len[1]) : -1;
      if (end < 0 || !/^\s*endstream/.test(s.slice(end, end + 14))) end = s.indexOf('endstream', start);
      if (end < 0) break;
      re.lastIndex = end;
      if (/\/Subtype\s*\/(Image|Type1C|CIDFontType0C|OpenType)|\/Length1\s|\/Type\s*\/(XRef|ObjStm|Metadata)/.test(dict)) continue;
      found.push({ start, end, flate: /\/(FlateDecode|Fl)\b/.test(dict), emb: /\/EmbeddedFile|text#2Fxml|text\/xml/.test(dict) });
    }
    found.sort((a, b) => b.emb - a.emb);
    for (const f of found) {
      let b = bytes.subarray(f.start, f.end);
      if (f.flate) b = await inflate(b, 'deflate');
      if (b && b.length && looksInvoice(b)) return b;
    }
    if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) throw new Error('encrypted');
    throw new Error('noxml');
  }

  const TYPES = { credit: new Set(['81', '83', '381', '396', '532', '261']) };

  function party(p) { // UBL
    return { name: tx(p, 'PartyLegalEntity/RegistrationName', 'PartyName/Name'),
      vat: vatUbl(p, true), taxno: vatUbl(p, false),
      street: tx(p, 'PostalAddress/StreetName'), zip: tx(p, 'PostalAddress/PostalZone'), city: tx(p, 'PostalAddress/CityName'), country: tx(p, 'PostalAddress/Country/IdentificationCode') };
  }
  function vatUbl(p, vat) { const e = kids(p, 'PartyTaxScheme').find((x) => (tx(x, 'TaxScheme/ID').toUpperCase() === 'VAT') === vat); return e ? tx(e, 'CompanyID') : ''; }

  function ubl(root) {
    const cn = root.localName === 'CreditNote', L = cn ? 'CreditNoteLine' : 'InvoiceLine', Q = cn ? 'CreditedQuantity' : 'InvoicedQuantity';
    const cur = tx(root, 'DocumentCurrencyCode'), T = at(root, 'LegalMonetaryTotal');
    const taxTotals = kids(root, 'TaxTotal'); const tt = taxTotals.find((t) => (at(t, 'TaxAmount') || { getAttribute() {} }).getAttribute('currencyID') === cur) || taxTotals[0];
    const pay = kids(root, 'PaymentMeans');
    return { format: 'UBL', profile: tx(root, 'CustomizationID'), number: tx(root, 'ID'), type: tx(root, 'InvoiceTypeCode', 'CreditNoteTypeCode') || (cn ? '381' : ''),
      issued: date(tx(root, 'IssueDate')), due: date(tx(root, 'DueDate', 'PaymentMeans/PaymentDueDate')),
      delivered: date(tx(root, 'Delivery/ActualDeliveryDate')), periodStart: date(tx(root, 'InvoicePeriod/StartDate')), periodEnd: date(tx(root, 'InvoicePeriod/EndDate')),
      seller: party(at(root, 'AccountingSupplierParty/Party')), buyer: party(at(root, 'AccountingCustomerParty/Party')),
      currency: cur, buyerRef: tx(root, 'BuyerReference'), orderRef: tx(root, 'OrderReference/ID'), terms: tx(root, 'PaymentTerms/Note'),
      ibans: pay.map((p) => tx(p, 'PayeeFinancialAccount/ID')).filter(Boolean), payRef: tx(root, 'PaymentMeans/PaymentID'), notes: kids(root, 'Note').map((n) => n.textContent.trim()),
      lineTotal: nx(T, 'LineExtensionAmount'), allowance: nx(T, 'AllowanceTotalAmount'), charge: nx(T, 'ChargeTotalAmount'), net: nx(T, 'TaxExclusiveAmount'),
      tax: nx(tt, 'TaxAmount'), gross: nx(T, 'TaxInclusiveAmount'), prepaid: nx(T, 'PrepaidAmount'), rounding: nx(T, 'PayableRoundingAmount'), payable: nx(T, 'PayableAmount'),
      thirdParty: sum(kids(root, 'PrepaidPayment').map((x) => nx(x, 'PaidAmount'))) + sum([...kids(root, 'CollectionInvoiceLine'), ...kids(root, 'CollectionCreditNoteLine')].map((x) => nx(x, 'TaxInclusiveLineExtensionAmount'))),
      vat: kids(tt, 'TaxSubtotal').map((s) => ({ cat: tx(s, 'TaxCategory/ID'), rate: nx(s, 'TaxCategory/Percent'), basis: nx(s, 'TaxableAmount'), tax: nx(s, 'TaxAmount') })),
      lines: kids(root, L).map((l) => ({ id: tx(l, 'ID'), name: tx(l, 'Item/Name', 'Item/Description'), desc: tx(l, 'Item/Description'), art: tx(l, 'Item/SellersItemIdentification/ID'),
        qty: nx(l, Q), unit: (at(l, Q) || { getAttribute: () => '' }).getAttribute('unitCode') || '', price: nx(l, 'Price/PriceAmount'), base: nx(l, 'Price/BaseQuantity'), net: nx(l, 'LineExtensionAmount'), rate: nx(l, 'Item/ClassifiedTaxCategory/Percent') })) };
  }

  function partyC(p) {
    const reg = (s) => { const e = all(p, 'SpecifiedTaxRegistration/ID').find((x) => x.getAttribute('schemeID') === s); return e ? e.textContent.trim() : ''; };
    const A = 'PostalTradeAddress/';
    return { name: tx(p, 'Name'), vat: reg('VA'), taxno: reg('FC'), street: tx(p, A + 'LineOne'), zip: tx(p, A + 'PostcodeCode'), city: tx(p, A + 'CityName'), country: tx(p, A + 'CountryID') };
  }

  function cii(root) {
    const v1 = root.localName === 'CrossIndustryDocument';
    const doc = at(root, v1 ? 'HeaderExchangedDocument' : 'ExchangedDocument');
    const ctx = at(root, v1 ? 'SpecifiedExchangedDocumentContext' : 'ExchangedDocumentContext');
    const tr = at(root, v1 ? 'SpecifiedSupplyChainTradeTransaction' : 'SupplyChainTradeTransaction');
    const pre = v1 ? 'ApplicableSupplyChainTrade' : 'ApplicableHeaderTrade', lp = v1 ? 'SpecifiedSupplyChainTrade' : 'SpecifiedLineTrade';
    const ag = at(tr, pre + 'Agreement'), de = at(tr, pre + 'Delivery'), se = at(tr, pre + 'Settlement');
    const S = at(se, v1 ? 'SpecifiedTradeSettlementMonetarySummation' : 'SpecifiedTradeSettlementHeaderMonetarySummation');
    const cur = tx(se, 'InvoiceCurrencyCode'); const tts = kids(S, 'TaxTotalAmount');
    const tt = tts.find((t) => t.getAttribute('currencyID') === cur) || tts[0];
    const rate = (n) => nx(n, 'RateApplicablePercent', 'ApplicablePercent');
    return { format: v1 ? 'ZUGFeRD 1' : 'CII', profile: tx(ctx, 'GuidelineSpecifiedDocumentContextParameter/ID'), number: tx(doc, 'ID'), type: tx(doc, 'TypeCode'),
      issued: date(tx(doc, 'IssueDateTime/DateTimeString')), due: date(tx(se, 'SpecifiedTradePaymentTerms/DueDateDateTime/DateTimeString')),
      delivered: date(tx(de, 'ActualDeliverySupplyChainEvent/OccurrenceDateTime/DateTimeString')),
      periodStart: date(tx(se, 'BillingSpecifiedPeriod/StartDateTime/DateTimeString')), periodEnd: date(tx(se, 'BillingSpecifiedPeriod/EndDateTime/DateTimeString')),
      seller: partyC(at(ag, 'SellerTradeParty')), buyer: partyC(at(ag, 'BuyerTradeParty')), currency: cur,
      buyerRef: tx(ag, 'BuyerReference'), orderRef: tx(ag, 'BuyerOrderReferencedDocument/IssuerAssignedID', 'BuyerOrderReferencedDocument/ID'), terms: tx(se, 'SpecifiedTradePaymentTerms/Description'),
      ibans: all(se, 'SpecifiedTradeSettlementPaymentMeans/PayeePartyCreditorFinancialAccount').map((a) => tx(a, 'IBANID', 'ProprietaryID')).filter(Boolean), payRef: tx(se, 'PaymentReference'),
      notes: all(doc, 'IncludedNote').map((n) => tx(n, 'Content')).filter(Boolean),
      lineTotal: nx(S, 'LineTotalAmount'), allowance: nx(S, 'AllowanceTotalAmount'), charge: nx(S, 'ChargeTotalAmount'), net: nx(S, 'TaxBasisTotalAmount'),
      tax: tt ? num(tt.textContent) : null, gross: nx(S, 'GrandTotalAmount'), prepaid: nx(S, 'TotalPrepaidAmount'), rounding: nx(S, 'RoundingAmount'), payable: nx(S, 'DuePayableAmount'),
      vat: kids(se, 'ApplicableTradeTax').map((t) => ({ cat: tx(t, 'CategoryCode'), rate: rate(t), basis: nx(t, 'BasisAmount'), tax: nx(t, 'CalculatedAmount') })),
      lines: kids(tr, 'IncludedSupplyChainTradeLineItem').filter((l) => !/^(GROUP|INFORMATION)$/.test(tx(l, 'AssociatedDocumentLineDocument/LineStatusReasonCode'))).map((l) => {
        const q = at(l, lp + 'Delivery/BilledQuantity'), P = lp + 'Agreement/NetPriceProductTradePrice/', st = at(l, lp + 'Settlement');
        return { id: tx(l, 'AssociatedDocumentLineDocument/LineID'), name: tx(l, 'SpecifiedTradeProduct/Name', 'AssociatedDocumentLineDocument/IncludedNote/Content'), desc: tx(l, 'SpecifiedTradeProduct/Description'), art: tx(l, 'SpecifiedTradeProduct/SellerAssignedID'),
          qty: q ? num(q.textContent) : null, unit: q ? q.getAttribute('unitCode') || '' : '', price: nx(l, P + 'ChargeAmount'), base: nx(l, P + 'BasisQuantity'),
          net: nx(st, 'SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount', 'SpecifiedTradeSettlementMonetarySummation/LineTotalAmount'), rate: rate(at(st, 'ApplicableTradeTax')) };
      }) };
  }

  function ibanOk(raw) {
    const s = raw.replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
    if (s.startsWith('DE') && s.length !== 22) return false;
    let r = 0; for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + Number(d)) % 97;
    return r === 1;
  }

  // Arithmetic and completeness only. This is not the official EN 16931 validation.
  function check(v) {
    const out = [], add = (code, a, b) => out.push({ code, a, b }), off = (a, b) => Math.abs(r2(a) - r2(b)) > 0.011;
    for (const [k, val] of [['number', v.number], ['issued', v.issued], ['seller', v.seller.name], ['buyer', v.buyer.name], ['currency', v.currency], ['gross', v.gross], ['sellerTax', v.seller.vat || v.seller.taxno]]) if (val === '' || val === null) add('missing', k);
    if (v.lines.length && v.lineTotal !== null && v.lines.every((l) => l.net !== null) && off(sum(v.lines.map((l) => l.net)), v.lineTotal)) add('lines', sum(v.lines.map((l) => l.net)), v.lineTotal);
    if (v.lineTotal !== null && v.net !== null && off(v.lineTotal - (v.allowance || 0) + (v.charge || 0), v.net)) add('net', v.lineTotal - (v.allowance || 0) + (v.charge || 0), v.net);
    if (v.net !== null && v.gross !== null && v.tax !== null && off(v.net + v.tax, v.gross)) add('gross', v.net + v.tax, v.gross);
    if (v.vat.length && v.tax !== null && off(sum(v.vat.map((t) => t.tax)), v.tax)) add('vat', sum(v.vat.map((t) => t.tax)), v.tax);
    const due = v.gross - (v.prepaid || 0) + (v.rounding || 0) + (v.thirdParty || 0);
    if (v.gross !== null && v.payable !== null && !/:minimum$/i.test(v.profile) && off(due, v.payable)) add('payable', due, v.payable);
    for (const i of v.ibans) if (/^[A-Z]{2}\d{2}/i.test(i.replace(/\s/g, '')) && !ibanOk(i)) add('iban', i);
    return out;
  }

  // Comparisons across the whole stack: same invoice twice, or a supplier whose bank account changed
  function compare(list) {
    const norm = (s) => s.replace(/\s/g, '').toUpperCase(), who = (v) => norm(v.seller.vat || v.seller.taxno || v.seller.name);
    const seen = new Map(), bank = new Map();
    for (const v of list) {
      v.cross = []; if (!who(v)) continue;
      const k = who(v) + '|' + norm(v.number); if (v.number) { if (seen.has(k)) v.cross.push({ code: 'dup', a: seen.get(k).file }); else seen.set(k, v); }
      const ib = v.ibans.map(norm).filter((x) => /^[A-Z]{2}\d{2}/.test(x)); if (!ib.length) continue;
      const b = bank.get(who(v)); if (b && !ib.some((x) => b.set.has(x))) v.cross.push({ code: 'bank', a: b.file });
      if (!b) bank.set(who(v), { set: new Set(ib), file: v.file }); else ib.forEach((x) => b.set.add(x));
    }
  }

  async function read(name, bytes) {
    let xml = bytes, fromPdf = false;
    if (new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) { xml = await xmlFromPdf(bytes); fromPdf = true; }
    const doc = new DOMParser().parseFromString(decode(xml).replace(/^\uFEFF/, ''), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('badxml');
    const root = doc.documentElement; let v;
    if (/^CrossIndustry(Invoice|Document)$/.test(root.localName)) v = cii(root);
    else if (/^(Invoice|CreditNote)$/.test(root.localName) && /oasis.*ubl/i.test(root.namespaceURI || '')) v = ubl(root);
    else throw new Error('notinvoice');
    v.file = name; v.fromPdf = fromPdf; v.credit = TYPES.credit.has(v.type) || root.localName === 'CreditNote'; v.issues = check(v); v.cross = [];
    return v;
  }

  /* ---- minimal .xlsx writer (stored zip, inline strings: text can never become a formula) ---- */
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const te = new TextEncoder(), parts = [], dir = []; let off = 0;
    const rec = (len, f) => { const a = new Uint8Array(len), d = new DataView(a.buffer); f(d); return a; };
    for (const [n, body] of files) {
      const name = te.encode(n), data = te.encode(body), c = crc(data);
      const h = rec(30, (d) => { d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(6, 0x800, true); d.setUint16(12, 33, true); d.setUint32(14, c, true); d.setUint32(18, data.length, true); d.setUint32(22, data.length, true); d.setUint16(26, name.length, true); });
      const o = off; parts.push(h, name, data); off += 30 + name.length + data.length;
      dir.push(rec(46, (d) => { d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint16(14, 33, true); d.setUint32(16, c, true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, name.length, true); d.setUint32(42, o, true); }), name);
    }
    const size = dir.reduce((a, b) => a + b.length, 0);
    return new Blob([...parts, ...dir, rec(22, (d) => { d.setUint32(0, 0x06054b50, true); d.setUint16(8, files.length, true); d.setUint16(10, files.length, true); d.setUint32(12, size, true); d.setUint32(16, off, true); })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = (i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
  // sheets: [{name, cols:[{t:title, k:'s'|'n'|'q'|'d', w}], rows:[[...]]}]
  function xlsx(sheets) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
    const cell = (v, k, ref) => {
      if (v === null || v === undefined || v === '') return '';
      if (k === 'd') { const t = Date.parse(v + 'T00:00:00Z'); if (!isNaN(t)) return `<c r="${ref}" s="2"><v>${t / 864e5 + 25569}</v></c>`; }
      if (typeof v === 'number') return `<c r="${ref}" s="${k === 'n' ? 3 : 0}"><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v).slice(0, 32000))}</t></is></c>`;
    };
    const ws = sheets.map((s) => `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w || 14}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${s.cols.map((c, i) => `<c r="${col(i)}1" s="1" t="inlineStr"><is><t>${esc(c.t)}</t></is></c>`).join('')}</row>${s.rows.map((r, y) => `<row r="${y + 2}">${r.map((v, i) => cell(v, s.cols[i].k, col(i) + (y + 2))).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${col(s.cols.length - 1)}${s.rows.length + 1}"/></worksheet>`);
    return zip([
      ['[Content_Types].xml', `${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ws.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}relationships">${ws.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${ws.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
      ...ws.map((w, i) => [`xl/worksheets/sheet${i + 1}.xml`, w])]);
  }
  function csv(sheet, de) {
    const sep = de ? ';' : ',';
    const f = (v) => { if (v === null || v === undefined) return ''; if (typeof v === 'number') return de ? String(v).replace('.', ',') : String(v);
      v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /["\n\r;,]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return new Blob(['\uFEFF' + [sheet.cols.map((c) => c.t), ...sheet.rows].map((r) => r.map(f).join(sep)).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  /* ---- wording and table layout, shared by the web page and the command-line version ---- */
  function text(de) {
    const L = (d, e) => (de ? d : e), loc = de ? 'de-DE' : 'en-GB';
    const F = { number: L('Rechnungsnummer', 'invoice number'), issued: L('Rechnungsdatum', 'invoice date'), seller: L('Name des Verkäufers', 'seller name'), buyer: L('Name des Käufers', 'buyer name'), currency: L('Währung', 'currency'), gross: L('Bruttobetrag', 'gross amount'), sellerTax: L('USt-IdNr. oder Steuernummer des Verkäufers', 'seller VAT ID or tax number') };
    const m = (n, cur) => { if (n === null || n === undefined) return '–'; const s = r2(n).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return cur ? s + ' ' + cur : s; };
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
    function sheets(list) {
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
    return { L, loc, m, notes, kind, sheets };
  }
  window.EInvoice = { text, read, compare, xlsx, csv, ibanOk, r2 };
})();

# Rechnungstabelle

**Viele XRechnungen und ZUGFeRD-PDFs auf einmal in eine Excel-Tabelle umwandeln.** Im Browser, ohne Upload und ohne Konto.

- Online: https://rechnungstabelle.intirama.com
- Offline: [`rechnungstabelle-offline.html`](https://github.com/Sebastianam/rechnungstabelle/releases/latest) herunterladen und im Browser öffnen. Keine Installation.

[English below](#english)

## Was es kann

- Liest XRechnung (UBL und CII), ZUGFeRD 1 und 2 sowie Factur-X, als XML oder als PDF mit eingebetteten Daten
- Speichert Rechnungen, Positionen und Umsatzsteuer als Excel-Datei mit drei Blättern; Rechnungen und Positionen auch als CSV
- Zeigt jede Rechnung lesbar an, auch zum Drucken
- Prüft Summen, fehlende Angaben und die Prüfziffer der IBAN
- Meldet doppelte Rechnungen und Lieferanten mit geänderter Bankverbindung

## Grenzen

- Keine amtliche Prüfung nach EN 16931 und keine Steuerberatung. Dafür gibt es den [KoSIT-Validator](https://github.com/itplr-kosit/validator).
- Gewöhnliche oder eingescannte PDFs enthalten keine Rechnungsdaten und werden nicht gelesen. Verschlüsselte PDFs auch nicht.
- Die Tabelle ersetzt das Original nicht. Bewahren Sie die XML- oder PDF-Datei auf.
- Bisher nur in Chromium getestet.

Eine Rechnung wird falsch gelesen? Bitte ein Issue öffnen, aber **keine echten Rechnungen hochladen**. Ersetzen Sie vorher Namen, Nummern und Bankdaten.

---

## English

**Turn many German and EU e-invoices into one Excel table.** It runs in your browser, with no upload and no account.

- Online: https://rechnungstabelle.intirama.com/en/
- Offline: download [`rechnungstabelle-offline-en.html`](https://github.com/Sebastianam/rechnungstabelle/releases/latest) and open it in your browser. There is nothing to install.

It reads XRechnung (UBL and CII), ZUGFeRD 1 and 2, and Factur-X, as XML or as a PDF with embedded data. The Excel file has separate sheets for invoices, line items and VAT. The tool also checks totals, missing fields and IBAN check digits, and flags duplicate invoices and suppliers whose bank account has changed.

It is not an official EN 16931 validator, and it cannot read ordinary or scanned PDFs. So far it has only been tested in Chromium.

If an invoice is read wrongly, please open an issue, but **do not upload real invoices**. Replace names, numbers and bank details first.

### Use the reader in your own page

`src/assets/invoice.js` has no dependencies and sets `window.EInvoice`:

```js
const invoice = await EInvoice.read(file.name, new Uint8Array(await file.arrayBuffer()));
console.log(invoice.number, invoice.issued, invoice.seller.name, invoice.gross, invoice.lines, invoice.issues);
```

It needs a browser with `DOMParser` and `DecompressionStream`.

### Build and test

```sh
npm run build    # writes site/, including site/download/*.html
npm i --no-save playwright && npx playwright install chromium
export CHROME="$(node -p "require('playwright').chromium.executablePath()")"
node tools/check-offline.js
node tools/check-corpus.js <folder with sample invoices>
```

On 318 public samples from the [XRechnung test suite](https://github.com/itplr-kosit/xrechnung-testsuite) and the [ZUGFeRD corpus](https://github.com/ZUGFeRD/corpus), it reads 316. The other two use a 2014 draft format.

## License

[MIT](LICENSE)

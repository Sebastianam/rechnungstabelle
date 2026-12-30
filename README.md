# Rechnungstabelle

**Viele XRechnungen und ZUGFeRD-PDFs auf einmal in eine Excel-Tabelle umwandeln.** Im Browser, ohne Upload und ohne Konto.

- Online: https://rechnungstabelle.intirama.com
- Offline: [`rechnungstabelle-offline.html`](https://github.com/Sebastianam/rechnungstabelle/releases/latest) herunterladen und im Browser öffnen. Keine Installation.
- Für ganze Ordner: [Kommandozeile](#kommandozeile) oder [KI-Assistent (MCP)](#ki-assistent-mcp)

[English below](#english)

## Was es kann

- Liest XRechnung (UBL und CII), ZUGFeRD 1 und 2 sowie Factur-X, als XML oder als PDF mit eingebetteten Daten
- Speichert Rechnungen, Positionen und Umsatzsteuer als Excel-Datei mit drei Blättern; Rechnungen und Positionen auch als CSV
- Zeigt jede Rechnung lesbar an, auch zum Drucken
- Prüft Summen, fehlende Angaben und die Prüfziffer der IBAN
- Meldet doppelte Rechnungen und Lieferanten mit geänderter Bankverbindung

## Kommandozeile

Mit Node.js ab Version 20:

```sh
npx https://rechnungstabelle.intirama.com/download/rechnungstabelle.tgz Rechnungen -o rechnungen.xlsx
```

Liest den Ordner mit allen Unterordnern. Mit `.csv` statt `.xlsx` entsteht eine einfache Liste der Rechnungen. Vorhandene Dateien werden nie ersetzt. Rückgabewert: 0 alles gelesen, 2 einige Dateien nicht lesbar, 1 nichts erledigt.

## KI-Assistent (MCP)

[`rechnungstabelle.mcpb`](https://github.com/Sebastianam/rechnungstabelle/releases/latest) herunterladen, mit einem Programm öffnen, das MCPB-Erweiterungen installieren kann, und den Rechnungsordner auswählen. Auf andere Ordner greift die Erweiterung nicht zu.

Die Dateien werden auf Ihrem Computer gelesen. **Die Antworten der Erweiterung gehen aber an den KI-Dienst, den Sie benutzen.** `export_invoices` gibt keine Rechnungsinhalte zurück, nur Anzahl, Speicherort und Namen nicht lesbarer Dateien. `list_invoices` und `read_invoice` geben Inhalte zurück.

## Grenzen

- Keine amtliche Prüfung nach EN 16931 und keine Steuerberatung. Dafür gibt es den [KoSIT-Validator](https://github.com/itplr-kosit/validator).
- Gewöhnliche oder eingescannte PDFs enthalten keine Rechnungsdaten und werden nicht gelesen. Verschlüsselte PDFs auch nicht.
- Die Tabelle ersetzt das Original nicht. Bewahren Sie die XML- oder PDF-Datei auf.
- Bisher nur in Chromium und mit Node.js unter Linux getestet. Die MCP-Erweiterung wurde mit einem Testprogramm geprüft, noch nicht in einer KI-App.

Eine Rechnung wird falsch gelesen? Bitte ein Issue öffnen, aber **keine echten Rechnungen hochladen**. Ersetzen Sie vorher Namen, Nummern und Bankdaten.

---

## English

**Turn many German and EU e-invoices into one Excel table.** It runs in your browser, with no upload and no account.

- Online: https://rechnungstabelle.intirama.com/en/
- Offline: download [`rechnungstabelle-offline-en.html`](https://github.com/Sebastianam/rechnungstabelle/releases/latest) and open it in your browser. There is nothing to install.

It reads XRechnung (UBL and CII), ZUGFeRD 1 and 2, and Factur-X, as XML or as a PDF with embedded data. The Excel file has separate sheets for invoices, line items and VAT. The tool also checks totals, missing fields and IBAN check digits, and flags duplicate invoices and suppliers whose bank account has changed.

It is not an official EN 16931 validator, and it cannot read ordinary or scanned PDFs. So far it has only been tested in Chromium and with Node.js on Linux. The MCP extension was checked with a test client, not yet inside an AI app.

If an invoice is read wrongly, please open an issue, but **do not upload real invoices**. Replace names, numbers and bank details first.

### Command line

With Node.js 20 or later:

```sh
npx https://rechnungstabelle.intirama.com/download/rechnungstabelle.tgz invoices -o invoices.xlsx --lang en
```

This reads the folder and its subfolders. Use `.csv` instead of `.xlsx` for a plain list of invoices. Existing files are never replaced. Exit code: 0 all read, 2 some files not readable, 1 nothing done.

### AI assistants (MCP)

Download [`rechnungstabelle.mcpb`](https://github.com/Sebastianam/rechnungstabelle/releases/latest), open it with an app that can install MCPB extensions, and choose your invoice folder. The extension does not access other folders. To run it from a clone in any MCP client, run `npm ci` and use the command `node cli/mcp.js <folder>`.

| Tool | What it does | What it returns to the AI service |
| --- | --- | --- |
| `export_invoices` | Saves an Excel or CSV table | Counts, the saved path and names of unreadable files |
| `list_invoices` | Lists and checks invoices | Supplier, amounts, dates and check notes |
| `read_invoice` | Reads one invoice in full | All invoice contents, including bank details |

Files are read on your computer, but **whatever a tool returns goes to the AI service you use**.

### Use the reader in your own page

`src/assets/invoice.js` has no dependencies and sets `window.EInvoice`:

```js
const invoice = await EInvoice.read(file.name, new Uint8Array(await file.arrayBuffer()));
console.log(invoice.number, invoice.issued, invoice.seller.name, invoice.gross, invoice.lines, invoice.issues);
```

It needs a browser with `DOMParser` and `DecompressionStream`.

### Build and test

```sh
npm ci
npm run build    # writes site/, including site/download/*.html
npm test         # command line and MCP server
npm run bundle   # writes dist/rechnungstabelle.mcpb
npm i --no-save playwright && npx playwright install chromium
export CHROME="$(node -p "require('playwright').chromium.executablePath()")"
node tools/check-offline.js
node tools/check-corpus.js <folder with sample invoices>
```

On 318 public samples from the [XRechnung test suite](https://github.com/itplr-kosit/xrechnung-testsuite) and the [ZUGFeRD corpus](https://github.com/ZUGFeRD/corpus), it reads 316. The other two use a 2014 draft format.

## License

[MIT](LICENSE). The command-line and MCP versions use [@xmldom/xmldom](https://github.com/xmldom/xmldom), also MIT.

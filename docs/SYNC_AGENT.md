# Angadi stock sync agent (Windows)

A small PowerShell script that runs on the shop's **billing computer** and sends stock to the online shop every
few minutes. It works with any billing software, and there is nothing to buy: no installer, no code-signing
certificate and no admin rights. It uses the same stock-sync service and rules as **Admin → Stock sync →
upload** (see [STOCK_SYNC_API.md](STOCK_SYNC_API.md)).

| Mode | Where the stock comes from | Works with |
|---|---|---|
| **folder** | The newest stock report (`.xlsx` or `.csv`) that the billing software saves into a folder | Any billing software that can export or auto-save a stock report (Vyapar, Marg, GoFrugal, Busy, local vendors, Excel) |
| **tally** (beta) | Stock read straight from TallyPrime / Tally.ERP 9 on the same computer | Tally with its local server (port 9000) switched on |

Files (served by the shop website and linked from **Admin → Stock sync**, owner only):
`/sync-agent/angadi-sync.ps1` (the agent), `/sync-agent/install.ps1` (setup), `/sync-agent/uninstall.ps1` (remove).

---

## Before you start (in the admin panel)

1. Every product the billing software knows must carry the **same code** in Angadi. The code goes in the
   product's **Billing code**, a variant **barcode** or a variant **SKU**.
   - Folder mode: the item code / barcode column of the report.
   - Tally mode: the Tally **item name** (default) or the item's **part number**.
2. For loose items (sold by weight or volume), set "How is stock counted?" to loose. The report can then give kg,
   g, litres or ml.
3. **Admin → Stock sync → Sync agents and integrations**: create a key named after the computer (e.g.
   "Billing PC counter 1"). Copy it straight away, because it is shown only once. Also copy the **Stock sync address**
   shown in the "Windows sync agent" block.

## Setting up the billing computer (about 5 minutes)

1. Download the three files from the admin panel and put them in one folder, e.g. `Downloads\angadi-sync`.
2. In that folder, Shift + right-click → **Open PowerShell window here** (or open PowerShell and `cd` there), then run:

   ```
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```

   `-ExecutionPolicy Bypass` applies to this one command only and does not change any Windows setting.
3. Answer the questions:
   - **Stock sync address**: paste it from the admin panel.
   - **Sync key**: paste it. Your typing is hidden.
   - **folder or tally**: where the stock comes from (see below).
   - **Loose items without a unit**: are those numbers kg/litres or g/ml?
   - **Every how many minutes**: 5 to 120 (default 10).
4. The setup copies the agent to `%LOCALAPPDATA%\AngadiSync`, runs a **test that changes nothing**, and shows
   what would happen ("matched 120, changed 8, problems 3"). If the test fails it stops and says why.
   When the test passes, it creates the Windows scheduled task **"Angadi stock sync"**.

Run `install.ps1` again at any time to change answers; it remembers the previous ones. A new key replaces the old one.

### Folder mode

- In the billing software, set its stock report (closing stock / stock summary) to save as **Excel (.xlsx)
  or CSV** into one folder, e.g. `C:\AngadiExports`. Many programs can do this on a schedule. If yours
  can't, the cashier can save the report there after a day's billing.
- The agent picks the **newest** `.xlsx` / `.csv` in the folder. Excel's temporary `~$` files are ignored.
  Old `.xls` files are not read; save as `.xlsx` instead.
- It finds the header row and guesses the columns (Item Code / Barcode / SKU, Closing Stock / Qty, Unit).
  If the guess is wrong, enter the exact column names during setup.
- The file's **saved time** is the "stock counted at" time. Online orders placed after it are subtracted,
  if that setting is on in Admin → Stock sync. Files older than 7 days are refused.
- An unchanged file is not sent again within the hour.

### Tally mode (beta — not yet tried against a shop's real Tally)

- In TallyPrime: **F1 Help → Settings → Connectivity → Client/Server configuration**. Set "TallyPrime acts as"
  to **Both** (or Server) and port **9000**. Tally must be **open, with the company loaded**, for the agent
  to read stock.
- Setup asks for the Tally address (default `http://localhost:9000`; only this computer is allowed), the
  company name (Enter = the open company), and whether products are matched by **item name** or **part number**.
- The agent asks Tally for every stock item's closing balance. Compound units ("12 Pcs = 1 Box") use the first
  (base) unit. The time of reading is the "counted at" time.

## Day to day

- The agent runs every N minutes **while that Windows user is signed in** (and once at sign-in). If the PC is
  off or signed out, the next run catches up. Stock is always the latest full count, so nothing is lost.
- A PowerShell window may **flash briefly** on each run. This is normal.
- **Log:** `%LOCALAPPDATA%\AngadiSync\sync.log` (paste that path into the Explorer address bar). Each run writes
  one line, for example `Sent: 412 rows from stock.xlsx - matched 398, changed 12, problems 14`, followed by the
  first 10 codes that were not matched. Each update also appears under **Admin → Stock sync → Recent updates**.
- Run it by hand (e.g. after fixing codes):
  `powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\AngadiSync\angadi-sync.ps1" -Force`
  (add `-DryRun` to test without changing stock).

## Troubleshooting

| Log says | Fix |
|---|---|
| `The sync key was refused (revoked or wrong)` | Create a new key in the admin panel and run `install.ps1` again |
| `Not matched (first 10): ABC123 (NOT_FOUND) …` | Put that code on the product (Billing code / barcode / SKU), or ignore items not sold online |
| `MULTI_VARIANT` | A billing code matches a product with several variants. Use per-variant barcodes or SKUs |
| `No export file in … yet` / `Export folder not found` / `… is older than 7 days` | Check the billing software's export folder and schedule |
| `Item code column not found` / `Quantity column not found` | The message lists the headers it saw. Run `install.ps1` again and enter the exact column names |
| `Could not reach Tally` | Tally closed, company not loaded, or port 9000 not switched on |
| `Sending failed after 3 tries` | No internet. It retries on the next run |
| "running scripts is disabled on this system" | You started the script without `-ExecutionPolicy Bypass`; use the exact command above |
| Windows says the file came from the internet | `install.ps1` unblocks the copies it makes. You can also right-click the file → Properties → **Unblock** |

## Security

- The key is saved **encrypted for that Windows user** (Windows DPAPI, `key.dat`). The file is useless on another
  computer or another user account. Nothing else on the PC can read it without signing in as that user.
- The key can **only set this shop's stock**. It cannot read orders, customers, payments or settings. Each key
  is rate-limited.
- The agent sends only item codes, quantities and units, over HTTPS, and only to an `https://…/functions/v1/stock-sync`
  address. Tally is only read on this computer (`localhost`).
- **PC lost, sold or replaced?** Revoke its key in Admin → Stock sync. The agent then stops working at once.

## Removing it

```
powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\AngadiSync\uninstall.ps1"
```

This removes the scheduled task and the `AngadiSync` folder. Then revoke the key in the admin panel.

## For developers

- Code: `public/sync-agent/*.ps1`. They must run in Windows PowerShell 5.1 (built into Windows 10/11): no PS 7-only
  syntax, **ASCII only** (5.1 reads BOM-less scripts as ANSI), CRLF (`.gitattributes`).
- Tests: `npm run test:agent` (Windows only; needs Python). It checks the quantity/unit parsing, CSV (delimiters,
  quotes, BOM), XLSX (shared/inline strings, gaps, relationship targets), the Tally XML reader, and the endpoint
  rule, then runs end to end against a mock server on `127.0.0.1:4721`: send, unchanged-file skip, dry run, revoked key.

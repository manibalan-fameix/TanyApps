# Tany Connect

A small Windows program that keeps the billing software on a shop's computer and the shop's **Tany** online store in step. Tany tells it, at each check-in, which software the owner chose and how to read it:

- **TallyPrime**, through Tally's own connection on the computer (`localhost:9000`):
  - **Stock and prices from Tally go to Tany.** Every minute it sends only the items that changed.
  - **Online orders go into Tally as sales bills.** When an order is cancelled in Tany, the bill is cancelled in Tally too.
- **Busy, Marg ERP 9+ and any other billing software**, through an export folder:
  - The software saves a stock report (Excel `.xlsx` or CSV) into a folder, by hand or on a schedule. By default the folder is "Tany Connect" in Documents; the owner can choose another in Tany.
  - When a newer report appears, the program sends its rows to Tany (`POST /api/erp/v1/agent/rows`). Tany finds the heading row under any report title, skips group headings and totals, reads numbers like "36.000 Pcs", and matches columns as "Paste a link" does.
  - **Stock only.** These programs have no connection Tany Connect can write to, so the shop bills online orders in its software as usual.

It sits in the tray, starts with Windows, and only makes outgoing HTTPS calls. Nothing on the internet can reach the shop computer.

**For the shop owner:**
1. Download `TanyConnectSetup.exe` from Tany (Settings → ERP & billing software → TallyPrime) and double-click it.
2. The browser opens Tany. Check the code matches and press **Approve**.
3. In Tany, choose the ledgers that online sales are booked to. That's all.

The Tany side, and the API this program uses, are described in `docs/architecture/ERP_INTEGRATIONS_PLAN.md`, section 5a.

## Layout

| Path | What |
| --- | --- |
| `cmd/tany-connect` | The program: tray (Windows) or console (`--console`), pairing, the sync loop, updates |
| `internal/tally` | Tally's XML server on `localhost:9000`: companies, ledgers, godowns, stock items, posting and cancelling bills |
| `internal/tany` | Tany's API: pair, check in, items, orders, acknowledgements |
| `internal/agent` | One sync round, independent of Windows. Most of the tests are here |
| `internal/state` | The computer's key (encrypted with Windows DPAPI for this user), item fingerprints, the bills booked |
| `internal/update` | Signed self-update (Ed25519 manifest and SHA-256 of the file) |
| `cmd/fake-tally` | A pretend Tally for development |
| `cmd/release-tool` | Makes the release key and signs `latest.json` |
| `installer/` | NSIS installer: one click, per user, no administrator prompt, Windows 7 and later |

## Develop on a Mac

Go **1.20** is required: it is the last Go whose programs run on Windows 7. It is installed at `~/sdk/go1.20.14`. The build also uses `rsrc` v0.10.2 (`~/sdk/bin/rsrc`) to put the Tany logo and the Windows manifest inside the `.exe`. The icons in `assets/` are made from Tany's own app icon, `public/brand/icon-512.png`, by `assets/make_icons.py`.

```sh
export PATH=$HOME/sdk/go1.20.14/bin:$PATH GOTOOLCHAIN=local
go test ./...

# Terminal 1: a pretend Tally on port 9000 (type: sell RICE5 2 · list · bills)
go run ./cmd/fake-tally

# Terminal 2: the program against your local Tany, printing what it does
go run ./cmd/tany-connect --console --base http://localhost:3000
```

Approve the code in Tany, choose the ledgers, accept an online order, and watch it become a bill (`bills` in terminal 1).

## Build the installer

```sh
VERSION=0.1.0 ./build.sh                                   # talks to https://app.tany.in
VERSION=0.1.0 TANY_BASE=https://staging.example ./build.sh # another Tany
```

The output goes to `dist/`:
- `TanyConnectSetup-<version>.exe`, which holds both the 64-bit and 32-bit programs and picks the right one;
- `cacert.pem`, a fallback list of trusted certificate authorities for old Windows 7 computers.

## Releases and updates

Publish a release with one command. It builds, signs, uploads to GitHub releases and checks what it uploaded:

```sh
CHANNEL=staging VERSION=0.1.6 ./publish.sh       # talks to https://app.tanystaging.in
CHANNEL=production VERSION=1.0.0 ./publish.sh    # talks to https://app.tany.in
DRY_RUN=1 CHANNEL=staging VERSION=0.1.6 ./publish.sh   # build and sign only
```

- **Two releases per channel.** Each version gets its own release, `tany-connect-v<version>` (with `-staging` for staging), holding the installer and both programs. The channel's fixed release, `tany-connect-staging` or `tany-connect-production`, holds `latest.json` and the newest `TanyConnectSetup.exe`. Tany's download link points at that fixed installer, so it never changes.
- **Order of uploads.** The manifest goes up last, and only after the uploaded programs' checksums match, so no computer is offered a file that isn't there yet.
- **When computers update.** Installed copies check two minutes after they start and then every six hours. They install a file only if its manifest is signed with Tany's release key for their own channel and its SHA-256 matches. A staging build is never accepted by a production program, because the signature covers the Tany address.
- **Copies from before 0.1.6** have updates turned off. Reinstall them once from the download link.
- **The release key.** The private key is `~/.tany-release/tany-connect-release.key`, on the release computer only. Keep a backup offline, such as in a password manager. If it is lost, every shop needs a new installer by hand. The public key is in `release.pub`, which `build.sh` builds into the program. Make a key only once: `go run ./cmd/release-tool keygen <file>`.
- **Checking a manifest by hand:** `go run ./cmd/release-tool verify -pub release.pub -channel https://app.tanystaging.in latest.json`.

## Code signing

Without a signature, Windows SmartScreen warns about the download. The plan is to publish this folder as an open-source repository and apply to the **SignPath Foundation**, which signs open-source projects for free. A yearly Certum open-source certificate is the fallback. `build.sh` runs `$SIGN_CMD <file>` on each program and the installer when `SIGN_CMD` is set.

## Not yet checked on real Windows or Tally

Everything is tested against the pretend Tally and with unit tests. The real-world checks still to do:

- **Install and run on Windows 7, 10 and 11** (tray, start with Windows, uninstall).
- **Tally's field names for price, MRP and GST** (`STANDARDPRICELIST`, `MRPDETAILS`, `GSTDETAILS`/`HSNDETAILS`): confirm these against a real TallyPrime. Closing stock and the names of items, ledgers and godowns are the dependable parts.
- **Godown-wise stock** uses Tally's Godown Summary report (`GODOWNNAME`, `EXPLODEFLAG` and `SVTODATE` variables; item rows read as `DSPDISPNAME` followed by `DSPCLQTY`). Those names are not confirmed against a real TallyPrime. If the read fails, or names none of the items, the program keeps each item's total stock and shows the owner a warning in Tany and in the tray, so stock is never set to zero by mistake.
- **Posting and cancelling bills in a real Tally**, in **TallyPrime Education mode** (free). Education mode only allows bills dated the 1st, 2nd or 31st of a month, so test with orders on those dates or change the date the test bill uses.

## What a bill looks like

Item prices in Tany are before GST, and GST is added on top. So each bill has:
- the items at their order price, credited to the sales ledger;
- GST credited to CGST and SGST in equal halves, or all to IGST, as the owner chose in Tany;
- the delivery fee credited to the delivery ledger, and any tip to the tips ledger (or the delivery ledger);
- the coupon discount debited to the discount ledger;
- the customer ledger debited the order's total, which is exactly what the customer paid.

If an order has an amount whose ledger is not chosen yet, Tany is told once, with the reason. The order is tried again as soon as the owner saves the ledgers.

## Known gaps

- **Busy and Marg report layouts haven't been tried.** The reader is built from the usual shape of stock reports: title lines, a heading row, group rows and totals. Old Excel files (`.xls`) aren't read, so owners save as `.xlsx` or CSV. If a real export isn't understood, Tany shows the file name and the reason, and the program waits for the next save.
- **The newest file wins.** The program reads only the most recently saved report in the folder. A report older than a day is still sent, and the owner is told it is out of date.

- **GST type is one setting for the shop.** It is either "in my state" or "other states"; it isn't worked out per order from the customer's address.
- **Which godowns count.** The owner ticks the godowns whose stock is shown online, and the program adds them together, reading each in turn. With none ticked it uses the bill godown, or every godown's total when there is no bill godown; with all ticked it uses Tally's totals without reading each godown. If any ticked godown can't be read, the owner sees totals and a warning naming that godown.
- **An item in the godown under another name.** Godown stock is matched by Tally's item name. An item missing from the godown report counts as none in that godown.

## Checking a shop's Tally

`"TanyConnect.exe" --check-tally` asks Tally everything the program asks it (companies, ledgers, godowns, items, and the first five godowns' stock), writes the questions, Tally's raw answers and what was understood to `tally-check.txt` in the program's data folder, and opens it. It only reads from Tally and sends nothing to Tany. Run it on the first real Tally to confirm the field names above.

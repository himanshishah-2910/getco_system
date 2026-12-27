# GETCO System — Cost Records (Part C-1, C-2, D-2)

Upload 8 base Excel files and get the cost audit annexures **Part C-1, C-2 and D-2** at division, circle and company level, with full tracing of every figure and an MIS view.

## The 8 base files
1. Circle Trial Balance W_o Month End For The Year ….xlsb (final TB)
2. Q4 Capacity.xlsx (sheet Mar-YY: Circle, Division, Rating)
3. ENERGY UNIT WORKING.xlsx (UNITS sheet, Total Units upto Qtr-4)
4. GETCO-Salary Data ….xls (payroll)
5. ACC. DEP 12.xlsx (asset register)
6. Asset SS Location Report ….xlsb (new sub-stations with voltage)
7. 1.Revised RPT Details -Field Offices.xlsx (FINAL PRINTED version with the `working` sheet)
8. Balancesheet-GETCO_….xlsx (sheet P&L Ind AS)

Files are read in the browser. One-time data (circles, divisions, codes, TB head mapping, EHV lists, previous-year figures) is in `data/masters.json`.

## Structure
- `public/` — the app (`index.html`, `engine.js` = parsers + cost engine + trace, `login.html`)
- `api/` — Vercel functions: password login (signed cookie, no database), protected data, shared latest run
- `api/agent.js` — GETCO Agent (OpenAI gpt-4o-mini; needs OPENAI_KEY). Answers only about the system.
- `data/` — one-time masters only (served only after sign-in). No year data is bundled; upload the 8 Excel files.

## Environment variables (Vercel)
- `APP_USER` / `APP_PASSWORD` — admin login (upload, save run for everyone)
- `VIEW_USER` / `VIEW_PASSWORD` — auditor login (read-only)
- `AUTH_SECRET` — long random string for signing the session cookie
- `BLOB_READ_WRITE_TOKEN` — optional; private Vercel Blob store for the shared latest run


## Logins (Dec 2026)
- admin (APP_USER/APP_PASSWORD): all tabs, uploads files, settings.
- auditor (VIEW_USER/VIEW_PASSWORD) and company (COMPANY_USER/COMPANY_PASSWORD): Part C-1, C-2, D-2, Tracing & mapping, MIS and Gujarat map only.

## Gujarat map
`public/gujarat-map.json` holds simplified district shapes (34 districts, from the public india-maps-data project). `data/masters.json` → `divDistrict` places each of the 55 divisions in the district of its town.

## MIS report
MIS tab → Download MIS Report: Excel (ExcelJS, graphs as pictures) or PDF (jsPDF), company, circle-wise and division-wise, this year vs last year.

## Quarters, masters log and adjustments (Dec 2026)
- **Periods.** Records are upto-quarter (Q1 Apr–Jun, Q2 Apr–Sep, Q3 Apr–Dec, Q4 full year). The picker at the top chooses the period. Each saved run is kept in Blob at `runs/<FY>-Q<n>.json` (FY 2025-26 Q4 keeps `runs/current.json`), with a small snapshot of its C-1/C-2/D-2 used as last year's figures and opening capacity for later periods.
- **Masters change log** (`api/config.js`, Blob `config/config.json`, rules in `public/cfg-core.js`). Every change has a start quarter, a reason, a preview of its impact and undo. Settings are now shared on the server, not per browser.
- **Adjustments register** (Tracing → Adjustments register). Draft → applied; reversal instead of delete. Applied entries become extra heads at their location, so LV/EHV splits and allocations follow the normal rule; cost-only entries add the D-2 line "Adjustments in cost records (not in books)".
- **Year-end items** for Q1–Q3: A as booked, B spread on last year's full year, C spread on an entered amount. B/C add the D-2 line "Quarterly accruals for year-end items" (nil at Q4).
- **Allocation basis** can be changed in masters (R&M/overheads/finance LV split, HO, SLDC, EHV pool, circle office). Defaults reproduce the filed working.
- **File check and column mapping.** Each upload shows sheet, heading row, columns used and control totals. An unknown layout is not guessed: the admin maps sheet, heading row and columns once (saved as a format profile; amounts can be in lakh or thousand). Other spellings of headings can be added in Masters → Settings & file formats.
- `public/masters-ui.js` holds the Masters editor, adjustments register, change log view and mapping screen.

## Cost ↔ P&L tab (Dec 2026)
- File 8 is now read for three sheets: "P&L Ind AS", "Notes to Accounts-II Ind As" and "Trial Balance …". A Notes line is a row whose rupee column is a SUMIF on the TB Sub Group; the line's heads are the TB heads with that sub group.
- Bridge per P&L line, TB-head view (both directions), circle/division view, Notes adjustments and TB differences, new TB heads review, Excel download (`public/pnl-ui.js`).
- New TB heads with no costing head are kept out of cost and shown in D-2 as "Unmapped TB heads (provisional)" until the admin confirms the suggested mapping.

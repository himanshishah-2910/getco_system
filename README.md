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

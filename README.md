# CareerOS — Two Hundred Days

BCS and tech-job prep ledger: Math, English, IT (main target), Exam bank, Mistake Arena, and Job Solution Math with progressive topic scopes.

## Live

https://two-hundred-days.vercel.app

GitHub: https://github.com/shuvosb17/CareerOS  
Vercel project: `two-hundred-days`

## Run locally

Flat static site (no build). From this repo root:

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory .
# open http://127.0.0.1:8765/?v=1
```

## What’s in here

| File | Role |
|---|---|
| `index.html` | App shell, 8 tabs |
| `app.js` | Today / IT / Trail / Contents / Ledger / Shelf, stopwatches |
| `data.js` | 155-day plan |
| `it-syllabus.js` | Compact IT Job Solution index |
| `exams.js` | Question bank + Job Math tree scopes |
| `exam-ui.js` | Exam UI + Questions Management |
| `arena-ui.js` | Mistake Arena |
| `styles.css` | Design system |
| `HANDOFF.md` | Full handoff for the next agent |

## Data

Everything stays in this browser (`localStorage`): `bcs-ledger`, `bcs-qbank`, `bcs-theme`. Export the question bank from **Exam → Questions Management**.

See **HANDOFF.md** for architecture, migrations (qbank v5), deploy steps, and caveats.

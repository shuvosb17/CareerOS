# CareerOS — Two Hundred Days

BCS prep ledger with Exam bank, Mistake Arena, and Supabase sync.

## Live

https://careeros-shuvo-s-projects17.vercel.app

Alias (kept): https://two-hundred-days.vercel.app

## Setup

1. Supabase project API keys live in `config.js` (see `config.example.js`).
2. Schema: run `supabase/schema.sql` in the SQL editor (already applied on CareerOS).
3. Sign up / sign in on the site to sync across devices.

## Run locally

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory .
# open http://127.0.0.1:8765/?v=1
```

See HANDOFF.md for architecture.

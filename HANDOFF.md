# Handoff: CareerOS / “Two Hundred Days”

Last updated: 5 Dec 2026 (fresh plan 5 Dec → 30 May)

## 1. Goal and status

Personal BCS and technical-government-job prep dashboard. It is a **live, single-page app** (plain HTML/CSS/JS, no build step), not a prototype.

- **Subjects in the plan:** Math, English, and IT (IT is the main job target).
- **Question practice:** Exam tab + Mistake Arena, with a hierarchical Job Solution Math bank.
- **Hours:** tracked only by subject stopwatches (timer-only; no estimate strip).
- **Sync:** durable data in **Supabase** (CareerOS org / project); UI on **Vercel**.

| | |
|---|---|
| **Live** | https://careeros-shuvo-s-projects17.vercel.app |
| **Alias (kept)** | https://two-hundred-days.vercel.app (same deployment; keep for old links/localStorage) |
| **GitHub** | https://github.com/shuvosb17/CareerOS (`main`) |
| **Vercel project** | `careeros` (`prj_6jy5G8pUckkkUUmc3pR8UXQW3ugZ`) |
| **Supabase** | org CareerOS · project `nlcnxslbkddkvhxswlmr` · https://nlcnxslbkddkvhxswlmr.supabase.co |
| **Local work copy** | `E:\Career Track\BCS Site\design\` |
| **Deploy copy** | flat files at repo root (same names as `design/`). Sync by copying `design/*` into a clone, then commit/push. Do **not** commit `.env.local`. |

## 2. How to run locally

Serve the **design** folder (or the flat clone root) over HTTP. `file://` and aggressive browser caching are common pitfalls.

```powershell
python -m http.server 8770 --bind 127.0.0.1 --directory "E:\Career Track\BCS Site\design"
# open http://127.0.0.1:8770/?v=1
```

Hard-refresh or bump `?v=` after script changes. In Cursor’s browser, `Network.setCacheDisabled` helps.

## 3. File map

Script load order in `index.html`:

`it-syllabus.js` → `data.js` → `exams.js` → `exam-ui.js` → `arena-ui.js` → `cadence-ui.js` → `app.js`

| File | Role |
|---|---|
| `index.html` | Shell: masthead, 8 tabs, view sections, drawer. No Bengali header line. IT tab badge is ★. |
| `styles.css` | Ledger design system + Exam tree cards, Arena, stopwatches, IT focus strip. |
| `data.js` | Plan: `START_DATE`, phases, Math/English units, `buildPlan()`, resources. **177 days** (5 Dec 2026 → 30 May 2027). |
| `it-syllabus.js` | IT book index (`IT_BOOK`, `IT_CHAPTERS`, …) for Compact IT Job Solution. |
| `exams.js` | Question bank core (no DOM): storage, paste parser, tree scopes, sessions, Arena helpers, JSON backup. |
| `exam-ui.js` | Exam UI: library, Job Solution tree navigator, Questions Management, importer, runner, result. |
| `arena-ui.js` | Mistake Arena UI + Fight drill. |
| `app.js` | Views, ledger state, subject stopwatches, Today/IT/Trail/Contents/Ledger/Shelf, `renderAll()`. |
| `vercel.json` | `cleanUrls` / no trailing slash. |
| `.gitignore` | `.vercel`, `.DS_Store`, `*.log`, `.env.local`, `.env*.local`. |

## 4. Tabs (keyboard 1–8)

Order matches `VIEWS` in `app.js`: `today`, `it`, `trail`, `ledger`, `shelf`, `exam`, `arena`, `cadence`.

1. **Today** — day focus, Math/English lanes, Job Solution Review task on every topic day, subject stopwatches, open-mistakes box → Arena.
2. **IT** (★, 2nd) — focus strip, book chapters, IT stopwatch. Main job target.
3. **Trail** — horizontal plan lanes + tally wall.
4. **Ledger** — real stats; hours come from stopwatches + Cadence logs.
5. **Shelf** — resources / spines / progress (Contents is a shelf sub-tab).
6. **Exam** — question bank (subjects Math, English, IT, Job Solution).
7. **Mistake Arena / Fallback** — open mistakes, weakness map, notes, master/reopen, Fight drill.
8. **Cadence** — Cadence study planner (timeline + queue + tally). Subjects = Exam bank minus Job Solution (auto-updates when you add subjects). Page-turn to previous days; time saved under `state.time[YYYY-MM-DD]` and `state.cad` (synced via ledger).

## 5. Design language

Printed study ledger. Keep unless the user asks otherwise.

- **Palette:** paper `#f3eee3`, ink `#1a1713`; Math blue, English red, IT amber, Job Solution yellow; dark theme via `data-theme="dark"`.
- **Type:** Fraunces, Instrument Sans, DM Mono, Noto Serif Bengali.
- **Shapes:** square corners, hairline rules, hard offset shadows. Avoid generic AI looks (purple gradients, cream+terracotta default, broadsheet clutter, pill clusters).

## 6. Persistence and sync

| Layer | What |
|---|---|
| **Supabase** | Shared workspace content (`subjects`, `topics`, `questions`) + per-user `question_stats`, `attempts`, `ledgers`. Schema: `design/supabase/schema.sql`. |
| **Config** | `config.js` → `window.__ENV.SUPABASE_URL` + `SUPABASE_ANON_KEY` (publishable key). See `config.example.js`. |
| **Client** | `sync.js` + `auth-ui.js` (sign-in gate, outbox, first-login migrate from localStorage). |
| **Local cache** | `bcs-ledger`, `bcs-qbank` still written as offline cache; `bcs-theme` stays device-local; timer `run` stays device-local. |
| **MCP** | `.cursor/mcp.json` points at CareerOS project (authenticate Supabase MCP once in Cursor). |

Export/import for the bank still lives under **Questions Management** (JSON). Second person: create Auth user, then insert into `workspace_members` as `member`.

## 7. Subject stopwatches

- One subject running at a time (`state.run`). Starting another commits the previous.
- Time stored under `state.time[YYYY-MM-DD].{math,eng,it}` in seconds; midnight split via `commitRun`.
- **Log** button: manual entry (`45`, `1:30`, `90m`, `2h`) via `clockLog` / `parseMins`.
- Lane “MIN” estimates were removed. Ledger hours = tracked time only.

## 8. Exam / question bank

### Subjects

Default: Math, English, IT, **Job Solution**. Flat subjects (Math/English/IT) keep the tick-list library. Job Solution uses the **tree navigator** when `qbHasTree(subjectId)`.

### Job Solution → Math (progressive scopes)

Authoritative tree is `JOB_MATH_TREE` in `exams.js`. **No Part 1 / Part 2 / Part 3.**

```
Job Solution
└── Math
    ├── পাটিগণিত
    ├── বীজগণিত
    └── জ্যামিতি
        └── topics → optional subtopics → questions
```

- Topics are nodes: `{ id, subjectId, name, parentId, order, official? }`.
- Questions attach to a **topicId** (any node). There is one question list; no duplicated arrays per level.
- **Scope:** `qbQuestionsOf(id)` / `qbScopeQuestions` = questions on the node **and all descendants**. Deeper navigation always narrows the set.
- UI: breadcrumbs, category/topic cards (progress, Subtopics, Questions, All Questions / All Subtopics / Random Quiz), paginated question list (`Q_PAGE = 25`).
- **Random Quiz** is an action (practice session, up to 20, shuffled), never a tree node.
- **official** counts (e.g. পাটিগণিত 2072) are reference only. If bank count ≠ official, UI shows a dashed `official N` tag; do not silently rewrite.
- Progress = share of scoped questions with at least one right/wrong attempt; parents aggregate children.
- Paste questions onto the **current node** (Add questions). Deleting a node deletes descendants + their questions.

### Other Exam features

- Paste importer: numbered Q, `A)`–`D)` / Bengali labels, `Ans:`, optional `Exp:`, optional answer key, live preview, duplicates.
- Setup paper from ticked flat topics (or **Set up exam** / Random Quiz from a tree node).
- Runner: palette, flag, timer, keyboard.
- **Questions Management:** export/import JSON, browse by subject, missing-explanation filter, edit/delete, copy/download as text.
- Attempts capped (`QB_ATTEMPT_LIMIT = 15`).

### Mistake Arena

- Open mistake = ever wrong and not mastered. Mastered after **3 correct in a row** (`QB_MASTER_STREAK`).
- Stats on `qb.stats[qid]`: seen, right, wrong, last, streak, firstWrong, lastWrong, picks, note, mastered.
- Fight drill: hardest open mistakes first, capped (`AR_FIGHT_MAX`), via `qbBuildSession` + `onlyIds`.
- Linked from Exam result and Today’s bank box. Tab badge = open count.

## 9. Plan data (high level)

- `START_DATE` in `data.js`: **5 Dec 2026**; `TOTAL_DAYS = 177` (152 learning + 25 final). Ledger `LEDGER_V = 3` is a clean reset of ticks/hours/Cadence; Exam bank is kept.
- Math/English units still drive Today/Trail/Contents.
- Every study task list ends with **Job Solution Review**.
- IT syllabus from Compact IT Job Solution pages/chapters in `it-syllabus.js`.
- Demo missed-day / seeded-hours logic was largely replaced: hours are real timers; quiz scores for Ledger still come from Exam attempts when present.

## 10. Deploy workflow

1. Edit under `design/`.
2. Copy changed files into a clone of CareerOS (flat root). Exclude `.env.local` / `.vercel`.
3. `git add` → commit → `git push origin main`.
4. Vercel builds production from `main` automatically (~2s static).

Latest known ship (27 Nov 2026): Job Solution Math tree + progressive scopes (`6360748` on `main` at time of writing; confirm with `git log`).

## 11. Caveats for the next agent

1. **Local vs GitHub:** `design/` is the working tree; GitHub is flat. Always sync before claiming “deployed.”
2. **Browser cache** frequently served stale `exams.js` / `exam-ui.js`. Prefer cache-disabled navigation + `?v=`.
3. **Port 8765** has often had stale Python listeners; kill and rebind or use another port (e.g. 8770).
4. Job Solution root shows one **Math** card first; পাটিগণিত / বীজগণিত / জ্যামিতি appear after opening Math (or All Subtopics). That is intentional navigation, not a missing deploy.
5. Auto-review may gate production Vercel or main pushes; retry with approval when blocked.
6. Math/English topic order in `data.js` may still diverge from the user’s PDF routine; Job Math tree names must stay exact Bangla as seeded.
7. No server-side DB: all filtering is client-side over `localStorage`. Large banks rely on pagination, not API queries.

## 12. Suggested next work

1. Seed English / IT Job Solution trees the same way as Math (if the user provides TOCs).
2. Optional: start Job Solution on the three categories without the intermediate Math card (product choice).
3. Ledger export/import for `bcs-ledger`.
4. Align Math/English plan units with the official routine PDF if still needed.
5. Confirm START_DATE and day count with the user when the real calendar plan changes.
6. Push/deploy only when asked; keep HANDOFF and README in both `design` workspace and GitHub root in sync.

const PLAN = buildPlan();
const DAY_MS = 864e5;
const now = new Date();
const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
// TODAY is 0 until day 1 (5 Dec 2026) arrives; DAY_NOW is the day the screens focus on.
const TODAY = Math.min(TOTAL_DAYS, Math.max(0, Math.floor((today0 - START_DATE) / DAY_MS) + 1));
const DAY_NOW = Math.max(1, TODAY);
const DW = 28; // px per day on the trail
const WEEKS = Math.ceil(TOTAL_DAYS / 7);

const SUBJ = {
  math: { label: "Mathematics", short: "Math", letter: "M", c: "var(--blue)", on: "var(--on-blue)" },
  eng: { label: "English", short: "English", letter: "E", c: "var(--red)", on: "var(--on-red)" },
  it: { label: "IT", short: "IT", letter: "I", c: "var(--it)", on: "var(--on-it)" },
};
const LANES = ["math", "eng", "it"];
const VIEWS = ["today", "it", "trail", "ledger", "shelf", "exam", "arena", "cadence"];

// The ledger holds only what you do. Version 3 is the fresh start on 5 Dec 2026.
const LEDGER_V = 3;
const state = (() => {
  const fresh = {
    v: LEDGER_V, checks: {}, over: {}, notes: {}, conf: {}, resProg: {}, customRes: [],
    shelfReset: 0, mathPlanV: 0,
    sessions: {}, time: {}, run: null,
    recovery: { dailyMins: 45, mode: "deadline", deferred: {} },
    cad: { blocks: {}, queue: [], uid: 1 },
  };
  try {
    const raw = JSON.parse(localStorage.getItem("bcs-ledger") || "null");
    if (raw && raw.v === LEDGER_V) {
      const merged = Object.assign(fresh, raw);
      if (!merged.cad || typeof merged.cad !== "object") merged.cad = { blocks: {}, queue: [], uid: 1 };
      if (!merged.cad.blocks || typeof merged.cad.blocks !== "object") merged.cad.blocks = {};
      if (!Array.isArray(merged.cad.queue)) merged.cad.queue = [];
      if (!merged.cad.uid) merged.cad.uid = 1;
      if (!Array.isArray(merged.customRes)) merged.customRes = [];
      return merged;
    }
    // One-shot backup of the previous ledger before the fresh start.
    if (raw && Number(raw.v) === 2 && !localStorage.getItem("bcs-ledger-v2-backup")) {
      try { localStorage.setItem("bcs-ledger-v2-backup", JSON.stringify(raw)); } catch (e) { /* ignore */ }
    }
  } catch (e) { /* fall through to a fresh ledger */ }
  return fresh;
})();
const ui = { view: "today", lane: "all", resFilter: "all", drawer: null, laneScroll: null, clockAdd: null, shelfTab: "resources", fallbackTab: null };
const save = () => {
  try { localStorage.setItem("bcs-ledger", JSON.stringify(state)); } catch (e) { /* ignore */ }
  if (window.Sync && typeof Sync.queueLedger === "function") Sync.queueLedger();
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Escape question text; wrap a trailing (source) group in .q-src for smaller italic display. */
const qText = (s) => {
  const str = String(s ?? "");
  const end = str.trimEnd();
  const i = typeof qbSrcIndex === "function" ? qbSrcIndex(str) : -1;
  if (i <= 0) return esc(str);
  return esc(str.slice(0, i)) + `<span class="q-src">${esc(end.slice(i))}</span>`;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayDate = (d) => new Date(START_DATE.getTime() + (d - 1) * DAY_MS);
const fmt = (d, o = { day: "numeric", month: "short" }) => dayDate(d).toLocaleDateString("en-GB", o);
const phaseOf = (d) => PHASES.find((p) => d >= p.from && d <= p.to);
const pad = (n) => String(n).padStart(2, "0");

/* ---------- derived data ---------- */
// A day is done when you press "Mark day complete", or when every task on all three lanes is ticked.
function allTicked(d) {
  return LANES.every((s) => tasksFor(d, s).every((_, i) => state.checks[`${d}-${s}-${i}`] === true));
}
function status(d) {
  if (state.over[d] === "done" || allTicked(d)) return "done";
  if (d < TODAY) return "missed";
  return d === TODAY ? "today" : "upcoming";
}

const JSR = "Job Solution Review";
const MCQ = "Solve MCQs on this topic";
// Days 1–4 keep the old task order so existing ticks stay valid.
const NEW_TASKS_FROM = 5;
const TASKS_OLD = {
  study: {
    math: [["Learn the concept & formulas", 40], [MCQ, 45], ["Review every mistake", 15], [JSR, 20]],
    eng: [["Read the rules / word list", 35], ["Practise MCQs on this topic", 35], ["Add errors to the log", 10], [JSR, 20]],
  },
  rev: [["Re-read this week's notes", 40], ["Weekly quiz — 25 questions", 30], ["Rate your confidence", 5]],
  final: [["Revise notes & formulas", 50], ["Solve mixed MCQs", 50], ["Fix weak points", 20]],
  mock: [["Timed model test", 60], ["Check the answers", 20], ["Analyse every mistake", 20]],
};
const TASKS = {
  rev: [["Re-read this week's notes", 40], ["Weekly quiz — 25 questions", 30], ["Rate your confidence", 5], [MCQ, 20]],
  final: [["Revise notes & formulas", 50], ["Solve mixed MCQs", 50], ["Fix weak points", 20], [MCQ, 20]],
  mock: [["Timed model test", 60], ["Check the answers", 20], ["Analyse every mistake", 20], [MCQ, 20]],
};
const itPages = (t) => (t.from === t.to ? `page ${t.from}` : `pages ${t.from}–${t.to}`);
// Day's sections/topics become the checklist; Solve MCQs is always last.
function sectionTasks(items, mcqMins = 45) {
  const n = Math.max(1, items.length);
  const per = Math.max(15, Math.floor(75 / n));
  return [...items.map((s) => [s, per]), [MCQ, mcqMins]];
}
function itTasksOld(t) {
  switch (t.kind) {
    case "mcq": return [[`Solve the practice MCQs, ${itPages(t)}`, 55], ["Review every mistake", 25], ["Note weak points & acronyms", 10], [JSR, 20]];
    case "mt": return [[`Sit ${t.name} against the clock (${itPages(t)})`, 60], [`Check it with the Model Test Answer key (p. ${IT_MODEL_ANSWERS})`, 20], ["Analyse every mistake", 20]];
    case "pyq": return [[`Solve the past papers, ${itPages(t)}`, 60], ["Check the answers", 15], ["Log the questions you missed", 15], [JSR, 20]];
    case "rev": return TASKS_OLD.rev;
    default: return [[`Read ${itPages(t)}`, 45], ["Note key points & acronyms", 20], ["Solve MCQs on it", 25], [JSR, 20]];
  }
}
function tasksFor(d, subj) {
  const p = PLAN[d];
  const t = p[subj];
  if (d < NEW_TASKS_FROM) {
    if (subj === "it") return itTasksOld(t);
    return p.type === "study" ? TASKS_OLD.study[subj] : TASKS_OLD[p.type];
  }
  const items = (t.sections && t.sections.length) ? t.sections
    : (t.topics && t.topics.length) ? t.topics
    : null;
  if (items) return sectionTasks(items, p.type === "study" ? 45 : 20);
  if (subj === "it") {
    switch (t.kind) {
      case "mt": return [[`Sit ${t.name} against the clock (${itPages(t)})`, 60], [`Check it with the Model Test Answer key (p. ${IT_MODEL_ANSWERS})`, 20], ["Analyse every mistake", 20], [MCQ, 20]];
      case "pyq": return [[`Solve the past papers, ${itPages(t)}`, 60], ["Check the answers", 15], ["Log the questions you missed", 15], [MCQ, 20]];
      default: return [[`Read ${itPages(t)}`, 45], ["Note key points & acronyms", 20], [MCQ, 25]];
    }
  }
  if (p.type === "study") return [[t.name, 40], [MCQ, 45]];
  return TASKS[p.type] || [[t.name, 40], [MCQ, 20]];
}

function isChecked(d, subj, i) {
  const k = `${d}-${subj}-${i}`;
  if (k in state.checks) return state.checks[k];
  return state.over[d] === "done";
}

// Hours are real tracked time from the subject stopwatches, stored per calendar day.
const isoDay = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
function commitRun(nowMs = Date.now()) {
  const r = state.run; if (!r) return;
  let t = r.since;
  while (t < nowMs) {
    const dt = new Date(t);
    const next = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1).getTime();
    const end = Math.min(nowMs, next);
    const k = isoDay(dt);
    const rec = (state.time[k] = state.time[k] || { math: 0, eng: 0, it: 0 });
    rec[r.subj] = (rec[r.subj] || 0) + (end - t) / 1000;
    t = end;
  }
  r.since = Math.max(r.since, nowMs);
}
// saved seconds plus the in-flight seconds, without writing anything
function liveSecs(subj, iso) {
  let s = (state.time[iso] && state.time[iso][subj]) || 0;
  const r = state.run;
  if (r && r.subj === subj) {
    const nowMs = Date.now();
    let t = r.since;
    while (t < nowMs) {
      const dt = new Date(t);
      const end = Math.min(nowMs, new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1).getTime());
      if (isoDay(dt) === iso) s += (end - t) / 1000;
      t = end;
    }
  }
  return s;
}
const totalSecs = (subj) => Object.keys(state.time).reduce((a, k) => a + (state.time[k][subj] || 0), 0)
  + (state.run && state.run.subj === subj ? (Date.now() - state.run.since) / 1000 : 0);
function fmtHMS(sec) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
const fmtH = (h) => (h < 10 ? (Math.round(h * 10) / 10).toString() : String(Math.round(h)));
function hoursBy(d) {
  const iso = isoDay(dayDate(d));
  const out = { math: liveSecs("math", iso) / 3600, eng: liveSecs("eng", iso) / 3600, it: liveSecs("it", iso) / 3600 };
  const rec = state.time[iso] || {};
  Object.keys(rec).forEach((k) => {
    if (!(k in out)) out[k] = liveSecs(k, iso) / 3600;
  });
  if (state.run && !(state.run.subj in out)) out[state.run.subj] = liveSecs(state.run.subj, iso) / 3600;
  return out;
}
const hours = (d) => {
  const h = hoursBy(d);
  return Object.keys(h).reduce((a, k) => a + (Number(h[k]) || 0), 0);
};
function timeSubjectKeys() {
  const keys = new Set(LANES);
  Object.keys(state.time || {}).forEach((iso) => {
    Object.keys(state.time[iso] || {}).forEach((k) => keys.add(k));
  });
  if (state.run && state.run.subj) keys.add(state.run.subj);
  return [...keys];
}
function streak() { if (TODAY < 1) return 0; let s = 0; for (let d = TODAY - (status(TODAY) === "done" ? 0 : 1); d >= 1 && status(d) === "done"; d--) s++; return s; }
function doneDays() { let n = 0; for (let d = 1; d <= TOTAL_DAYS; d++) if (status(d) === "done") n++; return n; }
function studyDone() { let n = 0; for (let d = 1; d <= TOTAL_DAYS; d++) if (PLAN[d].type === "study" && status(d) === "done") n++; return n; }
function totalHours() { return timeSubjectKeys().reduce((a, s) => a + totalSecs(s), 0) / 3600; }

/* ---------- recovery mode ---------- */
// Recovery deliberately works from the same task checks as the normal plan. Completing a
// recovery block therefore closes the original missed task instead of creating a second,
// disconnected checklist.
function recoveryState() {
  const r = state.recovery && typeof state.recovery === "object" ? state.recovery : {};
  state.recovery = {
    dailyMins: clamp(Math.round(Number(r.dailyMins) || 45), 15, 360),
    mode: ["deadline", "sustainable", "triage"].includes(r.mode) ? r.mode : "deadline",
    deferred: r.deferred && typeof r.deferred === "object" ? r.deferred : {},
  };
  return state.recovery;
}
function recoveryKey(d, subj, i) { return `${d}|${subj}|${i}`; }
function recoveryItems() {
  const r = recoveryState(), out = [];
  for (let d = 1; d < TODAY; d++) {
    if (status(d) === "done") continue;
    LANES.forEach((subj) => tasksFor(d, subj).forEach(([title, mins], i) => {
      if (isChecked(d, subj, i)) return;
      const key = recoveryKey(d, subj, i);
      const low = /note|log|job solution review/i.test(title);
      const practice = /mcq|quiz|model test|past paper|mistake/i.test(title);
      const priority = (practice ? 30 : 20) + (low ? -12 : 0) + Math.min(8, TODAY - d);
      out.push({ key, d, subj, i, title, mins, low, priority, deferred: !!r.deferred[key] });
    }));
  }
  return out.sort((a, b) => b.priority - a.priority || a.d - b.d || a.i - b.i);
}
function recoveryPlan() {
  const r = recoveryState();
  const all = recoveryItems();
  const active = all.filter((x) => !x.deferred);
  const deferred = all.filter((x) => x.deferred);
  const backlog = active.reduce((n, x) => n + x.mins, 0);
  const capacity = r.dailyMins;
  const daysNeeded = backlog ? Math.ceil(backlog / capacity) : 0;
  const horizon = Math.min(7, Math.max(1, TOTAL_DAYS - DAY_NOW + 1));
  const blocks = Array.from({ length: horizon }, (_, i) => ({ d: DAY_NOW + i, left: capacity, used: 0, items: [] }));
  active.forEach((item) => {
    let remaining = item.mins;
    for (const block of blocks) {
      if (!remaining || !block.left) continue;
      const mins = Math.min(remaining, block.left);
      block.items.push({ ...item, mins, whole: mins === item.mins });
      block.left -= mins;
      block.used += mins;
      remaining -= mins;
    }
  });
  const scheduled = blocks.reduce((n, b) => n + b.used, 0);
  const remainingDays = Math.max(1, TOTAL_DAYS - DAY_NOW + 1);
  const deadlineExtra = backlog ? Math.ceil(backlog / remainingDays) : 0;
  const fitMins = Math.max(capacity, Math.ceil(backlog / Math.max(1, horizon)));
  // Recovered vs original unfinished work on missed days (checked tasks on unfinished days).
  let recoveredMins = 0, recoveredTasks = 0, missedTotalMins = backlog, missedTotalTasks = active.length;
  for (let d = 1; d < TODAY; d++) {
    if (status(d) === "done") continue;
    LANES.forEach((subj) => tasksFor(d, subj).forEach(([title, mins], i) => {
      if (!isChecked(d, subj, i)) return;
      recoveredMins += mins;
      recoveredTasks += 1;
      missedTotalMins += mins;
      missedTotalTasks += 1;
    }));
  }
  const recoveredPct = missedTotalMins ? Math.round((100 * recoveredMins) / missedTotalMins) : 100;
  return {
    all, active, deferred, backlog, capacity, daysNeeded, blocks, scheduled,
    unscheduled: Math.max(0, backlog - scheduled),
    deadlineExtra, fitMins, recoveredMins, recoveredTasks, recoveredPct,
    missedTotalMins, missedTotalTasks,
  };
}
const recHours = (mins) => mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m` : ""}`.trim() : `${mins}m`;
function recoveryDate(days) {
  const d = new Date(dayDate(TOTAL_DAYS).getTime() + days * DAY_MS);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function recoveryPanel() {
  const r = recoveryState(), p = recoveryPlan();
  if (!p.all.length && !p.deferred.length) {
    return `<section class="recovery">
      <div class="rec-empty">
        <span class="eyebrow">Catch-up</span>
        <h3>You are caught up</h3>
        <p>No unfinished tasks from missed days. Keep your ${streak()}-day streak going.</p>
      </div>
    </section>`;
  }

  const cards = [
    {
      id: "deadline",
      title: "Keep deadline",
      promise: `Finish by ${fmt(TOTAL_DAYS, { day: "numeric", month: "short" })}`,
      outcome: p.backlog ? `About ${recHours(p.deadlineExtra)} extra each remaining day` : "Nothing left to catch up",
    },
    {
      id: "sustainable",
      title: "Sustainable",
      promise: `Hold ${recHours(p.capacity)} a day`,
      outcome: p.backlog ? `Clear in about ${p.daysNeeded} day${p.daysNeeded === 1 ? "" : "s"} · finish ${recoveryDate(p.daysNeeded)}` : "Queue is clear",
    },
    {
      id: "triage",
      title: "Triage",
      promise: "Defer low-impact work",
      outcome: p.deferred.length
        ? `${p.deferred.length} deferred · ${recHours(p.deferred.reduce((n, x) => n + x.mins, 0))} parked`
        : "Park notes and duplicate review; keep learning and practice",
    },
  ];

  const presets = [30, 45, 60, 90];
  const schedule = p.blocks.filter((b) => b.items.length).map((b) => {
    const usedPct = Math.min(100, Math.round((100 * b.used) / Math.max(1, p.capacity)));
    return `<div class="rec-dayblock">
      <header>
        <div><b>Day ${b.d}</b><span>${fmt(b.d, { weekday: "short", day: "numeric", month: "short" })}</span></div>
        <div class="rec-daycap"><span>${b.used}m / ${p.capacity}m</span><i style="width:${usedPct}%"></i></div>
      </header>
      <div class="rec-queue">${b.items.map((x) => `
        <div class="rec-row">
          <span class="rec-dot" style="background:${SUBJ[x.subj].c}"></span>
          <span class="rec-main">
            <b>${esc(x.title)}</b>
            <small>${SUBJ[x.subj].short} · from missed day ${x.d}${x.whole ? "" : " · split"}</small>
          </span>
          <span class="rec-min">${x.mins}m</span>
          ${x.whole ? `<button class="btn sm ghost" data-rec="complete:${x.key}">Done</button>` : `<span class="rec-split">Part</span>`}
        </div>`).join("")}</div>
    </div>`;
  }).join("");

  const triage = r.mode === "triage" && p.active.filter((x) => x.low).length
    ? `<div class="rec-defer"><span class="eyebrow">Low-impact items you may defer</span><div class="rec-chips">${p.active.filter((x) => x.low).slice(0, 6).map((x) => `<button class="rec-chip" data-rec="defer:${x.key}"><b>${esc(x.title)}</b><small>Day ${x.d} · ${x.mins}m</small></button>`).join("")}</div></div>` : "";

  const restore = p.deferred.length
    ? `<details class="rec-deferred" open>
        <summary>${p.deferred.length} deferred · ${recHours(p.deferred.reduce((n, x) => n + x.mins, 0))}</summary>
        <div class="rec-queue">${p.deferred.map((x) => `<div class="rec-row">
          <span class="rec-dot" style="background:${SUBJ[x.subj].c}"></span>
          <span class="rec-main"><b>${esc(x.title)}</b><small>${SUBJ[x.subj].short} · missed day ${x.d}</small></span>
          <span class="rec-min">${x.mins}m</span>
          <button class="btn sm ghost" data-rec="restore:${x.key}">Restore</button>
        </div>`).join("")}</div>
      </details>` : "";

  return `<section class="recovery">
    <div class="rec-head">
      <div>
        <span class="eyebrow">Catch-up</span>
        <h3>Unfinished work from missed days</h3>
        <p class="rec-copy">This never rewrites the plan. It only schedules unfinished tasks into the next few days.</p>
      </div>
      <span class="rec-stamp">${p.all.length} from missed days</span>
    </div>
    <div class="rec-stats">
      <div class="rec-stat"><span class="eyebrow">Tasks left</span><b>${p.active.length}</b></div>
      <div class="rec-stat"><span class="eyebrow">Time left</span><b>${recHours(p.backlog)}</b></div>
      <div class="rec-stat"><span class="eyebrow">Recovered</span><b>${p.recoveredPct}<small>%</small></b><p>${p.recoveredTasks} task${p.recoveredTasks === 1 ? "" : "s"} already closed</p></div>
    </div>
    <div class="rec-progress"><i style="width:${p.recoveredPct}%"></i></div>
    <div class="rec-cards">${cards.map((c) => `
      <button type="button" class="rec-card ${r.mode === c.id ? "on" : ""}" data-rec="mode:${c.id}">
        <span class="rec-card-mark" aria-hidden="true"></span>
        <span class="eyebrow">${esc(c.title)}</span>
        <b>${esc(c.promise)}</b>
        <p>${esc(c.outcome)}</p>
      </button>`).join("")}</div>
    <div class="rec-cap">
      <span class="eyebrow">Recovery time each day</span>
      <div class="rec-stepper">
        <button type="button" class="btn sm ghost" data-rec="minutes:${Math.max(15, p.capacity - 5)}" aria-label="Decrease">−</button>
        <b>${p.capacity}<small>m</small></b>
        <button type="button" class="btn sm ghost" data-rec="minutes:${Math.min(360, p.capacity + 5)}" aria-label="Increase">+</button>
      </div>
      <div class="rec-presets">${presets.map((n) => `<button type="button" class="btn sm ghost ${p.capacity === n ? "on" : ""}" data-rec="minutes:${n}">${n}m</button>`).join("")}</div>
    </div>
    ${schedule ? `<div class="rec-schedule"><div class="eyebrow">This week’s catch-up blocks</div>${schedule}</div>` : `<p class="rec-copy">Nothing scheduled yet. Raise daily minutes or restore deferred tasks.</p>`}
    ${p.unscheduled ? `<div class="rec-callout">
      <div><b>${recHours(p.unscheduled)} will not fit this week</b><p>At ${recHours(p.capacity)} a day, the remaining backlog spills past the next ${p.blocks.length} days.</p></div>
      <button class="btn sm" type="button" data-rec="minutes:${p.fitMins}">Raise daily time to ${p.fitMins}m</button>
    </div>` : ""}
    ${triage}${restore}
  </section>`;
}

/* ---------- question-bank coverage ---------- */
function coverageTokens(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ")
    .map((x) => x.endsWith("s") ? x.slice(0, -1) : x)
    .filter((x) => x.length >= 4 && !["math", "english", "computer", "solution", "basic"].includes(x));
}
function plannedUnitsFor(subj) { return subj === "math" ? MATH_UNITS : subj === "eng" ? ENG_UNITS : IT_UNITS; }
function bankQuestionsForPlanSubject(subj) {
  if (typeof qb === "undefined") return [];
  const direct = qbSubjectQuestions(subj);
  const job = qb.subjects.find((s) => qbNorm(s.name) === qbNorm("Job Solution"));
  if (!job) return direct;
  const root = qbKids(job.id, null).find((t) => qbNorm(t.name) === qbNorm(subj === "eng" ? "English" : subj === "it" ? "IT" : "Math"));
  return root ? [...direct, ...qbQuestionsOf(root.id)] : direct;
}
function bankCoverage(subj) {
  const units = plannedUnitsFor(subj), qs = bankQuestionsForPlanSubject(subj);
  const topicText = (q) => qbPath(q.topicId).map((t) => t.name).join(" ");
  const ready = units.filter((u) => {
    const wanted = coverageTokens(`${u.name} ${u.area}`);
    return wanted.length && qs.some((q) => {
      const have = new Set(coverageTokens(topicText(q)));
      const overlap = wanted.filter((t) => have.has(t)).length;
      // One distinctive term is enough for a narrow label such as “Fundamentals”; broad
      // labels still need two terms so an unrelated question cannot inflate readiness.
      return overlap >= Math.min(2, wanted.length) || (overlap === 1 && wanted.some((t) => t.length >= 9 && have.has(t)));
    });
  });
  return { subj, total: units.length, ready: ready.length, questions: qs.length, pct: units.length ? Math.round((100 * ready.length) / units.length) : 0 };
}
function bankCoveragePanel() {
  const rows = LANES.map(bankCoverage);
  return `<section class="coverage"><div class="cov-head"><div><span class="eyebrow">Question-bank readiness</span><h3>Can today’s plan be practised here?</h3></div><button class="btn sm ghost" data-view="exam">Manage questions</button></div>
    <p class="meta">A unit is ready only when its planned name matches a bank topic with questions. This is deliberately conservative: unmatched questions are not counted as coverage.</p>
    <div class="cov-rows">${rows.map((r) => `<div class="cov-row ${r.subj}"><span>${SUBJ[r.subj].label}</span><span class="cov-bar"><i style="width:${r.pct}%"></i></span><b>${r.ready}/${r.total}</b><small>planned units ready · ${r.questions} bank questions</small></div>`).join("")}</div>
  </section>`;
}

// Weekly score per subject, from the exams you actually took in the Exam tab.
function quizScores() {
  const weeks = {};
  qb.attempts.forEach((a) => {
    const w = Math.max(1, Math.floor((a.date - START_DATE.getTime()) / (7 * DAY_MS)) + 1);
    a.items.forEach((it) => {
      const t = qb.topics.find((x) => x.id === it.topicId);
      if (!t || it.pick == null) return;
      const rec = (weeks[w] = weeks[w] || {});
      const s = (rec[t.subjectId] = rec[t.subjectId] || { n: 0, ok: 0 });
      s.n++; if (it.pick === it.ans) s.ok++;
    });
  });
  return Object.keys(weeks).map(Number).sort((a, b) => a - b).map((w) => {
    const pct = (id) => (weeks[w][id] ? Math.round((100 * weeks[w][id].ok) / weeks[w][id].n) : null);
    return { w, math: pct("math"), eng: pct("eng"), it: pct("it") };
  });
}
// The latest and earliest score you have for a subject.
const scoreOf = (qs, k, last) => { const a = qs.filter((q) => q[k] != null); return a.length ? a[last ? a.length - 1 : 0][k] : null; };

let _ur = {};
const confOf = (subj, ui_) => state.conf[`${subj}-${ui_}`] || 0;
function unitRanges(subj) {
  if (_ur[subj]) return _ur[subj];
  const units = subj === "math" ? MATH_UNITS : subj === "eng" ? ENG_UNITS : IT_UNITS;
  return (_ur[subj] = units.map((u, ui_) => {
    const days = [];
    for (let d = 1; d <= LEARNING_DAYS; d++) if (PLAN[d].type === "study" && PLAN[d][subj].unit === ui_) days.push(d);
    const done = days.filter((d) => status(d) === "done").length;
    let st = "upcoming";
    if (done === days.length) st = "complete";
    else if (days[days.length - 1] < TODAY) st = "gap";
    else if (done > 0 || days.includes(TODAY) || days[0] < TODAY) st = "active";
    return { ...u, ui: ui_, days, done, st, conf: confOf(subj, ui_) };
  }));
}

// Progress through a subject's study days, and through the IT book's pages.
function studyCount(subj) {
  const U = unitRanges(subj);
  return { total: U.reduce((a, u) => a + u.days.length, 0), done: U.reduce((a, u) => a + u.done, 0) };
}
function itPagesDone() {
  let n = 0;
  unitRanges("it").forEach((u) => u.days.forEach((d) => { if (status(d) === "done") n += PLAN[d].it.to - PLAN[d].it.from + 1; }));
  return n;
}
const IT_PAGES_TOTAL = IT_CHAPTERS.reduce((a, c) => a + c.pages, 0);
function ensureShelfReset() {
  if (state.shelfReset) return;
  state.customRes = (state.customRes || []).filter((r) => r && r.fromExam);
  state.shelfReset = 1;
  save();
}
// Math units were rebuilt from Khairul's 47 chapters; clear old math confidence dots once.
function ensureMathPlanV() {
  if (state.mathPlanV) return;
  Object.keys(state.conf || {}).forEach((k) => { if (k.startsWith("math-")) delete state.conf[k]; });
  state.mathPlanV = 1;
  save();
}
ensureMathPlanV();
const allRes = () => {
  ensureShelfReset();
  return [...RESOURCES, ...(state.customRes || [])];
};
const resProg = (r) => (r.title in state.resProg ? state.resProg[r.title] : (r.progress || 0));

/* ---------- shared pieces ---------- */
function clockHTML(subj) {
  const run = state.run && state.run.subj === subj;
  const open = ui.clockAdd === subj;
  const iso = isoDay(new Date());
  return `<div class="clock ${run ? "run" : ""} ${open ? "add-open" : ""}" data-clk="${subj}">
      <div class="ck-main">
        <button class="btn sm" type="button" data-clock="${subj}">${run ? "Pause" : "Start"}</button>
        <button class="btn sm ghost" type="button" data-clockadd="${subj}">${open ? "Cancel" : "Log"}</button>
        <span class="ck-now"><i></i><b data-ck="today">${fmtHMS(liveSecs(subj, iso))}</b><small>today</small></span>
        <span class="ck-all"><b data-ck="total">${fmtHMS(totalSecs(subj))}</b><small>total</small></span>
      </div>
      ${open ? `<form class="ck-add" data-clockform="${subj}">
        <label class="eyebrow" for="ckAdd-${subj}">Add minutes</label>
        <input id="ckAdd-${subj}" type="text" inputmode="numeric" placeholder="45 or 1:30" autocomplete="off" aria-label="Minutes to add">
        <select id="ckDay-${subj}" class="ck-day-sel" aria-label="Which day">
          ${(() => {
            const opts = [];
            for (let d = Math.max(1, TODAY - 6); d <= TODAY; d++) {
              const iso = isoDay(dayDate(d));
              const label = d === TODAY ? `Day ${d} (Today)` : `Day ${d} · ${fmt(d)}`;
              opts.push(`<option value="${iso}"${d === TODAY ? " selected" : ""}>${label}</option>`);
            }
            return opts.join("");
          })()}
        </select>
        <button class="btn sm" type="submit">Add</button>
      </form>` : ""}
    </div>`;
}
function clockToggle(subj) {
  const was = state.run && state.run.subj;
  commitRun();
  state.run = was === subj ? null : { subj, since: Date.now() };
  ui.clockAdd = null;
  save(); renderAll();
}
// "45", "1:30", "1h30", "90m" → seconds. Returns 0 if invalid.
function parseMins(raw) {
  const t = String(raw || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!t) return 0;
  let m = t.match(/^(\d+(?:\.\d+)?)$/); if (m) return Math.round(parseFloat(m[1]) * 60);
  m = t.match(/^(\d+):([0-5]?\d)$/); if (m) return (+m[1] * 60 + +m[2]) * 60;
  m = t.match(/^(\d+)h(\d+)?m?$/); if (m) return (+m[1] * 60 + +(m[2] || 0)) * 60;
  m = t.match(/^(\d+)m$/); if (m) return +m[1] * 60;
  return 0;
}
function clockLog(subj, raw, isoOverride) {
  const sec = parseMins(raw);
  if (sec <= 0 || sec > 12 * 3600) return false;
  if (state.run && state.run.subj === subj) commitRun();
  const k = isoOverride || isoDay(new Date());
  const rec = (state.time[k] = state.time[k] || { math: 0, eng: 0, it: 0 });
  rec[subj] = (rec[subj] || 0) + sec;
  ui.clockAdd = null;
  save(); renderAll();
  return true;
}
function clockTick() {
  if (!state.run) return;
  const iso = isoDay(new Date());
  document.querySelectorAll("[data-clk]").forEach((el) => {
    const s = el.dataset.clk;
    const a = el.querySelector('[data-ck="today"]'), b = el.querySelector('[data-ck="total"]');
    if (a) a.textContent = fmtHMS(liveSecs(s, iso));
    if (b) b.textContent = fmtHMS(totalSecs(s));
  });
}
function laneCol(d, subj, clock) {
  const p = PLAN[d], t = p[subj], S = SUBJ[subj], list = tasksFor(d, subj);
  const on = list.filter((_, i) => isChecked(d, subj, i)).length;
  const KIND = { mcq: "Practice MCQ", theory: "Theory" };
  const sub = subj === "it" && p.type === "study" ? `${KIND[t.kind]} · ${itPages(t)} · part ${t.part} of ${t.of}`
    : subj === "it" && t.from ? `${t.area} · ${itPages(t)}`
    : p.type === "study" ? `${t.area} · part ${t.part} of ${t.of}` : t.area;
  // Sections/topics are ticked in the todo list, so they are not repeated as a bullet list.
  return `
  <section class="lane-col" style="--c:${S.c};--on:${S.on}">
    <div class="lane-tag"><span class="chip">${S.letter}</span>${S.label}</div>
    ${clock ? clockHTML(subj) : ""}
    <h3 class="topic">${esc(t.name)}</h3>
    <p class="meta">${esc(sub)}</p>
    ${t.ref ? `<p class="ref">Read <b>${esc(t.ref)}</b></p>` : ""}
    <ul class="todo">
      ${list.map(([txt, m], i) => `<li><button class="${isChecked(d, subj, i) ? "on" : ""}" data-check="${d}|${subj}|${i}"><span class="bx"><svg viewBox="0 0 30 30"><path d="M6 17l7 7L25 5"/></svg></span><span class="txt">${esc(txt)}</span><span class="m">${m}′</span></button></li>`).join("")}
    </ul>
    <div class="lane-prog"><span>${on}/${list.length}</span>${list.map((_, i) => `<i class="${isChecked(d, subj, i) ? "on" : ""}"></i>`).join("")}</div>
  </section>`;
}

function peekHTML(d) {
  const p = PLAN[d], sq = (c, t) => `<span class="pk"><i style="background:${c}"></i>${t}</span>`;
  let body;
  if (p.type === "rev") body = sq("var(--blue)", `Weekly revision + quiz (week ${p.week})`);
  else if (p.type === "mock") body = sq("var(--red)", `Model test ${p.mockNo}`) + sq("var(--it)", p.it.name);
  else body = sq("var(--blue)", p.math.name) + sq("var(--red)", p.eng.name) + sq("var(--it)", p.it.name);
  return `<b>Day ${d}</b><span>${fmt(d, { weekday: "short", day: "numeric", month: "short" })}</span>${body}`;
}

function segBar(items, color) {
  // items: [{label, len, done, day, group}]
  const segs = items.map((u) => `<button class="seg-u" style="flex:${u.len};--c:${color}" ${u.day ? `data-day="${u.day}"` : ""} title="${esc(u.label)} — ${u.done}/${u.len}"><i style="width:${u.len ? (u.done / u.len) * 100 : 0}%"></i></button>`).join("");
  const runs = [];
  items.forEach((u) => { const l = runs[runs.length - 1]; if (l && l.g === u.group) l.n += u.len; else runs.push({ g: u.group, n: u.len }); });
  return `<div class="segbar">${segs}</div><div class="seglabels">${runs.map((r) => `<span style="flex:${r.n}">${r.g}</span>`).join("")}</div>`;
}
const unitSeg = (subj) => segBar(unitRanges(subj).map((u) => ({ label: u.name, len: u.days.length, done: u.done, day: u.days[0], group: u.area })), SUBJ[subj].c);

/* ---------- TODAY ---------- */
function renderToday() {
  const D = DAY_NOW, ph = phaseOf(D), p = PLAN[D];
  const started = TODAY >= 1;
  const toStart = Math.round((START_DATE - today0) / DAY_MS);
  const left = TOTAL_DAYS - TODAY;
  const qs = quizScores();
  const scores = qs.flatMap((q) => [q.math, q.eng, q.it]).filter((v) => v != null);
  const avgQ = scores.length ? `${Math.round(scores.reduce((a, v) => a + v, 0) / scores.length)}<small>%</small>` : "—";
  const mins = LANES.reduce((a, s) => a + tasksFor(D, s).reduce((b, x) => b + x[1], 0), 0);
  const said = !started ? `Day 1 is ${fmt(1, { weekday: "long", day: "numeric", month: "long" })}. Here is what that first day looks like.`
    : p.type === "rev" ? "Revision day. Re-read the week, then take the quiz."
    : p.type === "mock" ? "Model test day. Sit them properly, against the clock."
    : p.type === "final" ? "Final stretch. Revise, then work through model tests and past papers."
    : `About ${Math.round(mins / 60 * 10) / 10} hours, three blocks. Math first, while your head is clear.`;
  const sess = state.sessions[TODAY] || 0;
  const coming = [1, 2, 3, 4].map((k) => (started ? TODAY + k : k)).filter((d) => d <= TOTAL_DAYS);
  const ln = (c, t) => `<span class="l"><i style="background:${c}"></i>${t}</span>`;
  const sc = { math: studyCount("math"), eng: studyCount("eng"), it: studyCount("it") };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const pgDone = itPagesDone();

  const ticks = [];
  for (let d = 1; d <= TOTAL_DAYS; d++) ticks.push(`<button class="tick ${status(d)} t-${PLAN[d].type}" data-day="${d}" data-peek="${d}" aria-label="Day ${d}"></button>`);

  $("view-today").innerHTML = `
  <div class="hero">
    <div>
      <div class="eyebrow">Phase ${ph.n} · ${ph.name} — ${ph.focus} · ${started ? `Week ${Math.ceil(TODAY / 7)} of ${WEEKS}` : `Starts ${fmt(1, { day: "numeric", month: "long", year: "numeric" })}`}</div>
      <div class="day-word">${started ? "Day" : "Starts in"}</div>
      <div class="bignum">${started ? TODAY : toStart}<small>${started ? `/ ${TOTAL_DAYS}` : toStart === 1 ? "day" : "days"}</small></div>
      <p class="said">${said}</p>
    </div>
    <dl class="dl">
      <div class="row"><dt class="eyebrow">Days left</dt><dd>${left}</dd></div>
      <div class="row"><dt class="eyebrow">Streak</dt><dd>${streak()}<small>days</small></dd></div>
      <div class="row"><dt class="eyebrow">Hours studied</dt><dd>${fmtH(totalHours())}<small>h</small></dd></div>
      <div class="row"><dt class="eyebrow">Exam score avg</dt><dd>${avgQ}</dd></div>
      <div class="row"><dt class="eyebrow">Target date</dt><dd style="font-size:24px">${fmt(TOTAL_DAYS, { day: "numeric", month: "short", year: "numeric" })}</dd></div>
    </dl>
  </div>

  <div>
    <div class="ruler-wrap">
      ${started ? `<div class="flag" style="left:${((TODAY - 0.5) / TOTAL_DAYS) * 100}%">Today</div>` : ""}
      <div class="ruler">${ticks.join("")}</div>
      <div class="pms">${PHASES.map((q) => `<span class="pm" style="left:${((q.from - 1) / TOTAL_DAYS) * 100}%"><b>${q.name}</b><i>Day ${q.from}</i></span>`).join("")}</div>
    </div>
    <div class="readout">${peekHTML(D)}</div>
  </div>

  ${(() => {
    const rp = recoveryPlan();
    if (!rp.active.length) return "";
    return `<button class="rec-link" type="button" data-view="arena" data-fallback="catchup">
      <span class="eyebrow">Catch-up waiting</span>
      <b>${rp.active.length} task${rp.active.length === 1 ? "" : "s"} · ${recHours(rp.backlog)}</b>
      <span>Open Fallback</span>
    </button>`;
  })()}
  <div class="sheet">
    ${laneCol(D, "math", true)}
    ${laneCol(D, "eng", true)}
    ${laneCol(D, "it", true)}
    <aside class="side-col">
      <div>
        <div class="eyebrow">Focus block</div>
        <div class="timer" id="timerText">${fmtT(timer.left)}</div>
        <div class="timer-btns">
          <button class="btn sm" data-timer="toggle">${timer.run ? "Pause" : "Start"}</button>
          <button class="btn sm ghost" data-timer="reset">Reset</button>
        </div>
        <div class="dots">${[0, 1, 2, 3].map((i) => `<i class="${i < sess ? "on" : ""}"></i>`).join("")}<span>${sess} session${sess === 1 ? "" : "s"} today</span></div>
      </div>
      <div style="margin-top:36px">
        <div class="eyebrow">Coming up</div>
        <ol class="coming">
          ${coming.map((d) => { const q = PLAN[d]; return `<li><button data-day="${d}"><span class="n">${d}</span><span>${q.type === "rev" ? ln("var(--blue)", "Weekly revision + quiz") : (q.type === "mock" ? ln("var(--red)", `Model test ${q.mockNo}`) : ln("var(--blue)", q.math.name) + ln("var(--red)", q.eng.name)) + ln("var(--it)", q.it.name)}</span></button></li>`; }).join("")}
        </ol>
      </div>
      <div style="margin-top:36px">
        <div class="eyebrow">Question bank</div>
        <p class="meta" style="margin-top:10px">${qb.questions.length ? `${qb.questions.length} question${qb.questions.length === 1 ? "" : "s"} in ${qb.topics.length} subtopic${qb.topics.length === 1 ? "" : "s"}. ${qb.active ? "An exam is in progress." : "Practise what you studied today."}` : "No questions yet. Paste a few to start practising."}</p>
        <button class="btn sm" type="button" data-view="exam" style="margin-top:12px">${qb.active ? "Resume exam" : "Open Exam"}</button>
        ${qbOpenCount() ? `<p class="meta" style="margin-top:16px"><b>${qbOpenCount()}</b> open mistake${qbOpenCount() === 1 ? "" : "s"} waiting.</p><button class="btn sm ghost" type="button" data-view="arena" data-fallback="mistakes" style="margin-top:8px">Fallback</button>` : ""}
        ${(() => {
    const s = qbSuggestions ? qbSuggestions() : null;
    const top = s && s.list && s.list[0] ? s.list[0] : null;
    return top ? `<div style="margin-top:16px;padding:10px 12px;border:1px dashed var(--ink-3)">
          <div class="eyebrow">Focus today</div>
          <p class="meta" style="margin-top:4px"><b>${esc(top.title)}</b><br>${esc(top.reason)}</p>
        </div>` : "";
  })()}
      </div>
    </aside>
  </div>

  <div class="glance">
    <div class="g-row"><div><h4>Mathematics</h4><div class="eyebrow">${sc.math.done} of ${sc.math.total} study days</div></div><div class="bars">${unitSeg("math")}</div><div class="g-pct">${pct(sc.math.done, sc.math.total)}<small>%</small></div></div>
    <div class="g-row"><div><h4>English</h4><div class="eyebrow">${sc.eng.done} of ${sc.eng.total} study days</div></div><div class="bars">${unitSeg("eng")}</div><div class="g-pct">${pct(sc.eng.done, sc.eng.total)}<small>%</small></div></div>
    <div class="g-row"><div><h4>IT</h4><div class="eyebrow">${pgDone} of ${IT_PAGES_TOTAL} book pages</div></div><div class="bars">${unitSeg("it")}</div><div class="g-pct">${pct(sc.it.done, sc.it.total)}<small>%</small></div></div>
  </div>`;
}

/* ---------- TRAIL ---------- */
function renderTrail() {
  const f = ui.lane, x = (d) => (d - 1) * DW, W = TOTAL_DAYS * DW;
  const show = (s) => f === "all" || f === s;
  const started = TODAY >= 1;
  let wk = "";
  for (let d = 1; d <= TOTAL_DAYS; d += 7) wk += `<div class="wk" style="left:${x(d)}px"><b>W${(d - 1) / 7 + 1}</b>${fmt(d)}</div>`;
  const cur = phaseOf(DAY_NOW);
  const phases = PHASES.map((q) => `<div class="ph ${started && q.n === cur.n ? "cur" : ""}" style="left:${x(q.from)}px;width:${(q.to - q.from + 1) * DW - 3}px"><span class="pt">${q.name}<small>${q.from}–${q.to}</small></span></div>`).join("");
  const lane = (subj) => unitRanges(subj).map((u) => {
    const a = u.days[0], b = u.days[u.days.length - 1];
    const label = subj === "it" ? `${u.name} (pp. ${u.from}–${u.to})` : u.name;
    return `<button class="blk ${u.st}${b - a < 2 ? " nar" : ""}" style="left:${x(a)}px;width:${(b - a + 1) * DW - 3}px;--c:${SUBJ[subj].c}" data-day="${a}" title="${esc(label)}"><span class="bt">${u.name}</span><span class="bd">${a}–${b}</span><i style="width:${(u.done / u.days.length) * 100}%"></i></button>`;
  }).join("");
  let rv = "";
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    const p = PLAN[d];
    if (p.type === "rev") rv += `<button class="rv r" style="left:${x(d)}px" data-day="${d}" title="Week ${p.week} revision">R</button>`;
    else if (p.type === "final") rv += `<button class="rv f" style="left:${x(d)}px" data-day="${d}" title="Final revision"></button>`;
    else if (p.type === "mock") rv += `<button class="rv m" style="left:${x(d)}px" data-day="${d}" title="Model test ${p.mockNo}">T${p.mockNo}</button>`;
  }
  const labels = `<div class="row-r">Dates</div><div class="row-p">Phase</div>${LANES.filter(show).map((s) => `<div class="row-l" style="color:${SUBJ[s].c}"><span class="sw" style="background:${SUBJ[s].c}"></span>${SUBJ[s].short}</div>`).join("")}<div class="row-v">Review</div>`;

  const cells = PLAN.slice(1).map((p) => `<button class="wc ${status(p.d)} t-${p.type}" data-day="${p.d}" data-peek="${p.d}"><span>${p.d}</span>${p.type === "mock" ? `<em>T${p.mockNo}</em>` : p.type === "rev" ? "<em>R</em>" : ""}</button>`).join("");

  $("view-trail").innerHTML = `
  <div class="sec-head">
    <h2>The <em>Trail</em></h2>
  </div>
  <div>
    <div class="toolbar">
      <div class="seg">${[["all", "All"], ["math", "Math"], ["eng", "English"], ["it", "IT"]].map(([k, l]) => `<button data-seg="lane:${k}" class="${f === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="legend">
        <span><i class="sw" style="border:1.5px solid var(--ink);background:color-mix(in srgb,var(--ink) 20%,transparent)"></i>Complete</span>
        <span><i class="sw" style="border:1.5px dashed var(--ink-3)"></i>Ahead</span>
        <span><i class="sw" style="background:repeating-linear-gradient(135deg,var(--ink-3) 0 1px,transparent 1px 3px);border:1px solid var(--ink-3)"></i>Missed day inside</span>
        <span><i class="sw" style="border:1.5px solid var(--blue)"></i>Weekly revision</span>
        <span><i class="sw" style="background:var(--red)"></i>Model test</span>
      </div>
    </div>
    <div class="lanes">
      <div class="lane-labels">${labels}</div>
      <div class="lane-scroll"><div class="lane-track" style="width:${W}px">
        ${started ? `<div class="tband" style="left:${x(TODAY)}px;width:${DW}px"></div>` : ""}
        <div class="row row-r">${wk}${started ? `<div class="tflag" style="left:${x(TODAY) + DW + 4}px">Today · ${TODAY}</div>` : ""}</div>
        <div class="row row-p">${phases}</div>
        ${LANES.filter(show).map((s) => `<div class="row row-l">${lane(s)}</div>`).join("")}
        <div class="row row-v">${rv}</div>
      </div></div>
    </div>
  </div>
  <div>
    <div class="wall-head"><h3>The tally <em>wall</em></h3><span class="eyebrow">${TOTAL_DAYS} days · every finished day crossed out</span></div>
    <div class="wall">${cells}</div>
    <div class="readout">${peekHTML(DAY_NOW)}</div>
  </div>`;
  const s = document.querySelector(".lane-scroll");
  s.addEventListener("scroll", () => (ui.laneScroll = s.scrollLeft));
  if (ui.view === "trail") centerLane();
}
function centerLane(force) {
  const s = document.querySelector(".lane-scroll");
  if (!s) return;
  if (ui.laneScroll == null || force) { s.scrollLeft = Math.max(0, (DAY_NOW - 1) * DW - s.clientWidth * 0.35); ui.laneScroll = s.scrollLeft; }
  else s.scrollLeft = ui.laneScroll;
}

/* ---------- CONTENTS ---------- */
function toc(subj, numeral) {
  const U = unitRanges(subj), S = SUBJ[subj];
  const total = U.reduce((a, u) => a + u.days.length, 0), done = U.reduce((a, u) => a + u.done, 0);
  let last = "", out = "";
  U.forEach((u) => {
    if (u.area !== last) { out += `<div class="toc-area"><span>${u.area}</span><em>${REFS[u.area]}</em></div>`; last = u.area; }
    const a = u.days[0], b = u.days[u.days.length - 1];
    out += `<div class="toc-row ${u.st}" style="--c:${S.c}">
      <button class="toc-main" data-day="${a}"><span class="no">${pad(u.ui + 1)}</span><span class="nm">${u.name}${subj === "it" ? ` <small class="pp">pp. ${u.from}–${u.to}</small>` : ""}</span><span class="lead"></span><span class="rg">${a}–${b}</span></button>
      <span class="conf" title="Confidence">${[1, 2, 3, 4, 5].map((n) => `<button class="${n <= u.conf ? "on" : ""}" data-conf="${subj}|${u.ui}|${n === u.conf ? 0 : n}" aria-label="Confidence ${n}"></button>`).join("")}</span>
    </div>`;
  });
  return `<div style="--c:${S.c}">
    <div class="toc-title"><span class="rn">${numeral}</span><h3>${S.label}</h3><span class="eyebrow">${U.length} units · ${Math.round((done / total) * 100)}%</span></div>${out}</div>`;
}
function contentsHTML() {
  return `
  <div class="shelf-section-head">
    <span class="eyebrow">Syllabus contents</span>
    <p class="meta">Every topic in study order, with the days it occupies. A tick means finished; the highlighter means in progress. Click the dots to rate your confidence.</p>
  </div>
  <div class="toc-cols">${toc("math", "I.")}${toc("eng", "II.")}${toc("it", "III.")}</div>`;
}

/* ---------- LEDGER ---------- */
function renderLedger() {
  const qs = quizScores(), dd = doneDays();
  const missed = []; for (let d = 1; d < TODAY; d++) if (status(d) === "missed") missed.push(d);
  const th = totalHours();
  const KEYS = [["math", "Math", "var(--blue)"], ["eng", "Eng", "var(--red)"], ["it", "IT", "var(--it)"]];

  // headline score: the mean of each subject's latest score, and how far it has moved since its first
  const latest = KEYS.map(([k]) => scoreOf(qs, k, true)).filter((v) => v != null);
  const moved = KEYS.map(([k]) => (qs.filter((q) => q[k] != null).length > 1 ? scoreOf(qs, k, true) - scoreOf(qs, k, false) : null)).filter((v) => v != null);
  const latestAvg = latest.length ? Math.round(latest.reduce((a, v) => a + v, 0) / latest.length) : null;
  const gain = moved.length ? Math.round(moved.reduce((a, v) => a + v, 0) / moved.length) : null;

  // score chart: one line per subject, only through the weeks that have a score
  const W = 640, H = 280, pl = 30, pr = 78, pt = 14, pb = 30;
  const x = (i) => pl + (qs.length < 2 ? 0 : (i * (W - pl - pr)) / (qs.length - 1));
  const y = (v) => pt + (1 - (clamp(v, 0, 100) - 0) / 100) * (H - pt - pb);
  const pts = (k) => qs.map((q, i) => (q[k] != null ? { i, v: q[k] } : null)).filter(Boolean);
  let lastY = -99;
  const quiz = qs.length ? `
    <svg class="chart" viewBox="0 0 ${W} ${H}">
      ${[0, 25, 50, 75, 100].map((v) => `<line class="gl" x1="${pl}" x2="${W - pr + 10}" y1="${y(v)}" y2="${y(v)}"/><text x="0" y="${y(v) + 3}">${v}</text>`).join("")}
      <line class="axis" x1="${pl}" x2="${W - pr + 10}" y1="${H - pb + 6}" y2="${H - pb + 6}"/>
      ${qs.map((q, i) => (qs.length > 14 ? i % 2 === 0 : true) ? `<text x="${x(i) - 8}" y="${H - 8}">W${q.w}</text>` : "").join("")}
      ${KEYS.map(([k, name, c]) => {
        const p = pts(k); if (!p.length) return "";
        const end = p[p.length - 1];
        let ly = y(end.v) + 4; if (Math.abs(ly - lastY) < 14) ly = lastY + 14; lastY = ly;
        return `<polyline points="${p.map((a) => `${x(a.i)},${y(a.v)}`).join(" ")}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round"/>
        ${p.map((a) => `<rect x="${x(a.i) - 3.5}" y="${y(a.v) - 3.5}" width="7" height="7" fill="var(--sheet)" stroke="${c}" stroke-width="2"/>`).join("")}
        <text class="lbl" x="${x(end.i) + 14}" y="${ly}" style="fill:${c}">${name} ${end.v}</text>`;
      }).join("")}
    </svg>` : '<div class="empty">Your first score appears after you finish an exam in the Exam tab.</div>';

  // hours chart: stacked by subject, from the tasks you have ticked
  const cw = Math.max(1, Math.ceil(TODAY / 7));
  const weeks = Array.from({ length: 10 }, (_, i) => cw - 9 + i).filter((w) => w >= 1);
  const wh = weeks.map((w) => {
    const b = { w, math: 0, eng: 0, it: 0 };
    for (let d = (w - 1) * 7 + 1; d <= Math.min(w * 7, TOTAL_DAYS); d++) { const h = hoursBy(d); b.math += h.math; b.eng += h.eng; b.it += h.it; }
    b.h = b.math + b.eng + b.it; return b;
  });
  const GOAL = 32;
  const maxH = Math.max(GOAL + 4, ...wh.map((b) => b.h));
  const base = H - pb + 6;
  const hy = (v) => pt + (1 - v / maxH) * (H - pt - pb);
  const bw = Math.min(34, (W - pl - 20) / wh.length - 10);
  const hoursSvg = th > 0 ? `
    <svg class="chart" viewBox="0 0 ${W} ${H}">
      <line class="axis" x1="${pl}" x2="${W}" y1="${base}" y2="${base}"/>
      <line class="gl" x1="${pl}" x2="${W}" y1="${hy(GOAL)}" y2="${hy(GOAL)}" style="stroke:var(--ink);stroke-dasharray:5 4"/><text x="${W - 70}" y="${hy(GOAL) - 6}">${GOAL} h goal</text>
      ${wh.map((b, i) => {
        const cx = pl + 12 + i * ((W - pl - 20) / wh.length);
        let top = base;
        const bars = KEYS.map(([k, , c]) => { const h = base - hy(b[k]); top -= h; return h > 0 ? `<rect x="${cx}" y="${top}" width="${bw}" height="${h}" fill="${c}"/>` : ""; }).join("");
        return `${bars}<text x="${cx + bw / 2 - 8}" y="${H - 8}">W${b.w}</text>${b.h > 0 ? `<text x="${cx + bw / 2 - 7}" y="${top - 6}" style="fill:var(--ink)">${Math.round(b.h)}</text>` : ""}`;
      }).join("")}
    </svg>` : '<div class="empty">Start a subject timer on the Today page and your hours show up here.</div>';

  const weak = LANES.flatMap((s) => unitRanges(s).map((u) => ({ ...u, subj: s })))
    .filter((u) => (u.st === "complete" || u.st === "gap") && u.conf >= 1 && u.conf <= 3).sort((a, b) => a.conf - b.conf).slice(0, 6);

  $("view-ledger").innerHTML = `
  <div class="sec-head"><h2>The <em>Ledger</em></h2></div>
  <div class="stats">
    <div class="stat"><span class="eyebrow">Complete</span><b>${Math.round((dd / TOTAL_DAYS) * 100)}<small>%</small></b><p>${dd} of ${TOTAL_DAYS} days finished</p></div>
    <div class="stat"><span class="eyebrow">Hours</span><b>${fmtH(th)}<small>h</small></b><p>${TODAY >= 1 ? `${(th / TODAY).toFixed(1)} h a day on average` : "Starts on day 1"}</p></div>
    <div class="stat"><span class="eyebrow">Latest score</span><b>${latestAvg == null ? "—" : `${latestAvg}<small>%</small>`}</b><p>${gain == null ? "Needs two exams in a subject" : `${gain >= 0 ? "+" : ""}${gain} points since the first`}</p></div>
    <div class="stat"><span class="eyebrow">Streak</span><b>${streak()}<small>days</small></b><p>${missed.length} missed day${missed.length === 1 ? "" : "s"} to recover</p></div>
  </div>
  ${bankCoveragePanel()}
  <div class="two">
    <div class="panel"><div class="eyebrow">Weekly score, % correct · <span style="color:var(--blue)">Math</span> / <span style="color:var(--red)">English</span> / <span style="color:var(--it)">IT</span></div><h3>Is it going up?</h3>${quiz}</div>
    <div class="panel"><div class="eyebrow">Study hours per week · <span style="color:var(--blue)">Math</span> / <span style="color:var(--red)">English</span> / <span style="color:var(--it)">IT</span></div><h3>Are you showing up?</h3>${hoursSvg}</div>
  </div>
  <div class="two">
    <div class="panel"><div class="eyebrow">Low confidence</div><h3>Needs another pass</h3>
      <div class="tbl">${weak.length ? weak.map((u) => `<button class="r" data-day="${u.days[0]}"><span class="n">${pad(u.ui + 1)}</span><span><span class="t">${u.name}</span><span class="s">Studied day ${u.days[0]}–${u.days[u.days.length - 1]} · confidence ${u.conf}/5</span></span><span class="tag ${u.subj}">${SUBJ[u.subj].short}</span></button>`).join("") : '<div class="empty">Rate a finished topic 1 to 3 under Shelf → Contents and it shows up here. <button class="q-link" data-view="shelf" data-shelftab="contents">Open Contents</button></div>'}</div></div>
    <div class="panel"><div class="eyebrow">Skipped</div><h3>Days to recover</h3>
      <div class="tbl">${missed.length ? missed.map((d) => `<button class="r" data-day="${d}"><span class="n">${d}</span><span><span class="t">${PLAN[d].math.name}</span><span class="s">${PLAN[d].eng.name} · ${PLAN[d].it.name} · ${fmt(d)}</span></span><span class="tag miss">Missed</span></button>`).join("") : '<div class="empty">Nothing missed. Keep going.</div>'}</div></div>
  </div>`;
}

/* ---------- SHELF ---------- */
function renderShelf() {
  if (!["resources", "contents"].includes(ui.shelfTab)) ui.shelfTab = "resources";
  const tab = ui.shelfTab;
  const f = ui.resFilter;
  const list = allRes().filter((r) => f === "all" || r.subject === f);
  const col = {
    math: ["var(--blue)", "var(--on-blue)"],
    eng: ["var(--red)", "var(--on-red)"],
    it: ["var(--yellow)", "#1a1713"],
    job: ["var(--yellow)", "#1a1713"],
    all: ["var(--ink)", "var(--paper)"],
  };
  const hash = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const TY = { pdf: "PDF", book: "BOOK", video: "VID", web: "WEB", note: "NOTE" };
  const SN = { math: "Math", eng: "English", it: "IT", job: "Job Solution", all: "General" };
  const spineCol = (r) => col[r.subject] || col.all;
  const empty = !list.length
    ? `<div class="q-empty" style="margin:18px 0">No resources yet. Add a Drive link from a topic in The Exam.</div>`
    : "";
  const resources = `
  <div>
    <div class="toolbar">
      <div class="seg">${[["all", "All"], ["math", "Math"], ["eng", "English"], ["it", "IT"], ["job", "Job Solution"]].map(([k, l]) => `<button data-seg="resFilter:${k}" class="${f === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="legend"><button class="btn sm" data-add>+ Add a resource</button></div>
    </div>
    ${empty}
    <div class="shelf">
      ${list.map((r) => { const h = hash(r.title); const [c, on] = spineCol(r); const p = resProg(r); return `
        <${r.src ? `a href="${esc(r.src)}" target="_blank" rel="noopener"` : "button"} class="spine" style="--c:${c};--on:${on};--h:${268 + (h % 80)}px;--w:${48 + (h % 3) * 8}px" title="${esc(r.title)} — ${p}%"><span class="fill" style="height:${p}%"></span><span class="st">${esc(r.title)}</span><span class="ty">${TY[r.type] || "FILE"}</span></${r.src ? "a" : "button"}>`; }).join("")}
    </div>
    <div class="shelf-base"></div>
  </div>
  <div class="cat">
    ${list.map((r) => { const p = resProg(r); const c = spineCol(r)[0]; const rid = r.id ? String(r.id) : ""; return `
      <div class="cat-row">
        <div class="tt"><span class="sw" style="background:${c};${r.subject === "it" || r.subject === "job" ? "outline:1px solid var(--ink)" : ""}"></span>${esc(r.title)}</div>
        <div class="nt">${esc(r.note || "")}</div>
        <div class="eyebrow ty2">${SN[r.subject] || "General"} · ${TY[r.type] || ""}</div>
        <div class="pg"><input type="range" min="0" max="100" step="1" value="${p}" data-prog="${esc(r.title)}" aria-label="Progress"/><b>${p}%</b></div>
        <span class="cat-acts">
          ${r.src ? `<a href="${esc(r.src)}" target="_blank" rel="noopener">Open</a>` : ""}
          ${rid ? `<button type="button" class="q-link" data-delres="${esc(rid)}">Remove</button>` : ""}
        </span>
      </div>`; }).join("")}
  </div>`;
  $("view-shelf").innerHTML = `
  <div class="sec-head"><h2>The <em>Shelf</em></h2></div>
  <div class="toolbar"><div class="seg">
    <button data-seg="shelfTab:resources" class="${tab === "resources" ? "on" : ""}">Resources</button>
    <button data-seg="shelfTab:contents" class="${tab === "contents" ? "on" : ""}">Contents</button>
  </div></div>
  ${tab === "contents" ? contentsHTML() : resources}`;
}

/* ---------- IT ---------- */
function renderIT() {
  const studyDays = PLAN.slice(1, LEARNING_DAYS + 1).filter((p) => p.type === "study");
  // a chapter is done when every study day that touches its pages is done
  const chap = IT_CHAPTERS.map((c) => {
    const days = studyDays.filter((p) => p.it.from <= c.to && p.it.to >= c.from).map((p) => p.d);
    const done = days.filter((d) => status(d) === "done").length;
    return { ...c, days, done, frac: days.length ? done / days.length : 0, ok: days.length > 0 && done === days.length };
  });
  const areas = [...new Set(chap.map((c) => c.area))];
  const finals = PLAN.slice(LEARNING_DAYS + 1);
  const models = finals.filter((p) => p.it.kind === "mt"), papers = finals.filter((p) => p.it.kind === "pyq");
  const fDone = (list) => list.filter((p) => status(p.d) === "done").length;
  const row = (day, ok, text, tail) => `<li><button class="${ok ? "on" : ""}" data-day="${day}"><span class="bx"><svg viewBox="0 0 30 30"><path d="M6 17l7 7L25 5"/></svg></span><span class="txt">${text}</span><span class="m">${tail}</span></button></li>`;
  const card = (no, title, count, rows) => `
      <article class="it-mod">
        <header><span class="no">${no}</span><h4>${title}</h4><span class="ct">${count}</span></header>
        <ul class="todo">${rows}</ul>
      </article>`;
  const pgDone = itPagesDone();
  const finalCount = fDone(models) + fDone(papers);

  // focus strip: today's IT block, tracked time, pages, chapters and the latest IT exam score
  const D = DAY_NOW, pi = PLAN[D].it, itList = tasksFor(D, "it");
  const itOn = itList.filter((_, i) => isChecked(D, "it", i)).length;
  const itScore = scoreOf(quizScores(), "it", true);
  const itSecs = totalSecs("it"), itToday = liveSecs("it", isoDay(new Date()));
  const chapDone = chap.filter((c) => c.ok).length;
  const toFinal = Math.max(0, LEARNING_DAYS - TODAY);
  const focus = `
  <div class="it-focus">
    <div class="it-now" style="--c:var(--it);--on:var(--on-it)">
      <div class="eyebrow">${TODAY >= 1 ? `Today, day ${D}` : `Day 1 preview`} · ${esc(pi.area || "")}</div>
      <h3 class="topic">${esc(pi.name)}</h3>
      <p class="meta">${pi.from ? itPages(pi) : ""}${pi.part ? ` · part ${pi.part} of ${pi.of}` : ""} · ${itOn}/${itList.length} tasks done</p>
      <ul class="todo">${itList.map(([txt], i) => `<li><button class="${isChecked(D, "it", i) ? "on" : ""}" data-check="${D}|it|${i}"><span class="bx"><svg viewBox="0 0 30 30"><path d="M6 17l7 7L25 5"/></svg></span><span class="txt">${txt}</span></button></li>`).join("")}</ul>
      ${clockHTML("it")}
    </div>
    <div class="stats it-stats">
      <div class="stat"><span class="eyebrow">IT time</span><b>${fmtH(itSecs / 3600)}<small>h</small></b><p>${fmtHMS(itToday)} today</p></div>
      <div class="stat"><span class="eyebrow">Pages read</span><b>${pgDone}<small>/ ${IT_PAGES_TOTAL}</small></b><p>${Math.round((pgDone / IT_PAGES_TOTAL) * 100)}% of the book</p></div>
      <div class="stat"><span class="eyebrow">Chapters</span><b>${chapDone}<small>/ ${chap.length}</small></b><p>${TODAY >= 1 ? `${toFinal} day${toFinal === 1 ? "" : "s"} until model tests` : `Model tests start day ${LEARNING_DAYS + 1}`}</p></div>
      <div class="stat"><span class="eyebrow">IT exam score</span><b>${itScore == null ? "—" : `${itScore}<small>%</small>`}</b><p>${itScore == null ? "Take an IT exam in the Exam tab" : "Latest weekly score"}</p></div>
    </div>
  </div>`;

  $("view-it").innerHTML = `
  <div class="sec-head"><h2>The IT <em>book</em></h2></div>
  ${focus}
  <div class="g-row" style="border-top:0;padding-top:0;grid-template-columns:230px minmax(0,1fr) 110px"><div><h4>Overall</h4><div class="eyebrow">${pgDone} of ${IT_PAGES_TOTAL} study pages</div></div><div class="bars">${segBar(chap.map((c) => ({ label: `${c.short} (pp. ${c.from}–${c.to})`, len: c.pages, done: c.pages * c.frac, day: c.days[0], group: c.area })), "var(--it)")}</div><div class="g-pct">${Math.round((pgDone / IT_PAGES_TOTAL) * 100)}<small>%</small></div></div>
  <div class="it-grid">
    ${areas.map((a, ai) => { const cs = chap.filter((c) => c.area === a); return card(pad(ai + 1), a, `${cs.filter((c) => c.ok).length}/${cs.length}`, cs.map((c) => row(c.days[0], c.ok, c.short, `pp. ${c.from}–${c.to}`)).join("")); }).join("")}
    ${card(pad(areas.length + 1), "Model tests", `${fDone(models)}/${models.length}`, models.map((p) => row(p.d, status(p.d) === "done", p.it.name, `day ${p.d}`)).join(""))}
    ${card(pad(areas.length + 2), "Past papers", `${fDone(papers)}/${papers.length}`, papers.map((p) => row(p.d, status(p.d) === "done", p.it.name, `day ${p.d}`)).join(""))}
  </div>
  <p class="meta" style="margin-top:28px">${finalCount} of ${models.length + papers.length} final-phase IT days done.</p>`;
}

/* ---------- drawer ---------- */
function renderDrawer() {
  const dr = ui.drawer, el = $("drawer");
  if (!dr) return;
  if (dr.mode === "add") {
    el.innerHTML = `
      <div class="dr-head"><div class="eyebrow">New entry</div><div class="dr-num" style="font-size:64px;line-height:.9"><span>Add to the</span>Shelf</div><button class="x" data-close aria-label="Close">✕</button></div>
      <div class="dr-body">
        <label class="field"><span class="eyebrow">Title</span><input id="rTitle" placeholder="e.g. BCS Math Previous Questions"/></label>
        <label class="field"><span class="eyebrow">Type</span><select id="rType"><option value="book">Book</option><option value="pdf">PDF</option><option value="video">Video / playlist</option><option value="web">Website</option><option value="note">My notes</option></select></label>
        <label class="field"><span class="eyebrow">Subject</span><select id="rSubj"><option value="math">Math</option><option value="eng">English</option><option value="it">IT</option><option value="job">Job Solution</option><option value="all">General</option></select></label>
        <label class="field"><span class="eyebrow">Link (optional)</span><input id="rSrc" placeholder="https://…"/></label>
        <label class="field"><span class="eyebrow">Note</span><input id="rNote" placeholder="What it's for"/></label>
      </div>
      <div class="dr-foot"><button class="btn ghost" data-close>Cancel</button><button class="btn" data-saveres>Put it on the shelf</button></div>`;
    return;
  }
  const d = dr.d, s = status(d), ph = phaseOf(d);
  el.innerHTML = `
    <div class="dr-head">
      <div class="eyebrow">Day slip · Phase ${ph.n}, ${ph.name}</div>
      <div class="dr-num"><span>Day</span>${d}</div>
      <div class="dr-date">${fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
      <button class="x" data-close aria-label="Close">✕</button>
      ${s === "done" ? '<div class="stamp">Done</div>' : s === "missed" ? '<div class="stamp miss">Missed</div>' : ""}
    </div>
    <div class="dr-body">
      ${laneCol(d, "math")}${laneCol(d, "eng")}${laneCol(d, "it")}
      <div class="notes-wrap"><div class="eyebrow">Margin notes</div><textarea class="notes" id="notes" placeholder="Formulas to remember, acronyms, doubts to ask, mistakes you made…">${esc(state.notes[d] || "")}</textarea></div>
    </div>
    <div class="dr-foot">
      <button class="btn ghost" data-day="${d - 1}" ${d <= 1 ? "disabled" : ""}>← ${Math.max(1, d - 1)}</button>
      <button class="btn" data-complete="${d}">${s === "done" ? "Undo complete" : "Mark day complete"}</button>
      <button class="btn ghost" data-day="${d + 1}" ${d >= TOTAL_DAYS ? "disabled" : ""}>${Math.min(TOTAL_DAYS, d + 1)} →</button>
    </div>`;
  $("notes").addEventListener("input", (e) => { state.notes[d] = e.target.value; save(); });
}
function openDrawer(dr) {
  const wasOpen = !!ui.drawer;
  ui.drawer = dr;
  renderDrawer();
  $("drawer").classList.add("open");
  $("scrim").classList.add("open");
  navCommit({ replace: wasOpen });
}
function closeDrawer(fromPop) {
  if (!ui.drawer) return;
  ui.drawer = null;
  $("drawer").classList.remove("open");
  $("scrim").classList.remove("open");
  if (!fromPop && history.state && history.state.drawer) history.back();
  else if (!fromPop) navCommit({ replace: true });
}

/* ---------- focus timer ---------- */
const timer = { left: 1500, run: false, h: null };
const fmtT = (s) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
function timerAct(a) {
  if (a === "reset") { clearInterval(timer.h); timer.run = false; timer.left = 1500; }
  else if (timer.run) { clearInterval(timer.h); timer.run = false; }
  else {
    timer.run = true;
    timer.h = setInterval(() => {
      timer.left--;
      if (timer.left <= 0) { clearInterval(timer.h); timer.run = false; timer.left = 1500; state.sessions[TODAY] = (state.sessions[TODAY] || 0) + 1; save(); renderAll(); return; }
      const el = $("timerText"); if (el) el.textContent = fmtT(timer.left);
    }, 1000);
  }
  renderAll();
}

/* ---------- subject stopwatch ticking ---------- */
setInterval(clockTick, 1000);
const clockFlush = () => { if (state.run) { commitRun(); save(); } };
document.addEventListener("visibilitychange", () => { if (document.hidden) clockFlush(); else clockTick(); });
window.addEventListener("pagehide", clockFlush);

/* ---------- orchestration ---------- */
function renderAll() {
  _ur = {};
  renderToday(); renderTrail(); renderLedger(); renderShelf(); renderExam(); renderArena(); renderIT();
  if (typeof renderCadence === "function") renderCadence();
  renderDrawer();
}

/* ---------- History API (tabs, Exam screens, drawer) ---------- */
function navHash(snap) {
  if (!snap) return "#today";
  if (snap.view === "shelf" && snap.shelfTab === "contents") return "#contents";
  return `#${snap.view || "today"}`;
}
function navSnapshot() {
  return {
    view: ui.view,
    shelfTab: ui.shelfTab,
    fallbackTab: ui.fallbackTab,
    exam: typeof qNavSnap === "function" ? qNavSnap() : null,
    drawer: !!ui.drawer,
  };
}
function navSame(a, b) {
  if (!a || !b) return false;
  const strip = (s) => {
    const { _i, ...rest } = s;
    return rest;
  };
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}
function navCommit({ replace = false } = {}) {
  const base = navSnapshot();
  const prev = history.state;
  if (!replace && prev && navSame(prev, base)) return;
  const i = replace ? (prev && typeof prev._i === "number" ? prev._i : 0) : ((prev && typeof prev._i === "number" ? prev._i : 0) + 1);
  const snap = { ...base, _i: i };
  if (replace) history.replaceState(snap, "", navHash(snap));
  else history.pushState(snap, "", navHash(snap));
}
function navRestore(state) {
  if (!state || typeof state !== "object") {
    const hash = location.hash.slice(1);
    if (hash === "contents") ui.shelfTab = "contents";
    setView(hash || "today", { push: false });
    renderAll();
    return;
  }
  if (ui.drawer && !state.drawer) closeDrawer(true);
  if (state.shelfTab) ui.shelfTab = state.shelfTab;
  if ("fallbackTab" in state) ui.fallbackTab = state.fallbackTab;
  if (state.exam && typeof qRestoreNav === "function") qRestoreNav(state.exam);
  setView(state.view || "today", { push: false });
  renderAll();
  // Day drawer content is ephemeral; a restored drawer:true just keeps history consistent.
  if (state.drawer && !ui.drawer) navCommit({ replace: true });
}
window.addEventListener("popstate", (e) => navRestore(e.state));

function setView(v, { push = true } = {}) {
  // Legacy hashes from the old tab layout.
  if (v === "contents") { ui.shelfTab = "contents"; v = "shelf"; }
  if (v === "arena") v = "arena";
  if (!VIEWS.includes(v)) v = "today";
  const changed = ui.view !== v;
  ui.view = v;
  document.querySelectorAll(".view").forEach((el) => el.classList.toggle("active", el.id === `view-${v}`));
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
  const appRoot = document.getElementById("appRoot");
  if (appRoot) appRoot.classList.toggle("cadence-view", v === "cadence");
  document.body.classList.toggle("cad-open", v === "cadence");
  if (push) navCommit();
  if (changed) window.scrollTo({ top: 0 });
  if (v === "trail") requestAnimationFrame(() => centerLane());
  if (v === "cadence" && typeof renderCadence === "function") renderCadence();
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-check],[data-day],[data-view],[data-seg],[data-complete],[data-close],[data-conf],[data-timer],[data-clock],[data-clockadd],[data-add],[data-saveres],[data-delres],[data-rec],[data-shelftab],[data-fallback]");
  if (!t) return;
  const ds = t.dataset;
  if (ds.check) {
    const [d, subj, i] = ds.check.split("|");
    state.checks[`${d}-${subj}-${i}`] = !isChecked(+d, subj, +i);
    save(); renderAll();
  } else if (ds.complete) {
    const d = +ds.complete, wasDone = status(d) === "done";
    if (wasDone) delete state.over[d]; else state.over[d] = "done";
    Object.keys(state.checks).forEach((k) => { if (k.startsWith(`${d}-`)) delete state.checks[k]; });
    save(); renderAll();
  } else if (ds.rec) {
    const [action, value] = ds.rec.split(":");
    const r = recoveryState();
    if (action === "mode" && ["deadline", "sustainable", "triage"].includes(value)) r.mode = value;
    if (action === "minutes") r.dailyMins = clamp(Math.round(Number(value) || 45), 15, 360);
    if (["complete", "defer", "restore"].includes(action)) {
      const [d, subj, i] = value.split("|");
      const key = recoveryKey(+d, subj, +i);
      if (action === "complete") state.checks[`${d}-${subj}-${i}`] = true;
      else if (action === "defer") r.deferred[key] = true;
      else delete r.deferred[key];
    }
    save(); renderAll();
  } else if (ds.conf) {
    const [subj, i, n] = ds.conf.split("|");
    state.conf[`${subj}-${i}`] = +n; save(); renderAll();
  } else if (ds.seg) {
    const [k, v] = ds.seg.split(":"); ui[k] = v; renderAll();
  } else if (ds.clock) {
    clockToggle(ds.clock);
  } else if (ds.clockadd) {
    ui.clockAdd = ui.clockAdd === ds.clockadd ? null : ds.clockadd;
    renderAll();
    const inp = document.getElementById(`ckAdd-${ds.clockadd}`);
    if (inp) inp.focus();
  } else if (ds.timer) {
    timerAct(ds.timer);
  } else if ("add" in ds) {
    openDrawer({ mode: "add" });
  } else if ("saveres" in ds) {
    const title = $("rTitle").value.trim();
    if (!title) { $("rTitle").focus(); return; }
    state.customRes.push({
      id: "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title,
      type: $("rType").value,
      subject: $("rSubj").value,
      src: $("rSrc").value.trim() || undefined,
      note: $("rNote").value.trim(),
      progress: 0,
    });
    save(); closeDrawer(); renderAll();
  } else if (ds.delres) {
    state.customRes = (state.customRes || []).filter((r) => String(r.id) !== String(ds.delres));
    save();
    renderAll();
  } else if (ds.day) {
    const d = +ds.day; if (d >= 1 && d <= TOTAL_DAYS) openDrawer({ mode: "day", d });
  } else if (ds.view) {
    if (ds.shelftab === "contents" || ds.shelftab === "resources") ui.shelfTab = ds.shelftab;
    if (ds.fallback === "catchup" || ds.fallback === "mistakes") ui.fallbackTab = ds.fallback;
    setView(ds.view);
    if (ds.view === "shelf" || ds.view === "arena" || ds.view === "cadence") renderAll();
  } else if ("close" in ds) {
    closeDrawer();
  }
});
document.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-clockform]");
  if (!form) return;
  e.preventDefault();
  const subj = form.dataset.clockform;
  const inp = form.querySelector("input");
  const daySel = form.querySelector(".ck-day-sel");
  const isoOverride = daySel ? daySel.value : null;
  if (!clockLog(subj, inp && inp.value, isoOverride)) {
    if (inp) { inp.classList.add("bad"); inp.focus(); }
  }
});
document.addEventListener("input", (e) => {
  if (e.target.dataset && e.target.dataset.prog !== undefined) e.target.closest(".pg").querySelector("b").textContent = `${e.target.value}%`;
});
document.addEventListener("change", (e) => {
  if (e.target.dataset && e.target.dataset.prog !== undefined) { state.resProg[e.target.dataset.prog] = +e.target.value; save(); renderAll(); }
});
document.addEventListener("mouseover", (e) => {
  const t = e.target.closest("[data-peek]"); if (!t) return;
  const v = view_(t); if (v) v.querySelector(".readout").innerHTML = peekHTML(+t.dataset.peek);
});
const view_ = (el) => el.closest(".view");
$("scrim").addEventListener("click", closeDrawer);
$("openToday").addEventListener("click", () => openDrawer({ mode: "day", d: DAY_NOW }));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDrawer();
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (!typing && !e.metaKey && !e.ctrlKey && /^[1-8]$/.test(e.key)) setView(VIEWS[+e.key - 1]);
});

function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("themeToggle").textContent = dark ? "Day" : "Night";
  localStorage.setItem("bcs-theme", dark ? "dark" : "light");
}
$("themeToggle").addEventListener("click", () => setTheme(document.documentElement.dataset.theme !== "dark"));
setTheme(localStorage.getItem("bcs-theme") === "dark");

$("mastDate").textContent = `${today0.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${TODAY >= 1 ? `Day ${TODAY} of ${TOTAL_DAYS}` : `Day 1 is ${fmt(1, { day: "numeric", month: "long" })}`}`;

window.startCareerApp = function () {
  if (window.__careerStarted) { renderAll(); return; }
  window.__careerStarted = true;
  const hash = location.hash.slice(1);
  if (hash === "contents") ui.shelfTab = "contents";
  renderAll();
  setView(hash || "today", { push: false });
  navCommit({ replace: true });
};

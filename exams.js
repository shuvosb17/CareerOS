/* ==========================================================================
   Question bank core: storage, paste parser, exam sessions, scoring, backup.
   No DOM access here. The Exam tab UI lives in exam-ui.js.
   ========================================================================== */
const QB_KEY = "bcs-qbank";
const QB_LETTERS = "ABCDE";
const QB_BN = "কখগঘঙ";
const QB_ATTEMPT_LIMIT = 15;

function qbDefault() {
  return {
    v: 2,
    subjects: [{ id: "math", name: "Math" }, { id: "eng", name: "English" }, { id: "it", name: "IT" }],
    topics: [],
    questions: [],
    attempts: [],
    stats: {},
    active: null,
  };
}

const qb = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(QB_KEY) || "null");
    if (raw && Array.isArray(raw.subjects) && Array.isArray(raw.topics) && Array.isArray(raw.questions)) {
      const d = Object.assign(qbDefault(), raw);
      if (!Array.isArray(d.attempts)) d.attempts = [];
      if (!d.stats || typeof d.stats !== "object") d.stats = {};
      // v2 adds the IT subject once, for banks saved before the IT lane existed. Your own questions are untouched.
      if (!(raw.v >= 2)) {
        if (!d.subjects.some((s) => s.id === "it" || String(s.name).trim().toLowerCase() === "it")) d.subjects.push({ id: "it", name: "IT" });
        d.v = 2;
      }
      return d;
    }
  } catch (e) { /* fall through to defaults */ }
  return qbDefault();
})();

let qbSaveFailed = false;
function qbSave() {
  try { localStorage.setItem(QB_KEY, JSON.stringify(qb)); qbSaveFailed = false; }
  catch (e) { qbSaveFailed = true; }
  return !qbSaveFailed;
}

const qbId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const bnDigits = (s) => String(s).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
const qbNorm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
function qbShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function qbLabelIdx(ch) {
  if (!ch) return -1;
  const i = QB_LETTERS.indexOf(ch.toUpperCase());
  return i >= 0 ? i : QB_BN.indexOf(ch);
}

/* ---------- paste parser ---------- */
// "12." / "12)" / "Q12." / "প্রশ্ন ১:"  (the punctuation must be followed by a space or end of line,
// so "2.5 + 3" and "12 - 4" stay question text)
const QB_RX_Q = /^\s*(?:(?:Q(?:uestion)?|প্রশ্ন)\s*\.?\s*)?([0-9০-৯]{1,4})\s*[.)\]:](?:\s+(\S.*))?\s*$/i;
const QB_RX_EXP = /^(?:exp(?:lanation)?|explain|solution|সমাধান|ব্যাখ্যা)\s*[:：\-–.]\s*(.*)$/i;
const QB_RX_ANS = /^(?:ans(?:wer)?|correct(?:\s+answer)?|right\s+answer|উত্তর|সঠিক\s+উত্তর)\s*[:：\-–=.]\s*(.*)$/i;
const QB_OPT_SRC = "(?:^|\\s)(?:\\(([A-Ea-eকখগঘঙ])\\)|([A-Ea-eকখগঘঙ])[.)])(?![A-Za-z]\\.)";

// Finds option labels in a line. Returns { pre, opts: [{idx, text}] } or null.
// A line that starts with a label is an option line (when allowLead). A label found mid-line only
// counts when it starts a sequence A, B, ... of at least two labels (inline options).
function qbOptLine(line, allowLead) {
  const rx = new RegExp(QB_OPT_SRC, "g");
  const marks = [];
  let m;
  while ((m = rx.exec(line))) marks.push({ idx: qbLabelIdx(m[1] || m[2]), start: m.index, end: rx.lastIndex });
  if (!marks.length) return null;
  const lead = line.slice(0, marks[0].start).trim() === "";
  if (lead && !allowLead) return null;
  const use = [marks[0]];
  for (let i = 1; i < marks.length; i++) {
    if (marks[i].idx === use[use.length - 1].idx + 1) use.push(marks[i]); else break;
  }
  if (!lead && !(marks[0].idx === 0 && use.length >= 2)) return null;
  const opts = use.map((mk, i) => ({
    idx: mk.idx,
    text: line.slice(mk.end, i + 1 < use.length ? use[i + 1].start : line.length).trim(),
  }));
  return { pre: lead ? "" : line.slice(0, marks[0].start).trim(), opts };
}

function qbSplitBlocks(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let cur = [], hasAns = false, optCount = 0, gap = false;
  const push = () => { if (cur.length) blocks.push(cur); cur = []; hasAns = false; optCount = 0; };
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) { gap = true; continue; }
    const isExp = QB_RX_EXP.test(t), isAns = QB_RX_ANS.test(t);
    const o = !isExp && !isAns ? qbOptLine(t, true) : null;
    const closed = hasAns || optCount >= 2;
    if (cur.length && closed) {
      if (QB_RX_Q.test(t) && !isExp && !isAns) push();
      else if (gap && !isExp && !isAns && !o) push();
    }
    cur.push(t);
    if (isAns) hasAns = true; else if (o) optCount += o.opts.length;
    gap = false;
  }
  push();
  return blocks;
}

function qbResolveAnswer(raw, opts) {
  if (raw == null) return -1;
  const v = String(raw).trim();
  if (!v) return -1;
  let m = /^\(?([A-Ea-eকখগঘঙ])\)?(?=$|[\s.:)\-–])/.exec(v);
  if (m) return qbLabelIdx(m[1]);
  m = /^([1-5])$/.exec(bnDigits(v));
  if (m) return +m[1] - 1;
  const nv = qbNorm(v);
  if (nv) {
    let i = opts.findIndex((o) => qbNorm(o) === nv);
    if (i < 0) i = opts.findIndex((o) => o && qbNorm(o).includes(nv));
    return i;
  }
  return -1;
}

function qbParseBlock(lines) {
  const item = { num: null, q: "", opts: [], ans: -1, ansRaw: null, exp: "", issues: [], ok: false };
  const optMap = [];
  let field = "q", last = -1, started = false;
  for (const raw of lines) {
    let line = raw.trim();
    if (!line) continue;
    let first = false;
    if (!started) {
      started = true; first = true;
      const m = QB_RX_Q.exec(line);
      if (m) { item.num = parseInt(bnDigits(m[1]), 10); line = (m[2] || "").trim(); if (!line) continue; }
    }
    if (!first) {
      let m = QB_RX_EXP.exec(line);
      if (m) { field = "exp"; item.exp = m[1].trim(); continue; }
      m = QB_RX_ANS.exec(line);
      if (m) {
        let v = m[1];
        const em = /\s+(?:exp(?:lanation)?|ব্যাখ্যা)\s*[:：\-–]\s*(.*)$/i.exec(v);
        if (em) { item.exp = em[1].trim(); v = v.slice(0, em.index); field = "exp"; } else field = "ans";
        item.ansRaw = v.trim();
        continue;
      }
    }
    if (field === "q" || field === "opt") {
      const res = qbOptLine(line, !first);
      if (res) {
        if (res.pre) item.q += (item.q ? " " : "") + res.pre;
        res.opts.forEach((o) => { optMap[o.idx] = o.text; last = o.idx; });
        field = "opt";
        continue;
      }
    }
    if (field === "q") {
      const listy = /^(?:\(?[ivx]+\)|[ivx]+\.|\(?\d+\)|[•\-–*])\s/i.test(line);
      item.q += (item.q ? (listy ? "\n" : " ") : "") + line;
    } else if (field === "opt") optMap[last] = ((optMap[last] || "") + " " + line).trim();
    else if (field === "exp") item.exp += "\n" + line;
  }
  item.q = item.q.trim();
  item.exp = item.exp.trim();
  item.opts = Array.from({ length: optMap.length }, (_, i) => (optMap[i] || "").trim());
  item.ans = qbResolveAnswer(item.ansRaw, item.opts);
  return item;
}

// "1-B 2-C", "1.B", "1) b", one per line, Bengali digits and labels all work.
function qbParseAnswerKey(text) {
  const map = new Map();
  const t = bnDigits(text);
  const rx = /(?:^|[^0-9A-Za-z])(\d{1,4})\s*[.)\-–:=]?\s*\(?([A-Ea-eকখগঘঙ])\)?(?![A-Za-z])/g;
  let m;
  while ((m = rx.exec(t))) map.set(parseInt(m[1], 10), qbLabelIdx(m[2]));
  return map;
}

function qbValidate(it) {
  const issues = [];
  if (!it.q) issues.push("Missing question text");
  if (it.opts.length < 2) issues.push("Needs at least 2 options");
  else if (it.opts.some((o) => !o)) issues.push("An option is empty or missing");
  if (it.ans < 0) issues.push(it.ansRaw ? "Answer not recognised" : "No answer");
  else if (it.ans >= it.opts.length) issues.push("Answer is outside the options");
  it.issues = issues;
  it.ok = issues.length === 0;
  return it;
}

function qbParse(text, keyText) {
  const items = qbSplitBlocks(text).map(qbParseBlock).filter((it) => it.q || it.opts.length || it.ansRaw);
  const key = keyText && keyText.trim() ? qbParseAnswerKey(keyText) : null;
  items.forEach((it, i) => {
    if (key && it.ans < 0) {
      const k = key.get(it.num != null ? it.num : i + 1);
      if (k !== undefined) it.ans = k;
    }
    qbValidate(it);
  });
  return items;
}

function qbMarkDuplicates(items, topicId) {
  const seen = new Set(topicId ? qb.questions.filter((q) => q.topicId === topicId).map((q) => qbNorm(q.q)) : []);
  items.forEach((it) => {
    const k = qbNorm(it.q);
    it.dup = !!k && seen.has(k);
    if (k) seen.add(k);
  });
}

function qbQuestionsToText(list) {
  return list.map((q, i) =>
    `${i + 1}. ${q.q}\n` +
    q.opts.map((o, j) => `${QB_LETTERS[j]}) ${o}`).join("\n") +
    `\nAns: ${QB_LETTERS[q.ans]}` +
    (q.exp ? `\nExp: ${q.exp}` : "")
  ).join("\n\n");
}

/* ---------- bank operations ---------- */
const qbSubject = (id) => qb.subjects.find((s) => s.id === id);
const qbTopic = (id) => qb.topics.find((t) => t.id === id);
const qbTopicsOf = (sid) => qb.topics.filter((t) => t.subjectId === sid);
const qbQuestionsOf = (tid) => qb.questions.filter((q) => q.topicId === tid);
const qbClean = (s) => String(s || "").replace(/\s+/g, " ").trim();

function qbAddSubject(name) {
  name = qbClean(name);
  if (!name) return null;
  const ex = qb.subjects.find((s) => qbNorm(s.name) === qbNorm(name));
  if (ex) return ex.id;
  const s = { id: qbId("sub"), name };
  qb.subjects.push(s);
  qbSave();
  return s.id;
}
function qbDeleteSubject(id) {
  if (qbTopicsOf(id).length) return false;
  qb.subjects = qb.subjects.filter((s) => s.id !== id);
  qbSave();
  return true;
}
function qbAddTopic(subjectId, name) {
  name = qbClean(name);
  if (!name || !qbSubject(subjectId)) return null;
  const ex = qbTopicsOf(subjectId).find((t) => qbNorm(t.name) === qbNorm(name));
  if (ex) return ex.id;
  const t = { id: qbId("top"), subjectId, name };
  qb.topics.push(t);
  qbSave();
  return t.id;
}
function qbRenameTopic(id, name) {
  const t = qbTopic(id);
  name = qbClean(name);
  if (!t || !name) return false;
  t.name = name;
  qbSave();
  return true;
}
function qbDeleteTopic(id) {
  const ids = new Set(qbQuestionsOf(id).map((q) => q.id));
  ids.forEach((qid) => delete qb.stats[qid]);
  qb.questions = qb.questions.filter((q) => q.topicId !== id);
  qb.topics = qb.topics.filter((t) => t.id !== id);
  qbSave();
}
function qbAddQuestions(topicId, items) {
  let n = 0;
  items.forEach((it) => {
    qb.questions.push({ id: qbId("q"), topicId, q: it.q, opts: it.opts.slice(), ans: it.ans, exp: it.exp || "", added: Date.now() });
    n++;
  });
  qbSave();
  return n;
}
function qbUpdateQuestion(id, patch) {
  const q = qb.questions.find((x) => x.id === id);
  if (!q) return false;
  Object.assign(q, patch);
  qbSave();
  return true;
}
function qbDeleteQuestion(id) {
  qb.questions = qb.questions.filter((q) => q.id !== id);
  delete qb.stats[id];
  qbSave();
}
function qbTopicStats(tid) {
  const qs = qbQuestionsOf(tid);
  let right = 0, wrong = 0;
  qs.forEach((q) => { const s = qb.stats[q.id]; if (s) { right += s.right || 0; wrong += s.wrong || 0; } });
  const attempted = right + wrong;
  return { n: qs.length, attempted, acc: attempted ? Math.round((100 * right) / attempted) : null };
}
function qbPoolCounts(topicIds) {
  const pool = qb.questions.filter((q) => topicIds.includes(q.topicId));
  return {
    all: pool.length,
    unseen: pool.filter((q) => !(qb.stats[q.id] && qb.stats[q.id].seen)).length,
    wrong: pool.filter((q) => qb.stats[q.id] && qb.stats[q.id].last === "w").length,
  };
}

/* ---------- mistake arena ---------- */
const QB_MASTER_STREAK = 3;
const QB_MIN_FOR_TAG = 5;
// open = ever wrong and not yet cleared. Older saves lack streak, so last result decides.
function qbIsOpen(st) {
  if (!st || !(st.wrong > 0) || st.mastered) return false;
  return st.streak != null ? true : st.last === "w";
}
function qbIsMastered(st) { return !!(st && st.wrong > 0 && st.mastered); }
function qbStreak(st) { return st && st.streak != null ? st.streak : st && st.last === "r" ? 1 : 0; }
// filter: all | open | mastered. Returns records joined with question, topic and subject.
function qbMistakes(filter) {
  const out = [];
  qb.questions.forEach((q) => {
    const st = qb.stats[q.id];
    if (!st || !(st.wrong > 0)) return;
    const open = qbIsOpen(st), done = qbIsMastered(st);
    if (!open && !done) return;
    if (filter === "open" && !open) return;
    if (filter === "mastered" && !done) return;
    const t = qbTopic(q.topicId);
    out.push({
      q, st, open, topic: t, subjectId: t ? t.subjectId : "",
      streak: Math.min(QB_MASTER_STREAK, qbStreak(st)),
      picks: Object.keys(st.picks || {}).map((k) => ({ text: k, n: st.picks[k] })).sort((a, b) => b.n - a.n),
      lastWrong: st.lastWrong || 0, firstWrong: st.firstWrong || 0,
    });
  });
  return out;
}
function qbTag(acc, attempted, open) {
  if (attempted < QB_MIN_FOR_TAG || acc == null) return "none";
  if (acc < 60) return "weak";
  if (acc < 80 || open > 0) return "shaky";
  return "strong";
}
// weakest first; each subject carries its subtopics
function qbWeakness() {
  const rows = qb.subjects.map((s) => {
    const topics = qbTopicsOf(s.id).map((t) => {
      const ts = qbTopicStats(t.id);
      const open = qbMistakes("open").filter((m) => m.q.topicId === t.id).length;
      return { id: t.id, name: t.name, n: ts.n, attempted: ts.attempted, acc: ts.acc, open, tag: qbTag(ts.acc, ts.attempted, open) };
    });
    let right = 0, att = 0, open = 0;
    topics.forEach((t) => { att += t.attempted; right += Math.round(((t.acc || 0) * t.attempted) / 100); open += t.open; });
    const acc = att ? Math.round((100 * right) / att) : null;
    const rank = (x) => (x.acc == null || x.attempted < QB_MIN_FOR_TAG ? 101 : x.acc);
    topics.sort((a, b) => rank(a) - rank(b));
    return { id: s.id, name: s.name, topics, attempted: att, acc, open, tag: qbTag(acc, att, open) };
  });
  return rows;
}
function qbMaster(qid) {
  const st = qb.stats[qid]; if (!st || !(st.wrong > 0)) return;
  st.mastered = true; st.streak = QB_MASTER_STREAK; qbSave();
}
function qbReopen(qid) {
  const st = qb.stats[qid]; if (!st) return;
  st.mastered = false; st.streak = 0; qbSave();
}
function qbMistakeNote(qid, text) {
  const st = qb.stats[qid]; if (!st) return;
  st.note = String(text || "").slice(0, 600); qbSave();
}
const qbOpenCount = () => qb.questions.reduce((n, q) => n + (qbIsOpen(qb.stats[q.id]) ? 1 : 0), 0);

/* ---------- exam sessions ---------- */
// opts: { topicIds, count (0 = all), shuffleQ, shuffleO, filter: all|unseen|wrong, mins (0 = no limit), mode: exam|practice, onlyIds }
function qbBuildSession(o) {
  let pool;
  if (o.onlyIds) {
    const want = new Set(o.onlyIds);
    pool = qb.questions.filter((q) => want.has(q.id));
  } else {
    pool = qb.questions.filter((q) => o.topicIds.includes(q.topicId));
    if (o.filter === "unseen") pool = pool.filter((q) => !(qb.stats[q.id] && qb.stats[q.id].seen));
    else if (o.filter === "wrong") pool = pool.filter((q) => qb.stats[q.id] && qb.stats[q.id].last === "w");
  }
  if (!pool.length) return null;
  const order = new Map(qb.questions.map((q, i) => [q.id, i]));
  let pick = pool.slice();
  if (o.count && o.count < pick.length) pick = qbShuffle(pick).slice(0, o.count);
  else if (o.shuffleQ) qbShuffle(pick);
  if (!o.shuffleQ) pick.sort((a, b) => order.get(a.id) - order.get(b.id));
  const items = pick.map((q) => {
    const idxs = q.opts.map((_, i) => i);
    if (o.shuffleO) qbShuffle(idxs);
    return { id: q.id, topicId: q.topicId, q: q.q, opts: idxs.map((i) => q.opts[i]), ans: idxs.indexOf(q.ans), exp: q.exp || "", pick: null, flag: false };
  });
  const now = Date.now();
  return {
    id: qbId("s"), mode: o.mode || "exam", topicIds: o.topicIds.slice(), items, cur: 0,
    startedAt: now, endAt: o.mins ? now + o.mins * 60000 : null, mins: o.mins || 0,
    shuffleQ: !!o.shuffleQ, shuffleO: !!o.shuffleO,
  };
}
function qbScore(items) {
  let correct = 0, wrong = 0, skipped = 0;
  const byTopic = {};
  items.forEach((it) => {
    const b = byTopic[it.topicId] || (byTopic[it.topicId] = { total: 0, correct: 0 });
    b.total++;
    if (it.pick == null) skipped++;
    else if (it.pick === it.ans) { correct++; b.correct++; }
    else wrong++;
  });
  const total = items.length;
  return { total, correct, wrong, skipped, byTopic, pct: total ? Math.round((100 * correct) / total) : 0 };
}
function qbFinish(s) {
  const sc = qbScore(s.items);
  const now = Date.now();
  const end = s.endAt ? Math.min(now, s.endAt) : now;
  s.items.forEach((it) => {
    const st = qb.stats[it.id] || (qb.stats[it.id] = { seen: 0, right: 0, wrong: 0, last: "" });
    st.seen++;
    if (it.pick == null) return;
    if (it.pick === it.ans) {
      st.right++; st.last = "r";
      if (st.wrong > 0 && !st.mastered) {
        st.streak = (st.streak == null ? 1 : st.streak) + 1;
        if (st.streak >= QB_MASTER_STREAK) st.mastered = true;
      }
    } else {
      st.wrong++; st.last = "w"; st.streak = 0; st.mastered = false; st.lastWrong = now;
      if (!st.firstWrong) st.firstWrong = now;
      const txt = it.opts[it.pick];
      st.picks = st.picks || {};
      st.picks[txt] = (st.picks[txt] || 0) + 1;
    }
  });
  const att = {
    id: qbId("a"), date: now, mode: s.mode, topicIds: s.topicIds.slice(),
    total: sc.total, correct: sc.correct, wrong: sc.wrong, skipped: sc.skipped,
    secs: Math.max(0, Math.round((end - s.startedAt) / 1000)),
    items: s.items.map((it) => ({ id: it.id, topicId: it.topicId, q: it.q, opts: it.opts, ans: it.ans, exp: it.exp, pick: it.pick, flag: it.flag })),
  };
  qb.attempts.unshift(att);
  qb.attempts = qb.attempts.slice(0, QB_ATTEMPT_LIMIT);
  qb.active = null;
  qbSave();
  return att;
}

/* ---------- backup ---------- */
function qbExportJSON() {
  return JSON.stringify({
    app: "bcs-qbank", v: 1, exported: new Date().toISOString(),
    subjects: qb.subjects, topics: qb.topics, questions: qb.questions, attempts: qb.attempts, stats: qb.stats,
  }, null, 1);
}
function qbImportJSON(text, mode) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error("That file is not valid JSON."); }
  if (!d || !Array.isArray(d.subjects) || !Array.isArray(d.topics) || !Array.isArray(d.questions)) {
    throw new Error("This does not look like a question bank backup.");
  }
  const goodQ = (q) => q && typeof q.q === "string" && Array.isArray(q.opts) && Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.opts.length && q.topicId;
  const questions = d.questions.filter(goodQ);
  if (mode === "replace") {
    qb.subjects = d.subjects.filter((s) => s && s.id && s.name);
    qb.topics = d.topics.filter((t) => t && t.id && t.subjectId && t.name);
    qb.questions = questions;
    qb.attempts = Array.isArray(d.attempts) ? d.attempts.slice(0, QB_ATTEMPT_LIMIT) : [];
    qb.stats = d.stats && typeof d.stats === "object" ? d.stats : {};
    qb.active = null;
    qbSave();
    return { subjects: qb.subjects.length, topics: qb.topics.length, questions: qb.questions.length };
  }
  const subMap = {}, topMap = {};
  d.subjects.forEach((s) => {
    if (!s || !s.id || !s.name) return;
    let ex = qb.subjects.find((x) => x.id === s.id) || qb.subjects.find((x) => qbNorm(x.name) === qbNorm(s.name));
    if (!ex) { ex = { id: s.id, name: s.name }; qb.subjects.push(ex); }
    subMap[s.id] = ex.id;
  });
  d.topics.forEach((t) => {
    if (!t || !t.id || !t.name) return;
    const sid = subMap[t.subjectId] || t.subjectId;
    if (!qbSubject(sid)) return;
    let ex = qb.topics.find((x) => x.id === t.id && x.subjectId === sid) || qb.topics.find((x) => x.subjectId === sid && qbNorm(x.name) === qbNorm(t.name));
    if (!ex) { ex = { id: t.id, subjectId: sid, name: t.name }; qb.topics.push(ex); }
    topMap[t.id] = ex.id;
  });
  const ids = new Set(qb.questions.map((q) => q.id));
  const have = new Set(qb.questions.map((q) => q.topicId + "|" + qbNorm(q.q)));
  const idMap = {};
  let added = 0;
  questions.forEach((q) => {
    const tid = topMap[q.topicId];
    if (!tid) return;
    const k = tid + "|" + qbNorm(q.q);
    if (have.has(k)) { idMap[q.id] = null; return; }
    let id = q.id;
    if (!id || ids.has(id)) id = qbId("q");
    idMap[q.id] = id;
    ids.add(id); have.add(k);
    qb.questions.push({ id, topicId: tid, q: q.q, opts: q.opts.slice(), ans: q.ans, exp: q.exp || "", added: q.added || Date.now() });
    added++;
  });
  if (d.stats && typeof d.stats === "object") {
    Object.keys(d.stats).forEach((oid) => { const nid = idMap[oid]; if (nid && !qb.stats[nid]) qb.stats[nid] = d.stats[oid]; });
  }
  if (Array.isArray(d.attempts)) {
    const haveA = new Set(qb.attempts.map((a) => a.id));
    d.attempts.forEach((a) => { if (a && a.id && !haveA.has(a.id) && Array.isArray(a.items)) qb.attempts.push(a); });
    qb.attempts.sort((a, b) => (b.date || 0) - (a.date || 0));
    qb.attempts = qb.attempts.slice(0, QB_ATTEMPT_LIMIT);
  }
  qbSave();
  return { added, skipped: questions.length - added, topics: qb.topics.length };
}

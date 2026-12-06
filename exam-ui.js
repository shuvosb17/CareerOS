/* ==========================================================================
   Exam tab UI: library, setup, runner, result, importer, question manager.
   Needs exams.js (qb*) and, at call time, helpers from app.js (esc).
   All state is held in `qui` / `qb`, so renderExam() can run at any moment.
   ========================================================================== */
const Q_SAMPLE = `1. A shopkeeper sells an article at 20% profit. If the cost price is 500 taka, the selling price is?
A) 550
B) 600
C) 650
D) 700
Ans: B
Exp: 500 x 1.2 = 600

2. Choose the correct synonym of "abundant".
A) scarce  B) plentiful  C) rare  D) tiny
Ans: B`;

const qui = {
  screen: "library", subj: null, sel: [], nodeId: null, ntab: "sub", qpage: 0,
  setup: { count: 0, shuffleQ: true, shuffleO: false, mode: "exam", mins: 0, filter: "all" },
  etab: "library",
  /** Progress filter: all | subjectId | job:Math | job:IT */
  progScope: "all",
  focusOpen: false,
  result: null, rf: "all",
  imp: { subjectId: "", topicId: "", newTopic: "", text: "", key: "", keyOpen: false, keepDup: false, fix: {} },
  manage: { topicId: null, editing: null, from: "library" },
  bank: { subj: null, topicId: null, filter: "all" },
  flash: "", flashBad: false, impMode: "merge",
};

/* ---------- browse-view (All Questions) reveal/submit state ---------- */
const qnqSt = { nodeId: null, revealed: new Set(), explained: new Set(), expEdit: new Set(), picks: {}, submitted: false };

/** Explanation panel for All Questions: view + Edit, or textarea + Save/Cancel. */
function qExpPanel(q, editing) {
  const has = !!(q.exp || "").trim();
  if (editing) {
    return `<div class="q-exp" data-exp-for="${esc(q.id)}">
      <textarea id="qnqE-${esc(q.id)}" class="q-ta short" placeholder="Write an explanation…">${esc(q.exp || "")}</textarea>
      <div class="q-exp-acts">
        <button class="btn sm" data-q="qnq-expsave:${esc(q.id)}">Save</button>
        <button class="btn sm ghost" data-q="qnq-expcancel:${esc(q.id)}">Cancel</button>
      </div>
    </div>`;
  }
  if (has) {
    return `<div class="q-exp" data-exp-for="${esc(q.id)}">
      <p class="ex">${esc(q.exp)}</p>
      <button type="button" class="q-link" data-q="qnq-expedit:${esc(q.id)}">Edit</button>
    </div>`;
  }
  return `<div class="q-exp" data-exp-for="${esc(q.id)}">
    <p class="ex miss">No explanation yet.</p>
    <button type="button" class="q-link" data-q="qnq-expedit:${esc(q.id)}">Add</button>
  </div>`;
}

function qnqPatchExpPanel(art, q, editing) {
  if (!art || !q) return;
  const body = art.querySelector(".body");
  if (!body) return;
  const btns = art.querySelector(".q-row-btns");
  let panel = art.querySelector(".q-exp");
  const orphan = art.querySelector(".body > .ex");
  if (orphan) orphan.remove();
  const html = qExpPanel(q, editing);
  if (panel) panel.outerHTML = html;
  else {
    const wrap = document.createElement("div");
    wrap.innerHTML = html;
    body.insertBefore(wrap.firstElementChild, btns);
  }
  const btn = art.querySelector(".q-explain-btn");
  if (btn) {
    btn.classList.toggle("has-exp", !!(q.exp || "").trim());
    btn.classList.add("active");
  }
}

/** Live-update the sticky test bar (answered / review / peeked + next jump) without a full re-render. */
function qnqRefreshBar() {
  const bar = document.querySelector("#view-exam .qt-bar");
  if (!bar || !qnqSt.nodeId) return;
  const list = qbQuestionsOf(qnqSt.nodeId);
  const answeredN = list.filter((q) => typeof qnqSt.picks[q.id] === "number").length;
  const flaggedN = qb.browse && qb.browse.flags ? list.filter((q) => !!qb.browse.flags[q.id]).length : 0;
  const peekedN = qb.browse && qb.browse.peeked ? list.filter((q) => !!qb.browse.peeked[q.id]).length : 0;
  const a = bar.querySelector('[data-qt="answered"] b');
  const r = bar.querySelector('[data-qt="review"] b');
  const p = bar.querySelector('[data-qt="peeked"] b');
  if (a) a.textContent = answeredN;
  if (r) r.textContent = flaggedN;
  if (p) p.textContent = peekedN;
  const nextIdx = list.findIndex((q) => typeof qnqSt.picks[q.id] !== "number");
  const nextQ = nextIdx >= 0 ? list[nextIdx] : null;
  const nextPage = nextQ ? Math.floor(nextIdx / Q_PAGE) : 0;
  const jump = bar.querySelector('[data-qt="jump"]');
  if (jump) {
    jump.disabled = !nextQ;
    jump.dataset.q = `qnq-jump:${nextQ ? nextQ.id : ""}:${nextPage}`;
  }
}

/* ---------- small helpers ---------- */
const qL = (i) => QB_LETTERS[i] || "?";
const qPlural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function qFmt(sec) {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
}
function qColor(id) {
  if (id === "math") return { c: "var(--blue)", on: "var(--on-blue)" };
  if (id === "eng") return { c: "var(--red)", on: "var(--on-red)" };
  if (id === "it") return { c: "var(--it)", on: "var(--on-it)" };
  if (id === "job") return { c: "var(--yellow)", on: "#1a1713" };
  return { c: "var(--ink)", on: "var(--paper)" };
}
function qTopicName(id) { const t = qbTopic(id); return t ? t.name : "(deleted subtopic)"; }
function qFlash(msg, bad) { qui.flash = msg; qui.flashBad = !!bad; }

/* ---------- history / back bar ---------- */
function qNavSnap() {
  return {
    screen: qui.screen,
    subj: qui.subj,
    nodeId: qui.nodeId,
    ntab: qui.ntab,
    qpage: qui.qpage,
    etab: qui.etab,
    progScope: qui.progScope,
    manageTopicId: qui.manage.topicId,
    manageFrom: qui.manage.from,
    bankSubj: qui.bank.subj,
    bankTopicId: qui.bank.topicId,
    bankFilter: qui.bank.filter,
  };
}
function qRestoreNav(snap) {
  if (!snap || typeof snap !== "object") return;
  if (snap.screen) qui.screen = snap.screen;
  if ("subj" in snap) qui.subj = snap.subj;
  if ("nodeId" in snap) qui.nodeId = snap.nodeId;
  if (snap.ntab) qui.ntab = snap.ntab;
  if (typeof snap.qpage === "number") qui.qpage = snap.qpage;
  if (snap.etab) qui.etab = snap.etab;
  if (snap.progScope) qui.progScope = snap.progScope;
  if ("manageTopicId" in snap) qui.manage.topicId = snap.manageTopicId;
  if (snap.manageFrom) qui.manage.from = snap.manageFrom;
  if ("bankSubj" in snap) qui.bank.subj = snap.bankSubj;
  if ("bankTopicId" in snap) qui.bank.topicId = snap.bankTopicId;
  if (snap.bankFilter) qui.bank.filter = snap.bankFilter;
}
function qBackBar(label) {
  return `<div class="q-backbar"><button type="button" class="q-back" data-q="back"><span class="q-back-arr" aria-hidden="true">&larr;</span> ${esc(label)}</button></div>`;
}
function qTryHistoryBack() {
  const st = history.state;
  if (st && typeof st._i === "number" && st._i > 0) {
    history.back();
    return true;
  }
  return false;
}
function qBackLocal() {
  if (qui.screen === "result") {
    const a = qui.result;
    const topicId = a && Array.isArray(a.topicIds) && a.topicIds[0] ? a.topicIds[0] : null;
    if (topicId) {
      const tp = qbTopic(topicId);
      if (tp) { qui.subj = tp.subjectId; qui.nodeId = tp.id; qui.ntab = "q"; qui.qpage = 0; }
    }
    qui.screen = "library";
    return;
  }
  if (qui.screen === "manage" && qui.manage.from === "bank") {
    qui.screen = "bank";
    qui.manage.editing = null;
    return;
  }
  if (qui.screen === "bank") {
    qui.screen = "library";
    qui.manage.editing = null;
    return;
  }
  if (qui.screen === "library" && qui.nodeId) {
    const node = qbTopic(qui.nodeId);
    const pid = node ? qbPid(node) : null;
    qui.nodeId = pid;
    qui.qpage = 0;
    qui.ntab = pid && qbChildren(pid).length ? "sub" : "sub";
    return;
  }
  if (qui.screen !== "library") {
    qui.screen = "library";
    qui.manage.editing = null;
  }
}
function qLibraryBackBar() {
  if (!qui.nodeId) return "";
  const node = qbTopic(qui.nodeId);
  if (!node) return "";
  const pid = qbPid(node);
  if (pid) {
    const parent = qbTopic(pid);
    return qBackBar(parent ? `Back to ${parent.name}` : "Back");
  }
  const subj = qbSubject(qui.subj);
  return qBackBar(subj ? `Back to ${subj.name}` : "Back");
}
function qDownload(name, text, type) {
  const b = new Blob([text], { type: type || "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
const qDay = () => new Date().toISOString().slice(0, 10);

/* ---------- LIBRARY ---------- */
const Q_PAGE = 25;
function qTopicLabel(t) {
  return t ? qbPath(t.id).map((x) => x.name).join(" › ") : "";
}
const qPct = (n) => (Math.round(n * 100) / 100).toFixed(2) + "%";

/* ---------- tree navigator (subjects whose topics have children) ---------- */
function qNodeStats(t) {
  const kids = qbChildren(t.id), pr = qbProgress(t.id);
  return { kids, n: pr.total, done: pr.done, pct: pr.pct, official: t.official != null ? t.official : null };
}
function qCountTag(t, n) {
  return t.official != null && t.official !== n ? `<span class="q-off" title="Question count in your bank differs from the official count">official ${t.official}</span>` : "";
}
function qCrumb(subj) {
  const path = qui.nodeId ? qbPath(qui.nodeId) : [];
  const bits = [`<button class="q-cb ${path.length ? "" : "cur"}" data-q="node:">${esc(subj.name)}</button>`];
  path.forEach((t, i) => bits.push(`<button class="q-cb ${i === path.length - 1 ? "cur" : ""}" data-q="node:${esc(t.id)}">${esc(t.name)}</button>`));
  return `<nav class="q-crumb" aria-label="Current location">${bits.join('<span class="sep">›</span>')}</nav>`;
}
function qResShelfSubj(subjId) {
  return ["math", "eng", "it", "job"].includes(subjId) ? subjId : "all";
}
function qResPath(subjId, topicId) {
  const subj = qbSubject(subjId);
  const parts = [subj ? subj.name : "Exam"];
  if (topicId) qbPath(topicId).forEach((t) => parts.push(t.name));
  return parts.join(" › ");
}
function qResList(qSubj, qTopic) {
  const list = Array.isArray(state.customRes) ? state.customRes : [];
  return list.filter((r) => {
    if (!r || !r.fromExam) return false;
    if (qTopic) return r.qTopic === qTopic;
    return r.qSubj === qSubj && !r.qTopic;
  });
}
function qResCount(qSubj, qTopic) {
  return qResList(qSubj, qTopic).length;
}
const Q_RES_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M10.6 13.4a1 1 0 0 1 0-1.4l2.1-2.1a3 3 0 1 0-4.2-4.2L6.3 7.9a1 1 0 0 1-1.4-1.4l2.2-2.2a5 5 0 0 1 7.1 7.1l-2.1 2.1a1 1 0 0 1-1.5-.1zm2.8-2.8a1 1 0 0 1 0 1.4l-2.1 2.1a3 3 0 1 0 4.2 4.2l2.2-2.2a1 1 0 1 1 1.4 1.4l-2.2 2.2a5 5 0 0 1-7.1-7.1l2.1-2.1a1 1 0 0 1 1.5.1z"/></svg>`;
function qResIcon(action, count) {
  const n = count ? `<i>${count}</i>` : "";
  return `<button type="button" class="q-res-btn" data-q="${esc(action)}" title="Resources" aria-label="Resources">${Q_RES_SVG}${n}</button>`;
}

function qResOpenDialog(qSubj, qTopic) {
  const old = document.querySelector(".q-res-back");
  if (old) old.remove();
  if (!qSubj) return;
  const topic = qTopic ? qbTopic(qTopic) : null;
  const subj = qbSubject(qSubj);
  const defaultTitle = topic ? topic.name : (subj ? subj.name : "Resource");
  const path = qResPath(qSubj, qTopic || null);
  const rows = qResList(qSubj, qTopic || null);
  const listHtml = rows.length
    ? `<ul class="q-res-list">${rows.map((r) => `<li>
        <div><b>${esc(r.title)}</b><small>${esc(r.note || path)}</small></div>
        <span class="q-res-acts">
          ${r.src ? `<a href="${esc(r.src)}" target="_blank" rel="noopener">Open</a>` : ""}
          <button type="button" data-res-del="${esc(r.id)}">Remove</button>
        </span>
      </li>`).join("")}</ul>`
    : `<p class="q-res-empty">No Drive links here yet.</p>`;
  const back = document.createElement("div");
  back.className = "q-res-back";
  back.innerHTML = `<form class="q-res-dlg" role="dialog" aria-label="Topic resources">
    <h3>Resources</h3>
    <p class="q-res-path">${esc(path)}</p>
    ${listHtml}
    <label>Name <input name="title" type="text" required maxlength="120" value="${esc(defaultTitle)}"></label>
    <label>Google Drive link <input name="src" type="url" required placeholder="https://drive.google.com/…"></label>
    <p class="q-res-err" hidden></p>
    <div class="q-res-btns">
      <button type="button" data-res-cancel>Cancel</button>
      <button type="submit">Save to Shelf</button>
    </div>
  </form>`;
  document.body.appendChild(back);
  const form = back.querySelector("form");
  const err = back.querySelector(".q-res-err");
  const close = () => back.remove();
  back.addEventListener("click", (e) => {
    if (e.target === back || e.target.closest("[data-res-cancel]")) close();
    const del = e.target.closest("[data-res-del]");
    if (del) {
      const id = del.getAttribute("data-res-del");
      state.customRes = (state.customRes || []).filter((r) => String(r.id) !== String(id));
      save();
      close();
      qResOpenDialog(qSubj, qTopic || null);
      if (typeof renderAll === "function") renderAll();
    }
  });
  back.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = form.title.value.trim();
    const src = form.src.value.trim();
    const fail = (msg) => { err.textContent = msg; err.hidden = false; };
    if (!title) return fail("Write a name");
    if (!/^https?:\/\//i.test(src)) return fail("Paste a full http(s) link");
    if (!Array.isArray(state.customRes)) state.customRes = [];
    state.customRes.push({
      id: "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title,
      type: "pdf",
      subject: qResShelfSubj(qSubj),
      src,
      note: path,
      progress: 0,
      fromExam: true,
      qSubj,
      qTopic: qTopic || null,
    });
    save();
    close();
    if (typeof renderAll === "function") renderAll();
  });
  form.src.focus();
}

function qNodeCard(t) {
  const s = qNodeStats(t), id = esc(t.id);
  const nRes = qResCount(t.subjectId, t.id);
  return `<article class="q-ncard">
    <header>
      <button class="q-ntitle" data-q="node:${id}">${esc(t.name)}</button>
      ${nRes ? qResIcon("resopen:" + id, nRes) : ""}
    </header>
    <div class="q-nbody">
      <div class="q-nprog"><b>${qPct(s.pct)}</b><small>${s.done}/${s.n} answered</small><div class="q-pbar"><i style="width:${Math.min(100, s.pct)}%"></i></div></div>
      <dl class="q-nstat">
        <div><dt>Subtopics</dt><dd>${s.kids.length}</dd></div>
        <div><dt>Questions</dt><dd>${s.n} ${qCountTag(t, s.n)}</dd></div>
      </dl>
    </div>
    <div class="q-nbtns">
      <button class="btn sm" data-q="nodeq:${id}">All Questions</button>
      ${s.kids.length ? `<button class="btn sm ghost" data-q="nodesub:${id}">All Subtopics</button>` : ""}
      <button class="btn sm ghost" data-q="rand:${id}" ${s.n ? "" : "disabled"}>Random Quiz</button>
      ${qResIcon("resopen:" + id, nRes)}
    </div>
  </article>`;
}
function qNodeQuestions(t, col) {
  /* reset reveal state if topic changed */
  if (qnqSt.nodeId !== t.id) {
    qnqSt.nodeId = t.id;
    qnqSt.revealed.clear();
    qnqSt.explained.clear();
    qnqSt.expEdit.clear();
    qbBrowseEnsure(t.id);
    qnqSt.picks = (qb.browse && qb.browse.picks) ? qb.browse.picks : {};
    qnqSt.submitted = false;
  }
  // If we landed here via reload, make sure local pointers refer to persisted browse state.
  if (qnqSt.picks !== (qb.browse && qb.browse.picks)) qnqSt.picks = (qb.browse && qb.browse.picks) ? qb.browse.picks : {};

  const list = qbQuestionsOf(t.id), pages = Math.max(1, Math.ceil(list.length / Q_PAGE));
  qui.qpage = Math.min(Math.max(0, qui.qpage || 0), pages - 1);
  const from = qui.qpage * Q_PAGE, shown = list.slice(from, from + Q_PAGE);
  const deeper = qbChildren(t.id).length > 0;
  const sub = qnqSt.submitted;
  const dupIds = typeof qbParentDupIds === "function" ? qbParentDupIds(t.id) : new Set();

  const rows = shown.map((q, i) => {
    const own = qbTopic(q.topicId), st = qb.stats[q.id];
    const flagged = qb.browse && qb.browse.flags && qb.browse.flags[q.id];
    const isDup = dupIds.has(q.id);
    const revealed = sub || qnqSt.revealed.has(q.id);
    const expShown = sub || qnqSt.explained.has(q.id);
    const picked = qnqSt.picks[q.id]; /* index of user-selected option, or undefined */
    const opts = q.opts.map((o, j) => {
      const isAns = j === q.ans;
      const isPicked = picked === j;
      let cls = "";
      if (revealed && isAns) cls = "ok";
      else if (isPicked) cls = "picked";
      return `<li class="${cls}" data-q="qnq-pick:${esc(q.id)}:${j}"><span class="k">${qL(j)}</span><span class="t">${esc(o)}</span></li>`;
    }).join("");
    /* Reveal / Hide answer button */
    const revBtn = revealed
      ? `<button class="q-reveal-btn active" data-q="qnq-hide:${esc(q.id)}">Hide Answer</button>`
      : `<button class="q-reveal-btn" data-q="qnq-reveal:${esc(q.id)}">Reveal Answer</button>`;
    const hasExp = !!(q.exp || "").trim();
    const expEditing = qnqSt.expEdit.has(q.id) || (expShown && !hasExp && !sub);
    const expBtn = `<button class="q-explain-btn${hasExp ? " has-exp" : ""}${expShown ? " active" : ""}" data-q="qnq-explain:${esc(q.id)}">Exp</button>`;
    const expPanel = expShown ? qExpPanel(q, expEditing) : "";
    const answeredNow = typeof picked === "number";
    const flagBtn = `<button class="q-flag-btn ${flagged ? "on" : ""}" data-q="qnq-flag:${esc(q.id)}" title="Bookmark this question to revisit before submit">${flagged ? "For review ✦" : "Mark for review"}</button>`;
    return `<article class="q-mrow${sub ? " qnq-submitted" : ""}${flagged ? " qnq-flagged" : ""}${answeredNow ? " qnq-answered" : ""}${isDup ? " qnq-dup" : ""}" data-qid="${esc(q.id)}">
      <div class="no">${qPad2(from + i + 1)}${isDup ? `<span class="q-dup-mark" title="Also in a subtopic">D</span>` : ""}${flagged ? `<span class="q-flag-mark" title="Marked for review">✦</span>` : ""}</div>
      <div class="body">
        <p class="qt">${qText(q.q)}</p>
        <ol class="q-ro">${opts}</ol>
        ${expPanel}
        <div class="q-row-btns">${revBtn}${flagBtn}${expBtn}</div>
        <span class="q-tmeta">${deeper && own ? `${esc(own.name)} · ` : ""}${answeredNow ? "Answered this session" : st && st.seen ? `Seen ${st.seen}× · ${st.right || 0} right, ${st.wrong || 0} wrong` : "Not attempted yet"}</span>
      </div>
    </article>`;
  }).join("");

  const pager = pages > 1 ? `<div class="q-pager">
    <button class="btn sm ghost" data-q="qpage:${qui.qpage - 1}" ${qui.qpage ? "" : "disabled"}>Previous</button>
    <span>Page ${qui.qpage + 1} of ${pages} · ${from + 1}–${from + shown.length} of ${list.length}</span>
    <button class="btn sm ghost" data-q="qpage:${qui.qpage + 1}" ${qui.qpage < pages - 1 ? "" : "disabled"}>Next</button>
  </div>` : "";

  const answeredN = list.filter((q) => typeof qnqSt.picks[q.id] === "number").length;
  const flaggedN = qb.browse && qb.browse.flags ? list.filter((q) => !!qb.browse.flags[q.id]).length : 0;
  const peekedN = qb.browse && qb.browse.peeked ? list.filter((q) => !!qb.browse.peeked[q.id]).length : 0;
  const dupN = list.filter((q) => dupIds.has(q.id)).length;
  const neg = qb.browse ? qb.browse.neg : 0;

  let qtBar = "";
  if (!sub && list.length) {
    const nextIdx = list.findIndex((q) => typeof qnqSt.picks[q.id] !== "number");
    const nextQ = nextIdx >= 0 ? list[nextIdx] : null;
    const nextPage = nextQ ? Math.floor(nextIdx / Q_PAGE) : 0;
    qtBar = `
    <div class="qt-bar" role="region" aria-label="Test controls">
      <div class="qt-bar-left">
        <span class="qt-stat" data-qt="answered"><b>${answeredN}</b><small>/ ${list.length}</small> answered</span>
        <span class="qt-stat" data-qt="review" title="Questions you marked to revisit before submit"><b>${flaggedN}</b><small> for review</small></span>
        <span class="qt-stat" data-qt="peeked"><b>${peekedN}</b><small> peeked</small></span>
        ${dupN ? `<span class="qt-stat" data-qt="dup" title="Parent questions that also exist in a subtopic"><b>${dupN}</b><small> duplicate</small></span>` : ""}
      </div>
      <div class="qt-bar-mid">
        <button class="btn sm ghost" data-q="qnq-jump:${nextQ ? esc(nextQ.id) : ""}:${nextPage}" data-qt="jump" ${nextQ ? "" : "disabled"}>Next unanswered</button>
        <div class="qt-neg" title="Marks deducted per wrong answer on submit">
          <span class="eyebrow">Neg marking</span>
          <div class="seg">
            <button type="button" class="${neg === 0 ? "on" : ""}" data-q="qnq-neg:0">Off</button>
            <button type="button" class="${neg === 0.25 ? "on" : ""}" data-q="qnq-neg:0.25">−0.25</button>
            <button type="button" class="${neg === 0.5 ? "on" : ""}" data-q="qnq-neg:0.5">−0.5</button>
          </div>
        </div>
      </div>
      <div class="qt-bar-right">
        <button class="btn sm ghost" data-q="qnq-clear">Clear</button>
        <button class="btn sm" data-q="qnq-submit">Submit</button>
      </div>
    </div>`;
  }

  return `${qtBar}${pager}<div class="q-mlist" style="--c:${col.c}">${list.length ? rows : `<div class="q-empty">No questions in ${esc(t.name)} yet. Press Add questions to paste some.</div>`}</div>${pager}`;
}
function qTreeLibrary(subj, col) {
  if (qui.nodeId && !qbTopic(qui.nodeId)) qui.nodeId = null;
  const node = qui.nodeId ? qbTopic(qui.nodeId) : null;
  const kids = node ? qbChildren(node.id) : qbKids(subj.id, null);
  const hasKids = kids.length > 0;
  if (node && !hasKids) qui.ntab = "q";
  if (!node) qui.ntab = "sub";
  if (!["sub", "q"].includes(qui.ntab)) qui.ntab = hasKids ? "sub" : "q";
  const tab = qui.ntab;
  let head = "";
  if (node) {
    const s = qNodeStats(node), id = esc(node.id);
    const scopeQids = new Set(qbScopeQuestions(node.id).map((q) => q.id));
    const openCount = qbMistakes("open").filter((m) => scopeQids.has(m.q.id)).length;
    const scopeAttempts = qb.attempts.filter((a) => {
      const tids = typeof qbAttemptTopicIds === "function" ? qbAttemptTopicIds(a) : (a.topicIds || []);
      if (tids.includes(node.id)) return true;
      // Attempt taken on an ancestor/descendant that includes this node's questions.
      return (a.items || []).some((it) => it && (it.topicId === node.id || (qb.questions.find((q) => q.id === it.id) || {}).topicId === node.id));
    });
    const lastPct = scopeAttempts.length && scopeAttempts[0].total ? Math.round((100 * scopeAttempts[0].correct) / scopeAttempts[0].total) : null;
    const bestPct = scopeAttempts.length ? Math.max(...scopeAttempts.map((a) => (a.total ? Math.round((100 * a.correct) / a.total) : 0))) : null;
    head = `<div class="q-subhead" style="--c:${col.c}">
      <div><h3>${esc(node.name)}</h3>
        <span class="eyebrow">${qPlural(s.n, "question")} ${qCountTag(node, s.n)} · ${qPlural(s.kids.length, "subtopic")} · ${qPct(s.pct)} answered${lastPct != null ? ` · Last ${lastPct}%` : ""}${bestPct != null ? ` · Best ${bestPct}%` : ""}</span>
        <div class="q-pbar wide"><i style="width:${Math.min(100, s.pct)}%"></i></div></div>
      <div class="q-subacts">
        ${qResIcon("resopen:" + id, qResCount(node.subjectId, node.id))}
        <button class="btn sm ghost" data-q="rand:${id}" ${s.n ? "" : "disabled"}>Random Quiz</button>
        <button class="btn sm ghost" data-q="setnode:${id}" ${s.n ? "" : "disabled"}>Set up exam</button>
        <button class="btn sm ghost" data-q="fightopenscope:${id}" ${openCount ? "" : "disabled"}>Fight ${openCount ? openCount : ""} open</button>
        <button class="q-link" data-q="add:${id}">Add questions</button>
        <button class="q-link" data-q="rename:${id}">Rename</button>
        <button class="q-link" data-q="deltopic:${id}">Delete</button>
      </div>
    </div>
    ${hasKids ? `<div class="seg q-ntabs"><button data-q="ntab:sub" class="${tab === "sub" ? "on" : ""}">Subtopics (${kids.length})</button><button data-q="ntab:q" class="${tab === "q" ? "on" : ""}">All Questions (${s.n})</button></div>` : ""}`;
  } else {
    head = `<div class="q-subhead" style="--c:${col.c}">
      <div><h3>${esc(subj.name)}</h3><span class="eyebrow">${qPlural(kids.length, "topic")} · ${qPlural(qbSubjectQuestions(subj.id).length, "question")}</span></div>
      <div class="q-subacts">${qResIcon("res", qResCount(subj.id, null))}</div>
    </div>`;
  }
  const body = tab === "q" && node
    ? qNodeQuestions(node, col)
    : `<div class="q-ngrid">${kids.map(qNodeCard).join("") || `<div class="q-empty">${node
      ? `No subtopics in ${esc(node.name)} yet. Add the first one below, or open All Questions to paste here.`
      : `No topics in ${esc(subj.name)} yet. Add the first topic below, then paste questions or nest subtopics inside it.`}</div>`}</div>`;
  return `${qCrumb(subj)}${head}${body}
  <div class="q-newtopic">
    <input id="qNewTopic" placeholder="${node ? `New subtopic inside ${esc(node.name)}` : "New topic"}" maxlength="120" autocomplete="off" />
    <button class="btn sm" data-q="newtopic">${node ? "Add subtopic" : "Add topic"}</button>
  </div>`;
}
function qTopicRow(t, col) {
  const st = qbTopicStats(t.id), on = qui.sel.includes(t.id), id = esc(t.id);
  return `<div class="q-topic ${on ? "on" : ""}" style="--c:${col.c}">
    <button class="q-chk" data-q="tog:${id}" aria-pressed="${on}" aria-label="Select ${esc(t.name)}"><span class="bx"><svg viewBox="0 0 30 30"><path d="M6 17l7 7L25 5"/></svg></span></button>
    <div class="q-tmain">
      <button class="q-tname" data-q="tog:${id}">${esc(t.name)}</button>
      <span class="q-tmeta">${qPlural(st.n, "question")}${st.acc != null ? ` · ${st.acc}% correct so far` : ""}</span>
    </div>
    <div class="q-tacts">
      <button class="q-link" data-q="add:${id}">Add</button>
      <button class="q-link" data-q="manage:${id}">Manage</button>
      <button class="q-link" data-q="rename:${id}">Rename</button>
      <button class="q-link" data-q="deltopic:${id}">Delete</button>
    </div>
  </div>`;
}
function qLibrary() {
  if (!qbSubject(qui.subj)) qui.subj = qb.subjects[0] ? qb.subjects[0].id : null;
  const subj = qbSubject(qui.subj);
  const col = qColor(qui.subj);
  const selQ = qbScopeQuestions(qui.sel).length;
  const act = qb.active;
  const resume = act ? `
    <div class="q-resume">
      <div><span class="eyebrow">Exam in progress</span><b>${act.items.filter((x) => x.pick != null).length} of ${act.items.length} answered</b></div>
      <div class="q-btns"><button class="btn sm" data-q="resume">Resume</button><button class="btn sm ghost" data-q="discard">Discard</button></div>
    </div>` : "";
  const tabs = qb.subjects.map((s) => `<button data-q="subj:${esc(s.id)}" class="${s.id === qui.subj ? "on" : ""}">${esc(s.name)}</button>`).join("");
  const hist = qb.attempts.slice(0, 6).map((a) => {
    const d = new Date(a.date);
    return `<div class="q-hist-wrap"><button class="q-hist" data-q="review:${esc(a.id)}">
      <span class="d">${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}<small>${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</small></span>
      <span class="t">${esc(a.topicIds.map(qTopicName).join(" + "))}<small>${a.mode === "practice" ? "Practice" : "Exam"} · ${qFmt(a.secs)}</small></span>
      <span class="s">${a.correct}/${a.total}<small>${a.total ? Math.round((100 * a.correct) / a.total) : 0}%</small></span>
    </button><button class="btn sm ghost" data-q="retake:${esc(a.id)}:all">Retake</button></div>`;
  }).join("");

  // Same card grid for every subject (Job Solution, Math, English, IT, custom).
  const bodyMain = `${subj ? qTreeLibrary(subj, col) : `<div class="q-empty">No subjects. Add one to begin.</div>`}
  ${qb.questions.length ? "" : `
  <div class="q-start">
    <span class="eyebrow">How it works</span>
    <ol><li>Add a topic (for example Percentage).</li><li>Open it and press <b>Add questions</b>, or nest subtopics first.</li><li>Use All Questions / Random Quiz / Set up exam on a card.</li></ol>
  </div>`}
  ${hist ? `<section class="q-section"><div class="eyebrow">Recent attempts</div><div class="q-hists">${hist}</div></section>` : ""}
  ${qui.sel.length ? `
  <div class="q-bar">
    <span><b>${qPlural(qui.sel.length, "subtopic")}</b> selected · <b>${qPlural(selQ, "question")}</b></span>
    <span class="q-bar-r"><button class="q-link inv" data-q="clear">Clear</button><button class="btn" data-q="setup" ${selQ ? "" : "disabled"}>Set up exam</button></span>
  </div>` : ""}`;

  const tabs2 = `<div class="toolbar" style="margin-top:12px"><div class="seg">
    <button data-q="etab:library" class="${qui.etab === "library" ? "on" : ""}">Library</button>
    <button data-q="etab:progress" class="${qui.etab === "progress" ? "on" : ""}">Progress</button>
  </div></div>`;

  return `
  ${qLibraryBackBar()}
  <div class="sec-head">
    <h2>The <em>Exam</em></h2>
  </div>
  ${resume}
  <div class="toolbar">
    <div class="seg">${tabs}</div>
    <button class="btn sm ghost" data-q="addsubj">+ Subject</button>
    <div class="legend q-legend-res">
      ${qResIcon("res", qui.nodeId ? qResCount(qui.subj, qui.nodeId) : qResCount(qui.subj, null))}
      <button class="btn sm" data-q="addq">Add questions</button>
      <button class="btn sm ghost" data-q="bank">Questions Management</button>
    </div>
  </div>
  ${tabs2}
  ${qui.etab === "progress" ? qProgress() : bodyMain}`;
}

/* ---------- SETUP ---------- */
function qSeg(key, opts) {
  const cur = String(qui.setup[key] === true ? "1" : qui.setup[key] === false ? "0" : qui.setup[key]);
  return `<div class="seg">${opts.map(([v, l]) => `<button data-q="set:${key}:${v}" class="${String(v) === cur ? "on" : ""}">${l}</button>`).join("")}</div>`;
}
function qSetup() {
  const st = qui.setup, pc = qbPoolCounts(qui.sel);
  const avail = st.filter === "unseen" ? pc.unseen : st.filter === "wrong" ? pc.wrong : pc.all;
  const n = st.count ? Math.min(st.count, avail) : avail;
  const chips = qui.sel.map((id) => { const t = qbTopic(id); return `<span class="q-chip" style="--c:${qColor(t ? t.subjectId : "").c}">${esc(qTopicName(id))} <small>${qbQuestionsOf(id).length}</small></span>`; }).join("");
  const row = (title, hint, ctl) => `<div class="q-srow"><div><b>${title}</b><span>${hint}</span></div>${ctl}</div>`;
  return `
  ${qBackBar("Back to library")}
  <div class="sec-head">
    <h2>Set up the <em>paper</em></h2>
    <p class="lede">Questions from every ticked subtopic are pooled into one paper.</p>
  </div>
  <div class="q-chips">${chips}</div>
  <div class="q-setup">
    ${row("Mode", "Exam shows the score at the end. Practice shows the answer after each question.", qSeg("mode", [["exam", "Exam"], ["practice", "Practice"]]))}
    ${row("Questions", `${avail} available with this filter.`, qSeg("count", [[20, "20"], [30, "30"], [50, "50"], [0, "All"]]))}
    ${row("Which questions", `All ${pc.all} · never seen ${pc.unseen} · last time wrong ${pc.wrong}`, qSeg("filter", [["all", "All"], ["unseen", "Unseen"], ["wrong", "Wrong before"]]))}
    ${row("Time limit", "The paper is submitted automatically when time runs out.", qSeg("mins", [[0, "Off"], [10, "10 min"], [20, "20 min"], [30, "30 min"], [60, "60 min"]]))}
    ${row("Shuffle questions", "Random order instead of the order you added them.", qSeg("shuffleQ", [[0, "Off"], [1, "On"]]))}
    ${row("Shuffle options", "Mixes A to D so you learn the answer, not the position.", qSeg("shuffleO", [[0, "Off"], [1, "On"]]))}
  </div>
  <div class="q-foot">
    <button class="btn" data-q="start" ${n ? "" : "disabled"}>Start with ${qPlural(n, "question")}</button>
  </div>`;
}

/* ---------- RUNNER ---------- */
function qRun() {
  const s = qb.active, n = s.items.length, it = s.items[s.cur];
  const practice = s.mode === "practice", locked = practice && it.pick != null;
  const answered = s.items.filter((x) => x.pick != null).length;
  const timer = s.endAt ? qFmt((s.endAt - Date.now()) / 1000) : qFmt((Date.now() - s.startedAt) / 1000);
  const topics = [...new Set(s.items.map((x) => qTopicName(x.topicId)))].join(" + ");
  const opts = it.opts.map((o, j) => {
    let cls = "";
    if (locked) { if (j === it.ans) cls = "right"; else if (j === it.pick) cls = "wrong"; }
    else if (it.pick === j) cls = "sel";
    return `<button class="q-opt ${cls}" data-q="pick:${j}" ${locked ? "disabled" : ""}><span class="k">${qL(j)}</span><span class="t">${esc(o)}</span></button>`;
  }).join("");
  const fb = locked ? `<div class="q-fb ${it.pick === it.ans ? "ok" : "bad"}"><b>${it.pick === it.ans ? "Correct." : `Not quite. The answer is ${qL(it.ans)}.`}</b>${it.exp ? `<p>${esc(it.exp)}</p>` : ""}</div>` : "";
  const pal = s.items.map((x, i) => {
    let c = "";
    if (practice && x.pick != null) c = x.pick === x.ans ? "right" : "wrong"; else if (x.pick != null) c = "done";
    return `<button class="q-pn ${c} ${i === s.cur ? "cur" : ""} ${x.flag ? "flg" : ""}" data-q="goto:${i}" aria-label="Question ${i + 1}">${i + 1}</button>`;
  }).join("");
  const last = s.cur === n - 1;
  return `
  <div class="q-top">
    <div><span class="eyebrow">${practice ? "Practice" : "Exam"} · ${esc(topics)}</span><div class="q-prog">Question <b>${s.cur + 1}</b> of ${n} <small>· ${answered} answered</small></div></div>
    <div class="q-top-r"><span class="q-timer" id="qTimer">${timer}</span><button class="btn sm" data-q="submit">Submit</button></div>
  </div>
  <div class="q-run">
    <div class="q-card">
      <div class="q-qno">${qPad2(s.cur + 1)}</div>
      <p class="q-text">${qText(it.q)}</p>
      <div class="q-opts">${opts}</div>
      ${fb}
      <div class="q-nav">
        <button class="btn ghost" data-q="prev" ${s.cur === 0 ? "disabled" : ""}>Previous</button>
        <button class="btn ghost ${it.flag ? "flagged" : ""}" data-q="flag">${it.flag ? "Marked for review" : "Mark for review"}</button>
        ${last ? `<button class="btn" data-q="submit">Submit</button>` : `<button class="btn" data-q="next">Next</button>`}
      </div>
      <p class="q-keys">Keys: A to D answer · arrows move · F marks for review</p>
    </div>
    <aside class="q-side">
      <div class="eyebrow">Questions</div>
      <div class="q-pal">${pal}</div>
      <div class="q-leg"><span><i class="done"></i>Answered</span><span><i class="flg"></i>For review</span><span><i class="cur"></i>Here</span></div>
    </aside>
  </div>`;
}
const qPad2 = (n) => String(n).padStart(2, "0");

let qTickH = null;
function qTick() {
  const s = qb.active;
  if (!s) { clearInterval(qTickH); qTickH = null; return; }
  const el = document.getElementById("qTimer");
  if (s.endAt) {
    const left = Math.ceil((s.endAt - Date.now()) / 1000);
    if (el) { el.textContent = qFmt(Math.max(0, left)); el.classList.toggle("low", left <= 60); }
    if (left <= 0) qFinishRun(true);
  } else if (el) el.textContent = qFmt((Date.now() - s.startedAt) / 1000);
}
function qEnsureTick() { if (qb.active && !qTickH) qTickH = setInterval(qTick, 1000); }
function qFinishRun(auto) {
  if (!qb.active) return;
  qui.result = qbFinish(qb.active);
  qui.rf = "all";
  qui.screen = "result";
  if (qTickH) { clearInterval(qTickH); qTickH = null; }
  if (auto) qFlash("Time is up. Your paper was submitted.");
  renderExam();
  window.scrollTo({ top: 0 });
}
function qPick(j) {
  const s = qb.active; if (!s) return;
  const it = s.items[s.cur];
  if (!it || j >= it.opts.length) return;
  if (s.mode === "practice" && it.pick != null) return;
  it.pick = it.pick === j ? null : j;
  qbSave(true); renderExam();
}
function qGoto(i) {
  const s = qb.active; if (!s) return;
  s.cur = Math.max(0, Math.min(s.items.length - 1, i));
  qbSave(true); renderExam();
}
function qFlag() {
  const s = qb.active; if (!s) return;
  s.items[s.cur].flag = !s.items[s.cur].flag;
  qbSave(true); renderExam();
}
function qSubmit() {
  const s = qb.active; if (!s) return;
  const left = s.items.filter((x) => x.pick == null).length;
  const fl = s.items.filter((x) => x.flag).length;
  const msg = left || fl ? `${left ? qPlural(left, "question") + " unanswered" : ""}${left && fl ? " and " : ""}${fl ? qPlural(fl, "question") + " marked for review" : ""}. Submit anyway?` : "Submit your paper?";
  if (confirm(msg)) qFinishRun(false);
}

/* ---------- RESULT ---------- */
function qReviewItem(it, i) {
  const isPeeked = it.pick == null && !!it.peeked;
  const status = it.pick == null ? (isPeeked ? "peeked" : "skip") : it.pick === it.ans ? "right" : "wrong";
  const label = status === "right" ? "Correct" : status === "wrong" ? "Wrong" : status === "peeked" ? "Peeked" : "Skipped";
  const st = qb.stats[it.id];
  const open = qbIsOpen(st);
  const addMistake = !open && (it.pick == null || isPeeked || it.pick === it.ans);
  return `<article class="q-rv ${status}">
    <header><span class="no">${qPad2(i + 1)}</span><span class="q-st ${status}">${label}</span>${it.flag ? `<span class="q-st flg">For review</span>` : ""}<span class="tp">${esc(qTopicName(it.topicId))}</span></header>
    <p class="qt">${qText(it.q)}</p>
    <ol class="q-ro">${it.opts.map((o, j) => {
      const tag = j === it.ans && j === it.pick ? "Correct, your answer" : j === it.ans ? (isPeeked ? "Correct (peeked)" : "Correct") : j === it.pick ? "Your answer" : "";
      return `<li class="${j === it.ans ? "ok" : ""} ${j === it.pick && j !== it.ans ? "bad" : ""}"><span class="k">${qL(j)}</span><span class="t">${esc(o)}</span><em>${tag}</em></li>`;
    }).join("")}</ol>
    ${it.exp ? `<div class="q-exp"><span class="eyebrow">Explanation</span><p>${esc(it.exp)}</p></div>` : ""}
    ${addMistake ? `<div class="q-rv-add"><button class="btn sm ghost" type="button" data-q="addmistake:${it.id}">Add to Fallback</button></div>` : ""}
  </article>`;
}
function qPctAttempt(a) { return a && a.total ? Math.round((100 * a.correct) / a.total) : 0; }
function qFmtMarks(m) {
  if (m == null) return "—";
  const v = Math.round(m * 100) / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
function qAttemptSubject(a) {
  return typeof qbAttemptSubjectId === "function" ? qbAttemptSubjectId(a) : null;
}
function qAttemptInSubjectProgress(a, subjectId) {
  if (typeof qbAttemptMatchesProgressScope === "function") return qbAttemptMatchesProgressScope(a, subjectId);
  if (typeof qbAttemptMatchesProgressSubject === "function") return qbAttemptMatchesProgressSubject(a, subjectId);
  if (!subjectId || subjectId === "all") return true;
  return qAttemptSubject(a) === subjectId;
}
function qProgScopeLabel(scope) {
  if (!scope || scope === "all") return "All subjects";
  if (scope.indexOf("job:") === 0) return `Job Solution → ${scope.slice(4)}`;
  const s = qbSubject(scope);
  return s ? s.name : "this subject";
}
function qProgCounts() {
  const all = qb.attempts || [];
  const count = (scope) => all.filter((a) => qAttemptInSubjectProgress(a, scope)).length;
  const job = typeof qbJobSubject === "function" ? qbJobSubject() : qbSubject("job");
  const branches = job
    ? qbKids(job.id, null).map((t) => ({ id: `job:${t.name}`, name: t.name, n: count(`job:${t.name}`) }))
    : [];
  return {
    all: all.length,
    bySubj: qb.subjects.map((s) => ({ id: s.id, name: s.name, n: count(s.id) })),
    branches,
  };
}
function qAttemptGroups(attempts) {
  const by = new Map();
  (attempts || qb.attempts).forEach((a) => {
    const root = a.retakeOf || `scope:${(a.topicIds || []).slice().sort().join(",")}`;
    if (!by.has(root)) by.set(root, []);
    by.get(root).push(a);
  });
  return [...by.entries()].map(([key, items]) => {
    const chain = items.slice().sort((x, y) => (x.date || 0) - (y.date || 0));
    const last = chain[chain.length - 1];
    return { key, chain, last };
  }).sort((a, b) => (b.last.date || 0) - (a.last.date || 0));
}
function qTrendSvg(attempts) {
  const w = 280; const h = 64; const p = 8;
  if (!attempts.length) return "";
  const pts = attempts.map((a, i) => {
    const x = attempts.length === 1 ? w / 2 : p + (i * (w - p * 2)) / (attempts.length - 1);
    const y = p + (1 - (qPctAttempt(a) / 100)) * (h - p * 2);
    return { x, y, pct: qPctAttempt(a) };
  });
  return `<svg class="q-trend" viewBox="0 0 ${w} ${h}" role="img" aria-label="Score trend">
    <polyline points="${pts.map((pt) => `${pt.x},${pt.y}`).join(" ")}" fill="none" stroke="var(--ink)" stroke-width="2" />
    ${pts.map((pt) => `<circle cx="${pt.x}" cy="${pt.y}" r="2.4" fill="var(--red)" />`).join("")}
  </svg>`;
}
function qProgress() {
  const scope = qui.progScope || "all";
  const scopeLabel = qProgScopeLabel(scope);
  const counts = qProgCounts();
  const sugSubj = (!scope || scope === "all") ? null
    : scope.indexOf("job:") === 0 ? (typeof qbJobSubject === "function" && qbJobSubject() ? qbJobSubject().id : "job")
      : scope;
  const atts = (qb.attempts || []).filter((a) => qAttemptInSubjectProgress(a, scope));
  const groups = qAttemptGroups(atts);
  const sug = qbSuggestions(sugSubj);
  const acrossNote = scope === "all"
    ? "Across every paper you submitted"
    : `Across ${scopeLabel}`;
  const now = Date.now();
  const day7 = now - 7 * 24 * 3600 * 1000;
  const recent = atts.filter((a) => (a.date || 0) >= day7);
  const avg = atts.length ? Math.round(atts.reduce((s, a) => s + qPctAttempt(a), 0) / atts.length) : 0;
  const recentAvg = recent.length ? Math.round(recent.reduce((s, a) => s + qPctAttempt(a), 0) / recent.length) : null;
  const split = sug.timeSplit || { weak: 35, mistakes: 25, newTopics: 40 };
  const jobSelected = scope === "job" || String(scope).indexOf("job:") === 0;
  const filterRow = `<div class="q-prog-filters">
    <div class="eyebrow">Show attempts from</div>
    <div class="seg q-prog-seg">
      <button type="button" data-q="progscope:all" class="${scope === "all" ? "on" : ""}">All${counts.all ? ` (${counts.all})` : ""}</button>
      ${counts.bySubj.map((s) => {
        const on = scope === s.id || (s.id === "job" && jobSelected);
        return `<button type="button" data-q="progscope:${esc(s.id)}" class="${on ? "on" : ""}">${esc(s.name)}${s.n ? ` (${s.n})` : ""}</button>`;
      }).join("")}
    </div>
    ${jobSelected && counts.branches.length ? `<div class="q-prog-branch-wrap">
      <div class="eyebrow">Inside Job Solution</div>
      <div class="seg q-prog-seg q-prog-branches">
        <button type="button" data-q="progscope:job" class="${scope === "job" ? "on" : ""}">All topics</button>
        ${counts.branches.map((b) => `<button type="button" data-q="progscope:${esc(b.id)}" class="${scope === b.id ? "on" : ""}">${esc(b.name)}${b.n ? ` (${b.n})` : ""}</button>`).join("")}
      </div>
    </div>` : ""}
  </div>`;
  const emptyHint = counts.all && !atts.length
    ? `<div class="q-empty">No attempts in <b>${esc(scopeLabel)}</b>. <button class="q-link" data-q="progscope:all">Show all ${counts.all} attempt${counts.all === 1 ? "" : "s"}</button></div>`
    : `<div class="q-empty">No attempts yet. Open a topic, answer questions, and press <b>Submit</b> to save a report here.</div>`;
  const exportBtn = `<div class="q-prog-export">
    <button type="button" class="btn sm ghost" data-q="exportattempts">Export reports (JSON)</button>
    <button type="button" class="btn sm" data-q="reportpdfall" ${atts.length ? "" : "disabled"}>Export all as PDF</button>
  </div>`;
  return `<section class="q-section" style="margin-top:0">
    ${filterRow}
    ${exportBtn}
    <div class="stats q-bank-stats">
      <div class="stat"><span class="eyebrow">Attempts</span><b>${atts.length}</b><p>${groups.length} paper group${groups.length === 1 ? "" : "s"}</p></div>
      <div class="stat"><span class="eyebrow">Average score</span><b>${atts.length ? `${avg}<small>%</small>` : "—"}</b><p>${esc(acrossNote)}</p></div>
      <div class="stat"><span class="eyebrow">Last 7 days</span><b>${recentAvg == null ? "—" : `${recentAvg}%`}</b><p>${recent.length} attempt${recent.length === 1 ? "" : "s"}</p></div>
    </div>
    <div class="q-sugs ${qui.focusOpen ? "open" : "closed"}">
      <button type="button" class="q-sugs-toggle" data-q="focusToggle" aria-expanded="${qui.focusOpen ? "true" : "false"}">
        <span class="q-sugs-toggle-main">
          <span class="eyebrow">Focus today</span>
          <span class="q-split" aria-hidden="true"><i style="width:${split.weak}%"></i><i style="width:${split.mistakes}%"></i><i style="width:${split.newTopics}%"></i></span>
        </span>
        <span class="q-sugs-chevron" aria-hidden="true">${qui.focusOpen ? "−" : "+"}</span>
      </button>
      <div class="q-sugs-body"${qui.focusOpen ? "" : " hidden"}>
        <p class="meta">Time split suggestion: ${split.weak}% weakest topic, ${split.mistakes}% mistakes, ${split.newTopics}% new/untouched.</p>
        <div class="q-sug-list">${(sug.list || []).map((s) => `<article class="q-sug">
          <b>${esc(s.title)}</b><p>${esc(s.reason)}</p>
          ${s.action && s.action.kind === "topic-practice" ? `<button class="btn sm ghost" data-q="sugtopic:${esc(s.action.topicId)}">Start topic</button>` : ""}
          ${s.action && s.action.kind === "drill-open" ? `<button class="btn sm ghost" data-q="sugopen">Drill open mistakes</button>` : ""}
          ${s.action && s.action.kind === "retake-latest" ? `<button class="btn sm ghost" data-q="sugretake">Retake latest</button>` : ""}
        </article>`).join("") || `<p class="meta">Take a few attempts to unlock suggestions.</p>`}</div>
      </div>
    </div>
    <div class="q-groups">${groups.map((g) => {
    const openScope = (() => {
      const ids = new Set();
      g.chain.forEach((a) => (a.items || []).forEach((it) => ids.add(it.id)));
      return qbMistakes("open").filter((m) => ids.has(m.q.id)).length;
    })();
    const fixed = (() => {
      const ids = new Set();
      g.chain.forEach((a) => (a.items || []).forEach((it) => ids.add(it.id)));
      return [...ids].filter((id) => {
        const st = qb.stats[id];
        return st && (st.wrong || 0) > 0 && st.mastered;
      }).length;
    })();
    const subjTag = qAttemptSubject(g.last);
    const subj = subjTag ? qbSubject(subjTag) : null;
    return `<article class="q-group">
      <header>
        <div><h4>${esc((g.last.topicIds || []).map(qTopicName).join(" + ") || "Mixed")}</h4><span class="eyebrow">${subj ? `${esc(subj.name)} · ` : ""}${g.chain.length} attempt${g.chain.length === 1 ? "" : "s"} · ${openScope} open · ${fixed} fixed</span></div>
        <button class="btn sm ghost" data-q="retake:${esc(g.last.id)}:all">Retake</button>
      </header>
      ${qTrendSvg(g.chain)}
      <div class="q-at-rows">${g.chain.slice().reverse().map((a, idx, arr) => {
        const prev = arr[idx + 1];
        const delta = prev ? (qPctAttempt(a) - qPctAttempt(prev)) : null;
        const synced = window.Sync && typeof Sync.isAttemptSynced === "function" && Sync.isAttemptSynced(a.id);
        const syncLabel = synced ? "Synced" : "On this device only";
        return `<div class="q-at-row-wrap">
          <button class="q-at-row" data-q="review:${esc(a.id)}" title="Open full result report · ${syncLabel}">
            <span>${new Date(a.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</span>
            <span>${qPctAttempt(a)}%</span>
            <span>${qFmtMarks(a.marks)}</span>
            <span>${a.wrong || 0}/${a.skipped || 0}</span>
            <span>${qFmt(a.secs || 0)}</span>
            <span>${delta == null ? "—" : delta > 0 ? `+${delta}` : String(delta)}</span>
            <span class="q-sync-tag ${synced ? "ok" : "local"}">${synced ? "Synced" : "Local"}</span>
          </button>
          <button type="button" class="btn sm ghost" data-q="reportpdf:${esc(a.id)}" title="Download PDF report">PDF</button>
        </div>`;
      }).join("")}</div>
    </article>`;
  }).join("") || emptyHint}</div>
  </section>`;
}
function qResult() {
  const a = qui.result;
  let items = a.items || [];
  // Compact attempts store only pick/ans; hydrate q text + options for review.
  const needsHydrate = a.compact || items.some((it) => !Array.isArray(it.opts) || it.q == null);
  if (needsHydrate) {
    const qMap = new Map(qb.questions.map((q) => [q.id, q]));
    items = items.map((it) => {
      const q = qMap.get(it.id);
      if (!q) return it;
      return { ...it, q: q.q, opts: q.opts, exp: q.exp || "", topicId: it.topicId || q.topicId };
    });
  }
  items = items.map((it) => ({ ...it, peeked: !!it.peeked }));
  const neg = typeof a.neg === "number" ? a.neg : 0;
  const sc = qbScore(items, neg);
  const redo = items.filter((x) => x.pick != null && x.pick !== x.ans).length;
  const f = qui.rf;
  const peekedN = items.filter((it) => it.pick == null && !!it.peeked).length;
  const skippedN = items.filter((it) => it.pick == null && !it.peeked).length;
  const flaggedN = items.filter((it) => !!it.flag).length;
  const wrongN = items.filter((it) => it.pick != null && it.pick !== it.ans).length;
  const list = items.map((it, i) => ({ it, i })).filter(({ it }) =>
    f === "wrong" ? it.pick != null && it.pick !== it.ans
      : f === "peeked" ? !!it.peeked
        : f === "skip" ? it.pick == null && !it.peeked
          : f === "flag" ? it.flag
            : true);
  const bars = Object.keys(sc.byTopic).map((tid) => {
    const b = sc.byTopic[tid];
    return `<div class="q-bt"><span class="nm">${esc(qTopicName(tid))}</span><span class="bar"><i style="width:${b.total ? (100 * b.correct) / b.total : 0}%"></i></span><span class="v">${b.correct}/${b.total}</span></div>`;
  }).join("");
  const tabCounts = {
    all: items.length,
    wrong: wrongN,
    skip: skippedN,
    peeked: peekedN,
    flag: flaggedN,
  };
  const seg = [["all", "All"], ["wrong", "Wrong"], ["skip", "Skipped"], ["peeked", "Peeked"], ["flag", "For review"]]
    .map(([k, l]) => {
      const n = tabCounts[k] || 0;
      const label = n ? `${l} (${n})` : l;
      return `<button data-q="rf:${k}" class="${f === k ? "on" : ""}${k === "flag" ? " q-rf-review" : ""}">${label}</button>`;
    }).join("");

  const secs = a.secs || 0;
  const pace = sc.total ? Math.round(secs / sc.total) : 0;
  const prev = qbPrevAttempt(a.topicIds, a.id);
  const prevPct = prev && prev.total ? Math.round((100 * prev.correct) / prev.total) : null;
  const delta = prevPct == null ? null : sc.pct - prevPct;
  const newOpen = a.newOpen || 0;
  const fightIds = items.filter((it) => it.pick != null && it.pick !== it.ans).map((it) => it.id);
  const markedIds = items.filter((it) => !!it.flag).map((it) => it.id);
  const ord = qbAttemptOrdinal(a);
  const atLine = ord.total > 1 ? ` · Attempt ${ord.index} of ${ord.total}` : "";
  const synced = window.Sync && typeof Sync.isAttemptSynced === "function" && Sync.isAttemptSynced(a.id);
  const syncNote = synced
    ? `<p class="meta q-sync-note ok">Report saved · Synced to cloud</p>`
    : `<p class="meta q-sync-note local">Report saved on this device${window.Sync && Sync.configured && Sync.configured() && Sync.user ? " · uploading…" : " · sign in to sync across browsers"}</p>`;
  const emptyMsg = f === "flag"
    ? "No questions marked for review in this paper."
    : "Nothing in this filter.";
  return `
  ${qBackBar("Back to list")}
  <div class="sec-head">
    <h2>The <em>result</em></h2>
    <p class="lede">${new Date(a.date).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · ${a.mode === "practice" ? "Practice" : "Exam"} · ${qFmt(secs)}${atLine}</p>
  </div>
  ${syncNote}
  ${prevPct == null ? "" : `<p class="meta" style="margin:-10px 0 18px">Previous attempt ${prevPct}%, now ${sc.pct}%${delta === 0 ? "" : delta > 0 ? ` (+${delta})` : ` (${delta})`}</p>`}
  ${newOpen ? `<div class="q-flash" style="margin:-10px 0 24px">+${newOpen} new mistake${newOpen === 1 ? "" : "s"} added to Fallback</div>` : ""}
  <div class="q-resulthead">
    <div class="q-score">${sc.correct}<small>/ ${sc.total}</small></div>
    <dl class="dl">
      <div class="row"><dt class="eyebrow">Percent</dt><dd>${sc.pct}<small>%</small></dd></div>
      <div class="row"><dt class="eyebrow">Marks</dt><dd>${qFmtMarks(sc.marks)}${sc.neg ? `<small> −${sc.neg}/wrong</small>` : "<small> (no penalty)</small>"}</dd></div>
      <div class="row"><dt class="eyebrow">Wrong</dt><dd>${sc.wrong}</dd></div>
      <div class="row"><dt class="eyebrow">Skipped</dt><dd>${skippedN}</dd></div>
      <div class="row"><dt class="eyebrow">Peeked</dt><dd>${peekedN}</dd></div>
      <div class="row"><dt class="eyebrow">Pace</dt><dd>${pace}<small>s/q</small></dd></div>
    </dl>
  </div>
  <div class="q-bts">${bars}</div>
  <div class="q-foot left">
    <button class="btn" data-q="retry" ${redo ? "" : "disabled"}>Retry ${redo ? qPlural(redo, "missed question") : "wrong only"}</button>
    <button class="btn ghost" data-q="retake:${esc(a.id)}:all">Retake full paper</button>
    <button class="btn ghost" data-q="retake:${esc(a.id)}:wrong">Retake wrong + skipped</button>
    <button class="btn ghost" data-q="reportpdf">Download PDF</button>
    ${newOpen ? `<button class="btn ghost" type="button" data-view="arena">Go to Fallback (${qbOpenCount()} open)</button>` : ""}
    ${fightIds.length ? `<button class="btn" type="button" data-q="fightattempt">Fight these now</button>` : ""}
  </div>
  <div class="toolbar q-rf-bar" style="margin-top:36px">
    <div class="seg">${seg}</div>
    ${f === "flag" && markedIds.length ? `<button class="btn sm ghost" data-q="retrymarked">Retry marked questions</button>` : ""}
  </div>
  <div class="q-reviews">${list.length ? list.map(({ it, i }) => qReviewItem(it, i)).join("") : `<div class="q-empty">${emptyMsg}</div>`}</div>`;
}

/* ---------- IMPORTER ---------- */
function qImpAnalyze() {
  const im = qui.imp;
  const topicId = im.topicId && im.topicId !== "__new__" ? im.topicId : null;
  const items = qbParse(im.text, im.key);
  qbMarkDuplicates(items, topicId);
  items.forEach((it) => {
    const f = im.fix[qbNorm(it.q)];
    if (f !== undefined && f < it.opts.length) { it.ans = f; qbValidate(it); it.fixed = true; }
  });
  const save = items.filter((it) => it.ok && (!it.dup || im.keepDup));
  return {
    items, save,
    ready: items.filter((it) => it.ok && !it.dup).length,
    bad: items.filter((it) => !it.ok).length,
    dup: items.filter((it) => it.ok && it.dup).length,
  };
}
function qPreviewHTML() {
  const im = qui.imp;
  if (!im.text.trim()) return `<div class="q-pv-empty">The preview appears here as you paste.</div>`;
  const a = qImpAnalyze();
  if (!a.items.length) return `<div class="q-pv-empty">Nothing recognised yet. Each question needs options like <b>A) text</b> and an <b>Ans: B</b> line, or paste an answer key below.</div>`;
  const shown = a.items.slice(0, 300);
  return `
  <div class="q-pv-head">
    <div><b>${a.items.length}</b> found · <b>${a.ready}</b> ready${a.bad ? ` · <span class="r">${a.bad} need attention</span>` : ""}${a.dup ? ` · ${a.dup} duplicate` : ""}</div>
    ${a.dup ? `<label class="q-check"><input type="checkbox" data-qin="imp.keepDup" ${im.keepDup ? "checked" : ""}> Keep duplicates</label>` : ""}
    <button class="btn" data-q="impsave" ${a.save.length ? "" : "disabled"}>Save ${qPlural(a.save.length, "question")}</button>
  </div>
  ${a.bad ? `<p class="q-pv-tip">Tip: click an option on a flagged card to mark it as the correct answer.</p>` : ""}
  <div class="q-pvs">${shown.map((it, i) => {
    const cls = !it.ok ? "bad" : it.dup ? "dup" : "ok";
    const status = !it.ok ? it.issues.join(" · ") : it.dup ? "Duplicate" : it.fixed ? "Ready (answer set by you)" : "Ready";
    return `<article class="q-pv ${cls}">
      <header><span class="no">${it.num != null ? it.num : i + 1}</span><span class="st">${esc(status)}</span></header>
      <p class="qt">${qText(it.q) || "<em>(no question text)</em>"}</p>
      <ol>${it.opts.map((o, j) => `<li><button type="button" class="${j === it.ans ? "ok" : ""}" data-q="fix:${i}:${j}" title="Mark as correct answer"><span class="k">${qL(j)}</span><span class="t">${esc(o) || "<em>(empty)</em>"}</span></button></li>`).join("")}</ol>
      ${it.exp ? `<p class="ex">${esc(it.exp)}</p>` : ""}
    </article>`;
  }).join("")}${a.items.length > shown.length ? `<p class="q-pv-tip">Showing the first ${shown.length}. All ${a.items.length} are checked when you save.</p>` : ""}</div>`;
}
let qPvTimer = null;
function qPreviewRefresh() {
  const el = document.getElementById("qPreview");
  if (el) el.innerHTML = qPreviewHTML();
}
function qPreviewSoon() { clearTimeout(qPvTimer); qPvTimer = setTimeout(qPreviewRefresh, 140); }
function qImport() {
  const im = qui.imp;
  if (!qb.subjects.length) return `${qBackBar("Back to library")}<div class="q-empty">Add a subject first.</div>`;
  if (!qbSubject(im.subjectId)) im.subjectId = qbSubject(qui.subj) ? qui.subj : qb.subjects[0].id;
  const topics = qbTopicsOf(im.subjectId);
  if (im.topicId !== "__new__" && !topics.some((t) => t.id === im.topicId)) im.topicId = topics[0] ? topics[0].id : "__new__";
  const isNew = im.topicId === "__new__";
  return `
  ${qBackBar("Back to library")}
  <div class="sec-head">
    <h2>Add <em>questions</em></h2>
    <p class="lede">Paste plain text. Each question is a block with options and an answer line. Check the preview, then save.</p>
  </div>
  <div class="q-imp">
    <div class="q-imp-in">
      <div class="q-pick">
        <label class="field"><span class="eyebrow">Subject</span><select data-qin="imp.subjectId">${qb.subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === im.subjectId ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
        <label class="field"><span class="eyebrow">Subtopic</span><select data-qin="imp.topicId">${topics.map((t) => `<option value="${esc(t.id)}" ${t.id === im.topicId ? "selected" : ""}>${esc(qTopicLabel(t))}</option>`).join("")}<option value="__new__" ${isNew ? "selected" : ""}>+ New subtopic…</option></select></label>
      </div>
      ${isNew ? `<label class="field"><span class="eyebrow">New subtopic name</span><input id="qNewName" data-qin="imp.newTopic" value="${esc(im.newTopic)}" placeholder="e.g. Percentage" maxlength="80" autocomplete="off" /></label>` : ""}
      <label class="field"><span class="eyebrow">Questions</span>
        <textarea id="qText" class="q-ta" data-qin="imp.text" spellcheck="false" placeholder="1. Question text&#10;A) option&#10;B) option&#10;C) option&#10;D) option&#10;Ans: B&#10;Exp: optional explanation">${esc(im.text)}</textarea>
      </label>
      <div class="q-keybar">
        <button type="button" class="q-link" data-q="keytoggle">${im.keyOpen ? "Hide answer key" : "Add a separate answer key"}</button>
        <button type="button" class="q-link" data-q="example">Insert example</button>
        <button type="button" class="q-link" data-q="impclear">Clear</button>
      </div>
      ${im.keyOpen ? `<label class="field"><span class="eyebrow">Answer key (optional)</span><textarea id="qKey" class="q-ta short" data-qin="imp.key" spellcheck="false" placeholder="1-B 2-C 3-A 4-D&#10;or one per line: 1. B">${esc(im.key)}</textarea></label>` : ""}
      <details class="q-help">
        <summary>Paste format guide</summary>
        <pre>1. Question text
A) option
B) option
C) option
D) option
Ans: B
Exp: optional explanation

2. Options can sit on one line
A) one  B) two  C) three  D) four
Ans: C</pre>
        <ul>
          <li>Numbers: <code>1.</code> <code>1)</code> <code>Q1.</code> or none at all, with a blank line between questions.</li>
          <li>Option labels: <code>A)</code> <code>(a)</code> <code>a.</code> or Bengali <code>ক) খ) গ) ঘ)</code>. Use letters, not 1 to 4.</li>
          <li>Answer: <code>Ans: B</code>, <code>Answer: B</code>, <code>উত্তর: খ</code>, or the option text itself.</li>
          <li>Answers in a PDF key at the end? Use "Add a separate answer key" and paste <code>1-B 2-C 3-A</code>.</li>
        </ul>
      </details>
    </div>
    <div class="q-imp-out" id="qPreview"></div>
  </div>`;
}

/* ---------- MANAGE ---------- */
function qBank() {
  const b = qui.bank;
  if (!qbSubject(b.subj)) b.subj = qb.subjects[0] ? qb.subjects[0].id : null;
  if (b.topicId && !qbTopic(b.topicId)) b.topicId = null;
  const total = qb.questions.length;
  const noExp = qb.questions.filter((q) => !(q.exp || "").trim()).length;
  const tabs = qb.subjects.map((s) => `<button data-q="banksubj:${esc(s.id)}" class="${s.id === b.subj ? "on" : ""}">${esc(s.name)}</button>`).join("");
  const topics = b.subj ? qbTopicsOf(b.subj) : [];
  const topic = b.topicId ? qbTopic(b.topicId) : null;
  let list = topic
    ? qbQuestionsOf(topic.id)
    : b.filter === "noexp"
      ? (typeof qbSortQuestions === "function" ? qbSortQuestions(qb.questions.filter((q) => !(q.exp || "").trim())) : qb.questions.filter((q) => !(q.exp || "").trim()))
      : [];
  if (topic && b.filter === "noexp") list = list.filter((q) => !(q.exp || "").trim());
  const col = qColor(topic ? topic.subjectId : b.subj);
  const filt = [["all", "All"], ["noexp", "Missing explanation"]]
    .map(([k, l]) => `<button data-q="bankf:${k}" class="${b.filter === k ? "on" : ""}">${l}${k === "noexp" && noExp ? ` (${noExp})` : ""}</button>`).join("");

  const bankDupIds = topic && typeof qbParentDupIds === "function" ? qbParentDupIds(topic.id) : new Set();
  const rows = list.map((q, i) => {
    if (qui.manage.editing === q.id) return `<article class="q-mrow"><div class="no">${qPad2(i + 1)}</div>${qEditForm(q)}</article>`;
    const t = qbTopic(q.topicId), s = t && qbSubject(t.subjectId);
    const st = qb.stats[q.id];
    const miss = !(q.exp || "").trim();
    const isDup = bankDupIds.has(q.id);
    return `<article class="q-mrow ${miss ? "miss-exp" : ""}${isDup ? " qnq-dup" : ""}">
      <div class="no">${qPad2(i + 1)}${isDup ? `<span class="q-dup-mark" title="Also in a subtopic">D</span>` : ""}</div>
      <div class="body">
        <p class="qt">${qText(q.q)}</p>
        <ol class="q-ro">${q.opts.map((o, j) => `<li class="${j === q.ans ? "ok" : ""}"><span class="k">${qL(j)}</span><span class="t">${esc(o)}</span></li>`).join("")}</ol>
        ${q.exp ? `<p class="ex">${esc(q.exp)}</p>` : `<p class="ex miss">No explanation yet.</p>`}
        <span class="q-tmeta">${topic ? "" : `${esc(s ? s.name : "")} · ${esc(t ? t.name : "")} · `}${st && st.seen ? `Seen ${st.seen}× · ${st.right || 0} right, ${st.wrong || 0} wrong` : "Not attempted yet"}</span>
      </div>
      <div class="q-tacts"><button class="q-link" data-q="editq:${esc(q.id)}">${miss ? "Add explanation" : "Edit"}</button><button class="q-link" data-q="delq:${esc(q.id)}">Delete</button></div>
    </article>`;
  }).join("");

  return `
  ${qBackBar("Back to Exam")}
  <div class="sec-head">
    <h2>Questions <em>Management</em></h2>
    <p class="lede">Backup the bank, browse every question, and fill in explanations. The Exam tab stays for picking a paper and sitting it.</p>
  </div>
  <div class="toolbar">
    <button class="btn sm" data-q="addq">Add questions</button>
  </div>
  <div class="stats q-bank-stats">
    <div class="stat"><span class="eyebrow">Questions</span><b>${total}</b><p>${qPlural(qb.topics.length, "subtopic")} across ${qPlural(qb.subjects.length, "subject")}</p></div>
    <div class="stat"><span class="eyebrow">With explanation</span><b>${total - noExp}</b><p>${total ? Math.round((100 * (total - noExp)) / total) : 0}% of the bank</p></div>
    <div class="stat"><span class="eyebrow">Missing explanation</span><b>${noExp}</b><p>${noExp ? "Add them below — they help after a wrong answer" : "Every question has one"}</p></div>
  </div>
  <section class="q-section q-backup">
    <div class="eyebrow">Backup</div>
    <p class="meta">Questions live in this browser only. Export a file now and then, and import it on another device.</p>
    <div class="q-btns">
      <button class="btn sm ghost" data-q="export">Export JSON</button>
      <button class="btn sm ghost" data-q="impfile:merge">Import (merge)</button>
      <button class="btn sm ghost" data-q="impfile:replace">Import (replace all)</button>
      <input type="file" id="qFile" accept=".json,application/json" hidden />
    </div>
  </section>
  <section class="q-section">
    <div class="eyebrow">Browse and edit</div>
    <div class="toolbar" style="margin-top:14px">
      <div class="seg">${tabs || `<span class="meta">No subjects yet.</span>`}</div>
      <div class="seg">${filt}</div>
    </div>
    ${b.filter === "noexp" && !topic ? `
      <div class="q-mlist" style="margin-top:8px">${list.length ? rows : `<div class="q-empty">Every question already has an explanation.</div>`}</div>
    ` : `
      <div class="q-topics" style="margin-top:8px">
        ${topics.length ? topics.map((t) => {
          const n = qbQuestionsOf(t.id).length;
          const miss = qbQuestionsOf(t.id).filter((q) => !(q.exp || "").trim()).length;
          const on = b.topicId === t.id;
          return `<div class="q-topic ${on ? "on" : ""}" style="--c:${qColor(t.subjectId).c};margin-left:${Math.min(4, qbDepth(t)) * 18}px">
            <button class="q-chk" data-q="banktopic:${esc(t.id)}" aria-pressed="${on}" aria-label="Show ${esc(t.name)}"><span class="bx"><svg viewBox="0 0 30 30"><path d="M6 17l7 7L25 5"/></svg></span></button>
            <div class="q-tmain">
              <button class="q-tname" data-q="banktopic:${esc(t.id)}">${esc(t.name)}</button>
              <span class="q-tmeta">${qPlural(n, "question")}${miss ? ` · ${miss} missing explanation` : ""}</span>
            </div>
            <div class="q-tacts">
              <button class="q-link" data-q="add:${esc(t.id)}">Add</button>
              <button class="q-link" data-q="manage:${esc(t.id)}">Open</button>
            </div>
          </div>`;
        }).join("") : `<div class="q-empty">No subtopics in this subject yet.</div>`}
      </div>
      ${topic ? `
        <div class="q-subhead" style="--c:${col.c};margin-top:28px">
          <div><h3>${esc(topic.name)}</h3><span class="eyebrow">${qPlural(list.length, "question")}${b.filter === "noexp" ? " without explanation" : ""}</span></div>
          <div class="q-subacts">
            <button class="btn sm ghost" data-q="copytext">Copy as text</button>
            <button class="btn sm ghost" data-q="dltext">Download .txt</button>
          </div>
        </div>
        <div class="q-mlist" style="--c:${col.c}">${list.length ? rows : `<div class="q-empty">${b.filter === "noexp" ? "All questions in this subtopic have explanations." : "No questions yet."}</div>`}</div>
      ` : `<p class="meta" style="margin-top:18px">Pick a subtopic to edit its questions, or switch to <b>Missing explanation</b> to work through the gaps.</p>`}
    `}
  </section>`;
}

function qEditForm(q) {
  const n = Math.max(4, q.opts.length);
  return `<div class="q-edit">
    <label class="field"><span class="eyebrow">Question</span><textarea id="eqQ" class="q-ta short">${esc(q.q)}</textarea></label>
    ${Array.from({ length: n }, (_, j) => `<label class="field q-eo"><span class="eyebrow">${qL(j)}</span><input id="eqO${j}" value="${esc(q.opts[j] || "")}" /></label>`).join("")}
    <label class="field"><span class="eyebrow">Correct answer</span><select id="eqA">${Array.from({ length: n }, (_, j) => `<option value="${j}" ${j === q.ans ? "selected" : ""}>${qL(j)}</option>`).join("")}</select></label>
    <label class="field"><span class="eyebrow">Explanation</span><textarea id="eqE" class="q-ta short">${esc(q.exp || "")}</textarea></label>
    <div class="q-btns" style="margin-top:16px"><button class="btn sm" data-q="saveq:${esc(q.id)}">Save</button><button class="btn sm ghost" data-q="cancelq">Cancel</button></div>
  </div>`;
}
function qManage() {
  const t = qbTopic(qui.manage.topicId), s = qbSubject(t.subjectId), list = qbQuestionsOf(t.id);
  const col = qColor(t.subjectId);
  const manageDupIds = typeof qbParentDupIds === "function" ? qbParentDupIds(t.id) : new Set();
  return `
  ${qBackBar(qui.manage.from === "bank" ? "Back to Questions Management" : "Back to library")}
  <div class="sec-head">
    <h2>${esc(t.name)}</h2>
    <p class="lede">${esc(s ? s.name : "")} · ${qPlural(list.length, "question")}. Edit or delete here. Copy as text to share or re-paste later.</p>
  </div>
  <div class="toolbar">
    <button class="btn sm" data-q="add:${esc(t.id)}">Add questions</button>
    <button class="btn sm ghost" data-q="copytext" ${list.length ? "" : "disabled"}>Copy as text</button>
    <button class="btn sm ghost" data-q="dltext" ${list.length ? "" : "disabled"}>Download .txt</button>
  </div>
  <div class="q-mlist" style="--c:${col.c}">
    ${list.length ? list.map((q, i) => {
      if (qui.manage.editing === q.id) return `<article class="q-mrow"><div class="no">${qPad2(i + 1)}</div>${qEditForm(q)}</article>`;
      const st = qb.stats[q.id];
      const isDup = manageDupIds.has(q.id);
      return `<article class="q-mrow${isDup ? " qnq-dup" : ""}">
        <div class="no">${qPad2(i + 1)}${isDup ? `<span class="q-dup-mark" title="Also in a subtopic">D</span>` : ""}</div>
        <div class="body">
          <p class="qt">${qText(q.q)}</p>
          <ol class="q-ro">${q.opts.map((o, j) => `<li class="${j === q.ans ? "ok" : ""}"><span class="k">${qL(j)}</span><span class="t">${esc(o)}</span></li>`).join("")}</ol>
          ${q.exp ? `<p class="ex">${esc(q.exp)}</p>` : ""}
          <span class="q-tmeta">${st && st.seen ? `Seen ${st.seen}× · ${st.right || 0} right, ${st.wrong || 0} wrong` : "Not attempted yet"}</span>
        </div>
        <div class="q-tacts"><button class="q-link" data-q="editq:${esc(q.id)}">Edit</button><button class="q-link" data-q="delq:${esc(q.id)}">Delete</button></div>
      </article>`;
    }).join("") : `<div class="q-empty">No questions yet. Press Add questions to paste some.</div>`}
  </div>`;
}

/* ---------- render ---------- */
function renderExam() {
  const el = document.getElementById("view-exam");
  if (!el) return;
  qui.sel = qui.sel.filter((id) => qbTopic(id));
  if (qui.screen === "run" && !qb.active) qui.screen = "library";
  if (qui.screen === "result" && !qui.result) qui.screen = "library";
  if (qui.screen === "manage" && !qbTopic(qui.manage.topicId)) qui.screen = qui.manage.from === "bank" ? "bank" : "library";
  if (qui.screen === "setup" && !qui.sel.length) qui.screen = "library";
  const scr = qui.screen;
  let body = "";
  try {
    body = scr === "setup" ? qSetup() : scr === "run" ? qRun() : scr === "result" ? qResult() : scr === "import" ? qImport() : scr === "manage" ? qManage() : scr === "bank" ? qBank() : qLibrary();
  } catch (err) {
    console.error("Exam screen render failed:", err);
    qui.screen = "library";
    body = `
    <div class="sec-head">
      <h2>Something went <em>wrong</em></h2>
      <p class="lede">This screen could not be shown. Your submitted attempt is saved in Progress.</p>
    </div>
    <div class="q-foot left"><button class="btn" data-q="back">Back to library</button></div>`;
  }
  const flash = qui.flash ? `<div class="q-flash ${qui.flashBad ? "bad" : ""}" role="status">${esc(qui.flash)}</div>` : "";
  const warn = qbSaveFailed ? `<div class="q-flash bad">The browser could not save (storage full or blocked). Export a backup now.</div>` : "";
  el.innerHTML = flash + warn + body;
  if (qui.screen === "import") qPreviewRefresh();
  if (qb.active) qEnsureTick();
}

/* ---------- events ---------- */
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-q]");
  if (!t || !t.closest("#view-exam")) return;
  qui.flash = ""; qui.flashBad = false;
  const parts = t.dataset.q.split(":"), a = parts[0], before = qui.screen, im = qui.imp;
  const beforeNav = JSON.stringify(qNavSnap());
  switch (a) {
    case "etab":
      qui.etab = parts[1] === "progress" ? "progress" : "library";
      if (qui.etab === "progress" && !qui.progScope) qui.progScope = "all";
      break;
    case "progscope":
      // Scopes may contain colons (e.g. job:IT) — join the remainder.
      qui.progScope = parts.slice(1).join(":") || "all";
      break;
    case "focusToggle":
      qui.focusOpen = !qui.focusOpen;
      break;
    case "subj":
      qui.subj = parts[1];
      qui.nodeId = null;
      qui.qpage = 0;
      // Keep Progress filter in sync when switching subjects from the top bar.
      if (qui.etab === "progress") qui.progScope = parts[1] || "all";
      break;
    case "res": {
      const tid = qui.nodeId || null;
      const sid = tid ? ((qbTopic(tid) || {}).subjectId || qui.subj) : qui.subj;
      if (!sid) break;
      qResOpenDialog(sid, tid);
      return;
    }
    case "resopen": {
      const tid = parts[1] || null;
      if (tid) {
        const tp = qbTopic(tid);
        if (!tp) break;
        qResOpenDialog(tp.subjectId, tp.id);
      } else if (qui.subj) {
        qResOpenDialog(qui.subj, null);
      }
      return;
    }
    case "node": {
      const tp = parts[1] ? qbTopic(parts[1]) : null;
      qui.nodeId = tp ? tp.id : null; qui.qpage = 0;
      qui.ntab = tp && !qbChildren(tp.id).length ? "q" : "sub";
      break;
    }
    case "nodeq": { const tp = qbTopic(parts[1]); if (!tp) break; qui.nodeId = tp.id; qui.ntab = "q"; qui.qpage = 0; break; }
    case "nodesub": { const tp = qbTopic(parts[1]); if (!tp) break; qui.nodeId = tp.id; qui.ntab = "sub"; qui.qpage = 0; break; }
    case "ntab": qui.ntab = parts[1] === "q" ? "q" : "sub"; qui.qpage = 0; break;
    case "qpage": qui.qpage = Math.max(0, +parts[1] || 0); break;
    case "qnq-pick": {
      /* user clicks an option — toggle selection, no reveal yet */
      const qid = parts[1], j = parseInt(parts[2], 10);
      if (!qid || isNaN(j)) break;
      /* don't allow pick changes after submit */
      if (qnqSt.submitted) return;
      qbBrowseEnsure(qnqSt.nodeId);
      // Keep local picks pointer on the persisted browse object.
      if (qnqSt.picks !== qb.browse.picks) qnqSt.picks = qb.browse.picks;
      const pickedNext = qnqSt.picks[qid] === j ? null : j;
      if (typeof pickedNext === "number") qnqSt.picks[qid] = pickedNext;
      else delete qnqSt.picks[qid];

      // If the user answers (pick set), it is no longer "peeked".
      if (qb.browse.peeked) {
        if (typeof pickedNext === "number") delete qb.browse.peeked[qid];
        else if (qnqSt.revealed.has(qid)) qb.browse.peeked[qid] = true;
      }
      qbSave(true);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      if (art) {
        art.classList.toggle("qnq-answered", typeof pickedNext === "number");
        art.querySelectorAll(".q-ro li").forEach((li, idx) => {
          li.classList.toggle("picked", idx === pickedNext);
        });
        const meta = art.querySelector(".q-tmeta");
        if (meta && typeof pickedNext === "number") meta.textContent = "Answered this session";
      }
      qnqRefreshBar();
      return;
    }
    case "qnq-flag": {
      const qid = parts[1]; if (!qid) break;
      if (qnqSt.submitted) return;
      qbBrowseEnsure(qnqSt.nodeId);
      const on = !qb.browse.flags[qid];
      if (on) qb.browse.flags[qid] = true;
      else delete qb.browse.flags[qid];
      qbSave(true);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      if (art) {
        art.classList.toggle("qnq-flagged", on);
        const btn = art.querySelector(".q-flag-btn");
        if (btn) {
          btn.classList.toggle("on", on);
          btn.textContent = on ? "For review ✦" : "Mark for review";
        }
        const no = art.querySelector(".no");
        if (no) {
          let mark = no.querySelector(".q-flag-mark");
          if (on && !mark) {
            mark = document.createElement("span");
            mark.className = "q-flag-mark";
            mark.title = "Marked for review";
            mark.textContent = "✦";
            no.appendChild(mark);
          } else if (!on && mark) mark.remove();
        }
      }
      qnqRefreshBar();
      return;
    }
    case "qnq-neg": {
      const v = parseFloat(parts[1]);
      if (!qb.browse) qbBrowseEnsure(qnqSt.nodeId);
      if (![0, 0.25, 0.5].includes(v)) break;
      qb.browse.neg = v;
      qbSave(true);
      const negWrap = document.querySelector("#view-exam .qt-neg .seg");
      if (negWrap) {
        negWrap.querySelectorAll("button").forEach((btn) => {
          const nv = parseFloat((btn.dataset.q || "").split(":")[1]);
          btn.classList.toggle("on", nv === v);
        });
        return;
      }
      break;
    }
    case "qnq-clear": {
      if (!qb.browse) qbBrowseEnsure(qnqSt.nodeId);
      if (!confirm("Clear all answers for this test?")) return;
      qb.browse.picks = {};
      qb.browse.flags = {};
      qb.browse.peeked = {};
      qb.browse.startedAt = Date.now();
      qbSave(true);
      qnqSt.picks = qb.browse.picks;
      qnqSt.revealed.clear();
      qnqSt.explained.clear();
      qnqSt.expEdit.clear();
      qnqSt.submitted = false;
      qui.qpage = 0;
      break;
    }
    case "qnq-jump": {
      const qid = parts[1] || "";
      const page = Math.max(0, +parts[2] || 0);
      qui.qpage = page;
      if (!qid) break;
      setTimeout(() => {
        const el = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
      break;
    }
    case "qnq-reveal": {
      /* reveal answer for a single question — no full re-render, do it in DOM */
      const qid = parts[1]; if (!qid) break;
      qnqSt.revealed.add(qid);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      if (art) {
        const q = qbQuestionsOf(qnqSt.nodeId).find((x) => x.id === qid);
        if (q) {
          const picked = qnqSt.picks[qid];
          const hasPick = typeof picked === "number";
          if (qb.browse && qb.browse.peeked) {
            if (!hasPick) qb.browse.peeked[qid] = true;
            else delete qb.browse.peeked[qid];
            qbSave(true);
          }
          art.querySelectorAll(".q-ro li").forEach((li, j) => {
            li.classList.remove("ok", "picked");
            if (j === q.ans) li.classList.add("ok");
            else if (hasPick && j === picked) li.classList.add("picked");
          });
        }
        const revBtn = art.querySelector(".q-reveal-btn");
        if (revBtn) {
          revBtn.textContent = "Hide Answer";
          revBtn.classList.add("active");
          revBtn.dataset.q = `qnq-hide:${qid}`;
        }
      }
      qnqRefreshBar();
      return;
    }
    case "qnq-hide": {
      /* hide the revealed answer again */
      const qid = parts[1]; if (!qid) break;
      qnqSt.revealed.delete(qid);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      if (art) {
        const picked = qnqSt.picks[qid];
        const hasPick = typeof picked === "number";
        art.querySelectorAll(".q-ro li").forEach((li, j) => {
          li.classList.remove("ok");
          if (hasPick && j === picked) li.classList.add("picked");
          else li.classList.remove("picked");
        });
        const hideBtn = art.querySelector(".q-reveal-btn");
        if (hideBtn) {
          hideBtn.textContent = "Reveal Answer";
          hideBtn.classList.remove("active");
          hideBtn.dataset.q = `qnq-reveal:${qid}`;
        }
      }
      return;
    }
    case "qnq-explain": {
      const qid = parts[1]; if (!qid) break;
      const isShown = qnqSt.explained.has(qid);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      const q = qb.questions.find((x) => x.id === qid);
      if (isShown) {
        qnqSt.explained.delete(qid);
        qnqSt.expEdit.delete(qid);
        if (art) {
          const panel = art.querySelector(".q-exp");
          if (panel) panel.remove();
          const orphan = art.querySelector(".body > .ex");
          if (orphan) orphan.remove();
          const btn = art.querySelector(".q-explain-btn");
          if (btn) btn.classList.remove("active");
        }
      } else if (q) {
        qnqSt.explained.add(qid);
        const hasExp = !!(q.exp || "").trim();
        if (!hasExp) qnqSt.expEdit.add(qid);
        else qnqSt.expEdit.delete(qid);
        qnqPatchExpPanel(art, q, qnqSt.expEdit.has(qid));
        const ta = document.getElementById("qnqE-" + qid);
        if (ta) ta.focus();
      }
      return; /* skip renderExam */
    }
    case "qnq-expedit": {
      const qid = parts[1]; if (!qid) break;
      const q = qb.questions.find((x) => x.id === qid); if (!q) break;
      qnqSt.explained.add(qid);
      qnqSt.expEdit.add(qid);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      qnqPatchExpPanel(art, q, true);
      const ta = document.getElementById("qnqE-" + qid);
      if (ta) ta.focus();
      return;
    }
    case "qnq-expcancel": {
      const qid = parts[1]; if (!qid) break;
      const q = qb.questions.find((x) => x.id === qid); if (!q) break;
      qnqSt.expEdit.delete(qid);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      const hasExp = !!(q.exp || "").trim();
      if (!hasExp) {
        qnqSt.explained.delete(qid);
        if (art) {
          const panel = art.querySelector(".q-exp");
          if (panel) panel.remove();
          const btn = art.querySelector(".q-explain-btn");
          if (btn) { btn.classList.remove("active"); btn.classList.remove("has-exp"); }
        }
      } else {
        qnqSt.explained.add(qid);
        qnqPatchExpPanel(art, q, false);
      }
      return;
    }
    case "qnq-expsave": {
      const qid = parts[1]; if (!qid) break;
      const q = qb.questions.find((x) => x.id === qid); if (!q) break;
      const ta = document.getElementById("qnqE-" + qid);
      const exp = ta ? ta.value.trim() : "";
      qbUpdateQuestion(q.id, { exp });
      qnqSt.expEdit.delete(qid);
      qnqSt.explained.add(qid);
      const art = document.querySelector(`[data-qid="${CSS.escape(qid)}"]`);
      qnqPatchExpPanel(art, q, false);
      return;
    }
    case "qnq-submit": {
      // Score the entire subtopic scope (not only the current page) and record the attempt so
      // qb.stats + Fallback mistakes get updated.
      const topicId = qnqSt.nodeId;
      const scope = topicId ? qbQuestionsOf(topicId) : [];
      if (!topicId || !scope.length) break;

      const b = qb.browse || null;
      const now = Date.now();
      const startedAt = b && b.startedAt ? b.startedAt : now;
      const neg = b && typeof b.neg === "number" ? b.neg : 0;
      const items = scope.map((q) => {
        const rawPick = qnqSt.picks[q.id];
        const pick = typeof rawPick === "number" ? rawPick : null;
        const peeked = !!(b && b.peeked && b.peeked[q.id]);
        const flag = !!(b && b.flags && b.flags[q.id]);
        return {
          id: q.id,
          topicId: q.topicId,
          q: q.q,
          opts: q.opts,
          ans: q.ans,
          exp: q.exp || "",
          pick,
          flag,
          peeked,
        };
      });

      // Record and open result screen. Clear browse only after render succeeds,
      // so a failed result paint never leaves the list with wiped answers.
      qui.result = qbRecordAttempt({
        items,
        mode: "exam",
        topicIds: [topicId],
        startedAt,
        endAt: now,
        neg,
      });
      qui.rf = "all";
      qui.screen = "result";
      try {
        renderAll();
        qbBrowseClear();
        qnqSt.picks = {};
        qnqSt.revealed.clear();
        qnqSt.explained.clear();
        qnqSt.expEdit.clear();
      } catch (err) {
        console.error("Result render failed after submit:", err);
        // Attempt is already saved; leave in-progress picks intact for retry.
      }
      return;
    }
    case "setnode": {
      const tp = qbTopic(parts[1]); if (!tp) break;
      if (!qbQuestionsOf(tp.id).length) { qFlash("There are no questions in this scope yet.", true); break; }
      qui.sel = [tp.id]; qui.screen = "setup";
      break;
    }
    case "rand": {
      const tp = qbTopic(parts[1]); if (!tp) break;
      const n = qbQuestionsOf(tp.id).length;
      if (!n) { qFlash("There are no questions in this scope yet.", true); break; }
      const s = qbBuildSession({ topicIds: [tp.id], count: Math.min(20, n), shuffleQ: true, shuffleO: false, filter: "all", mins: 0, mode: "practice" });
      if (!s) { qFlash("No questions match.", true); break; }
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "addsubj": {
      const name = prompt("Subject name (for example Bangla, GK, ICT)");
      if (name === null) return;
      const id = qbAddSubject(name);
      if (!id) qFlash("Enter a subject name.", true); else qui.subj = id;
      break;
    }
    case "delsubj": if (confirm("Delete this empty subject?")) { qbDeleteSubject(parts[1]); qui.subj = null; } else return; break;
    case "tog": { const i = qui.sel.indexOf(parts[1]); if (i >= 0) qui.sel.splice(i, 1); else qui.sel.push(parts[1]); break; }
    case "selall": qbTopicsOf(qui.subj).forEach((tp) => { if (!qui.sel.includes(tp.id)) qui.sel.push(tp.id); }); break;
    case "clear": qui.sel = []; break;
    case "newtopic": {
      const inp = document.getElementById("qNewTopic");
      const id = qbAddTopic(qui.subj, inp ? inp.value : "", qui.nodeId || null);
      if (!id) qFlash("Type a subtopic name first.", true); else qFlash("Subtopic added. Press Add on it to paste questions.");
      break;
    }
    case "rename": {
      const tp = qbTopic(parts[1]); if (!tp) break;
      const name = prompt("Rename subtopic", tp.name);
      if (name === null) return;
      if (!qbRenameTopic(tp.id, name)) qFlash("The name cannot be empty.", true);
      break;
    }
    case "deltopic": {
      const tp = qbTopic(parts[1]); if (!tp) break;
      const n = qbQuestionsOf(tp.id).length, k = qbDescIds(tp.id).length - 1;
      if (!confirm(`Delete "${tp.name}"${k ? `, its ${qPlural(k, "subtopic")}` : ""}${n ? ` and ${qPlural(n, "question")}` : ""}? This cannot be undone.`)) return;
      const up = qbPid(tp) ? tp.parentId : null;
      qbDeleteTopic(tp.id);
      if (qui.nodeId && !qbTopic(qui.nodeId)) { qui.nodeId = up; qui.ntab = "sub"; }
      break;
    }
    case "add": {
      const tp = qbTopic(parts[1]); if (!tp) break;
      im.subjectId = tp.subjectId; im.topicId = tp.id; qui.screen = "import";
      break;
    }
    case "addq": im.subjectId = qui.subj || ""; im.topicId = ""; qui.screen = "import"; break;
    case "manage":
      qui.manage = { topicId: parts[1], editing: null, from: qui.screen === "bank" ? "bank" : "library" };
      qui.screen = "manage";
      break;
    case "bank":
      qui.bank.subj = qui.subj || (qb.subjects[0] && qb.subjects[0].id);
      qui.manage.editing = null;
      qui.screen = "bank";
      break;
    case "banksubj": qui.bank.subj = parts[1]; qui.bank.topicId = null; qui.manage.editing = null; break;
    case "banktopic":
      qui.bank.topicId = qui.bank.topicId === parts[1] ? null : parts[1];
      qui.manage.editing = null;
      if (qui.bank.topicId) {
        const tp = qbTopic(qui.bank.topicId);
        if (tp) { qui.bank.subj = tp.subjectId; qui.manage.topicId = tp.id; }
      }
      break;
    case "bankf": qui.bank.filter = parts[1]; qui.manage.editing = null; break;
    case "back":
    case "back2list":
      if (qTryHistoryBack()) return;
      qBackLocal();
      break;
    case "newexam": qui.screen = "library"; break;
    case "fightattempt": {
      const a = qui.result;
      if (!a) break;
      const wrongIds = (a.items || []).filter((it) => it.pick != null && it.pick !== it.ans).map((it) => it.id);
      if (!wrongIds.length) { qFlash("No wrong answers found for this attempt.", true); break; }
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      const s = qbBuildSession({
        topicIds: a.topicIds || [],
        onlyIds: wrongIds,
        count: 0,
        shuffleQ: true,
        shuffleO: true,
        mins: 0,
        mode: "practice",
      });
      if (!s) { qFlash("Those questions no longer exist in the bank.", true); break; }
      qb.active = s;
      qbSave(true);
      qEnsureTick();
      qui.screen = "run";
      qui.rf = "all";
      setView("exam");
      renderAll();
      return;
    }
    case "fightopenscope": {
      const nodeId = parts[1];
      if (!nodeId) break;
      const scopeQids = new Set(qbScopeQuestions(nodeId).map((q) => q.id));
      const open = qbMistakes("open").filter((m) => scopeQids.has(m.q.id));
      if (!open.length) { qFlash("No open mistakes in this subtopic right now.", true); break; }
      open.sort((a, b) => (b.st.wrong - a.st.wrong) || (a.lastWrong - b.lastWrong));
      const pick = open.slice(0, 25);
      const ids = pick.map((m) => m.q.id);
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      const s = qbBuildSession({
        topicIds: [nodeId],
        onlyIds: ids,
        count: 0,
        shuffleQ: true,
        shuffleO: true,
        mins: 0,
        mode: "practice",
      });
      if (!s) { qFlash("Those questions no longer exist in the bank.", true); break; }
      qb.active = s;
      qbSave(true);
      qEnsureTick();
      qui.screen = "run";
      qui.rf = "all";
      setView("exam");
      renderAll();
      return;
    }
    case "addmistake": {
      const qid = parts[1];
      if (!qid) break;
      qbMarkMistake(qid);
      qui.flash = "Added to Fallback.";
      qui.flashBad = false;
      renderAll();
      return;
    }
    case "setup": {
      const n = qbScopeQuestions(qui.sel).length;
      if (!n) { qFlash("Tick a subtopic that has questions.", true); break; }
      qui.screen = "setup";
      break;
    }
    case "set": {
      const k = parts[1], v = parts[2];
      if (k === "shuffleQ" || k === "shuffleO") qui.setup[k] = v === "1";
      else if (k === "count" || k === "mins") qui.setup[k] = +v;
      else qui.setup[k] = v;
      break;
    }
    case "start": {
      const st = qui.setup;
      const s = qbBuildSession({ topicIds: qui.sel, count: st.count, shuffleQ: st.shuffleQ, shuffleO: st.shuffleO, filter: st.filter, mins: st.mins, mode: st.mode });
      if (!s) { qFlash("No questions match these settings.", true); break; }
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "resume": qui.screen = "run"; qEnsureTick(); break;
    case "discard": if (!confirm("Discard the exam in progress? Your answers will be lost.")) return; qb.active = null; qbSave(true); break;
    case "pick": qPick(+parts[1]); return;
    case "goto": qGoto(+parts[1]); return;
    case "prev": qGoto(qb.active.cur - 1); return;
    case "next": qGoto(qb.active.cur + 1); return;
    case "flag": qFlag(); return;
    case "submit": qSubmit(); return;
    case "rf": qui.rf = parts[1]; break;
    case "review": {
      const att = qb.attempts.find((x) => x.id === parts[1]);
      if (!att) break;
      qui.result = att; qui.rf = "all"; qui.screen = "result";
      break;
    }
    case "retake": {
      const att = qb.attempts.find((x) => x.id === parts[1]);
      if (!att) break;
      const mode = parts[2] === "wrong" ? "wrong" : "all";
      const misses = new Set((att.items || []).filter((it) => it.pick == null || it.pick !== it.ans).map((it) => it.id));
      const ids = (att.items || []).map((it) => it.id).filter((id) => mode === "all" || misses.has(id));
      const s = qbBuildSession({
        topicIds: att.topicIds || [],
        onlyIds: ids,
        count: 0,
        shuffleQ: false,
        shuffleO: false,
        mins: 0,
        mode: att.mode || "exam",
      });
      if (!s) { qFlash("Those questions no longer exist in the bank.", true); break; }
      s.neg = typeof att.neg === "number" ? att.neg : 0;
      s.retakeOf = att.retakeOf || att.id;
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "sugtopic": {
      const tp = qbTopic(parts[1]); if (!tp) break;
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      const s = qbBuildSession({
        topicIds: [tp.id],
        count: Math.min(20, qbQuestionsOf(tp.id).length),
        shuffleQ: true,
        shuffleO: true,
        mins: 0,
        mode: "practice",
      });
      if (!s) { qFlash("No questions in this topic.", true); break; }
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "sugopen": {
      let openMs = qbMistakes("open");
      const scope = qui.progScope || qui.subj;
      if (scope && scope !== "all") {
        openMs = openMs.filter((m) => {
          const topic = qbTopic(m.q.topicId);
          if (scope.indexOf("job:") === 0 && typeof qbTopicInJobBranch === "function") {
            return qbTopicInJobBranch(m.q.topicId, scope.slice(4));
          }
          if (typeof qbTopicMatchesProgressSubject === "function") {
            return qbTopicMatchesProgressSubject(topic, scope);
          }
          return topic && topic.subjectId === scope;
        });
      }
      const open = openMs.slice(0, 10).map((m) => m.q.id);
      const s = qbBuildSession({
        topicIds: [],
        onlyIds: open,
        count: 0,
        shuffleQ: true,
        shuffleO: true,
        mins: 0,
        mode: "practice",
      });
      if (!s) { qFlash("No open mistakes right now.", true); break; }
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "sugretake": {
      const latest = (qb.attempts || []).find((a) => qAttemptInSubjectProgress(a, qui.progScope || "all"));
      if (!latest) break;
      const s = qbBuildSession({
        topicIds: latest.topicIds || [],
        onlyIds: (latest.items || []).map((it) => it.id),
        count: 0,
        shuffleQ: false,
        shuffleO: false,
        mins: 0,
        mode: latest.mode || "exam",
      });
      if (!s) { qFlash("That paper is no longer available.", true); break; }
      s.neg = typeof latest.neg === "number" ? latest.neg : 0;
      s.retakeOf = latest.retakeOf || latest.id;
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "retry": {
      const at = qui.result; if (!at) break;
      const ids = at.items.filter((x) => x.pick != null && x.pick !== x.ans).map((x) => x.id);
      const s = qbBuildSession({ topicIds: at.topicIds, onlyIds: ids, count: 0, shuffleQ: qui.setup.shuffleQ, shuffleO: qui.setup.shuffleO, mins: 0, mode: at.mode });
      if (!s) { qFlash("Those questions no longer exist in the bank.", true); break; }
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "retrymarked": {
      const at = qui.result; if (!at) break;
      const ids = (at.items || []).filter((x) => !!x.flag).map((x) => x.id);
      if (!ids.length) { qFlash("No questions marked for review in this paper.", true); break; }
      const s = qbBuildSession({ topicIds: at.topicIds, onlyIds: ids, count: 0, shuffleQ: qui.setup.shuffleQ, shuffleO: qui.setup.shuffleO, mins: 0, mode: at.mode || "practice" });
      if (!s) { qFlash("Those questions no longer exist in the bank.", true); break; }
      if (qb.active && !confirm("Replace the exam that is in progress?")) return;
      qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
      break;
    }
    case "reportpdf": {
      const id = parts[1];
      const att = id ? (qb.attempts || []).find((x) => x.id === id) : qui.result;
      if (!att) { qFlash("No report to export.", true); break; }
      if (typeof qReportOpen !== "function") { qFlash("PDF report module missing.", true); break; }
      if (!qReportOpen(att)) qFlash("Allow pop-ups to save the PDF.", true);
      return;
    }
    case "reportpdfall": {
      const scope = qui.progScope || "all";
      const rows = (qb.attempts || []).filter((a) => qAttemptInSubjectProgress(a, scope));
      if (!rows.length) { qFlash("No reports in this filter.", true); break; }
      if (typeof qProgressReportOpen !== "function") { qFlash("PDF report module missing.", true); break; }
      if (!qProgressReportOpen(rows, qProgScopeLabel(scope))) qFlash("Allow pop-ups to save the PDF.", true);
      return;
    }
    case "export":
      qDownload(`bcs-question-bank-${qDay()}.json`, qbExportJSON(), "application/json");
      qFlash(`Exported ${qPlural(qb.questions.length, "question")}.`);
      break;
    case "exportattempts": {
      const rows = (qb.attempts || []).slice();
      if (!rows.length) { qFlash("No reports to export yet.", true); break; }
      const payload = JSON.stringify({
        app: "bcs-attempts",
        v: 1,
        exported: new Date().toISOString(),
        attempts: rows,
      }, null, 1);
      qDownload(`bcs-exam-reports-${qDay()}.json`, payload, "application/json");
      qFlash(`Exported ${qPlural(rows.length, "report")}.`);
      break;
    }
    case "impfile": {
      qui.impMode = parts[1];
      const f = document.getElementById("qFile");
      if (f) f.click();
      return;
    }
    case "keytoggle": im.keyOpen = !im.keyOpen; break;
    case "example": im.text = im.text.trim() ? im.text.replace(/\s+$/, "") + "\n\n" + Q_SAMPLE : Q_SAMPLE; break;
    case "impclear": im.text = ""; im.key = ""; im.fix = {}; break;
    case "fix": {
      const an = qImpAnalyze(), it = an.items[+parts[1]];
      if (it) { im.fix[qbNorm(it.q)] = +parts[2]; qPreviewRefresh(); }
      return;
    }
    case "impsave": {
      const an = qImpAnalyze();
      if (!an.save.length) { qFlash("Nothing ready to save yet.", true); break; }
      let tid = im.topicId;
      if (!tid || tid === "__new__") {
        const nm = (im.newTopic || "").trim();
        if (!nm) { qFlash("Name the new subtopic first.", true); break; }
        tid = qbAddTopic(im.subjectId, nm);
        if (!tid) { qFlash("Could not create that subtopic.", true); break; }
        im.topicId = tid; im.newTopic = "";
      }
      const n = qbAddQuestions(tid, an.save);
      const skipped = an.items.length - an.save.length;
      im.text = ""; im.key = ""; im.fix = {};
      qui.subj = im.subjectId;
      qFlash(`Saved ${qPlural(n, "question")} to "${qTopicName(tid)}".${skipped ? ` ${skipped} skipped.` : ""} Paste the next batch or go back.`);
      break;
    }
    case "editq": {
      const q = qb.questions.find((x) => x.id === parts[1]);
      if (!q) break;
      qui.manage.editing = q.id;
      qui.manage.topicId = q.topicId;
      break;
    }
    case "cancelq": qui.manage.editing = null; break;
    case "saveq": {
      const q = qb.questions.find((x) => x.id === parts[1]); if (!q) break;
      const text = document.getElementById("eqQ").value.trim();
      const ansSel = +document.getElementById("eqA").value;
      const keep = []; let newAns = -1;
      for (let j = 0; j < 5; j++) {
        const inp = document.getElementById("eqO" + j);
        const v = inp ? inp.value.trim() : "";
        if (v) { if (j === ansSel) newAns = keep.length; keep.push(v); }
      }
      if (!text) { alert("The question text cannot be empty."); return; }
      if (keep.length < 2) { alert("Keep at least two options."); return; }
      if (newAns < 0) { alert("The correct answer must be an option that has text."); return; }
      qbUpdateQuestion(q.id, { q: text, opts: keep, ans: newAns, exp: document.getElementById("eqE").value.trim() });
      qui.manage.editing = null;
      qFlash("Question updated.");
      break;
    }
    case "delq": if (!confirm("Delete this question?")) return; qbDeleteQuestion(parts[1]); qui.manage.editing = null; break;
    case "copytext": {
      const tid = qui.screen === "bank" ? qui.bank.topicId : qui.manage.topicId;
      const list = qbQuestionsOf(tid), txt = qbQuestionsToText(list);
      const done = () => { qFlash(`Copied ${qPlural(list.length, "question")} as text.`); renderExam(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => { qFlash("Copy was blocked. Use Download .txt.", true); renderExam(); });
      else { qFlash("Copy is not available here. Use Download .txt.", true); renderExam(); }
      return;
    }
    case "dltext": {
      const tid = qui.screen === "bank" ? qui.bank.topicId : qui.manage.topicId;
      const tp = qbTopic(tid);
      qDownload(`${(tp ? tp.name : "questions").replace(/[^\p{L}\p{N}]+/gu, "-")}.txt`, qbQuestionsToText(qbQuestionsOf(tid)));
      return;
    }
    default: return;
  }
  renderExam();
  if (qui.screen !== before) window.scrollTo({ top: 0 });
  if (JSON.stringify(qNavSnap()) !== beforeNav && typeof navCommit === "function") {
    navCommit({ replace: a === "back" || a === "back2list" });
  }
});

document.addEventListener("input", (e) => {
  const k = e.target.dataset && e.target.dataset.qin;
  if (!k) return;
  if (k === "imp.text") qui.imp.text = e.target.value;
  else if (k === "imp.key") qui.imp.key = e.target.value;
  else if (k === "imp.newTopic") { qui.imp.newTopic = e.target.value; return; }
  else return;
  qPreviewSoon();
});

document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.id === "qFile") {
    const f = el.files && el.files[0];
    if (!f) return;
    const mode = qui.impMode;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (mode === "replace" && !confirm("Replace everything in your question bank with this file?")) { qFlash("Import cancelled."); }
        else {
          const r = qbImportJSON(String(reader.result), mode);
          qFlash(mode === "replace" ? `Replaced the bank: ${qPlural(r.questions, "question")} in ${qPlural(r.topics, "subtopic")}.` : `Merged: ${qPlural(r.added, "new question")} added, ${r.skipped} already there.`);
          qui.sel = [];
        }
      } catch (err) { qFlash(err.message || "Import failed.", true); }
      el.value = "";
      renderExam();
    };
    reader.readAsText(f);
    return;
  }
  const k = el.dataset && el.dataset.qin;
  if (!k) return;
  const im = qui.imp;
  if (k === "imp.subjectId") { im.subjectId = el.value; const ts = qbTopicsOf(el.value); im.topicId = ts[0] ? ts[0].id : "__new__"; renderExam(); }
  else if (k === "imp.topicId") { im.topicId = el.value; renderExam(); }
  else if (k === "imp.keepDup") { im.keepDup = el.checked; qPreviewRefresh(); }
});

// Runs before the global tab shortcuts in app.js (this file loads first), so 1-5 answer questions.
document.addEventListener("keydown", (e) => {
  if (e.target && e.target.id === "qNewTopic" && e.key === "Enter") {
    const b = document.querySelector('[data-q="newtopic"]');
    if (b) b.click();
    return;
  }
  if (qui.screen !== "run" || !qb.active || typeof ui === "undefined" || ui.view !== "exam") return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const s = qb.active, k = e.key.toLowerCase();
  let handled = true;
  if (/^[a-e]$/.test(k) && k.charCodeAt(0) - 97 < s.items[s.cur].opts.length) qPick(k.charCodeAt(0) - 97);
  else if (/^[1-5]$/.test(k) && +k - 1 < s.items[s.cur].opts.length) qPick(+k - 1);
  else if (e.key === "ArrowRight" || k === "n") qGoto(s.cur + 1);
  else if (e.key === "ArrowLeft" || k === "p") qGoto(s.cur - 1);
  else if (k === "f") qFlag();
  else handled = false;
  if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
});

/* ---------- boot ---------- */
(function qBoot() {
  if (qb.active && qb.active.endAt && Date.now() >= qb.active.endAt) {
    qui.result = qbFinish(qb.active);
    qui.screen = "result";
    qFlash("Your timed exam ended while you were away. Here is the result.");
  } else if (qb.active) qEnsureTick();
})();

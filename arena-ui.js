/* Fallback: Catch-up (missed-day recovery) + Mistakes (wrong answers until mastered).
   Recovery data lives in app.js (recoveryPlan). Mistake data lives in exams.js. */

const ar = { filter: "open", sort: "hard", subj: "", topic: "", openIds: {}, flash: "", flashBad: false };
const AR_FIGHT_MAX = 25;
const AR_TAGS = { weak: "Weak", shaky: "Shaky", strong: "Strong", none: "Not enough data" };

const arDate = (ts) => (ts ? new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—");
const arTimes = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

function arScoped() {
  let list = qbMistakes(ar.filter);
  if (ar.subj) list = list.filter((m) => m.subjectId === ar.subj);
  if (ar.topic) list = list.filter((m) => m.q.topicId === ar.topic);
  const by = {
    hard: (a, b) => (b.st.wrong - a.st.wrong) || (b.lastWrong - a.lastWrong),
    new: (a, b) => b.lastWrong - a.lastWrong,
    old: (a, b) => a.lastWrong - b.lastWrong,
  }[ar.sort] || (() => 0);
  return list.sort(by);
}

function arSummary() {
  const all = qbMistakes("all");
  const open = all.filter((m) => m.open).length;
  let right = 0, wrong = 0;
  Object.keys(qb.stats).forEach((id) => { right += qb.stats[id].right || 0; wrong += qb.stats[id].wrong || 0; });
  const week = Date.now() - 7 * 864e5;
  const fresh = all.filter((m) => m.firstWrong >= week).length;
  const acc = right + wrong ? Math.round((100 * right) / (right + wrong)) : null;
  return `
  <div class="stats">
    <div class="stat"><span class="eyebrow">Open mistakes</span><b>${open}</b><p>${open ? "Each needs 3 correct answers in a row" : "Nothing to fight right now"}</p></div>
    <div class="stat"><span class="eyebrow">Mastered</span><b>${all.length - open}</b><p>Beaten three times running</p></div>
    <div class="stat"><span class="eyebrow">Accuracy</span><b>${acc == null ? "—" : `${acc}<small>%</small>`}</b><p>${right + wrong ? `${right} right of ${right + wrong} answered` : "Take an exam to start"}</p></div>
    <div class="stat"><span class="eyebrow">New this week</span><b>${fresh}</b><p>First wrong in the last 7 days</p></div>
  </div>`;
}

function arMap() {
  const rows = qbWeakness().filter((s) => s.topics.length);
  if (!rows.length) return `<div class="q-empty">Add subtopics and questions in the Exam tab, then your strong and weak areas show up here.</div>`;
  const bar = (acc, tag) => `<span class="ar-bar ${tag}"><i style="width:${acc == null ? 0 : acc}%"></i></span>`;
  const meta = (r) => `<span class="ar-acc">${r.acc == null ? "—" : `${r.acc}%`}</span><span class="ar-open">${r.open ? `${r.open} open` : "clear"}</span><span class="ar-tag ${r.tag}">${AR_TAGS[r.tag]}</span>`;
  return `<div class="ar-map">${rows.map((s) => {
    const c = qColor(s.id);
    return `
    <div class="ar-subj" style="--c:${c.c}">
      <button class="ar-row ar-head ${ar.subj === s.id && !ar.topic ? "on" : ""}" data-ar="scope:${esc(s.id)}:">
        <span class="nm"><i class="chip"></i>${esc(s.name)}</span>${bar(s.acc, s.tag)}${meta(s)}
      </button>
      ${s.topics.map((t) => `
      <button class="ar-row ar-sub ${ar.topic === t.id ? "on" : ""}" data-ar="scope:${esc(s.id)}:${esc(t.id)}">
        <span class="nm">${esc(t.name)}</span>${bar(t.acc, t.tag)}${meta(t)}
      </button>`).join("")}
    </div>`;
  }).join("")}</div>`;
}

function arCard(m) {
  const q = m.q, st = m.st, id = esc(q.id), open = !!ar.openIds[q.id];
  const c = qColor(m.subjectId);
  const dots = [0, 1, 2].map((i) => `<i class="${i < m.streak ? "on" : ""}"></i>`).join("");
  const pickText = new Set(m.picks.map((p) => p.text));
  const opts = q.opts.map((o, i) => {
    const p = m.picks.find((x) => x.text === o);
    const cls = i === q.ans ? "ok" : pickText.has(o) ? "bad" : "";
    return `<li class="${cls}"><span class="k">${qL(i)}</span><span class="t">${esc(o)}</span>${i === q.ans ? `<em>Correct</em>` : p ? `<em>You picked this ${arTimes(p.n)}</em>` : ""}</li>`;
  }).join("");
  const detail = open ? `
    <ul class="ar-opts">${opts}</ul>
    ${q.exp ? `<div class="ar-exp"><b>Explanation</b><p>${esc(q.exp)}</p></div>` : `<p class="ar-noexp">No explanation saved for this question.</p>`}
    <div class="ar-facts">
      <span>Seen <b>${st.seen || 0}</b></span><span>Wrong <b>${st.wrong || 0}</b></span><span>Right <b>${st.right || 0}</b></span>
      <span>First wrong <b>${arDate(m.firstWrong)}</b></span><span>Last wrong <b>${arDate(m.lastWrong)}</b></span>
    </div>
    <label class="ar-note"><span class="eyebrow">Why I got it wrong</span>
      <textarea data-arin="note:${id}" rows="2" placeholder="Mixed up the formula, misread the question, never learned this…">${esc(st.note || "")}</textarea></label>
    <div class="ar-acts">
      ${m.open ? `<button class="btn sm ghost" data-ar="master:${id}">Mark mastered</button>` : `<button class="btn sm ghost" data-ar="reopen:${id}">Move back to open</button>`}
      <button class="btn sm ghost" data-ar="manage:${esc(q.topicId)}">Open subtopic</button>
    </div>` : "";
  return `
  <article class="ar-card ${m.open ? "" : "done"}" style="--c:${c.c}">
    <button class="ar-top" data-ar="toggle:${id}" aria-expanded="${open}">
      <span class="ar-q">${qText(q.q)}</span>
      <span class="ar-meta"><span class="ar-where">${esc(qbSubject(m.subjectId) ? qbSubject(m.subjectId).name : "")} · ${esc(m.topic ? m.topic.name : "")}</span>
        <span class="ar-wc">Wrong ${st.wrong}×</span>${m.addedByMe ? `<span class="ar-added" title="Added from your result screen">Added by me</span>` : ""}<span class="ar-dots" title="${m.streak} of 3 correct in a row">${dots}</span></span>
    </button>
    ${detail}
  </article>`;
}

function arMistakesBody() {
  const seg = (k, list) => `<div class="seg">${list.map(([v, l]) => `<button data-ar="${k}:${v}" class="${ar[k] === v ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const list = arScoped();
  const scopeName = ar.topic ? qTopicName(ar.topic) : ar.subj ? (qbSubject(ar.subj) || {}).name : "";
  const fightN = Math.min(AR_FIGHT_MAX, qbMistakes("open").filter((m) => (!ar.subj || m.subjectId === ar.subj) && (!ar.topic || m.q.topicId === ar.topic)).length);
  return `
  ${arSummary()}
  <div class="ar-two">
    <div>
      <div class="eyebrow">Weak and strong points</div>
      <h3 class="qt">Where you stand</h3>
      ${arMap()}
      <p class="meta" style="margin-top:14px">Needs at least 5 answered questions in a subtopic before it gets a label. Weak is under 60%, Shaky is under 80% or has an open mistake.</p>
    </div>
    <div>
      <div class="eyebrow">Drill</div>
      <h3 class="qt">${scopeName ? esc(scopeName) : "All subjects"}</h3>
      <p class="meta" style="margin:10px 0 16px">${fightN ? `${qPlural(fightN, "open mistake")} in this drill${qbMistakes("open").length > AR_FIGHT_MAX && fightN === AR_FIGHT_MAX ? ", hardest first" : ""}.` : "No open mistakes here."}</p>
      <div class="q-btns">
        <button class="btn" data-ar="fight" ${fightN ? "" : "disabled"}>Fight ${fightN ? fightN : ""} open mistake${fightN === 1 ? "" : "s"}</button>
        ${ar.subj || ar.topic ? `<button class="btn ghost" data-ar="scope::">Show everything</button>` : ""}
      </div>
    </div>
  </div>
  <div class="toolbar" style="margin-top:40px">
    ${seg("filter", [["open", "Open"], ["mastered", "Mastered"], ["all", "All"]])}
    ${seg("sort", [["hard", "Hardest"], ["new", "Newest"], ["old", "Oldest"]])}
  </div>
  <div class="ar-list">${list.length ? list.map(arCard).join("") : `<div class="q-empty">${qbMistakes("all").length ? "Nothing in this view." : "No mistakes yet. Take an exam; every wrong answer lands here."}</div>`}</div>`;
}

function arFallbackTab() {
  const backlog = typeof recoveryPlan === "function" ? recoveryPlan().active.length : 0;
  if (ui.fallbackTab === "catchup" || ui.fallbackTab === "mistakes") return ui.fallbackTab;
  return backlog ? "catchup" : "mistakes";
}

function renderArena() {
  const view = document.getElementById("view-arena"); if (!view) return;
  const openMistakes = qbOpenCount();
  const catchupN = typeof recoveryPlan === "function" ? recoveryPlan().active.length : 0;
  const badgeN = openMistakes + catchupN;
  const badge = document.querySelector('.tab[data-view="arena"] em');
  if (badge) { badge.textContent = badgeN; badge.hidden = !badgeN; }

  const tab = arFallbackTab();
  const flash = ar.flash ? `<div class="q-flash ${ar.flashBad ? "bad" : ""}">${esc(ar.flash)}</div>` : "";
  ar.flash = "";

  view.innerHTML = `
  <div class="sec-head">
    <h2>Fall<em>back</em></h2>
    <p class="lede">Catch up unfinished work from missed days, and fight the questions you keep getting wrong until they stick.</p>
  </div>
  ${flash}
  <div class="toolbar">
    <div class="seg">
      <button data-ar="ftab:catchup" class="${tab === "catchup" ? "on" : ""}">Catch-up${catchupN ? ` (${catchupN})` : ""}</button>
      <button data-ar="ftab:mistakes" class="${tab === "mistakes" ? "on" : ""}">Mistakes${openMistakes ? ` (${openMistakes})` : ""}</button>
    </div>
  </div>
  ${tab === "catchup" ? recoveryPanel() : arMistakesBody()}`;
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("#view-arena [data-ar]"); if (!t) return;
  const [a, x, y] = t.dataset.ar.split(":");
  switch (a) {
    case "ftab":
      ui.fallbackTab = x === "catchup" ? "catchup" : "mistakes";
      break;
    case "filter": ar.filter = x; break;
    case "sort": ar.sort = x; break;
    case "scope": ar.subj = x || ""; ar.topic = y || ""; break;
    case "toggle": if (ar.openIds[x]) delete ar.openIds[x]; else ar.openIds[x] = true; break;
    case "master": qbMaster(x); ar.flash = "Marked as mastered."; break;
    case "reopen": qbReopen(x); ar.flash = "Moved back to open."; break;
    case "manage":
      qui.manage = { topicId: x, editing: null }; qui.screen = "manage";
      setView("exam"); renderAll(); return;
    case "fight": arFight(); return;
  }
  renderAll();
});

document.addEventListener("input", (e) => {
  const t = e.target.closest("#view-arena [data-arin]"); if (!t) return;
  const [a, id] = t.dataset.arin.split(":");
  if (a === "note") qbMistakeNote(id, t.value);
});

function arFight() {
  const open = qbMistakes("open").filter((m) => (!ar.subj || m.subjectId === ar.subj) && (!ar.topic || m.q.topicId === ar.topic));
  if (!open.length) return;
  open.sort((a, b) => (b.st.wrong - a.st.wrong) || (a.lastWrong - b.lastWrong));
  const pick = open.slice(0, AR_FIGHT_MAX);
  const s = qbBuildSession({
    topicIds: [...new Set(pick.map((m) => m.q.topicId))], onlyIds: pick.map((m) => m.q.id),
    count: 0, shuffleQ: true, shuffleO: true, mins: 0, mode: "practice",
  });
  if (!s) { ar.flash = "Those questions no longer exist."; ar.flashBad = true; renderAll(); return; }
  if (qb.active && !confirm("Replace the exam that is in progress?")) return;
  qb.active = s; qbSave(true); qEnsureTick(); qui.screen = "run";
  setView("exam"); renderAll();
}

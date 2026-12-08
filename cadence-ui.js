/* ==========================================================================
   Cadence — study planner (section 08).
   24-hour AM | PM spread (64.5% / 35.5%) with a hand-built page curl.
   No external libraries: the right page is cloned into a sheet that lifts
   off the spine in 3D, so both pages keep their different widths.
   ========================================================================== */
(function (global) {
  const D0 = 6, D1 = 23, GOAL = 360;
  const LENS = [[15, "15m"], [30, "30m"], [45, "45m"], [60, "1h"], [90, "1.5h"], [120, "2h"]];
  const PALETTE = ["#ffb35c", "#8fc7ff", "#a6e08a", "#ffe066", "#7fe0d0", "#d9a6ff"];

  const cadUi = {
    date: null,
    sub: null,
    len: 60,
    custom: "",
    anim: null,
    peel: null,
  };

  let els = null;
  let swipe = null;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

  function todayIso() {
    if (typeof isoDay === "function") return isoDay(new Date());
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function startIso() {
    if (typeof START_DATE !== "undefined" && START_DATE) {
      if (typeof isoDay === "function") return isoDay(START_DATE);
      const d = START_DATE;
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }
    return "2026-12-05";
  }

  function ensureCad() {
    if (!state.cad || typeof state.cad !== "object") state.cad = { blocks: {}, queue: [], uid: 1 };
    if (!state.cad.blocks || typeof state.cad.blocks !== "object") state.cad.blocks = {};
    if (!Array.isArray(state.cad.queue)) state.cad.queue = [];
    if (!state.cad.uid) state.cad.uid = 1;
    return state.cad;
  }

  function cadSubjects() {
    const list = (typeof qb !== "undefined" && Array.isArray(qb.subjects)) ? qb.subjects : [];
    return list.filter((s) => s && s.id && s.id !== "job");
  }

  function cadColor(sid) {
    if (sid === "math") return "var(--blue, #2f5aa8)";
    if (sid === "eng") return "var(--red, #c0392b)";
    if (sid === "it") return "var(--it, #c9892e)";
    const subs = cadSubjects();
    const i = Math.max(0, subs.findIndex((s) => s.id === sid));
    return PALETTE[i % PALETTE.length];
  }

  function cadName(sid) {
    const s = cadSubjects().find((x) => x.id === sid);
    if (s) return s.name;
    if (typeof SUBJ !== "undefined" && SUBJ[sid]) return SUBJ[sid].label || SUBJ[sid].short || sid;
    return sid || "—";
  }

  function parseIso(iso) {
    const [y, m, d] = String(iso || "").split("-").map(Number);
    if (!y || !m || !d) return new Date();
    return new Date(y, m - 1, d);
  }

  function shiftIso(iso, days) {
    const dt = parseIso(iso);
    dt.setDate(dt.getDate() + days);
    if (typeof isoDay === "function") return isoDay(dt);
    const p = (n) => String(n).padStart(2, "0");
    return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
  }

  function tomorrowIso() { return shiftIso(todayIso(), 1); }

  function clampDate(iso) {
    const lo = startIso();
    const hi = tomorrowIso();
    if (iso < lo) return lo;
    if (iso > hi) return hi;
    return iso;
  }

  function viewIso() {
    if (!cadUi.date) cadUi.date = todayIso();
    cadUi.date = clampDate(cadUi.date);
    return cadUi.date;
  }

  function isToday(iso) { return iso === todayIso(); }

  function fmtDateLabel(iso) {
    return parseIso(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  }

  function fmtShort(iso) {
    return parseIso(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  function fmt(m) {
    const h = Math.floor(m / 60);
    return `${(h % 12) || 12}:${String(m % 60).padStart(2, "0")}${h < 12 ? "a" : "p"}`;
  }

  function hourLabel(h) { return `${(h % 12) || 12}${h < 12 ? "a" : "p"}`; }

  function dur(m) {
    return m >= 60 ? (m % 60 ? (m / 60).toFixed(1) : m / 60) + "h" : m + "m";
  }

  function nowM() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  function dayBlocks(iso) {
    const cad = ensureCad();
    if (!Array.isArray(cad.blocks[iso])) cad.blocks[iso] = [];
    return cad.blocks[iso];
  }

  function cStyle(sid) { return `style="--c:${cadColor(sid)}"`; }

  function toast(t) {
    const root = document.getElementById("view-cadence");
    if (!root) return;
    let e = root.querySelector(".cad-toast");
    if (!e) {
      e = document.createElement("div");
      e.className = "cad-toast";
      e.setAttribute("role", "status");
      root.appendChild(e);
    }
    e.textContent = t;
    e.classList.add("show");
    clearTimeout(toast._k);
    toast._k = setTimeout(() => e.classList.remove("show"), 1800);
  }

  function fit(iso, m) {
    const blocks = dayBlocks(iso);
    const start = isToday(iso) ? Math.max(Math.ceil(nowM() / 15) * 15, D0 * 60) : D0 * 60;
    let t = start;
    for (const b of blocks.slice().sort((a, b) => a.at - b.at)) {
      if (t + m <= b.at) break;
      if (t < b.at + b.m) t = b.at + b.m;
    }
    return t + m <= D1 * 60 ? t : null;
  }

  function overlaps(iso, at, m, skipId) {
    const end = at + m;
    for (const b of dayBlocks(iso)) {
      if (skipId != null && String(b.id) === String(skipId)) continue;
      if (at < b.at + b.m && end > b.at) return b;
    }
    return null;
  }

  function toTimeInput(m) {
    if (m == null || !Number.isFinite(+m)) return "";
    const h = Math.floor(+m / 60);
    const mi = Math.round(+m % 60);
    return String(h).padStart(2, "0") + ":" + String(mi).padStart(2, "0");
  }

  function fromTimeInput(v) {
    const m = String(v || "").match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  function place(q, iso) {
    let at;
    if (q.at != null && Number.isFinite(+q.at)) {
      at = +q.at;
      if (at < 0 || at + q.m > 24 * 60) return { ok: false, reason: "past" };
      const hit = overlaps(iso, at, q.m);
      if (hit) return { ok: false, reason: "overlap", hit };
    } else {
      at = fit(iso, q.m);
      if (at == null) return { ok: false, reason: "nofit" };
    }
    const cad = ensureCad();
    dayBlocks(iso).push({ id: cad.uid++, t: q.t, s: q.s, m: q.m, at, done: false });
    cad.queue = cad.queue.filter((x) => x !== q && x.id !== q.id);
    return { ok: true, at };
  }

  function loggedRows(iso) {
    const rec = state.time[iso] || {};
    const rows = [];
    const seen = new Set();
    const push = (sid) => {
      if (seen.has(sid)) return;
      const sec = typeof liveSecs === "function" ? (liveSecs(sid, iso) || 0) : (rec[sid] || 0);
      if (sec > 0) {
        seen.add(sid);
        rows.push({ sid, mins: Math.round(sec / 60) });
      }
    };
    cadSubjects().forEach((s) => push(s.id));
    Object.keys(rec).forEach((k) => push(k));
    return rows;
  }

  function clearLogged(iso, sid) {
    if (!sid) return;
    if (state.run && state.run.subj === sid && typeof commitRun === "function") commitRun();
    const rec = (state.time[iso] = state.time[iso] || {});
    rec[sid] = 0;
    if (typeof save === "function") save();
  }

  function studiedMins(iso) {
    const subs = cadSubjects();
    let sec = 0;
    subs.forEach((s) => {
      if (typeof liveSecs === "function") sec += liveSecs(s.id, iso) || 0;
      else sec += (state.time[iso] && state.time[iso][s.id]) || 0;
    });
    const rec = state.time[iso] || {};
    Object.keys(rec).forEach((k) => {
      if (subs.some((s) => s.id === k)) return;
      if (typeof liveSecs === "function") sec += liveSecs(k, iso) || 0;
      else sec += rec[k] || 0;
    });
    return Math.round(sec / 60);
  }

  function addTime(iso, sid, mins) {
    if (!sid || !mins) return false;
    if (typeof clockLog === "function") return clockLog(sid, String(mins), iso);
    const sec = Math.round(mins * 60);
    if (sec <= 0) return false;
    const rec = (state.time[iso] = state.time[iso] || {});
    rec[sid] = (rec[sid] || 0) + sec;
    if (typeof save === "function") save();
    return true;
  }

  function adjustTime(iso, sid, deltaMins) {
    const sec = Math.round(deltaMins * 60);
    if (!sid || !sec) return;
    if (state.run && state.run.subj === sid && typeof commitRun === "function") commitRun();
    const rec = (state.time[iso] = state.time[iso] || {});
    rec[sid] = Math.max(0, (rec[sid] || 0) + sec);
    if (typeof save === "function") save();
  }

  function daysToBcs(iso) {
    if (typeof TOTAL_DAYS === "number" && typeof START_DATE !== "undefined") {
      const n = Math.round((parseIso(iso) - START_DATE) / 86400000) + 1;
      return Math.max(0, TOTAL_DAYS - n);
    }
    if (typeof TOTAL_DAYS === "number" && typeof TODAY === "number") {
      return Math.max(0, TOTAL_DAYS - Math.max(0, TODAY));
    }
    return 90;
  }

  function persist() {
    if (typeof save === "function") save();
  }

  function customMins() {
    const v = String(cadUi.custom || "").trim();
    if (!v) return 0;
    if (typeof parseMins === "function") {
      const sec = parseMins(v);
      return sec > 0 ? Math.round(sec / 60) : 0;
    }
    const m = parseFloat(v.replace(/[^\d.]/g, ""));
    return m > 0 ? m : 0;
  }

  /* ---------------- one day of data ---------------- */
  function dayModel(iso) {
    const cad = ensureCad();
    return {
      iso,
      date: fmtDateLabel(iso),
      short: fmtShort(iso),
      blocks: dayBlocks(iso),
      studied: studiedMins(iso),
      queue: cad.queue,
      today: isToday(iso),
      tomorrow: iso === tomorrowIso(),
      stamp: daysToBcs(iso),
      first: iso <= startIso(),
      last: iso >= tomorrowIso(),
    };
  }

  /* ---------------- page HTML ---------------- */
  function halfInner(day, which) {
    const base = which === "am" ? 0 : 720;
    let labels = "";
    for (let i = 0; i < 12; i++) {
      labels += `<span class="cad-lbl" style="top:${(i / 12) * 100}%">${hourLabel((base / 60 + i) % 24)}</span>`;
    }
    let evs = "";
    day.blocks.forEach((b) => {
      if (b.at < base || b.at >= base + 720) return;
      evs += `<div class="cad-blk${b.done ? " done" : ""}" style="top:${((b.at - base) / 720) * 100}%;height:${Math.max((b.m / 720) * 100, 4.2)}%;--c:${cadColor(b.s)}">
        <button type="button" class="cad-box" data-cad-done="${b.id}" aria-label="Mark done">${b.done ? "✓" : ""}</button>
        <div class="cad-blk-t"><span>${esc(b.t)}</span><small>${esc(cadName(b.s))}, ${dur(b.m)}</small></div>
        <button type="button" class="cad-x cad-more" data-cad-edit="${b.id}" aria-label="Edit time and topic" title="Edit">⋯</button>
        <button type="button" class="cad-x" data-cad-del="${b.id}" aria-label="Remove">✕</button>
      </div>`;
    });
    if (day.today) {
      const n = nowM();
      if (n >= base && n < base + 720) {
        evs += `<div class="cad-now" style="top:${((n - base) / 720) * 100}%"><b>now</b></div>`;
      }
    }
    const mins = day.blocks.filter((b) => b.at >= base && b.at < base + 720).reduce((x, b) => x + b.m, 0);
    return `<section class="cad-half">
      <header class="cad-half-head">
        <span class="cad-tag">${which.toUpperCase()}</span>
        <span class="cad-range">${which === "am" ? "12:00a – 11:59a" : "12:00p – 11:59p"}</span>
        <span class="cad-sum">${mins ? dur(mins) + " planned" : "empty"}</span>
      </header>
      <div class="cad-rows">
        <div class="cad-labels">${labels}</div>
        <div class="cad-track">${evs}</div>
      </div>
    </section>`;
  }

  function tallyInner(studied) {
    const units = GOAL / 30, on = Math.min(units, Math.floor(studied / 30));
    let out = "";
    for (let k = 0; k < units; k += 5) {
      let g = "";
      for (let j = 0; j < 5 && k + j < units; j++) {
        const o = k + j < on ? "" : "off";
        g += j < 4 ? `<i class="${o}"></i>` : `<u class="${o}"></u>`;
      }
      out += `<div class="cad-grp">${g}</div>`;
    }
    return out;
  }

  function ledgerInner(day) {
    const subs = cadSubjects();
    const custom = String(cadUi.custom || "").trim();
    const customOn = !!custom;
    return `<div class="cad-pg-in l">
      <div class="cad-head">
        <div>
          <h1>Study ledger</h1>
          <div class="cad-date-row">
            <span class="cad-date cad-hand">${esc(day.date)}</span>
            ${day.today ? `<span class="cad-today-pill">Today</span>`
              : day.tomorrow ? `<span class="cad-tomorrow-pill">Tomorrow</span>`
              : `<button type="button" class="cad-today" data-cad-today>Today</button>`}
          </div>
        </div>
        <div class="cad-head-right">
          <button type="button" class="cad-tg" data-cad-tg aria-label="Night lamp" title="Night lamp">
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 18h6"/><path d="M10 21h4"/>
              <path d="M12 3a6 6 0 0 0-4 10.5V15h8v-1.5A6 6 0 0 0 12 3z"/>
              <path d="M9.5 9.5c.6-1 1.5-1.6 2.5-1.6"/>
            </svg>
          </button>
          <div class="cad-stamp"><b>${day.stamp}</b><small>days to BCS</small></div>
        </div>
      </div>
      <div class="cad-form">
        <div class="cad-line">
          <label class="cad-hand" for="cadTitle">Next I’ll study</label>
          <input id="cadTitle" class="cad-title-input" type="text" placeholder="a chapter or topic..." autocomplete="off">
        </div>
        <div class="cad-opts">
          <span class="cad-k cad-hand">subject</span>
          ${subs.length
            ? subs.map((s) => `<button type="button" class="cad-chip${s.id === cadUi.sub ? " on" : ""}" ${cStyle(s.id)} data-cad-s="${esc(s.id)}">${esc(s.name)}</button>`).join("")
            : `<span class="cad-empty cad-hand">Add a subject in Exam first.</span>`}
          <span class="cad-k cad-hand" style="margin-left:10px">for</span>
          ${LENS.map(([m, n]) => `<button type="button" class="cad-chip dur${!customOn && m === cadUi.len ? " on" : ""}" style="--c:var(--cad-rule)" data-cad-l="${m}">${n}</button>`).join("")}
          <label class="cad-for-custom${customOn ? " on" : ""}" title="Type any duration">
            <input class="cad-custom-len" value="${esc(custom)}" placeholder="45" aria-label="Custom duration" inputmode="numeric" autocomplete="off"><i>m</i>
          </label>
          <button type="button" class="cad-go" data-cad-add>Write it down</button>
        </div>
      </div>
      <div class="cad-day">
        ${halfInner(day, "am")}
        <div class="cad-fold"><i></i><span>the whole day, one line</span><i></i></div>
        ${halfInner(day, "pm")}
      </div>
    </div>`;
  }

  function summaryInner(day) {
    const n = nowM();
    const undone = day.blocks.filter((b) => !b.done).sort((a, b) => a.at - b.at)[0];
    const note = !day.blocks.length
      ? `<span class="cad-k">a fresh page</span><h2>Nothing planned yet.</h2>
         <span class="cad-hand cad-sub">Write the first topic on the left.</span>`
      : undone
      ? `<span class="cad-k">${day.today ? (undone.at <= n ? "doing now" : "up next, " + fmt(undone.at)) : "on this page"}</span>
         <h2>${esc(undone.t)}</h2><span class="cad-hand cad-sub">${esc(cadName(undone.s))}, ${dur(undone.m)}</span><br>
         <button type="button" data-cad-done="${undone.id}">Tick it off</button>`
      : `<span class="cad-k">all clear</span><h2>Nothing left on the page.</h2>
         <span class="cad-hand cad-sub">Write down a topic on the left.</span>`;
    const logs = loggedRows(day.iso);
    const loggedHtml = logs.length
      ? `<div class="cad-logged">
          <span class="cad-k">logged on this page</span>
          ${logs.map((r) => `<button type="button" class="cad-log-chip" data-cad-clr="${esc(r.sid)}" title="Clear ${esc(cadName(r.sid))} time for this day">${esc(cadName(r.sid))} ${dur(r.mins)} ✕</button>`).join("")}
        </div>`
      : "";
    return `<div class="cad-pg-in r">
      <div class="cad-note">${note}</div>
      <div class="cad-tally-head">
        <h3>${day.today ? "Today’s tally" : day.short + " tally"}</h3>
        <span class="cad-hand">${dur(day.studied)} down, ${dur(Math.max(0, GOAL - day.studied))} to reach ${dur(GOAL)}</span>
      </div>
      <div class="cad-tally" aria-label="Study time">${tallyInner(day.studied)}</div>
      ${loggedHtml}
      <div class="cad-sec">
        <h3>To pencil in <span class="cad-hand">${day.queue.length ? "(" + day.queue.length + ")" : ""}</span></h3>
        <ul class="cad-q">${day.queue.length
          ? day.queue.map((q) => `<li>
              <span class="cad-t"><span ${cStyle(q.s)}>${esc(q.t)}</span> <small>${dur(q.m)}</small></span>
              <button type="button" class="cad-pen" data-cad-fit="${q.id}">pencil in</button>
              <button type="button" class="cad-x" data-cad-qd="${q.id}" aria-label="Remove">✕</button>
            </li>`).join("")
          : `<li style="border-bottom:0"><span class="cad-hand" style="font-size:18px;color:var(--cad-mu)">Nothing waiting. Good.</span></li>`}
        </ul>
        <div class="cad-row" style="margin-top:9px"><button type="button" class="cad-sm" data-cad-all>Pencil in all</button></div>
      </div>
      <div class="cad-sec">
        <h3>Time frame <span class="cad-hand">${day.queue.length ? "(" + day.queue.length + ")" : ""}</span></h3>
        <span class="cad-k" style="font-size:14px">Set a start time for each waiting task. Gaps between them are your breaks.</span>
        <ul class="cad-frame">${day.queue.length
          ? day.queue.map((q) => {
              const end = q.at != null && Number.isFinite(+q.at) ? (+q.at + q.m) : null;
              return `<li>
              <span class="cad-t"><span ${cStyle(q.s)}>${esc(q.t)}</span> <small>${dur(q.m)}</small></span>
              <input type="time" class="cad-at" data-cad-at="${q.id}" value="${toTimeInput(q.at)}" aria-label="Start time for ${esc(q.t)}">
              <span class="cad-end">${end != null && end <= 24 * 60 ? "→ " + fmt(end) : "→ —"}</span>
              <button type="button" class="cad-pen" data-cad-fit="${q.id}">pencil in</button>
            </li>`;
            }).join("")
          : `<li style="border-bottom:0"><span class="cad-hand" style="font-size:18px;color:var(--cad-mu)">Nothing waiting.</span></li>`}
        </ul>
      </div>
      <div class="cad-ruled"><span>margin notes…</span><div></div></div>
    </div>`;
  }

  /* ---------------- paint / shell ---------------- */
  const FOLD = { anim: null, mode: "idle", drag: null, hover: null, underKey: "", cleanupT: null };
  let lastPaintHtml = "";
  let lastPaintIso = "";
  let lastBookW = 0;

  function cadTyping() {
    const ae = document.activeElement;
    if (!ae) return false;
    const root = document.getElementById("view-cadence");
    return !!(root && root.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName));
  }

  function captureCadFocus(root) {
    const ae = document.activeElement;
    if (!ae || !root.contains(ae) || !/INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return null;
    let key = null;
    if (ae.classList.contains("cad-title-input")) key = "title";
    else if (ae.closest(".cad-for-custom")) key = "custom";
    else if (ae.hasAttribute("data-cad-at")) key = "at:" + ae.getAttribute("data-cad-at");
    else return null;
    return {
      key,
      value: ae.value,
      start: typeof ae.selectionStart === "number" ? ae.selectionStart : null,
      end: typeof ae.selectionEnd === "number" ? ae.selectionEnd : null,
    };
  }

  function restoreCadFocus(root, snap, draft) {
    if (!snap && draft == null) return;
    let el = null;
    const key = snap ? snap.key : "title";
    if (key === "title") el = root.querySelector(".cad-title-input");
    else if (key === "custom") el = root.querySelector(".cad-for-custom input");
    else if (key && key.indexOf("at:") === 0) el = root.querySelector('[data-cad-at="' + CSS.escape(key.slice(3)) + '"]');
    if (!el) return;
    if (key === "title" && typeof draft === "string") el.value = draft;
    else if (snap && typeof snap.value === "string" && key !== "title") el.value = snap.value;
    else if (snap && typeof snap.value === "string" && key === "title" && draft == null) el.value = snap.value;
    try {
      el.focus({ preventScroll: true });
      if (snap && snap.start != null && typeof el.setSelectionRange === "function") {
        el.setSelectionRange(snap.start, snap.end != null ? snap.end : snap.start);
      }
    } catch (e) { /* ignore */ }
  }

  function paint(iso, opts) {
    const root = document.getElementById("view-cadence");
    if (!root) return;
    if (typeof ui !== "undefined" && ui.view && ui.view !== "cadence" && root.dataset.ready) return;
    if (FOLD.anim || FOLD.drag) return; // never tear down a live curl
    const soft = !!(opts && opts.soft);
    const subs = cadSubjects();
    if (!cadUi.sub || !subs.some((s) => s.id === cadUi.sub)) cadUi.sub = subs[0] ? subs[0].id : null;
    const day = dayModel(iso);
    const html = `
<div class="cad-book" id="cadBook">
  <section class="cad-left-under" id="cadLeftUnder" aria-hidden="true">
    <div id="cadLeftUnderContent" inert style="height:100%"></div>
    <div class="cad-spine-shadow l"></div>
  </section>
  <section class="cad-left-front" id="cadLeftFront" aria-label="Study ledger">
    <div id="cadLeftBase" style="height:100%">${ledgerInner(day)}</div>
    <div id="cadLeftIncoming" inert aria-hidden="true" style="position:absolute;inset:0;opacity:0;pointer-events:none"></div>
    <div class="cad-spine-shadow l"></div>
  </section>
  <div class="cad-gutter" aria-hidden="true"></div>
  <section class="cad-right-under" id="cadRightUnder" aria-hidden="true">
    <div id="cadRightUnderContent" inert style="height:100%"></div>
    <div class="cad-spine-shadow r"></div>
  </section>
  <section class="cad-right-front" id="cadRightFront" aria-label="Day summary">
    <div id="cadRightContent" style="height:100%">${summaryInner(day)}</div>
    <div class="cad-spine-shadow r"></div>
  </section>
  <div class="cad-verso" id="cadVerso" aria-hidden="true">
    <div class="cad-verso-surface verso-texture" id="cadVersoSurface">
      <div id="cadVersoContent" inert style="position:relative;width:100%;height:100%"></div>
    </div>
  </div>
  <canvas class="cad-curl-fx" id="cadCurlFx" aria-hidden="true"></canvas>
</div>`;
    // Soft / background paints: leave the live DOM alone when nothing changed.
    if (soft && root.dataset.ready && lastPaintHtml === html && lastPaintIso === iso && els && els.book) {
      if (opts && typeof opts.draft === "string") {
        const inp = root.querySelector(".cad-title-input");
        if (inp && document.activeElement !== inp) inp.value = opts.draft;
      }
      return;
    }
    const scrollY = soft ? window.scrollY : 0;
    const focusSnap = soft ? captureCadFocus(root) : null;
    root.dataset.ready = "1";
    root.innerHTML = html;
    lastPaintHtml = html;
    lastPaintIso = iso;
    els = {
      root,
      book: root.querySelector("#cadBook"),
      leftUnder: root.querySelector("#cadLeftUnder"),
      leftUnderContent: root.querySelector("#cadLeftUnderContent"),
      leftFront: root.querySelector("#cadLeftFront"),
      leftBase: root.querySelector("#cadLeftBase"),
      leftIncoming: root.querySelector("#cadLeftIncoming"),
      rightUnder: root.querySelector("#cadRightUnder"),
      rightUnderContent: root.querySelector("#cadRightUnderContent"),
      rightFront: root.querySelector("#cadRightFront"),
      rightContent: root.querySelector("#cadRightContent"),
      verso: root.querySelector("#cadVerso"),
      versoSurface: root.querySelector("#cadVersoSurface"),
      versoContent: root.querySelector("#cadVersoContent"),
      canvas: root.querySelector("#cadCurlFx"),
      ctx: root.querySelector("#cadCurlFx").getContext("2d"),
    };
    FOLD.underKey = "";
    FOLD.hover = null;
    resetCurl();
    resizeCanvas();
    lastBookW = els.book ? els.book.offsetWidth : 0;
    const inp = root.querySelector(".cad-title-input");
    if (inp) {
      if (opts && typeof opts.draft === "string") inp.value = opts.draft;
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const btn = root.querySelector("[data-cad-add]");
          if (btn) btn.click();
        }
      });
    }
    els.book.addEventListener("pointermove", onBookMove);
    els.book.addEventListener("pointerleave", onBookLeave);
    els.book.addEventListener("pointerdown", onBookDown);
    if (soft) {
      restoreCadFocus(root, focusSnap, opts && typeof opts.draft === "string" ? opts.draft : null);
      if (scrollY) window.scrollTo(0, scrollY);
    }
  }

  function draftValue() {
    const root = document.getElementById("view-cadence");
    const inp = root && root.querySelector(".cad-title-input");
    return inp ? inp.value : "";
  }

  // Move only the red "now" line each minute. Full soft paint only on date rollover.
  function tickNow() {
    if (typeof ui !== "undefined" && ui.view !== "cadence") return;
    if (FOLD.anim || FOLD.drag || FOLD.hover) return;
    if (document.querySelector(".cad-edit-back")) return;
    const iso = viewIso();
    if (!isToday(iso)) return;
    const today = todayIso();
    if (iso !== today) {
      if (cadTyping()) return;
      cadUi.date = today;
      paint(today, { soft: true, draft: draftValue() });
      return;
    }
    const root = document.getElementById("view-cadence");
    if (!root || !root.dataset.ready) return;
    const n = nowM();
    const tracks = [
      { base: 0, el: root.querySelector("#cadLeftBase .cad-track") },
      { base: 720, el: root.querySelector("#cadRightContent .cad-track") },
    ];
    tracks.forEach(({ base, el }) => {
      if (!el) return;
      let nowEl = el.querySelector(":scope > .cad-now");
      if (n >= base && n < base + 720) {
        const top = ((n - base) / 720) * 100 + "%";
        if (nowEl) nowEl.style.top = top;
        else {
          nowEl = document.createElement("div");
          nowEl.className = "cad-now";
          nowEl.style.top = top;
          nowEl.innerHTML = "<b>now</b>";
          el.appendChild(nowEl);
        }
      } else if (nowEl) {
        nowEl.remove();
      }
    });
  }

  /* ---------------- fold geometry (perpendicular-bisector curl) ---------------- */
  function getMetrics() {
    const W = els.book.offsetWidth;
    const H = els.book.offsetHeight;
    const leftW = W * 0.645;
    return { W, H, leftW, rightStartX: leftW, spineGap: 0, rightW: W - leftW };
  }

  function resizeCanvas() {
    if (!els || !els.canvas) return;
    const { W, H } = getMetrics();
    const dpr = window.devicePixelRatio || 1;
    els.canvas.width = Math.round(W * dpr);
    els.canvas.height = Math.round(H * dpr);
    els.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resetCurl() {
    if (!els) return;
    els.leftFront.style.clipPath = "none";
    els.rightFront.style.clipPath = "none";
    els.verso.style.visibility = "hidden";
    els.verso.style.opacity = "1";
    els.verso.style.clipPath = "none";
    els.leftIncoming.style.opacity = "0";
    const { W, H } = getMetrics();
    els.ctx.clearRect(0, 0, W, H);
  }

  function clearPrepared() {
    if (!els) return;
    els.leftIncoming.innerHTML = "";
    els.leftIncoming.style.opacity = "0";
    els.leftUnderContent.innerHTML = "";
    els.rightUnderContent.innerHTML = "";
    els.versoContent.innerHTML = "";
    FOLD.underKey = "";
  }

  function blankVerso(day) {
    return `<div style="padding:9%;height:100%;display:flex;flex-direction:column;justify-content:space-between;color:var(--cad-mu);">
      <div style="display:flex;justify-content:space-between;font:500 9px "DM Mono",monospace;letter-spacing:.14em;text-transform:uppercase;border-bottom:1px solid var(--cad-rule);padding-bottom:6px;">
        <span>verso · summary</span><span>${esc(day.short)}</span>
      </div>
      <div style="opacity:.26;display:flex;flex-direction:column;gap:8px;">
        <div style="height:8px;width:60%;background:var(--cad-ink);border-radius:2px"></div>
        <div style="height:6px;width:100%;background:var(--cad-ink);border-radius:2px"></div>
        <div style="height:6px;width:84%;background:var(--cad-ink);border-radius:2px"></div>
      </div>
      <div style="font:500 9px "DM Mono",monospace;letter-spacing:.14em;text-transform:uppercase;border-top:1px solid var(--cad-rule);padding-top:6px;">back of the leaf</div>
    </div>`;
  }

  function mirrorSummary(day, m) {
    const offsetLeft = m.leftW - m.spineGap - m.rightW;
    return `<div style="width:100%;height:100%;position:relative;background:var(--cad-paper)">
      <div style="position:absolute;top:0;left:${offsetLeft.toFixed(2)}px;width:${m.rightW.toFixed(2)}px;height:100%;transform:scaleX(-1);overflow:hidden;background:var(--cad-paper)">
        ${summaryInner(day)}
        <div class="cad-spine-shadow r"></div>
      </div>
    </div>`;
  }

  function canFlip(dir) {
    const iso = viewIso();
    return dir > 0 ? iso < tomorrowIso() : iso > startIso();
  }

  function prepareCurlLayers(dir) {
    const from = viewIso();
    const target = clampDate(shiftIso(from, dir));
    if (target === from) return false;
    const key = dir + ":" + target;
    if (FOLD.underKey === key) return true;
    FOLD.underKey = key;
    els.leftFront.style.clipPath = "none";
    els.rightFront.style.clipPath = "none";
    els.leftIncoming.style.opacity = "0";
    els.verso.style.opacity = "1";
    const m = getMetrics();
    if (dir > 0) {
      els.rightUnderContent.innerHTML = summaryInner(dayModel(target));
      els.leftIncoming.innerHTML = ledgerInner(dayModel(target));
      els.versoContent.innerHTML = blankVerso(dayModel(from));
    } else {
      els.leftUnderContent.innerHTML = ledgerInner(dayModel(target));
      els.versoContent.innerHTML = mirrorSummary(dayModel(target), m);
    }
    return true;
  }

  function constrainPointerToSpine(px, py, isTop, dir, m) {
    const { W, H, leftW, rightStartX, rightW } = m;
    const fwd = dir > 0;
    const hingeX = fwd ? rightStartX : leftW;
    const pageW = fwd ? rightW : leftW;
    const a1 = isTop ? { x: hingeX, y: 0 } : { x: hingeX, y: H };
    const a2 = isTop ? { x: hingeX, y: H } : { x: hingeX, y: 0 };
    let x = px, y = py;
    if (fwd && x > W - 1.5) x = W - 1.5;
    if (!fwd && x < 1.5) x = 1.5;
    let dx = x - a1.x, dy = y - a1.y, d = Math.hypot(dx, dy);
    if (d > pageW) { const s = pageW / d; x = a1.x + dx * s; y = a1.y + dy * s; }
    dx = x - a2.x; dy = y - a2.y;
    const max2 = Math.hypot(pageW, H);
    d = Math.hypot(dx, dy);
    if (d > max2) { const s = max2 / d; x = a2.x + dx * s; y = a2.y + dy * s; }
    return { x, y };
  }

  function clipPolyHalfPlane(poly, mx, my, nx, ny, keepNegative) {
    const out = [];
    const n = poly.length;
    if (!n) return out;
    const dist = (p) => (p.x - mx) * nx + (p.y - my) * ny;
    const inside = (d) => (keepNegative ? d <= 1e-6 : d >= -1e-6);
    for (let i = 0; i < n; i++) {
      const A = poly[i], B = poly[(i + 1) % n];
      const dA = dist(A), dB = dist(B);
      const inA = inside(dA), inB = inside(dB);
      if (inA && inB) out.push(B);
      else if (inA && !inB) {
        const t = dA / (dA - dB);
        out.push({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) });
      } else if (!inA && inB) {
        const t = dA / (dA - dB);
        out.push({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) });
        out.push(B);
      }
    }
    return out;
  }

  function renderCurlFrame(px, py, isTop, dir) {
    if (!els) return;
    const m = getMetrics();
    const { W, H, leftW, rightStartX, rightW } = m;
    const fwd = dir > 0;
    const P = constrainPointerToSpine(px, py, isTop, dir, m);
    const C = fwd
      ? (isTop ? { x: W, y: 0 } : { x: W, y: H })
      : (isTop ? { x: 0, y: 0 } : { x: 0, y: H });

    const dx = C.x - P.x, dy = C.y - P.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) { resetCurl(); return; }

    const nx = dx / dist, ny = dy / dist;
    const mx = (C.x + P.x) * 0.5, my = (C.y + P.y) * 0.5;
    const pageX0 = fwd ? rightStartX : 0;
    const pageW = fwd ? rightW : leftW;
    const pageRect = [
      { x: pageX0, y: 0 }, { x: pageX0 + pageW, y: 0 },
      { x: pageX0 + pageW, y: H }, { x: pageX0, y: H },
    ];
    const frontPoly = clipPolyHalfPlane(pageRect, mx, my, nx, ny, true);
    const foldedPoly = clipPolyHalfPlane(pageRect, mx, my, nx, ny, false);
    const frontLayer = fwd ? els.rightFront : els.leftFront;

    if (frontPoly.length >= 3) {
      frontLayer.style.clipPath = `polygon(${frontPoly.map((pt) => `${(pt.x - pageX0).toFixed(2)}px ${pt.y.toFixed(2)}px`).join(", ")})`;
    } else {
      frontLayer.style.clipPath = "polygon(0 0, 0 0, 0 0)";
    }

    const reflect = (pt) => {
      const d = (pt.x - mx) * nx + (pt.y - my) * ny;
      return { x: pt.x - 2 * d * nx, y: pt.y - 2 * d * ny };
    };
    const reflected = foldedPoly.map(reflect);
    const progress = fwd
      ? Math.max(0, Math.min(1, (W - P.x) / (2 * rightW)))
      : Math.max(0, Math.min(1, P.x / (2 * leftW)));

    if (reflected.length >= 3) {
      els.verso.style.visibility = "visible";
      els.verso.style.clipPath = `polygon(${reflected.map((pt) => `${pt.x.toFixed(2)}px ${pt.y.toFixed(2)}px`).join(", ")})`;
      els.verso.style.opacity = fwd && progress > 0.84 ? Math.max(0, (1 - progress) / 0.16).toFixed(3) : "1";
      els.versoSurface.style.width = `${pageW}px`;
      els.versoSurface.style.height = `${H}px`;
      const r00 = 1 - 2 * nx * nx, r01 = -2 * nx * ny;
      const r10 = -2 * nx * ny, r11 = 1 - 2 * ny * ny;
      const o = reflect({ x: pageX0, y: 0 });
      els.versoSurface.style.transform = `matrix(${r00.toFixed(5)}, ${r10.toFixed(5)}, ${r01.toFixed(5)}, ${r11.toFixed(5)}, ${o.x.toFixed(2)}, ${o.y.toFixed(2)})`;
    } else {
      els.verso.style.visibility = "hidden";
    }

    if (fwd && FOLD.mode !== "peek-in" && FOLD.mode !== "peek-out") {
      const fade = Math.max(0, Math.min(1, (progress - 0.30) / 0.54));
      els.leftIncoming.style.opacity = fade.toFixed(3);
    }

    drawCurlLighting(m, mx, my, nx, ny, dist, reflected, progress, pageX0, pageW);
  }

  function drawCurlLighting(m, mx, my, nx, ny, dist, reflected, progress, pageX0, pageW) {
    const ctx = els.ctx;
    const { W, H } = m;
    ctx.clearRect(0, 0, W, H);
    if (reflected.length < 3) return;
    const arch = Math.sin(progress * Math.PI);
    const strength = progress < 0.01 || progress > 0.99 ? 0 : Math.max(0.14 * Math.min(1, progress * 12), arch);
    if (strength <= 0.005) return;
    const path = () => {
      ctx.beginPath();
      reflected.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
    };

    ctx.save();
    path();
    ctx.shadowColor = `rgba(20, 26, 34, ${(0.26 * strength).toFixed(3)})`;
    ctx.shadowBlur = 12 + 18 * strength;
    ctx.shadowOffsetX = -nx * (4 + 7 * strength);
    ctx.shadowOffsetY = 3 + 4 * strength;
    ctx.fillStyle = "rgba(238, 240, 237, 0.01)";
    ctx.fill();
    ctx.restore();

    ctx.save();
    path();
    ctx.clip();
    const band = Math.min(pageW * 0.45, Math.max(24, dist * 0.32));
    const gv = ctx.createLinearGradient(mx, my, mx - nx * band, my - ny * band);
    gv.addColorStop(0, `rgba(20, 26, 34, ${(0.15 * strength).toFixed(3)})`);
    gv.addColorStop(0.14, `rgba(255, 255, 252, ${(0.5 * strength).toFixed(3)})`);
    gv.addColorStop(0.38, `rgba(255, 255, 252, ${(0.14 * strength).toFixed(3)})`);
    gv.addColorStop(0.75, "rgba(20, 26, 34, 0.025)");
    gv.addColorStop(1, "rgba(20, 26, 34, 0)");
    ctx.fillStyle = gv;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    ctx.save();
    const uw = Math.min(48, Math.max(12, dist * 0.22));
    const gu = ctx.createLinearGradient(mx, my, mx + nx * uw, my + ny * uw);
    gu.addColorStop(0, `rgba(20, 26, 34, ${(0.17 * strength).toFixed(3)})`);
    gu.addColorStop(0.5, `rgba(20, 26, 34, ${(0.055 * strength).toFixed(3)})`);
    gu.addColorStop(1, "rgba(20, 26, 34, 0)");
    ctx.beginPath();
    ctx.rect(pageX0, 0, pageW, H);
    ctx.clip();
    ctx.beginPath();
    const tx = -ny * 2400, ty = nx * 2400;
    ctx.moveTo(mx - tx, my - ty);
    ctx.lineTo(mx + tx, my + ty);
    ctx.lineTo(mx + tx + nx * uw, my + ty + ny * uw);
    ctx.lineTo(mx - tx + nx * uw, my - ty + ny * uw);
    ctx.closePath();
    ctx.fillStyle = gu;
    ctx.fill();
    ctx.restore();
  }

  /* ---------------- animation & turns ---------------- */
  function cancelAnim() {
    if (FOLD.anim) clearInterval(FOLD.anim);
    FOLD.anim = null;
    FOLD.mode = "idle";
  }

  function animateCurlTo(fromX, fromY, toX, toY, isTop, dir, duration, mode, withArc, done) {
    cancelAnim();
    FOLD.mode = mode;
    const start = performance.now();
    const { H } = getMetrics();
    const arc = withArc ? (isTop ? 1 : -1) * Math.min(H * 0.14, 64) : 0;
    FOLD.anim = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const x = fromX + (toX - fromX) * ease;
      const y = fromY + (toY - fromY) * ease + Math.sin(t * Math.PI) * arc;
      renderCurlFrame(x, y, isTop, dir);
      if (t >= 1) {
        clearInterval(FOLD.anim);
        FOLD.anim = null;
        FOLD.mode = "idle";
        if (done) done();
      }
    }, 16);
  }

  function commitTurn(dir) {
    cadUi.date = clampDate(shiftIso(viewIso(), dir));
    paint(viewIso());
  }

  function getCornerEndpoints(corner) {
    const { W, H, leftW, rightStartX, rightW } = getMetrics();
    const fwd = corner === "tr" || corner === "br";
    const isTop = corner === "tr" || corner === "tl";
    const y = isTop ? 2 : H - 2;
    if (fwd) {
      return { restX: W - 2, restY: y, doneX: rightStartX - rightW + 2, doneY: y, dir: 1, isTop };
    }
    return { restX: 2, restY: y, doneX: 2 * leftW - 2, doneY: y, dir: -1, isTop };
  }

  function triggerFlip(dir, corner) {
    if (FOLD.anim || FOLD.drag || !els) return;
    if (!canFlip(dir)) {
      toast(dir > 0 ? "That’s the last page" : "That’s the first page");
      return;
    }
    const c = corner || (dir > 0 ? "br" : "tl");
    const ep = getCornerEndpoints(c);
    if (!prepareCurlLayers(dir)) return;
    const { H } = getMetrics();
    const sx = dir > 0 ? ep.restX - 24 : ep.restX + 30;
    const sy = ep.isTop ? 18 : H - 18;
    animateCurlTo(sx, sy, ep.doneX, ep.doneY, ep.isTop, dir, 560, "turning", true, () => commitTurn(dir));
  }

  function goToday() {
    if (FOLD.anim || FOLD.drag) return;
    cadUi.date = todayIso();
    paint(viewIso());
  }

  /* ---------------- pointer: corner drag / click / hover peek ---------------- */
  const INTERACTIVE = "input, textarea, select, button, label, a";

  function stagePt(e) {
    const r = els.book.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function detectHoverCorner(x, y, active) {
    const { W, H } = getMetrics();
    const base = Math.max(42, Math.min(60, W * 0.045));
    const hs = active ? base + 26 : base;
    if (canFlip(-1)) {
      if (x <= hs && y <= hs) return "tl";
      if (x <= hs && y >= H - hs) return "bl";
    }
    if (canFlip(1)) {
      if (x >= W - hs && y <= hs) return "tr";
      if (x >= W - hs && y >= H - hs) return "br";
    }
    return null;
  }

  function detectCornerZone(x, y) {
    const { W, H } = getMetrics();
    const cw = Math.max(78, Math.min(124, W * 0.14));
    const ch = Math.max(78, Math.min(124, H * 0.25));
    const strip = Math.max(24, W * 0.045);
    if (canFlip(-1)) {
      if (x <= cw && y <= ch) return "tl";
      if (x <= cw && y >= H - ch) return "bl";
      if (x <= strip) return y < H * 0.5 ? "tl" : "bl";
    }
    if (canFlip(1)) {
      if (x >= W - cw && y <= ch) return "tr";
      if (x >= W - cw && y >= H - ch) return "br";
      if (x >= W - strip) return y < H * 0.5 ? "tr" : "br";
    }
    return null;
  }

  let cursor = "default";
  function setCursor(c) {
    if (!els || cursor === c) return;
    cursor = c;
    els.book.style.cursor = c;
  }

  function startPeek(corner) {
    clearTimeout(FOLD.cleanupT);
    if (FOLD.drag || FOLD.mode === "turning" || !els) return;
    const ep = getCornerEndpoints(corner);
    if (!canFlip(ep.dir)) return;
    if (!prepareCurlLayers(ep.dir)) return;
    const { H, leftW, rightW } = getMetrics();
    const peek = ep.dir > 0 ? Math.min(84, rightW * 0.19) : Math.min(96, leftW * 0.12);
    const tx = ep.dir > 0 ? ep.restX - peek : ep.restX + peek;
    const ty = ep.isTop ? peek * 0.72 : H - peek * 0.72;
    animateCurlTo(ep.restX, ep.restY, tx, ty, ep.isTop, ep.dir, 200, "peek-in", false, null);
  }

  function endPeek() {
    if (FOLD.drag || FOLD.mode === "turning" || !FOLD.hover) return;
    const ep = getCornerEndpoints(FOLD.hover);
    animateCurlTo(ep.restX, ep.restY, ep.restX, ep.restY, ep.isTop, ep.dir, 120, "peek-out", false, () => {
      if (!FOLD.drag && !FOLD.hover && FOLD.mode === "idle") {
        resetCurl();
        clearPrepared();
      }
    });
  }

  function onBookMove(e) {
    if (!els) return;
    const pt = stagePt(e);
    if (FOLD.drag && e.pointerId === FOLD.drag.pointerId) {
      if (Math.hypot(pt.x - FOLD.drag.startX, pt.y - FOLD.drag.startY) > 6) FOLD.drag.moved = true;
      FOLD.drag.x = pt.x;
      FOLD.drag.y = pt.y;
      renderCurlFrame(pt.x, pt.y, FOLD.drag.isTop, FOLD.drag.dir);
      return;
    }
    if (FOLD.mode === "turning") { setCursor("default"); return; }
    const inControl = e.target.closest && e.target.closest(INTERACTIVE);
    const hover = inControl ? null : detectHoverCorner(pt.x, pt.y, !!FOLD.hover);
    setCursor(hover ? "pointer" : "default");
    if (e.pointerType === "mouse" && hover !== FOLD.hover) {
      FOLD.hover = hover;
      if (hover) {
        startPeek(hover);
      } else {
        endPeek();
        clearTimeout(FOLD.cleanupT);
        FOLD.cleanupT = setTimeout(() => {
          if (!FOLD.drag && !FOLD.hover && FOLD.mode === "idle" && els) {
            resetCurl();
            clearPrepared();
          }
        }, 360);
      }
    }
  }

  function onBookLeave() {
    if (FOLD.drag) return;
    setCursor("default");
    if (FOLD.hover) {
      const corner = FOLD.hover;
      FOLD.hover = null;
      const ep = getCornerEndpoints(corner);
      animateCurlTo(ep.restX, ep.restY, ep.restX, ep.restY, ep.isTop, ep.dir, 120, "peek-out", false, () => {
        if (!FOLD.drag && !FOLD.hover && FOLD.mode === "idle") { resetCurl(); clearPrepared(); }
      });
    }
  }

  function onBookDown(e) {
    if (!els || FOLD.mode === "turning" || FOLD.drag) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest && e.target.closest(INTERACTIVE)) return;
    const pt = stagePt(e);
    const corner = detectCornerZone(pt.x, pt.y);
    if (!corner) return;
    const ep = getCornerEndpoints(corner);
    if (!canFlip(ep.dir)) return;

    e.preventDefault();
    clearTimeout(FOLD.cleanupT);
    cancelAnim();
    FOLD.drag = {
      pointerId: e.pointerId, corner, dir: ep.dir, isTop: ep.isTop,
      startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, moved: false,
    };
    setCursor("default");
    prepareCurlLayers(ep.dir);
    try { els.book.setPointerCapture(e.pointerId); } catch (_) {}
    renderCurlFrame(pt.x, pt.y, ep.isTop, ep.dir);
  }

  function finishDrag(e) {
    if (!FOLD.drag) return;
    if (e && e.pointerId !== undefined && e.pointerId !== FOLD.drag.pointerId) return;
    const drag = FOLD.drag;
    FOLD.drag = null;
    if (e && e.pointerId !== undefined) {
      try { els.book.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    const ep = getCornerEndpoints(drag.corner);
    const { W, leftW, rightW } = getMetrics();
    const x = drag.x;

    if (!drag.moved) {
      animateCurlTo(x, drag.y, ep.doneX, ep.doneY, ep.isTop, drag.dir, 480, "turning", true, () => commitTurn(drag.dir));
      return;
    }
    const passed = drag.dir > 0 ? x < W - rightW * 0.45 : x > leftW * 0.35;
    if (passed) {
      animateCurlTo(x, drag.y, ep.doneX, ep.doneY, ep.isTop, drag.dir, 380, "turning", true, () => commitTurn(drag.dir));
    } else {
      animateCurlTo(x, drag.y, ep.restX, ep.restY, ep.isTop, drag.dir, 260, "turning", false, () => {
        FOLD.hover = null;
        resetCurl();
        clearPrepared();
      });
    }
  }

  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);

  /* ---------------- events ---------------- */
  document.addEventListener("click", (e) => {
    const root = document.getElementById("view-cadence");
    if (!root || !root.contains(e.target)) return;
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    const iso = viewIso();
    const cad = ensureCad();

    if ("cadTg" in d) {
      root.dataset.cadTheme = root.dataset.cadTheme === "night" ? "" : "night";
      return;
    }
    if ("cadToday" in d) { goToday(); return; }
    if (FOLD.anim || FOLD.drag) return;

    if (d.cadS) { cadUi.sub = d.cadS; paint(iso, { draft: draftValue() }); return; }
    if (d.cadL) { cadUi.len = +d.cadL; cadUi.custom = ""; paint(iso, { draft: draftValue() }); return; }

    if (d.cadDone) {
      const x = dayBlocks(iso).find((b) => String(b.id) === String(d.cadDone));
      if (!x) return;
      x.done = !x.done;
      adjustTime(iso, x.s, x.done ? x.m : -x.m);
      if (x.done) toast("Ticked. +" + dur(x.m));
      persist();
      if (typeof renderAll === "function") renderAll();
      else paint(iso);
      return;
    }
    if (d.cadDel) {
      const x = dayBlocks(iso).find((b) => String(b.id) === String(d.cadDel));
      if (x && x.done) adjustTime(iso, x.s, -x.m);
      cad.blocks[iso] = dayBlocks(iso).filter((b) => b !== x && String(b.id) !== String(d.cadDel));
      persist();
      if (typeof renderAll === "function") renderAll();
      else paint(iso);
      return;
    }
    if (d.cadEdit) {
      const x = dayBlocks(iso).find((b) => String(b.id) === String(d.cadEdit));
      if (x) openBlockEditor(iso, x);
      return;
    }
    if (d.cadQd) {
      cad.queue = cad.queue.filter((x) => String(x.id) !== String(d.cadQd));
      persist();
      paint(iso);
      return;
    }
    if (d.cadFit) {
      const q = cad.queue.find((x) => String(x.id) === String(d.cadFit));
      if (!q) return;
      const r = place(q, iso);
      if (!r.ok) {
        if (r.reason === "overlap") toast("Overlaps " + (r.hit.t || "another task") + " at " + fmt(r.hit.at));
        else if (r.reason === "past") toast("That time runs past midnight");
        else toast("No free slot left on this page");
      } else toast("Pencilled in at " + fmt(r.at));
      persist();
      paint(iso);
      return;
    }
    if (d.cadClr) {
      const sid = d.cadClr;
      const name = cadName(sid);
      if (!window.confirm("Clear " + name + " time on this page?\nThis also removes stopwatch time for " + name + " on this day.")) return;
      clearLogged(iso, sid);
      toast("Cleared " + name);
      if (typeof renderAll === "function") renderAll();
      else paint(iso);
      return;
    }
    if ("cadAll" in d) {
      let k = 0, clash = 0;
      const list = cad.queue.slice().sort((a, b) => {
        const aa = a.at != null && Number.isFinite(+a.at) ? +a.at : Infinity;
        const bb = b.at != null && Number.isFinite(+b.at) ? +b.at : Infinity;
        return aa - bb;
      });
      for (const q of list) {
        const r = place(q, iso);
        if (!r.ok) {
          if (r.reason === "overlap" || r.reason === "past") { clash++; continue; }
          break;
        }
        k++;
      }
      toast(k
        ? (k + " pencilled in" + (clash ? ", " + clash + " clash" + (clash === 1 ? "" : "es") : ""))
        : (clash ? clash + " clash" + (clash === 1 ? "" : "es") : "Nothing to place"));
      persist();
      paint(iso);
      return;
    }
    if ("cadAdd" in d) {
      const field = root.querySelector(".cad-title-input");
      const v = field ? field.value.trim() : "";
      if (!v) { if (field) field.focus(); return toast("Write a topic first"); }
      if (!cadUi.sub) return toast("Pick a subject first");
      const m = customMins() || cadUi.len;
      cad.queue.push({ id: cad.uid++, t: v, s: cadUi.sub, m });
      cadUi.custom = "";
      toast("Written down");
      persist();
      paint(iso);
      return;
    }
  });

  function openBlockEditor(iso, blk) {
    const old = document.querySelector(".cad-edit-back");
    if (old) old.remove();
    const back = document.createElement("div");
    back.className = "cad-edit-back";
    back.innerHTML = `<form class="cad-edit" role="dialog" aria-label="Edit block">
      <h3>Edit block</h3>
      <label>Topic <input name="t" type="text" required value="${esc(blk.t)}"></label>
      <div class="cad-edit-row">
        <label>Start <input name="at" type="time" required value="${toTimeInput(blk.at)}"></label>
        <label>Minutes <input name="m" type="number" min="5" max="720" step="5" required value="${blk.m}"></label>
      </div>
      <p class="cad-edit-err" hidden></p>
      <div class="cad-edit-btns">
        <button type="button" data-edit-cancel>Cancel</button>
        <button type="submit">Save</button>
      </div>
    </form>`;
    document.body.appendChild(back);
    const form = back.querySelector("form");
    const err = back.querySelector(".cad-edit-err");
    const close = () => back.remove();
    back.addEventListener("click", (e) => {
      if (e.target === back || e.target.closest("[data-edit-cancel]")) close();
    });
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const t = form.t.value.trim();
      const at = fromTimeInput(form.at.value);
      const m = Math.round(+form.m.value);
      const fail = (msg) => { err.textContent = msg; err.hidden = false; };
      if (!t) return fail("Write a topic");
      if (at == null) return fail("Pick a start time");
      if (!(m >= 5 && m <= 720)) return fail("Minutes must be 5–720");
      if (at + m > 24 * 60) return fail("That runs past midnight");
      const hit = overlaps(iso, at, m, blk.id);
      if (hit) return fail("Overlaps " + (hit.t || "another task") + " at " + fmt(hit.at));
      if (blk.done && m !== blk.m) adjustTime(iso, blk.s, m - blk.m);
      Object.assign(blk, { t, at, m });
      close();
      toast("Updated");
      persist();
      if (typeof renderAll === "function") renderAll();
      else paint(iso);
    });
    form.t.focus();
    form.t.select();
  }

  document.addEventListener("input", (e) => {
    const inp = e.target.closest(".cad-for-custom input");
    if (!inp) return;
    cadUi.custom = inp.value;
    const box = inp.closest(".cad-for-custom");
    box.classList.toggle("on", !!inp.value.trim());
    const row = box.closest(".cad-opts");
    if (row) row.querySelectorAll(".cad-chip.dur").forEach((c) => c.classList.remove("on"));
  });

  document.addEventListener("change", (e) => {
    const inp = e.target.closest("[data-cad-at]");
    if (!inp) return;
    const cad = ensureCad();
    const q = cad.queue.find((x) => String(x.id) === String(inp.dataset.cadAt));
    if (!q) return;
    const mins = fromTimeInput(inp.value);
    if (mins == null) delete q.at;
    else q.at = mins;
    persist();
    paint(viewIso(), { draft: draftValue() });
  });

  document.addEventListener("keydown", (e) => {
    if (typeof ui !== "undefined" && ui.view !== "cadence") return;
    const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || "");
    if (typing) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); triggerFlip(-1, "tl"); }
    if (e.key === "ArrowRight") { e.preventDefault(); triggerFlip(1, "br"); }
  });

  let rz;
  window.addEventListener("resize", () => {
    if (typeof ui !== "undefined" && ui.view === "cadence" && !FOLD.anim && !FOLD.drag) {
      clearTimeout(rz);
      rz = setTimeout(() => {
        if (FOLD.anim || FOLD.drag) return;
        const w = els && els.book ? els.book.offsetWidth : 0;
        // Phone keyboard / address bar only change height — keep the DOM, resize the canvas.
        if (w && lastBookW && Math.abs(w - lastBookW) < 2) {
          resizeCanvas();
          return;
        }
        if (cadTyping()) {
          resizeCanvas();
          lastBookW = w || lastBookW;
          return;
        }
        lastBookW = w;
        paint(viewIso(), { soft: true, draft: draftValue() });
      }, 180);
    }
  });

  setInterval(() => {
    if (typeof ui !== "undefined" && ui.view === "cadence") tickNow();
  }, 60000);

  function renderCadence() {
    const root = document.getElementById("view-cadence");
    if (!root) return;
    if (typeof ui !== "undefined" && ui.view && ui.view !== "cadence" && root.dataset.ready) return;
    paint(viewIso(), { soft: true, draft: draftValue() });
  }

  global.renderCadence = renderCadence;
})(typeof window !== "undefined" ? window : globalThis);

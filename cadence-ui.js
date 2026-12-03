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
    return "2026-11-27";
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

  function place(q, iso) {
    const at = fit(iso, q.m);
    if (at == null) return false;
    const cad = ensureCad();
    dayBlocks(iso).push({ id: cad.uid++, t: q.t, s: q.s, m: q.m, at, done: false });
    cad.queue = cad.queue.filter((x) => x !== q && x.id !== q.id);
    return at;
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
      evs += `<div class="cad-blk${b.done ? " done" : ""}" style="top:${((b.at - base) / 720) * 100}%;height:${Math.max((b.m / 720) * 100, 4.2)}%;${cStyle(b.s).slice(6, -1)}">
        <button type="button" class="cad-box" data-cad-done="${b.id}" aria-label="Mark done">${b.done ? "✓" : ""}</button>
        <div class="cad-blk-t"><span>${esc(b.t)}</span><small>${esc(cadName(b.s))}, ${dur(b.m)}</small></div>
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
    const addLabel = day.today ? "add to today:" : `add to ${day.short}:`;
    return `<div class="cad-pg-in r">
      <div class="cad-note">${note}</div>
      <div class="cad-tally-head">
        <h3>${day.today ? "Today’s tally" : day.short + " tally"}</h3>
        <span class="cad-hand">${dur(day.studied)} down, ${dur(Math.max(0, GOAL - day.studied))} to reach ${dur(GOAL)}</span>
      </div>
      <div class="cad-tally" aria-label="Study time">${tallyInner(day.studied)}</div>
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
        <h3>Studied from books?</h3>
        <span class="cad-k" style="font-size:15px">${esc(addLabel)}</span>
        <div class="cad-row" style="margin-top:5px">
          <button type="button" class="cad-sm" data-cad-log="30">+30m</button>
          <button type="button" class="cad-sm" data-cad-log="60">+1h</button>
          <button type="button" class="cad-sm" data-cad-log="120">+2h</button>
        </div>
        <form class="cad-row cad-custom" data-cad-custom>
          <input type="text" name="mins" placeholder="45, 1:30, 90m..." inputmode="text" autocomplete="off" aria-label="Custom minutes">
          <button type="submit" class="cad-sm">Add</button>
        </form>
      </div>
      <div class="cad-ruled"><span>margin notes…</span><div></div></div>
    </div>`;
  }

  /* ---------------- paint / shell ---------------- */
  function paint(iso, opts) {
    const root = document.getElementById("view-cadence");
    if (!root) return;
    if (typeof ui !== "undefined" && ui.view && ui.view !== "cadence" && root.dataset.ready) return;
    const subs = cadSubjects();
    if (!cadUi.sub || !subs.some((s) => s.id === cadUi.sub)) cadUi.sub = subs[0] ? subs[0].id : null;
    const day = dayModel(iso);
    root.dataset.ready = "1";
    root.innerHTML = `
<div class="cad-book" id="cadBook">
  <section class="cad-pg l" id="cadPgL">
    <div class="cad-layer" id="cadLOut">${ledgerInner(day)}</div>
    <div class="cad-layer" id="cadLIn"></div>
  </section>
  <section class="cad-pg r" id="cadPgR">
    <div id="cadPgRContent">${summaryInner(day)}</div>
    <div class="cad-cast" id="cadCast"></div>
  </section>
  <div class="cad-persp">
    <div class="cad-sheet" id="cadSheet">
      <div class="cad-sheet-face" id="cadSheetFace"></div>
      <div class="cad-sheet-shade" id="cadSheetShade"></div>
      <div class="cad-sheet-curl" id="cadSheetCurl"></div>
    </div>
  </div>
  <div class="cad-spine"></div>
  <button type="button" class="cad-edge prev" data-cad-prev aria-label="Previous day" title="Previous day"${day.first ? " disabled" : ""}></button>
  <button type="button" class="cad-edge next" data-cad-next aria-label="Next day" title="Next day"${day.last ? " disabled" : ""}></button>
</div>`;
    els = {
      root,
      book: root.querySelector("#cadBook"),
      lOut: root.querySelector("#cadLOut"),
      lIn: root.querySelector("#cadLIn"),
      pgR: root.querySelector("#cadPgRContent"),
      cast: root.querySelector("#cadCast"),
      sheet: root.querySelector("#cadSheet"),
      face: root.querySelector("#cadSheetFace"),
      shade: root.querySelector("#cadSheetShade"),
      curl: root.querySelector("#cadSheetCurl"),
    };
    els.sheet.style.display = "none";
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
  }

  /* ---------------- the curl ---------------- */
  function geom() {
    const W = els.book.offsetWidth;
    const L = Math.round(W * 0.645);
    return { L, S: W - L, H: els.book.offsetHeight };
  }

  function buildSheet(day) {
    const { L, S, H } = geom();
    els.sheet.style.left = L + "px";
    els.sheet.style.width = S + "px";
    els.sheet.style.height = H + "px";
    els.sheet.style.display = "block";
    els.sheet.style.opacity = "1";
    els.face.innerHTML = summaryInner(day);
  }

  function setProgress(p, dir) {
    const theta = dir > 0 ? -172 * p : -172 * (1 - p);
    const lift = Math.sin(Math.PI * p);
    els.sheet.style.transform = `rotateY(${theta.toFixed(2)}deg)`;
    els.sheet.style.opacity = dir > 0
      ? (1 - Math.max(0, (p - 0.42) / 0.3)).toFixed(3)
      : (Math.max(0, (p - 0.5) / 0.22)).toFixed(3);
    els.face.style.filter = `brightness(${(1 - 0.1 * lift).toFixed(3)})`;
    els.curl.style.transform = `rotateY(${(-26 * lift).toFixed(2)}deg)`;
    els.shade.style.opacity = (0.85 * lift).toFixed(3);

    const k = Math.max(0, Math.min(1, (p - 0.45) / 0.4));
    els.lOut.style.opacity = 1 - k;
    els.lIn.style.opacity = k;
    els.cast.style.opacity = (0.85 * lift).toFixed(3);
  }

  function beginFlip(dir) {
    if (cadUi.anim || cadUi.peel || !els) return null;
    const from = viewIso();
    const target = shiftIso(from, dir);
    if (target < startIso() || target > tomorrowIso()) return null;
    const out = dayModel(from), inc = dayModel(target);
    buildSheet(dir > 0 ? out : inc);
    els.lOut.innerHTML = ledgerInner(out);
    els.lIn.innerHTML = ledgerInner(inc);
    els.lIn.style.opacity = "0";
    els.pgR.innerHTML = dir > 0 ? summaryInner(inc) : summaryInner(out);
    return { dir, target, out, inc };
  }

  function applyFlip(ctx, p) {
    setProgress(p, ctx.dir);
    const lift = Math.sin(Math.PI * p);
    const blur = (1.6 * lift).toFixed(2);
    els.pgR.style.filter = blur > 0.05
      ? `blur(${blur}px) brightness(${(0.98 - 0.12 * lift).toFixed(2)})`
      : "";
    if (ctx.dir < 0 && p > 0.5) els.pgR.innerHTML = summaryInner(ctx.inc);
  }

  function animateTo(ctx, from, to, commit) {
    const t0 = performance.now();
    const durMs = Math.max(120, Math.abs(to - from) * 520);
    cadUi.anim = setInterval(() => {
      const t = Math.min(1, (performance.now() - t0) / durMs);
      const p = from + (to - from) * (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
      applyFlip(ctx, p);
      if (t < 1) return;
      clearInterval(cadUi.anim);
      cadUi.anim = null;
      if (commit) cadUi.date = ctx.target;
      paint(viewIso());
    }, 16);
  }

  function runFlip(dir) {
    if (cadUi.anim || cadUi.peel) return;
    const ctx = beginFlip(dir);
    if (!ctx) {
      toast(dir > 0 ? "That’s the last page" : "That’s the first page");
      return;
    }
    animateTo(ctx, 0, 1, true);
  }

  function goToday() {
    if (cadUi.anim || cadUi.peel) return;
    cadUi.date = todayIso();
    paint(viewIso());
  }

  function titleDraft() {
    const root = document.getElementById("view-cadence");
    const inp = root && root.querySelector(".cad-title-input");
    return inp ? inp.value : "";
  }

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
    if ("cadPrev" in d) { runFlip(-1); return; }
    if ("cadNext" in d) { runFlip(1); return; }
    if ("cadToday" in d) { goToday(); return; }
    if (cadUi.anim || cadUi.peel) return;

    if (d.cadS) { cadUi.sub = d.cadS; paint(iso, { draft: titleDraft() }); return; }
    if (d.cadL) { cadUi.len = +d.cadL; cadUi.custom = ""; paint(iso, { draft: titleDraft() }); return; }

    if (d.cadDone) {
      const x = dayBlocks(iso).find((x) => String(x.id) === String(d.cadDone));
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
      cad.blocks[iso] = dayBlocks(iso).filter((x) => String(x.id) !== String(d.cadDel));
      persist();
      paint(iso);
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
      const a = place(q, iso);
      toast(a === false ? "No free slot left on this page" : "Pencilled in at " + fmt(a));
      persist();
      paint(iso);
      return;
    }
    if (d.cadLog) {
      const sid = cadUi.sub || (cadSubjects()[0] && cadSubjects()[0].id);
      if (!sid) return toast("Pick a subject first");
      if (addTime(iso, sid, +d.cadLog)) {
        toast("Added " + dur(+d.cadLog) + " · " + cadName(sid));
        if (typeof renderAll === "function") renderAll();
        else paint(iso);
      }
      return;
    }
    if ("cadAll" in d) {
      let k = 0;
      for (const q of cad.queue.slice()) {
        if (place(q, iso) === false) break;
        k++;
      }
      toast(k ? k + " pencilled in" : "Nothing to place");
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

  document.addEventListener("input", (e) => {
    const inp = e.target.closest(".cad-for-custom input");
    if (!inp) return;
    cadUi.custom = inp.value;
    const box = inp.closest(".cad-for-custom");
    box.classList.toggle("on", !!inp.value.trim());
    const row = box.closest(".cad-opts");
    if (row) row.querySelectorAll(".cad-chip.dur").forEach((c) => c.classList.remove("on"));
  });

  document.addEventListener("submit", (e) => {
    const form = e.target.closest("[data-cad-custom]");
    if (!form) return;
    e.preventDefault();
    const iso = viewIso();
    const sid = cadUi.sub || (cadSubjects()[0] && cadSubjects()[0].id);
    if (!sid) return toast("Pick a subject first");
    const inp = form.querySelector("input");
    const raw = inp ? inp.value : "";
    if (typeof parseMins === "function") {
      const sec = parseMins(raw);
      if (sec <= 0) { if (inp) { inp.classList.add("bad"); inp.focus(); } return toast("Try 45, 1:30 or 90m"); }
      if (typeof clockLog === "function" && clockLog(sid, raw, iso)) {
        if (inp) inp.value = "";
        toast("Added " + dur(Math.round(sec / 60)) + " · " + cadName(sid));
        if (typeof renderAll === "function") renderAll();
        else paint(iso);
      }
      return;
    }
    const m = parseFloat(String(raw).replace(/[^\d.]/g, ""));
    if (!m) return toast("Enter minutes");
    if (addTime(iso, sid, m)) {
      if (inp) inp.value = "";
      toast("Added " + dur(m));
      paint(iso);
    }
  });

  // Swipe and corner-peel on the paper.
  document.addEventListener("pointerdown", (e) => {
    if (typeof ui !== "undefined" && ui.view !== "cadence") return;
    if (cadUi.anim || cadUi.peel || !els) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest("input, textarea, select, button, label, a")) return;
    if (!e.target.closest(".cad-book")) return;
    const r = els.book.getBoundingClientRect();
    const grab = Math.max(90, r.width * 0.13);
    if (e.clientX > r.right - grab && e.clientY > r.bottom - grab) {
      const ctx = beginFlip(1);
      if (!ctx) return;
      cadUi.peel = { ctx, p: 0, startX: e.clientX };
      applyFlip(ctx, 0);
      e.preventDefault();
      return;
    }
    swipe = { x: e.clientX, y: e.clientY };
  });

  document.addEventListener("pointermove", (e) => {
    if (!cadUi.peel) return;
    cadUi.peel.p = Math.max(0, Math.min(1, (cadUi.peel.startX - e.clientX) / 240));
    applyFlip(cadUi.peel.ctx, cadUi.peel.p);
  });

  document.addEventListener("pointerup", (e) => {
    if (cadUi.peel) {
      const ctx = cadUi.peel.ctx, p = cadUi.peel.p;
      cadUi.peel = null;
      if (p > 0.35) animateTo(ctx, p, 1, true);
      else animateTo(ctx, p, 0, false);
      return;
    }
    if (swipe) {
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy)) runFlip(dx < 0 ? 1 : -1);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (typeof ui !== "undefined" && ui.view !== "cadence") return;
    const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || "");
    if (typing) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); runFlip(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); runFlip(1); }
  });

  let rz;
  window.addEventListener("resize", () => {
    if (typeof ui !== "undefined" && ui.view === "cadence" && !cadUi.anim && !cadUi.peel) {
      clearTimeout(rz);
      rz = setTimeout(() => paint(viewIso(), { draft: titleDraft() }), 180);
    }
  });

  setInterval(() => {
    if (typeof ui !== "undefined" && ui.view === "cadence" && !cadUi.anim && !cadUi.peel && isToday(viewIso())) {
      paint(viewIso(), { draft: titleDraft() });
    }
  }, 60000);

  function renderCadence() {
    const root = document.getElementById("view-cadence");
    if (!root) return;
    if (typeof ui !== "undefined" && ui.view && ui.view !== "cadence" && root.dataset.ready) return;
    paint(viewIso(), { draft: titleDraft() });
  }

  global.renderCadence = renderCadence;
})(typeof window !== "undefined" ? window : globalThis);

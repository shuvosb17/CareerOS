/* ==========================================================================
   Cadence — study planner (section 08).
   turn.js day flip with 64.5% / 35.5% spread; subjects from qb (minus job).
   ========================================================================== */
(function (global) {
  const D0 = 6, D1 = 23, HROW = 56, GOAL = 360;
  const LEFT_RATIO = 0.645;
  const LENS = [[15, "15m"], [30, "30m"], [45, "45m"], [60, "1h"], [90, "1.5h"], [120, "2h"]];
  const PALETTE = ["#ffb35c", "#8fc7ff", "#a6e08a", "#ffe066", "#7fe0d0", "#d9a6ff"];

  const cadUi = {
    date: null,
    sub: null,
    len: 60,
    flt: "",
    turning: false,
    book: null,
    leftW: 0,
    rightW: 0,
    bookH: 0,
    ignoreTurned: false,
  };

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

  function clampDate(iso) {
    const lo = startIso();
    const hi = todayIso();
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

  function daysToBcs() {
    if (typeof TOTAL_DAYS === "number" && typeof TODAY === "number") {
      return Math.max(0, TOTAL_DAYS - Math.max(0, TODAY));
    }
    return 90;
  }

  function persist() {
    if (typeof save === "function") save();
  }

  function measureBook(root) {
    const pad = 32;
    const visW = Math.max(640, (root.clientWidth || window.innerWidth) - pad);
    const leftW = Math.round(visW * LEFT_RATIO);
    const rightW = Math.max(220, visW - leftW);
    const bookH = Math.max(620, Math.min(window.innerHeight - 160, 900));
    cadUi.leftW = leftW;
    cadUi.rightW = rightW;
    cadUi.bookH = bookH;
    return { visW: leftW + rightW, leftW, rightW, bookH, turnW: 2 * leftW };
  }

  function timelineHtml(iso) {
    const blocks = dayBlocks(iso);
    const onToday = isToday(iso);
    const n = nowM();
    const flt = cadUi.flt;
    const vb = blocks.filter((b) => !flt || b.s === flt);
    let tl = "";
    for (let i = D0; i <= D1; i++) tl += `<div class="cad-hr"><span>${fmt(i * 60)}</span></div>`;
    tl += vb.map((b) => `<div class="cad-e ${b.done ? "done" : ""}" style="top:${(b.at - D0 * 60) / 60 * HROW}px;height:${Math.max(b.m / 60 * HROW, 34)}px">
      <button type="button" class="cad-box" data-cad-done="${b.id}" aria-label="Mark done">${b.done ? "✓" : ""}</button>
      <div class="cad-t"><span ${cStyle(b.s)}>${esc(b.t)}</span><small>${esc(cadName(b.s))}, ${dur(b.m)}</small></div>
      <button type="button" class="cad-x" data-cad-del="${b.id}" aria-label="Remove">✕</button>
    </div>`).join("");
    if (onToday && n >= D0 * 60 && n <= D1 * 60) {
      tl += `<div class="cad-now" style="top:${(n - D0 * 60) / 60 * HROW}px"><b>now</b></div>`;
    }
    return tl;
  }

  function leftPageHtml(iso) {
    const subs = cadSubjects();
    const onToday = isToday(iso);
    const flt = cadUi.flt;
    const canPrev = iso > startIso();
    return `
<div class="cad-page-inner cad-left-inner">
  <button type="button" class="cad-edge-prev" data-cad-prev ${canPrev ? "" : "disabled"} aria-label="Turn to previous day" title="Previous day"></button>
  <div class="cad-head">
    <div>
      <h1>Study ledger</h1>
      <div class="cad-date-row">
        <p class="cad-date cad-hand">${esc(fmtDateLabel(iso))}</p>
        ${onToday ? "" : `<button type="button" class="cad-today" data-cad-today>Today</button>`}
      </div>
    </div>
    <div class="cad-stamp"><span class="n">${daysToBcs()}</span><small>days to BCS</small></div>
  </div>
  <div class="cad-write">
    <div class="cad-line">
      <label class="cad-hand" for="cadTitle-${esc(iso)}">Next I’ll study</label>
      <input id="cadTitle-${esc(iso)}" class="cad-title-input" type="text" placeholder="a chapter or topic…" autocomplete="off">
    </div>
    <div class="cad-opts"><span class="cad-k cad-hand">subject</span><span class="cad-opts cad-subs">${
      subs.length
        ? subs.map((s) => `<button type="button" class="cad-hl ${s.id === cadUi.sub ? "on" : ""}" ${cStyle(s.id)} data-cad-s="${esc(s.id)}">${esc(s.name)}</button>`).join("")
        : `<span class="cad-empty">Add a subject in Exam first.</span>`
    }</span></div>
    <div class="cad-opts"><span class="cad-k cad-hand">for</span><span class="cad-opts">${
      LENS.map(([m, n]) => `<button type="button" class="cad-hl ${m === cadUi.len ? "on" : ""}" style="--c:var(--cad-rule)" data-cad-l="${m}">${n}</button>`).join("")
    }</span><button type="button" class="cad-go" data-cad-add>Write it down</button></div>
  </div>
  <div class="cad-opts" style="margin-bottom:6px"><span class="cad-k cad-hand">show</span><span class="cad-opts">${
    [["All", ""], ...subs.map((s) => [s.name, s.id])].map(([n, id]) =>
      `<button type="button" class="cad-hl ${flt === id ? "on" : ""}" ${id ? cStyle(id) : 'style="--c:var(--cad-rule)"'} data-cad-f="${esc(id)}">${esc(n)}</button>`
    ).join("")
  }</span></div>
  <div class="cad-tl">${timelineHtml(iso)}</div>
</div>`;
  }

  function rightPageHtml(iso) {
    const cad = ensureCad();
    const blocks = dayBlocks(iso);
    const onToday = isToday(iso);
    const n = nowM();
    const flt = cadUi.flt;
    const studied = studiedMins(iso);
    const up = onToday
      ? blocks.filter((b) => !b.done && b.at + b.m > n).sort((a, b) => a.at - b.at)[0]
      : blocks.filter((b) => !b.done).sort((a, b) => a.at - b.at)[0];
    const note = up
      ? `<span class="cad-k">${onToday ? (up.at <= n ? "doing now" : "up next, " + fmt(up.at)) : "on this page"}</span>
         <h2>${esc(up.t)}</h2>
         <span class="cad-hand" style="font-size:20px">${esc(cadName(up.s))}, ${dur(up.m)}</span><br>
         <button type="button" data-cad-done="${up.id}">Tick it off</button>`
      : `<span class="cad-k">all clear</span><h2>Nothing left on the page.</h2>
         <span class="cad-hand" style="font-size:20px">Write down a topic on the left.</span>`;
    const tot = GOAL / 30;
    const on = Math.min(tot, Math.floor(studied / 30));
    let g = "";
    for (let k = 0; k < tot; k += 5) {
      let s = "";
      for (let j = 0; j < 5 && k + j < tot; j++) {
        const o = k + j < on ? "" : "off";
        s += j < 4 ? `<i class="${o}"></i>` : `<u class="${o}"></u>`;
      }
      g += `<div class="cad-grp">${s}</div>`;
    }
    const vq = cad.queue.filter((q) => !flt || q.s === flt);
    const tallyTitle = onToday ? "Today’s tally" : `${fmtShort(iso)} tally`;
    const addLabel = onToday ? "add to today:" : `add to ${fmtShort(iso)}:`;
    return `
<div class="cad-page-inner cad-right-inner">
  <div class="cad-note">${note}</div>
  <h3>${esc(tallyTitle)}</h3>
  <div class="cad-tally" aria-label="Study time">${g}</div>
  <p class="cad-hand" style="font-size:23px;color:var(--cad-mu)">${dur(studied)} down, ${dur(Math.max(0, GOAL - studied))} to reach ${dur(GOAL)}</p>
  <div class="cad-sec">
    <h3>To pencil in <span class="cad-hand" style="font-size:21px;color:var(--cad-mu)">${cad.queue.length ? "(" + cad.queue.length + ")" : ""}</span></h3>
    <ul class="cad-q">${
      vq.length
        ? vq.map((q) => `<li>
            <span class="cad-t"><span ${cStyle(q.s)}>${esc(q.t)}</span> <small>${dur(q.m)}</small></span>
            <button type="button" class="cad-pen" data-cad-fit="${q.id}">pencil in</button>
            <button type="button" class="cad-x" data-cad-qd="${q.id}" aria-label="Remove">✕</button>
          </li>`).join("")
        : `<li class="cad-empty">Nothing waiting. Good.</li>`
    }</ul>
    <div class="cad-row" style="margin-top:12px"><button type="button" class="cad-sm" data-cad-all>Pencil in all</button></div>
  </div>
  <div class="cad-sec">
    <h3>Studied from books?</h3>
    <div class="cad-row">
      <span class="cad-hand" style="font-size:21px;color:var(--cad-mu)">${esc(addLabel)}</span>
      <button type="button" class="cad-sm" data-cad-log="30">+30m</button>
      <button type="button" class="cad-sm" data-cad-log="60">+1h</button>
      <button type="button" class="cad-sm" data-cad-log="120">+2h</button>
    </div>
    <form class="cad-row cad-custom" data-cad-custom style="margin-top:10px">
      <input type="text" name="mins" placeholder="45, 1:30, 90m…" inputmode="text" autocomplete="off" aria-label="Custom minutes">
      <button type="submit" class="cad-sm">Add</button>
    </form>
  </div>
</div>`;
  }

  function destroyBook() {
    const $ = global.jQuery;
    if ($ && cadUi.book && cadUi.book.data("turn")) {
      try { cadUi.book.turn("destroy"); } catch (e) { /* ignore */ }
    }
    cadUi.book = null;
  }

  function pageSheet(side, iso, leftW, rightW, bookH) {
    const w = side === "left" ? leftW : rightW;
    const html = side === "left" ? leftPageHtml(iso) : rightPageHtml(iso);
    return `<div class="cad-sheet own-size cad-sheet-${side}" style="width:${w}px;height:${bookH}px">${html}</div>`;
  }

  function bindTurnEvents($book) {
    $book.off(".cad");
    $book.on("turning.cad", function (e, page) {
      if (cadUi.ignoreTurned) return;
      const iso = viewIso();
      // Pages 2–3 = previous day; 4–5 = current; 6–7 = next.
      if (page <= 3 && iso <= startIso()) {
        e.preventDefault();
        toast("That’s the first page");
        return;
      }
      if (page >= 6 && iso >= todayIso()) {
        e.preventDefault();
        toast("Already on today");
      }
    });
    $book.on("turned.cad", function (e, page) {
      if (cadUi.ignoreTurned) return;
      let next = viewIso();
      if (page <= 3) next = shiftIso(viewIso(), -1);
      else if (page >= 6) next = shiftIso(viewIso(), 1);
      else return; // still on current spread (4–5)
      next = clampDate(next);
      if (next === viewIso() && page >= 4 && page <= 5) return;
      cadUi.date = next;
      cadUi.turning = true;
      // Recenter window on the new current day at pages 4–5.
      setTimeout(() => {
        rebuildFlipbook(true);
        cadUi.turning = false;
      }, 30);
    });
  }

  function rebuildFlipbook(keepShell) {
    const root = document.getElementById("view-cadence");
    if (!root) return;
    const $ = global.jQuery;
    if (!$ || typeof $.fn.turn !== "function") {
      root.innerHTML = `<div class="cad-fallback">Cadence flip engine failed to load.</div>`;
      return;
    }

    const cad = ensureCad();
    const subs = cadSubjects();
    if (!cadUi.sub || !subs.some((s) => s.id === cadUi.sub)) {
      cadUi.sub = subs[0] ? subs[0].id : null;
    }

    const iso = viewIso();
    const prev = iso > startIso() ? shiftIso(iso, -1) : null;
    const next = iso < todayIso() ? shiftIso(iso, 1) : null;
    const dims = measureBook(root);
    const { leftW, rightW, bookH, turnW, visW } = dims;

    const night = root.dataset.cadTheme === "night" ? "night" : "";
    if (!keepShell || !root.querySelector(".cad-flip-wrap")) {
      root.dataset.ready = "1";
      if (night) root.dataset.cadTheme = "night";
      root.innerHTML = `
<button type="button" class="cad-tg" data-cad-tg aria-label="Night lamp" title="Night lamp">
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 18h6"/><path d="M10 21h4"/>
    <path d="M12 3a6 6 0 0 0-4 10.5V15h8v-1.5A6 6 0 0 0 12 3z"/>
    <path d="M9.5 9.5c.6-1 1.5-1.6 2.5-1.6"/>
  </svg>
</button>
<div class="cad-flip-wrap" style="width:${visW}px">
  <div class="cad-spine" aria-hidden="true"></div>
  <div class="cad-flipbook" id="cadFlipbook"></div>
</div>`;
    } else {
      const wrap = root.querySelector(".cad-flip-wrap");
      if (wrap) wrap.style.width = visW + "px";
    }

    destroyBook();

    const $book = $(root.querySelector(".cad-flipbook"));
    $book.empty();
    // turn.js: even = left, odd = right. Window: 2–3 prev, 4–5 current, 6–7 next.
    // Page 1 filler so pairs align on even/odd.
    $book.append(`<div class="hard cad-sheet own-size" style="width:${rightW}px;height:${bookH}px"></div>`);
    if (prev) {
      $book.append(pageSheet("left", prev, leftW, rightW, bookH));
      $book.append(pageSheet("right", prev, leftW, rightW, bookH));
    } else {
      $book.append(`<div class="cad-sheet own-size cad-sheet-left cad-disabled" style="width:${leftW}px;height:${bookH}px"></div>`);
      $book.append(`<div class="cad-sheet own-size cad-sheet-right cad-disabled" style="width:${rightW}px;height:${bookH}px"></div>`);
    }
    $book.append(pageSheet("left", iso, leftW, rightW, bookH));
    $book.append(pageSheet("right", iso, leftW, rightW, bookH));
    if (next) {
      $book.append(pageSheet("left", next, leftW, rightW, bookH));
      $book.append(pageSheet("right", next, leftW, rightW, bookH));
    } else {
      $book.append(`<div class="cad-sheet own-size cad-sheet-left cad-disabled" style="width:${leftW}px;height:${bookH}px"></div>`);
      $book.append(`<div class="cad-sheet own-size cad-sheet-right cad-disabled" style="width:${rightW}px;height:${bookH}px"></div>`);
    }

    cadUi.ignoreTurned = true;
    $book.turn({
      width: turnW,
      height: bookH,
      autoCenter: false,
      display: "double",
      acceleration: true,
      gradients: true,
      elevation: 50,
      duration: 600,
      page: 4,
      when: {
        turned() { /* bound below too */ },
      },
    });
    cadUi.book = $book;
    bindTurnEvents($book);
    // Ensure we sit on the current spread.
    try { $book.turn("page", 4); } catch (e) { /* ignore */ }
    setTimeout(() => { cadUi.ignoreTurned = false; }, 50);
  }

  function goPrev() {
    if (!cadUi.book || cadUi.turning) return;
    if (viewIso() <= startIso()) return toast("That’s the first page");
    cadUi.book.turn("previous");
  }

  function goNext() {
    if (!cadUi.book || cadUi.turning) return;
    if (viewIso() >= todayIso()) return toast("Already on today");
    cadUi.book.turn("next");
  }

  function goToday() {
    const iso = todayIso();
    if (viewIso() === iso) return;
    cadUi.date = iso;
    rebuildFlipbook(true);
  }

  function renderCadence() {
    const root = document.getElementById("view-cadence");
    if (!root) return;
    if (typeof ui !== "undefined" && ui.view && ui.view !== "cadence" && root.dataset.ready) return;
    rebuildFlipbook(false);
  }

  document.addEventListener("click", (e) => {
    const root = document.getElementById("view-cadence");
    if (!root || !root.contains(e.target)) return;
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    const cad = ensureCad();
    const iso = viewIso();

    if ("cadTg" in d) {
      root.dataset.cadTheme = root.dataset.cadTheme === "night" ? "" : "night";
      return;
    }
    if ("cadPrev" in d) { goPrev(); return; }
    if ("cadToday" in d) { goToday(); return; }
    if (d.cadS) { cadUi.sub = d.cadS; rebuildFlipbook(true); return; }
    if (d.cadL) { cadUi.len = +d.cadL; rebuildFlipbook(true); return; }
    if ("cadF" in d) { cadUi.flt = d.cadF || ""; rebuildFlipbook(true); return; }

    if (d.cadDone) {
      const x = dayBlocks(iso).find((x) => String(x.id) === String(d.cadDone));
      if (!x) return;
      x.done = !x.done;
      adjustTime(iso, x.s, x.done ? x.m : -x.m);
      if (x.done) toast("Ticked. +" + dur(x.m));
      persist();
      if (typeof renderAll === "function") renderAll();
      else rebuildFlipbook(true);
      return;
    }
    if (d.cadDel) {
      cad.blocks[iso] = dayBlocks(iso).filter((x) => String(x.id) !== String(d.cadDel));
      persist();
      rebuildFlipbook(true);
      return;
    }
    if (d.cadQd) {
      cad.queue = cad.queue.filter((x) => String(x.id) !== String(d.cadQd));
      persist();
      rebuildFlipbook(true);
      return;
    }
    if (d.cadFit) {
      const q = cad.queue.find((x) => String(x.id) === String(d.cadFit));
      if (!q) return;
      const a = place(q, iso);
      toast(a === false ? "No free slot left on this page" : "Pencilled in at " + fmt(a));
      persist();
      rebuildFlipbook(true);
      return;
    }
    if (d.cadLog) {
      const sid = cadUi.sub || (cadSubjects()[0] && cadSubjects()[0].id);
      if (!sid) return toast("Pick a subject first");
      if (addTime(iso, sid, +d.cadLog)) {
        toast("Added " + dur(+d.cadLog) + " · " + cadName(sid));
        if (typeof renderAll === "function") renderAll();
        else rebuildFlipbook(true);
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
      rebuildFlipbook(true);
      return;
    }
    if ("cadAdd" in d) {
      const field = root.querySelector(".cad-flipbook .page.p4 .cad-title-input")
        || Array.from(root.querySelectorAll(".cad-title-input")).find((el) => el.offsetParent !== null);
      const v = field ? field.value.trim() : "";
      if (!v) { if (field) field.focus(); return toast("Write a topic first"); }
      if (!cadUi.sub) return toast("Pick a subject first");
      cad.queue.push({ id: cad.uid++, t: v, s: cadUi.sub, m: cadUi.len });
      if (field) field.value = "";
      toast("Written down");
      persist();
      rebuildFlipbook(true);
      return;
    }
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
        else rebuildFlipbook(true);
      }
      return;
    }
    const m = parseFloat(String(raw).replace(/[^\d.]/g, ""));
    if (!m) return toast("Enter minutes");
    if (addTime(iso, sid, m)) {
      if (inp) inp.value = "";
      toast("Added " + dur(m));
      rebuildFlipbook(true);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (typeof ui !== "undefined" && ui.view !== "cadence") return;
    const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || "");
    if (typing) {
      if (e.key === "Enter" && document.activeElement && document.activeElement.classList.contains("cad-title-input")) {
        e.preventDefault();
        const btn = document.querySelector("#view-cadence [data-cad-add]");
        if (btn) btn.click();
      }
      return;
    }
    if (e.key === "ArrowLeft") { e.preventDefault(); goPrev(); }
    if (e.key === "ArrowRight") { e.preventDefault(); goNext(); }
  });

  window.addEventListener("resize", () => {
    if (typeof ui !== "undefined" && ui.view === "cadence" && !cadUi.turning) {
      clearTimeout(renderCadence._rz);
      renderCadence._rz = setTimeout(() => rebuildFlipbook(true), 180);
    }
  });

  setInterval(() => {
    if (typeof ui !== "undefined" && ui.view === "cadence" && isToday(viewIso()) && !cadUi.turning) {
      const root = document.getElementById("view-cadence");
      if (root && root.dataset.ready) rebuildFlipbook(true);
    }
  }, 60000);

  global.renderCadence = renderCadence;
})(typeof window !== "undefined" ? window : globalThis);

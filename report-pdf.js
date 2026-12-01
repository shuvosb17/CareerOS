/* ==========================================================================
   Print-ready exam reports for CareerOS.
   Opens a designed A4 HTML page; user saves as PDF via the browser print dialog.
   Depends on exams.js (qb*, qbScore, qbPrevAttempt, qbAttemptOrdinal, qbMistakes)
   and exam-ui helpers available at call time (esc, qTopicName, qFmt, qFmtMarks, qL, qPctAttempt).
   ========================================================================== */
(function (global) {
  const BRAND = "CareerOS – Shuvo's Personalized System";
  const R_ESC = (s) => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  function rTopicName(id) {
    if (typeof qTopicName === "function") return qTopicName(id);
    const t = typeof qbTopic === "function" ? qbTopic(id) : null;
    return t ? t.name : "(deleted)";
  }

  function rFmt(secs) {
    if (typeof qFmt === "function") return qFmt(secs);
    const s = Math.max(0, Math.round(Number(secs) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function rFmtMarks(m) {
    if (typeof qFmtMarks === "function") return qFmtMarks(m);
    if (m == null) return "—";
    const v = Math.round(m * 100) / 100;
    return Number.isInteger(v) ? String(v) : String(v);
  }

  function rLetter(j) {
    if (typeof qL === "function") return qL(j);
    return "ABCDE"[j] || "?";
  }

  function rPct(a) {
    if (typeof qPctAttempt === "function") return qPctAttempt(a);
    return a && a.total ? Math.round((100 * a.correct) / a.total) : 0;
  }

  function hydrateAttempt(a) {
    if (!a) return null;
    let items = (a.items || []).map((it) => ({ ...it }));
    const needs = a.compact || items.some((it) => !Array.isArray(it.opts) || it.q == null);
    if (needs && typeof qb !== "undefined") {
      const qMap = new Map((qb.questions || []).map((q) => [q.id, q]));
      items = items.map((it) => {
        const q = qMap.get(it.id);
        if (!q) {
          return {
            ...it,
            q: it.q || "(This question was removed from the bank.)",
            opts: Array.isArray(it.opts) ? it.opts : ["—", "—", "—", "—"],
            exp: it.exp || "",
            missing: true,
          };
        }
        return {
          ...it,
          q: q.q,
          opts: q.opts,
          exp: q.exp || "",
          topicId: it.topicId || q.topicId,
          ans: typeof it.ans === "number" ? it.ans : q.ans,
        };
      });
    }
    items = items.map((it) => ({ ...it, peeked: !!it.peeked, flag: !!it.flag }));
    return { ...a, items };
  }

  function gradeLabel(pct) {
    if (pct >= 90) return "Excellent";
    if (pct >= 75) return "Strong";
    if (pct >= 60) return "Good";
    if (pct >= 40) return "Needs work";
    return "Rebuild foundations";
  }

  function itemStatus(it) {
    if (it.pick == null && it.peeked) return "peeked";
    if (it.pick == null) return "skip";
    if (it.pick === it.ans) return "right";
    return "wrong";
  }

  function css() {
    return `
@page { size: A4; margin: 14mm 12mm 16mm; }
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0;
  background: #f3eee3; color: #1a1713;
  font-family: "Instrument Sans", "Segoe UI", sans-serif;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
body { font-size: 11pt; line-height: 1.45; }
.serif { font-family: "Fraunces", "Noto Serif Bengali", Georgia, serif; }
.mono { font-family: "DM Mono", ui-monospace, Consolas, monospace; }
.bn { font-family: "Noto Serif Bengali", "Fraunces", Georgia, serif; }
h1,h2,h3,h4 { font-family: "Fraunces", "Noto Serif Bengali", Georgia, serif; font-weight: 400; letter-spacing: -.02em; margin: 0; }
.eyebrow { font: 500 9pt/1.2 "DM Mono", monospace; letter-spacing: .14em; text-transform: uppercase; color: #6b6458; }
.sheet { max-width: 190mm; margin: 0 auto; padding-bottom: 10mm; }
.print-brand {
  display: none;
  font: 500 8pt/1.2 "DM Mono", monospace;
  letter-spacing: .04em;
  color: #6b6458;
  text-align: center;
}
.band {
  display: flex; justify-content: space-between; gap: 16px; align-items: flex-start;
  padding-bottom: 14px; border-bottom: 3px double #1a1713; margin-bottom: 18px;
}
.brand { font: 500 10pt/1 "DM Mono", monospace; letter-spacing: .16em; text-transform: uppercase; color: #6b1f2a; }
.band h1 { font-size: 28pt; line-height: .95; margin-top: 6px; }
.meta-right { text-align: right; font: 400 9pt/1.45 "DM Mono", monospace; color: #4a453c; }
.hero {
  display: grid; grid-template-columns: 140px 1fr; gap: 22px; align-items: center;
  padding: 18px; border: 1px solid #1a1713; background: #faf6ec; margin-bottom: 16px;
}
.ring-wrap { position: relative; width: 120px; height: 120px; margin: 0 auto; }
.ring-wrap svg { display: block; width: 120px; height: 120px; }
.hero-copy h2 { font-size: 22pt; line-height: 1.05; }
.grade {
  display: inline-block; margin-top: 8px; padding: 4px 10px;
  border: 1px solid #6b1f2a; color: #6b1f2a;
  font: 500 9pt/1 "DM Mono", monospace; letter-spacing: .1em; text-transform: uppercase;
}
.stats {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0 18px;
}
.stat {
  border: 1px solid #1a1713; padding: 10px 12px; background: #fffdf7;
}
.stat b { display: block; font: 300 20pt/1 "Fraunces", Georgia, serif; letter-spacing: -.03em; margin-top: 6px; }
.stat span { font: 500 8pt "DM Mono", monospace; letter-spacing: .1em; text-transform: uppercase; color: #6b6458; }
.section { margin: 18px 0; page-break-inside: avoid; }
.section h3 { font-size: 16pt; margin-bottom: 10px; border-bottom: 1px solid #cfc5b0; padding-bottom: 4px; }
.stack {
  display: flex; height: 16px; width: 100%; overflow: hidden; border: 1px solid #1a1713; margin: 8px 0 10px;
}
.stack i { display: block; height: 100%; }
.stack .ok { background: #2f6b3a; }
.stack .bad { background: #d4381d; }
.stack .skip { background: #b0a794; }
.stack .peek { background: #f3c53a; }
.legend { display: flex; flex-wrap: wrap; gap: 10px 16px; font: 400 9pt "DM Mono", monospace; color: #4a453c; }
.legend em { display: inline-block; width: 10px; height: 10px; margin-right: 6px; vertical-align: -1px; border: 1px solid #1a1713; }
.trow {
  display: grid; grid-template-columns: minmax(0,1.4fr) minmax(80px,1fr) 54px;
  gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px dotted #cfc5b0;
  font-size: 10pt;
}
.trow.weak .nm { color: #6b1f2a; font-weight: 600; }
.tbar { height: 8px; background: #e8e1d0; border: 1px solid #1a1713; }
.tbar i { display: block; height: 100%; background: #6b1f2a; }
.trend { width: 100%; height: 72px; margin-top: 8px; }
.qcard {
  break-inside: avoid; page-break-inside: avoid;
  border: 1px solid #1a1713; padding: 12px 14px; margin: 0 0 12px; background: #fffdf7;
}
.qcard header { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 6px; }
.qcard .no { font: 300 16pt/1 "Fraunces", Georgia, serif; min-width: 32px; }
.chip {
  font: 500 8pt/1 "DM Mono", monospace; letter-spacing: .08em; text-transform: uppercase;
  padding: 3px 7px; border: 1px solid currentColor;
}
.chip.right { color: #2f6b3a; }
.chip.wrong { color: #d4381d; }
.chip.skip { color: #6b6458; }
.chip.peeked { color: #8a6a00; border-style: dashed; }
.chip.review { color: #6b1f2a; border-style: dashed; background: #fff4c8; }
.qcard .tp { margin-left: auto; font: 400 8pt "DM Mono", monospace; color: #6b6458; }
.qcard .qt { font: 400 12pt/1.4 "Fraunces", "Noto Serif Bengali", Georgia, serif; margin: 8px 0 10px; white-space: pre-wrap; }
.opts { list-style: none; padding: 0; margin: 0; }
.opts li {
  display: grid; grid-template-columns: 22px 1fr auto; gap: 8px; align-items: start;
  padding: 5px 8px; border: 1px solid transparent; margin-bottom: 3px;
}
.opts li.ok { background: #e7f3ea; border-color: #2f6b3a; }
.opts li.bad { background: #fdeae5; border-color: #d4381d; }
.opts .k { font: 500 9pt "DM Mono", monospace; }
.opts em { font: 500 8pt/1.2 "DM Mono", monospace; font-style: normal; color: #6b6458; }
.exp {
  margin-top: 10px; padding: 8px 10px; border-left: 3px solid #6b1f2a; background: #f7f0df;
}
.exp p { margin: 4px 0 0; font: 400 10pt/1.45 "Noto Serif Bengali", "Fraunces", Georgia, serif; white-space: pre-wrap; }
.plan {
  border: 1px dashed #6b1f2a; padding: 14px 16px; background: #fff8e8; margin-top: 18px;
  page-break-inside: avoid;
}
.plan ul { margin: 8px 0 0; padding-left: 18px; }
.foot {
  margin-top: 22px; padding-top: 8px; border-top: 1px solid #cfc5b0;
  display: flex; justify-content: space-between; gap: 12px;
  font: 400 8pt "DM Mono", monospace; color: #6b6458;
}
.rowtbl { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
.rowtbl th, .rowtbl td { border-bottom: 1px solid #cfc5b0; padding: 7px 6px; text-align: left; }
.rowtbl th { font: 500 8pt "DM Mono", monospace; letter-spacing: .08em; text-transform: uppercase; color: #6b6458; }
@media print {
  body { background: #fff; }
  .no-print { display: none !important; }
  .sheet { padding-bottom: 18mm; }
  .print-brand {
    display: block;
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 4mm 12mm 5mm;
    border-top: 1px solid #cfc5b0;
    background: #fff;
  }
}
.toolbar-print {
  position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; justify-content: space-between;
  padding: 10px 12px; background: #1a1713; color: #f3eee3; margin-bottom: 16px;
}
.toolbar-print .tip { flex: 1 1 220px; font: 400 9pt/1.35 "DM Mono", monospace; color: #cfc5b0; }
.toolbar-print .acts { display: flex; gap: 10px; flex-wrap: wrap; }
.toolbar-print button {
  font: 500 10pt "DM Mono", monospace; letter-spacing: .08em; text-transform: uppercase;
  padding: 8px 14px; border: 1px solid #f3eee3; background: #f3c53a; color: #1a1713; cursor: pointer;
}
.toolbar-print button.ghost { background: transparent; color: #f3eee3; }
`;
  }

  function printToolbar() {
    return `<div class="toolbar-print no-print">
      <p class="tip">Tip: in the print dialog, turn off <b>Headers and footers</b> so about:blank is hidden. The footer will show “${R_ESC(BRAND)}”.</p>
      <div class="acts">
        <button type="button" onclick="window.print()">Save as PDF</button>
        <button type="button" class="ghost" onclick="window.close()">Close</button>
      </div>
    </div>`;
  }

  function ringSvg(pct) {
    const value = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    const r = 52;
    const c = 2 * Math.PI * r;
    const dash = (value / 100) * c;
    // Rotate only the ring arcs; keep the score text unrotated and optically centered.
    return `<svg viewBox="0 0 120 120" aria-hidden="true">
      <g transform="rotate(-90 60 60)">
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="#e8e1d0" stroke-width="10"/>
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="#6b1f2a" stroke-width="10"
          stroke-linecap="round" stroke-dasharray="${dash} ${c}" />
      </g>
      <text x="60" y="58" text-anchor="middle" dominant-baseline="central"
        font-family="Fraunces, Georgia, serif" font-weight="300" font-size="34"
        fill="#1a1713" letter-spacing="-1.2">${value}</text>
      <text x="60" y="78" text-anchor="middle" dominant-baseline="central"
        font-family="DM Mono, monospace" font-weight="500" font-size="10"
        fill="#6b6458" letter-spacing="1.2">%</text>
    </svg>`;
  }

  function trendSvg(chain) {
    if (!chain || chain.length < 2) return "";
    const w = 520; const h = 72; const p = 10;
    const pts = chain.map((a, i) => {
      const x = chain.length === 1 ? w / 2 : p + (i * (w - p * 2)) / (chain.length - 1);
      const y = p + (1 - (rPct(a) / 100)) * (h - p * 2);
      return { x, y, pct: rPct(a) };
    });
    return `<svg class="trend" viewBox="0 0 ${w} ${h}" role="img" aria-label="Score trend">
      <polyline points="${pts.map((pt) => `${pt.x},${pt.y}`).join(" ")}" fill="none" stroke="#1a1713" stroke-width="2" />
      ${pts.map((pt) => `<circle cx="${pt.x}" cy="${pt.y}" r="3" fill="#6b1f2a" />`).join("")}
    </svg>`;
  }

  function questionCard(it, i) {
    const st = itemStatus(it);
    const label = st === "right" ? "Correct" : st === "wrong" ? "Wrong" : st === "peeked" ? "Peeked" : "Skipped";
    const opts = (Array.isArray(it.opts) ? it.opts : []).map((o, j) => {
      const isAns = j === it.ans;
      const isPick = j === it.pick;
      const cls = isAns ? "ok" : (isPick && !isAns ? "bad" : "");
      const tag = isAns && isPick ? "Correct, your answer"
        : isAns ? (st === "peeked" ? "Correct (peeked)" : "Correct")
          : isPick ? "Your answer" : "";
      return `<li class="${cls}"><span class="k">${rLetter(j)}</span><span class="t bn">${R_ESC(o)}</span><em>${tag}</em></li>`;
    }).join("");
    return `<article class="qcard">
      <header>
        <span class="no">${String(i + 1).padStart(2, "0")}</span>
        <span class="chip ${st}">${label}</span>
        ${it.flag ? `<span class="chip review">For review</span>` : ""}
        <span class="tp">${R_ESC(rTopicName(it.topicId))}</span>
      </header>
      <p class="qt bn">${R_ESC(it.q || "")}</p>
      <ol class="opts">${opts}</ol>
      ${it.exp ? `<div class="exp"><span class="eyebrow">Explanation</span><p class="bn">${R_ESC(it.exp)}</p></div>` : ""}
    </article>`;
  }

  function attemptHtml(a, opts) {
    const att = hydrateAttempt(a);
    const items = att.items || [];
    const neg = typeof att.neg === "number" ? att.neg : 0;
    const sc = typeof qbScore === "function" ? qbScore(items, neg) : {
      total: items.length,
      correct: items.filter((x) => x.pick === x.ans).length,
      wrong: items.filter((x) => x.pick != null && x.pick !== x.ans).length,
      skipped: items.filter((x) => x.pick == null).length,
      marks: 0,
      pct: 0,
      byTopic: {},
      neg,
    };
    const peekedN = items.filter((it) => it.pick == null && !!it.peeked).length;
    const skippedN = items.filter((it) => it.pick == null && !it.peeked).length;
    const flaggedN = items.filter((it) => !!it.flag).length;
    const secs = att.secs || 0;
    const pace = sc.total ? Math.round(secs / sc.total) : 0;
    const topicsTitle = (att.topicIds || []).map(rTopicName).filter(Boolean).join(" + ") || "Mixed paper";
    const sid = typeof qbAttemptSubjectId === "function" ? qbAttemptSubjectId(att) : (att.subjectId || null);
    const subj = sid && typeof qbSubject === "function" ? qbSubject(sid) : null;
    const ord = typeof qbAttemptOrdinal === "function" ? qbAttemptOrdinal(att) : { index: 1, total: 1 };
    const prev = typeof qbPrevAttempt === "function" ? qbPrevAttempt(att.topicIds, att.id) : null;
    const prevPct = prev && prev.total ? Math.round((100 * prev.correct) / prev.total) : null;
    const delta = prevPct == null ? null : sc.pct - prevPct;
    const chain = typeof qbAttemptChain === "function" ? qbAttemptChain(att) : [att];

    const topicRows = Object.keys(sc.byTopic || {}).map((tid) => {
      const b = sc.byTopic[tid];
      const pct = b.total ? Math.round((100 * b.correct) / b.total) : 0;
      return { tid, name: rTopicName(tid), ...b, pct };
    }).sort((x, y) => x.pct - y.pct || y.total - x.total);

    const wrongItems = items.map((it, i) => ({ it, i })).filter(({ it }) => itemStatus(it) === "wrong");
    const reviewItems = items.map((it, i) => ({ it, i })).filter(({ it }) => !!it.flag);
    const otherItems = items.map((it, i) => ({ it, i })).filter(({ it }) => itemStatus(it) !== "wrong" && !it.flag);

    const openMistakes = typeof qbMistakes === "function"
      ? qbMistakes("open").filter((m) => items.some((it) => it.id === m.q.id)).length
      : 0;

    const okW = sc.total ? (100 * sc.correct) / sc.total : 0;
    const badW = sc.total ? (100 * sc.wrong) / sc.total : 0;
    const peekW = sc.total ? (100 * peekedN) / sc.total : 0;
    const skipW = Math.max(0, 100 - okW - badW - peekW);

    const toolbar = (opts && opts.autoPrint === false) ? "" : printToolbar();

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${R_ESC(topicsTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,200..700;1,9..144,200..700&family=Instrument+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&family=Noto+Serif+Bengali:wght@400;600&display=swap" rel="stylesheet" />
  <style>${css()}</style>
</head>
<body>
  ${toolbar}
  <div class="sheet">
    <header class="band">
      <div>
        <div class="brand">CareerOS</div>
        <h1>Exam Report</h1>
        <p class="eyebrow" style="margin-top:8px">${R_ESC(topicsTitle)}</p>
      </div>
      <div class="meta-right">
        <div>${subj ? R_ESC(subj.name) : "—"}</div>
        <div>${new Date(att.date).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
        <div>${att.mode === "practice" ? "Practice" : "Exam"} · ${rFmt(secs)}</div>
        <div>Attempt ${ord.index} of ${ord.total}</div>
        <div>ID ${R_ESC(String(att.id || "").slice(0, 18))}</div>
      </div>
    </header>

    <section class="hero">
      <div class="ring-wrap">${ringSvg(sc.pct)}</div>
      <div class="hero-copy">
        <h2>${sc.correct}<span style="font-weight:300;color:#6b6458"> / ${sc.total}</span></h2>
        <div class="grade">${gradeLabel(sc.pct)}</div>
        <p style="margin:10px 0 0;color:#4a453c">
          Marks ${rFmtMarks(sc.marks)}${sc.neg ? ` (−${sc.neg} per wrong)` : " · no penalty"}
          ${prevPct == null ? "" : ` · vs previous ${prevPct}%${delta === 0 ? "" : delta > 0 ? ` (+${delta})` : ` (${delta})`}`}
        </p>
      </div>
    </section>

    <div class="stats">
      <div class="stat"><span>Correct</span><b>${sc.correct}</b></div>
      <div class="stat"><span>Wrong</span><b>${sc.wrong}</b></div>
      <div class="stat"><span>Skipped</span><b>${skippedN}</b></div>
      <div class="stat"><span>Peeked</span><b>${peekedN}</b></div>
      <div class="stat"><span>For review</span><b>${flaggedN}</b></div>
      <div class="stat"><span>Pace</span><b>${pace}<small style="font:500 9pt DM Mono,monospace"> s/q</small></b></div>
      <div class="stat"><span>Time</span><b style="font-size:18pt">${rFmt(secs)}</b></div>
      <div class="stat"><span>Open mistakes</span><b>${openMistakes}</b></div>
    </div>

    <section class="section">
      <h3>Answer breakdown</h3>
      <div class="stack">
        <i class="ok" style="width:${okW}%"></i>
        <i class="bad" style="width:${badW}%"></i>
        <i class="peek" style="width:${peekW}%"></i>
        <i class="skip" style="width:${skipW}%"></i>
      </div>
      <div class="legend">
        <span><em style="background:#2f6b3a"></em>Correct ${sc.correct}</span>
        <span><em style="background:#d4381d"></em>Wrong ${sc.wrong}</span>
        <span><em style="background:#f3c53a"></em>Peeked ${peekedN}</span>
        <span><em style="background:#b0a794"></em>Skipped ${skippedN}</span>
      </div>
    </section>

    ${topicRows.length ? `<section class="section">
      <h3>Topic performance</h3>
      ${topicRows.map((t) => `<div class="trow${t.pct < 60 ? " weak" : ""}">
        <div class="nm bn">${R_ESC(t.name)}</div>
        <div class="tbar"><i style="width:${t.pct}%"></i></div>
        <div class="mono">${t.correct}/${t.total} · ${t.pct}%</div>
      </div>`).join("")}
    </section>` : ""}

    ${chain.length > 1 ? `<section class="section">
      <h3>Score trend on this paper</h3>
      ${trendSvg(chain)}
      <p class="eyebrow" style="margin-top:6px">${chain.length} attempts · latest ${rPct(chain[chain.length - 1])}%</p>
    </section>` : ""}

    ${wrongItems.length || reviewItems.length ? `<section class="section">
      <h3>Needs attention</h3>
      ${wrongItems.map(({ it, i }) => questionCard(it, i)).join("")}
      ${reviewItems.filter(({ it }) => itemStatus(it) !== "wrong").map(({ it, i }) => questionCard(it, i)).join("")}
    </section>` : ""}

    ${otherItems.length ? `<section class="section">
      <h3>Full paper</h3>
      ${otherItems.map(({ it, i }) => questionCard(it, i)).join("")}
    </section>` : ""}

    <section class="plan">
      <span class="eyebrow">Study plan</span>
      <h3 style="margin-top:6px;font-size:18pt">What to do next</h3>
      <ul>
        ${topicRows.slice(0, 3).map((t) => `<li>Strengthen <b class="bn">${R_ESC(t.name)}</b> (${t.pct}% · ${t.correct}/${t.total})</li>`).join("") || "<li>Take another paper to unlock topic guidance.</li>"}
        ${flaggedN ? `<li>Revisit <b>${flaggedN}</b> marked question${flaggedN === 1 ? "" : "s"}: ${reviewItems.map(({ i }) => String(i + 1)).join(", ")}</li>` : ""}
        ${openMistakes ? `<li>${openMistakes} open mistake${openMistakes === 1 ? "" : "s"} from this paper remain in Fallback.</li>` : "<li>No open Fallback mistakes from this paper.</li>"}
      </ul>
    </section>

    <footer class="foot">
      <span>${R_ESC(BRAND)}</span>
      <span>${new Date().toLocaleString("en-GB")}</span>
    </footer>
  </div>
  <div class="print-brand">${R_ESC(BRAND)}</div>
  <script>
    (function () {
      const go = function () { setTimeout(function () { window.print(); }, 350); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(go).catch(go);
      else window.addEventListener("load", go);
    })();
  </script>
</body>
</html>`;
  }

  function summaryHtml(attempts, scopeLabel) {
    const list = (attempts || []).slice().sort((a, b) => (b.date || 0) - (a.date || 0));
    const avg = list.length ? Math.round(list.reduce((s, a) => s + rPct(a), 0) / list.length) : 0;
    const best = list.length ? Math.max(...list.map(rPct)) : 0;
    const day7 = Date.now() - 7 * 24 * 3600 * 1000;
    const recent = list.filter((a) => (a.date || 0) >= day7);
    const chron = list.slice().reverse();
    const bySubj = {};
    list.forEach((a) => {
      const sid = typeof qbAttemptSubjectId === "function" ? qbAttemptSubjectId(a) : a.subjectId;
      const name = sid && typeof qbSubject === "function" && qbSubject(sid) ? qbSubject(sid).name : (sid || "Unknown");
      if (!bySubj[name]) bySubj[name] = { n: 0, sum: 0 };
      bySubj[name].n++;
      bySubj[name].sum += rPct(a);
    });

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${R_ESC(scopeLabel || "Progress Summary")}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,200..700;1,9..144,200..700&family=Instrument+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&family=Noto+Serif+Bengali:wght@400;600&display=swap" rel="stylesheet" />
  <style>${css()}</style>
</head>
<body>
  ${printToolbar()}
  <div class="sheet">
    <header class="band">
      <div>
        <div class="brand">CareerOS</div>
        <h1>Progress Summary</h1>
        <p class="eyebrow" style="margin-top:8px">${R_ESC(scopeLabel || "All subjects")}</p>
      </div>
      <div class="meta-right">
        <div>${list.length} attempt${list.length === 1 ? "" : "s"}</div>
        <div>${new Date().toLocaleString("en-GB")}</div>
      </div>
    </header>
    <div class="stats">
      <div class="stat"><span>Attempts</span><b>${list.length}</b></div>
      <div class="stat"><span>Average</span><b>${list.length ? avg + "%" : "—"}</b></div>
      <div class="stat"><span>Best</span><b>${list.length ? best + "%" : "—"}</b></div>
      <div class="stat"><span>Last 7 days</span><b>${recent.length}</b></div>
    </div>
    ${chron.length > 1 ? `<section class="section"><h3>Score trend</h3>${trendSvg(chron)}</section>` : ""}
    <section class="section">
      <h3>By subject</h3>
      ${Object.keys(bySubj).map((name) => {
        const s = bySubj[name];
        const pct = Math.round(s.sum / s.n);
        return `<div class="trow"><div class="nm">${R_ESC(name)}</div><div class="tbar"><i style="width:${pct}%"></i></div><div class="mono">${s.n} · avg ${pct}%</div></div>`;
      }).join("") || "<p class='eyebrow'>No subject data</p>"}
    </section>
    <section class="section">
      <h3>Attempts</h3>
      <table class="rowtbl">
        <thead><tr><th>Date</th><th>Paper</th><th>Score</th><th>Marks</th><th>Time</th></tr></thead>
        <tbody>
          ${list.map((a) => `<tr>
            <td>${new Date(a.date).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
            <td class="bn">${R_ESC((a.topicIds || []).map(rTopicName).join(" + ") || "Mixed")}</td>
            <td>${rPct(a)}%</td>
            <td>${rFmtMarks(a.marks)}</td>
            <td>${rFmt(a.secs || 0)}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </section>
    <footer class="foot"><span>${R_ESC(BRAND)}</span><span>Summary export</span></footer>
  </div>
  <div class="print-brand">${R_ESC(BRAND)}</div>
  <script>
    (function () {
      const go = function () { setTimeout(function () { window.print(); }, 350); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(go).catch(go);
      else window.addEventListener("load", go);
    })();
  </script>
</body>
</html>`;
  }

  function openHtml(html) {
    const old = document.getElementById("rPrintFrame");
    if (old) old.remove();
    const f = document.createElement("iframe");
    f.id = "rPrintFrame";
    f.setAttribute("aria-hidden", "true");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(f);
    const d = f.contentWindow.document;
    d.open();
    d.write(html);
    d.close();
    f.contentWindow.addEventListener("afterprint", () => setTimeout(() => f.remove(), 500));
    return true;
  }

  global.qbReportHtml = function (attempt) {
    return attemptHtml(attempt, { autoPrint: true });
  };

  global.qbProgressReportHtml = function (attempts, scopeLabel) {
    return summaryHtml(attempts, scopeLabel);
  };

  global.qReportOpen = function (attempt) {
    if (!attempt) return false;
    return openHtml(attemptHtml(attempt, { autoPrint: true }));
  };

  global.qProgressReportOpen = function (attempts, scopeLabel) {
    if (!attempts || !attempts.length) return false;
    return openHtml(summaryHtml(attempts, scopeLabel));
  };
})(window);

// Day 1 is Friday 27 November 2026; day 155 is Friday 30 April 2027.
const START_DATE = new Date(2026, 10, 27);
const TOTAL_DAYS = 155;
const LEARNING_DAYS = 130; // days 131-155 are final revision, model tests and past papers
const FINAL_DAYS = TOTAL_DAYS - LEARNING_DAYS;
// Every 7th learning day is a weekly revision day, so the rest are study days.
const STUDY_DAYS = LEARNING_DAYS - Math.floor(LEARNING_DAYS / 7);

const PHASES = [
  { n: 1, name: "Foundation", focus: "Arithmetic, core grammar, programming & DSA", from: 1, to: 42, color: "#4f46e5" },
  { n: 2, name: "Core Build", focus: "Algebra, sentences, databases, networks & OS", from: 43, to: 86, color: "#059669" },
  { n: 3, name: "Advanced", focus: "Geometry, vocabulary, literature, software & emerging IT", from: 87, to: 130, color: "#d97706" },
  { n: 4, name: "Revision & Mocks", focus: "Full revision, model tests & past papers", from: 131, to: 155, color: "#e11d48" },
];

const REFS = {
  Arithmetic: "Khairul's Basic Math",
  Algebra: "Class 9–10 General Math + Khairul's",
  Geometry: "Class 9–10 General Math",
  "Mental Ability": "BCS Mental Ability (Professor's)",
  Grammar: "Wren & Martin + Professor's BCS English",
  Vocabulary: "Saifur's Vocabulary",
  Literature: "Professor's BCS English Literature",
  "Computing Basics": IT_BOOK,
  Database: IT_BOOK,
  Networking: IT_BOOK,
  "Systems & Architecture": IT_BOOK,
  "Web & Security": IT_BOOK,
  "Emerging & Theory": IT_BOOK,
};

// Spread `total` days over the weights, at least 1 day each (largest-remainder rounding).
function allocateDays(weights, total) {
  const sum = weights.reduce((a, w) => a + w, 0);
  const q = weights.map((w) => (w * total) / sum);
  const a = q.map((x) => Math.max(1, Math.floor(x)));
  let diff = total - a.reduce((s, x) => s + x, 0);
  while (diff > 0) {
    let best = 0;
    a.forEach((x, i) => { if (q[i] - x > q[best] - a[best]) best = i; });
    a[best]++; diff--;
  }
  while (diff < 0) {
    let best = -1;
    a.forEach((x, i) => { if (x > 1 && (best < 0 || x - q[i] > a[best] - q[best])) best = i; });
    a[best]--; diff++;
  }
  return a;
}
const scaleUnits = (units) => {
  const d = allocateDays(units.map((u) => u.days), STUDY_DAYS);
  return units.map((u, i) => ({ ...u, days: d[i] }));
};

// The base lists below were written for a 146-study-day routine. They are scaled to STUDY_DAYS further down.
const MATH_BASE = [
  { area: "Arithmetic", name: "Number System & Real Numbers", days: 5 },
  { area: "Arithmetic", name: "Divisibility, LCM & HCF", days: 4 },
  { area: "Arithmetic", name: "Fractions, Decimals & Simplification", days: 4 },
  { area: "Arithmetic", name: "Square/Cube Roots & Surds", days: 3 },
  { area: "Arithmetic", name: "Percentage", days: 6 },
  { area: "Arithmetic", name: "Profit & Loss", days: 6 },
  { area: "Arithmetic", name: "Simple & Compound Interest", days: 5 },
  { area: "Arithmetic", name: "Ratio, Proportion & Partnership", days: 5 },
  { area: "Arithmetic", name: "Average & Ages", days: 4 },
  { area: "Arithmetic", name: "Time & Work, Pipes & Cisterns", days: 5 },
  { area: "Arithmetic", name: "Speed, Distance, Trains & Boats", days: 7 },
  { area: "Arithmetic", name: "Mixture & Alligation", days: 4 },
  { area: "Algebra", name: "Algebraic Formulas & Identities", days: 5 },
  { area: "Algebra", name: "Polynomial Factorization", days: 4 },
  { area: "Algebra", name: "Linear & Simultaneous Equations", days: 5 },
  { area: "Algebra", name: "Quadratic Equations", days: 4 },
  { area: "Algebra", name: "Inequalities", days: 3 },
  { area: "Algebra", name: "Indices & Logarithms", days: 6 },
  { area: "Algebra", name: "AP & GP Series", days: 5 },
  { area: "Algebra", name: "Sets & Venn Diagrams", days: 4 },
  { area: "Algebra", name: "Permutation & Combination", days: 6 },
  { area: "Algebra", name: "Probability", days: 5 },
  { area: "Algebra", name: "Statistics (Mean, Median, Mode)", days: 5 },
  { area: "Geometry", name: "Lines, Angles & Circles", days: 5 },
  { area: "Geometry", name: "Triangles & Quadrilaterals", days: 6 },
  { area: "Geometry", name: "Pythagoras & Polygons", days: 4 },
  { area: "Geometry", name: "Trigonometry Basics", days: 5 },
  { area: "Geometry", name: "Mensuration — 2D", days: 4 },
  { area: "Geometry", name: "Mensuration — 3D", days: 4 },
  { area: "Mental Ability", name: "Number Series & Numerical Reasoning", days: 4 },
  { area: "Mental Ability", name: "Calendar, Clock & Mixed Problems", days: 4 },
];

const ENG_BASE = [
  { area: "Grammar", name: "Parts of Speech Overview", days: 3 },
  { area: "Grammar", name: "Noun, Number & Gender", days: 4 },
  { area: "Grammar", name: "Pronoun", days: 3 },
  { area: "Grammar", name: "Articles & Determiners", days: 4 },
  { area: "Vocabulary", name: "Words A–H (Meaning, Synonym, Antonym)", days: 8 },
  { area: "Grammar", name: "Adjective & Degree", days: 4 },
  { area: "Grammar", name: "Adverb", days: 3 },
  { area: "Grammar", name: "Verb: Finite & Non-finite", days: 5 },
  { area: "Grammar", name: "Tense", days: 6 },
  { area: "Grammar", name: "Subject–Verb Agreement", days: 4 },
  { area: "Vocabulary", name: "Words I–Q (Meaning, Synonym, Antonym)", days: 8 },
  { area: "Grammar", name: "Modals & Phrasal Verbs", days: 5 },
  { area: "Grammar", name: "Preposition", days: 6 },
  { area: "Grammar", name: "Conjunction & Interjection", days: 3 },
  { area: "Grammar", name: "Clauses (Noun, Adjective, Adverb)", days: 5 },
  { area: "Grammar", name: "Conditionals", days: 4 },
  { area: "Vocabulary", name: "Words R–Z (Meaning, Synonym, Antonym)", days: 8 },
  { area: "Grammar", name: "Sentence Types & Transformation", days: 5 },
  { area: "Grammar", name: "Voice", days: 4 },
  { area: "Grammar", name: "Narration", days: 4 },
  { area: "Grammar", name: "Sentence Correction", days: 6 },
  { area: "Vocabulary", name: "Idioms & Phrases", days: 6 },
  { area: "Vocabulary", name: "Synonyms & Antonyms (Mixed)", days: 3 },
  { area: "Vocabulary", name: "Spelling & One-word Substitution", days: 3 },
  { area: "Literature", name: "Periods, Old & Middle English", days: 3 },
  { area: "Literature", name: "Renaissance & Shakespeare", days: 5 },
  { area: "Literature", name: "Neoclassical Period", days: 3 },
  { area: "Literature", name: "Romantic Period", days: 4 },
  { area: "Literature", name: "Victorian Period", days: 4 },
  { area: "Literature", name: "Modern Period", days: 4 },
  { area: "Literature", name: "World Literature", days: 4 },
  { area: "Literature", name: "Literary Terms", days: 3 },
  { area: "Literature", name: "Quotations & Characters", days: 2 },
];

const FINAL_MATH = ["Arithmetic", "Algebra", "Geometry & Mensuration", "Mental Ability & Mixed"];
const FINAL_ENG = ["Grammar I (Parts of speech → Tense)", "Grammar II (Clauses → Correction)", "Vocabulary & Idioms", "Literature"];

function expandUnits(units) {
  const slots = [];
  units.forEach((u, ui) => {
    for (let p = 1; p <= u.days; p++) slots.push({ unit: ui, name: u.name, area: u.area, part: p, of: u.days, ref: REFS[u.area] });
  });
  return slots;
}

const MATH_UNITS = scaleUnits(MATH_BASE);
const ENG_UNITS = scaleUnits(ENG_BASE);

// IT units: the book's chapters in order. A chapter under 5 pages joins the one before it
// (or the next one when it comes first), then days are shared out by page count.
const IT_UNITS = (() => {
  const units = [];
  IT_CHAPTERS.forEach((ch) => {
    const last = units[units.length - 1];
    if (last && last.pages < 5) { last.chapters.push(ch); last.to = ch.to; last.pages += ch.pages; }
    else units.push({ chapters: [ch], from: ch.from, to: ch.to, pages: ch.pages, area: ch.area });
  });
  const d = allocateDays(units.map((u) => u.pages), STUDY_DAYS);
  return units.map((u, i) => ({ ...u, name: u.chapters.map((c) => c.short).join(" + "), days: d[i] }));
})();

// One slot per study day: the pages that day covers, split evenly inside its unit.
function expandItUnits() {
  const slots = [];
  IT_UNITS.forEach((u, ui) => {
    for (let j = 0; j < u.days; j++) {
      const from = u.from + Math.floor((j * u.pages) / u.days);
      const to = u.from + Math.floor(((j + 1) * u.pages) / u.days) - 1;
      const touched = IT_CHAPTERS.filter((c) => c.from <= to && c.to >= from);
      let mcq = 0, theory = 0;
      touched.forEach((c) => { const n = Math.min(c.to, to) - Math.max(c.from, from) + 1; if (c.kind === "mcq") mcq += n; else theory += n; });
      const names = touched.map((c) => c.short);
      slots.push({
        unit: ui, name: names.length > 2 ? `${names[0]} + ${names[1]} …` : names.join(" + "), chapters: names,
        area: u.area, from, to, kind: mcq > theory ? "mcq" : "theory", part: j + 1, of: u.days, ref: IT_BOOK,
      });
    }
  });
  return slots;
}

function buildPlan() {
  const m = expandUnits(MATH_UNITS);
  const e = expandUnits(ENG_UNITS);
  const t = expandItUnits();
  const plan = [null];
  let mi = 0, ei = 0, ti = 0, fk = 0, pk = 0;
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    if (d <= LEARNING_DAYS) {
      if (d % 7 === 0) {
        const week = d / 7;
        const prev = plan.slice(d - 6, d);
        const mTopics = [...new Set(prev.map((p) => p.math.name))];
        const eTopics = [...new Set(prev.map((p) => p.eng.name))];
        const iTopics = [...new Set(prev.flatMap((p) => p.it.chapters))];
        plan.push({ d, type: "rev", week, math: { name: "Weekly revision + quiz", area: "Review", topics: mTopics }, eng: { name: "Weekly revision + quiz", area: "Review", topics: eTopics }, it: { name: "Weekly revision + quiz", area: "Review", topics: iTopics, kind: "rev" } });
      } else {
        plan.push({ d, type: "study", math: m[mi++], eng: e[ei++], it: t[ti++] });
      }
    } else {
      const i = d - LEARNING_DAYS;
      // IT: model tests on the even days up to day 20 of this phase, past papers on the rest.
      let it;
      if (i % 2 === 0 && i <= 20) {
        const mt = IT_MODELS[i / 2 - 1];
        it = { name: mt.name, area: "Model test", kind: "mt", from: mt.from, to: mt.to, ref: IT_BOOK };
      } else {
        const b = IT_PYQ_BATCHES[pk++];
        it = { name: b.name, area: "Past papers", kind: "pyq", from: b.from, to: b.to, ref: IT_BOOK };
      }
      if (i % 5 === 0) {
        plan.push({ d, type: "mock", mockNo: i / 5, math: { name: `Model Test ${i / 5} — Math`, area: "Model test" }, eng: { name: `Model Test ${i / 5} — English`, area: "Model test" }, it });
      } else {
        plan.push({ d, type: "final", math: { name: `Revise: ${FINAL_MATH[fk % 4]}`, area: "Final revision" }, eng: { name: `Revise: ${FINAL_ENG[fk % 4]}`, area: "Final revision" }, it });
        fk++;
      }
    }
  }
  return plan;
}

const RESOURCES = [
  { title: "200 Days Routine (June 2026)", type: "pdf", subject: "all", src: "../200_Days_Rutine-June2026_52.pdf", note: "Official topic sequence reference", progress: 0 },
  { title: "BCS Ultimate Preparation Guide", type: "pdf", subject: "all", src: "../BCS_Ultimate_Preparation_Guide.pdf", note: "Strategy & syllabus overview", progress: 0 },
  { title: "Khairul's Basic Math", type: "book", subject: "math", note: "Arithmetic core", progress: 0 },
  { title: "Class 9–10 General Math (NCTB)", type: "book", subject: "math", note: "Algebra & geometry fundamentals", progress: 0 },
  { title: "Wren & Martin — High School Grammar", type: "book", subject: "eng", note: "Grammar rules + exercises", progress: 0 },
  { title: "Saifur's Vocabulary", type: "book", subject: "eng", note: "Words A–Z, synonyms & antonyms", progress: 0 },
  { title: "Professor's BCS English Literature", type: "book", subject: "eng", note: "Periods, writers, quotations", progress: 0 },
  { title: "Compact IT Job Solution (Preliminary)", type: "book", subject: "it", note: "Theory + practice MCQ, model tests and past papers, pp. 2–988", progress: 0 },
];

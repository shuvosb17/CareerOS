/* ==========================================================================
   Question bank core: storage, paste parser, exam sessions, scoring, backup.
   No DOM access here. The Exam tab UI lives in exam-ui.js.
   ========================================================================== */
const QB_KEY = "bcs-qbank";
const QB_LETTERS = "ABCDE";
const QB_BN = "কখগঘঙ";
const QB_ATTEMPT_LIMIT = 15;

/* Job Solution > Math as a tree of question scopes. official = count from the source screenshots.
   A node's scope is every question attached to it or to any node below it. */
const _n = (name, official, children) => ({ name, official, children: children || [] });
const JOB_MATH_TREE = [
  _n("Math", null, [
    _n("পাটিগণিত", 2072, [
      _n("বাস্তব সংখ্যা, গড়, ভগ্নাংশ, ল.সা.গু ও গ.সা.গু", 889, [
        _n("বাস্তব সংখ্যা, গড় ও ভগ্নাংশ", 270),
        _n("ল.সা.গু ও গ.সা.গু", 41),
      ]),
      _n("শতকরা, সরল ও যৌগিক মুনাফা, লাভ-ক্ষতি", 652, [
        _n("শতকরা", 117),
        _n("সরল ও যৌগিক মুনাফা", 35),
        _n("লাভ-ক্ষতি", 52),
      ]),
      _n("অংশীদারী হিসাব, অনুপাত ও সমানুপাত", 201),
      _n("ঐকিক নিয়ম", 205),
      _n("বয়স ও পরিমাপ সংক্রান্ত সমস্যা", 76),
      _n("নৌকা, ট্রেন, সময় ও গতিবেগ সংক্রান্ত সমস্যা", 39),
      _n("কাজ, নল ও চৌবাচ্চা সংক্রান্ত সমস্যা", 22),
    ]),
    _n("বীজগণিত", 1504, [
      _n("বীজগাণিতিক সূত্রাবলি ও এর প্রয়োগ", 334),
      _n("বহুপদী উৎপাদক ও এর বিশ্লেষণ", 89),
      _n("সরল ও দ্বিপদী সমীকরণ এবং সরল সহসমীকরণ", 387),
      _n("সরল ও দ্বিপদী অসমতা", 49),
      _n("সূচক ও লগারিদম", 284),
      _n("ধারা", 137, [
        _n("সমান্তর ধারা", 72),
        _n("গুণোত্তর ধারা", 33),
      ]),
      _n("সেট, ফাংশন ও ভেনচিত্র", 107),
      _n("বিন্যাস ও সমাবেশ", 52),
      _n("পরিসংখ্যান ও সম্ভাব্যতা", 64),
    ]),
    _n("জ্যামিতি", 988, [
      _n("রেখা, কোণ ও বৃত্ত সম্পর্কিত সমস্যা ও সমাধান", 340),
      _n("ত্রিভুজ সংক্রান্ত সমস্যা ও সমাধান", 197),
      _n("চতুর্ভুজ সংক্রান্ত সমস্যা ও সমাধান", 147),
      _n("পিথাগোরাসের উপপাদ্য এবং অন্যান্য বহুভুজ সংক্রান্ত সমস্যা ও সমাধান", 37),
      _n("ত্রিকোণমিতি", 102),
      _n("পরিমিতি", 197),
    ]),
  ]),
];
const qbNorm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

function qbDefault() {
  return {
    v: 8,
    subjects: [
      { id: "math", name: "Math" },
      { id: "eng", name: "English" },
      { id: "it", name: "IT" },
      { id: "job", name: "Job Solution" },
    ],
    topics: [],
    questions: [],
    attempts: [],
    stats: {},
    active: null,
  };
}

/* Job Solution > IT top-level subtopics (Compact IT Job Solution index, website-based MCQ sets excluded). */
const JOB_IT_TOPICS = [
  "Computer Fundamental / Introduction to Computer Systems",
  "Computer Programming (Structured & OOP)",
  "Programming in Java",
  "Data Structures & Algorithm",
  "Database Management System / Database Systems",
  "Data Communication",
  "Computer Networking",
  "Digital Electronics / Digital System / Digital Logic Design",
  "Operating System",
  "Basic Linux",
  "Software Engineering",
  "Software Architecture / Information System Design",
  "Computer Architecture & Organization",
  "Microprocessor & Interfacing, Assembly Language",
  "Web Technology (HTML, CSS, PHP & JavaScript)",
  "Cyber Security / Information Security",
  "Internet of Things (IOT)",
  "Cloud Computing",
  "Artificial Intelligence",
  "Discrete Mathematics",
  "Compiler Design",
  "Automata Theory / Theory of Computation & Basic Graph Theory",
  "Very Large-Scale Integration (VLSI)",
  "Numerical Analysis",
  "Basic Electronics",
  "Electrical Circuits",
  "Acronym",
];

// Idempotent. Seeds Job Solution > IT subtopics and returns any newly created topic objects.
function qbSeedJobIT(d) {
  const job = d.subjects.find((s) => s.id === "job" || String(s.name).trim().toLowerCase() === "job solution");
  if (!job) return [];
  const sid = job.id;
  const added = [];
  const hasPid = (t) => !!(t.parentId && d.topics.some((x) => x.id === t.parentId));
  const mkId = () => "top" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  // Find or create the "IT" parent node under Job Solution
  let itNode = d.topics.find((t) => t.subjectId === sid && !hasPid(t) && qbNorm(t.name) === qbNorm("IT"));
  if (!itNode) {
    itNode = { id: mkId(), subjectId: sid, name: "IT", parentId: null, order: 1 };
    d.topics.push(itNode);
    added.push(itNode);
  }
  const itId = itNode.id;
  JOB_IT_TOPICS.forEach((name, i) => {
    const ex = d.topics.find((t) => t.subjectId === sid && t.parentId === itId && qbNorm(t.name) === qbNorm(name));
    if (!ex) {
      const node = { id: mkId(), subjectId: sid, name, parentId: itId, order: i };
      d.topics.push(node);
      added.push(node);
    } else {
      ex.order = i; // keep order consistent on re-seed
    }
  });
  return added;
}

const SEED_CF_QUESTIONS = [
  {
    id: "q_it_cf_01",
    q: "A light sensitive device that converts drawing, printed text or other images into digital form is—",
    opts: ["Keyboard", "Plotter", "Scanner", "OMR"],
    ans: 2,
    exp: "A scanner is an optical input device that converts physical documents, photographs, drawings, and printed materials into digital form. The captured information can then be stored, edited, or processed by a computer. An OMR is specifically designed to detect marked areas on forms, while a scanner captures the overall image. Therefore, the correct answer is Scanner.",
  },
  {
    id: "q_it_cf_02",
    q: "In how many generations a computer can be classified?",
    opts: ["3", "4", "5", "6"],
    ans: 2,
    exp: "Computers are traditionally classified into five generations based on major technological developments. The first generation used vacuum tubes, the second used transistors, the third used integrated circuits, and the fourth used microprocessors. The fifth generation is associated with artificial intelligence and advanced computing technologies. Therefore, the conventional classification is five generations.",
  },
  {
    id: "q_it_cf_03",
    q: "Second generation computers are made of—",
    opts: ["Vacuum Tubes", "Transistors", "LSI", "VLSI"],
    ans: 1,
    exp: "Transistors were the main electronic components used in second-generation computers. They replaced the vacuum tubes used in first-generation computers. Transistors were smaller, faster, more reliable, consumed less electricity, and generated less heat. This made second-generation computers smaller and more efficient than their predecessors.",
  },
  {
    id: "q_it_cf_05",
    q: "Fifth generation computers are based on—",
    opts: ["Artificial Intelligence", "Programming Intelligence", "System Knowledge", "VLSI"],
    ans: 0,
    exp: "Fifth-generation computers are traditionally associated with Artificial Intelligence (AI). The goal of this generation is to develop systems capable of intelligent tasks such as learning, reasoning, natural-language processing, and knowledge representation. Advanced processing and parallel computing technologies also support these systems. Therefore, Artificial Intelligence is the correct answer.",
  },
  {
    id: "q_it_cf_06",
    q: "First generation of computer was based on which technology?",
    opts: ["Transistor", "LSI", "VLSI", "Vacuum Tube"],
    ans: 3,
    exp: "Vacuum tubes were the primary electronic components used in first-generation computers. These computers were very large, expensive, consumed a great deal of electricity, and produced substantial heat. ENIAC is a well-known example of a first-generation electronic computer. Transistors replaced vacuum tubes in the second generation.",
  },
  {
    id: "q_it_cf_07",
    q: "Microprocessor was introduced in which generation of computer?",
    opts: ["Second Generation", "Fourth Generation", "Both (A) and (B)", "Third Generation"],
    ans: 1,
    exp: "The microprocessor became the defining technology of fourth-generation computers. A microprocessor integrates the functions of a CPU onto a single integrated circuit. The Intel 4004, introduced in 1971, was an important early commercial microprocessor. Microprocessors made computers smaller, more affordable, and more powerful.",
  },
  {
    id: "q_it_cf_08",
    q: "Which one is not an input device?",
    opts: ["Keyboard", "Mouse", "Speaker", "Scanner"],
    ans: 2,
    exp: "A speaker is an output device because it converts electrical or digital audio signals into sound for the user. A keyboard, mouse, and scanner are input devices because they send data or commands into the computer. Therefore, among the given options, Speaker is not an input device.",
  },
  {
    id: "q_it_cf_09",
    q: "What are the two types of monitors?",
    opts: ["CRT and DVD", "CRT and LCD", "DVD and VCD", "LCD and DVD"],
    ans: 1,
    exp: "CRT (Cathode Ray Tube) and LCD (Liquid Crystal Display) are two major types of monitors traditionally discussed in computer fundamentals. CRT monitors use electron beams to produce images, while LCD monitors use liquid-crystal technology and are much thinner and lighter. DVD and VCD are media formats, not monitor types. Therefore, the correct answer is CRT and LCD.",
  },
  {
    id: "q_it_cf_10",
    q: "Which input device cannot be used to work in MS Office?",
    opts: ["Scanner", "Mouse", "Keyboard", "Joy Stick"],
    ans: 3,
    exp: "A joystick is primarily designed for controlling games, simulations, and similar applications. A keyboard and mouse are standard input devices used extensively in MS Office applications. A scanner can also be used to input documents and images into a computer. Therefore, the intended answer is Joy Stick.",
  },
  {
    id: "q_it_cf_11",
    q: "VDU is also called ______.",
    opts: ["Screen", "Monitor", "Both A and B", "Printer"],
    ans: 2,
    exp: "VDU stands for Visual Display Unit. It refers to the display device used to present visual information from a computer. The VDU is commonly referred to as a screen or monitor. Since both “Screen” and “Monitor” describe the visual display device, the answer is Both A and B.",
  },
  {
    id: "q_it_cf_12",
    q: "QWERTY is used with reference to",
    opts: ["Monitor", "Printer", "Keyboard", "Mouse"],
    ans: 2,
    exp: "QWERTY is a widely used keyboard layout. Its name comes from the first six letters of the top alphabetic row: Q, W, E, R, T, Y. It was originally developed for typewriters and later became the standard layout for many computer keyboards. Therefore, QWERTY is associated with the Keyboard.",
  },
  {
    id: "q_it_cf_13",
    q: "Integrated Circuits (IC) chips used in computers are made with—",
    opts: ["Gold", "Silver", "Silicon", "Copper"],
    ans: 2,
    exp: "Silicon is the most widely used semiconductor material for manufacturing integrated circuits. Its electrical properties make it suitable for creating transistors and other electronic components on a tiny chip. Metals such as copper may be used for electrical connections, but the primary semiconductor material in most ICs is silicon. Therefore, the correct answer is Silicon.",
  },
  {
    id: "q_it_cf_14",
    q: "What was the first general-purpose electronic computer?",
    opts: ["IBM 405", "Zuse Z3", "ENIAC", "CSIRAC"],
    ans: 2,
    exp: "ENIAC (Electronic Numerical Integrator and Computer) is widely recognized as one of the first general-purpose electronic digital computers. It was developed in the United States during World War II and became operational in 1945. It used thousands of vacuum tubes and was designed for high-speed numerical calculations. Therefore, the answer is ENIAC.",
  },
  {
    id: "q_it_cf_15",
    q: "What do you need for an ink jet printer?",
    opts: ["A drum", "A cartridge", "A ribbon", "All of the above"],
    ans: 1,
    exp: "An inkjet printer produces printed output by spraying very small droplets of liquid ink onto paper. The ink is stored in an ink cartridge, which supplies ink to the printer's print head. Unlike dot-matrix printers, inkjet printers do not use an ink ribbon. Therefore, the required component among the options is a cartridge.",
  },
  {
    id: "q_it_cf_16",
    q: "A laser printer does NOT use—",
    opts: ["A photo-conductive drum", "A print heads", "A laser beams", "None of these"],
    ans: 1,
    exp: "A laser printer uses a photosensitive or photoconductive drum and a laser beam as important parts of its printing process. The laser creates an electrostatic image on the drum, which is then used to transfer toner onto the paper. A laser printer does not use a conventional inkjet-style print head. Therefore, the intended answer is B) A print heads.",
  },
  {
    id: "q_it_cf_17",
    q: "Which output device is used for translating information from a computer into pictorial form on paper?",
    opts: ["Mouse", "Plotter", "Touch panel", "Card punch"],
    ans: 1,
    exp: "A plotter is an output device used to produce high-quality drawings, diagrams, charts, and other graphical representations on paper. It has traditionally been used in engineering, architecture, CAD, and technical drawing. A mouse and touch panel are input devices. Therefore, the correct answer is Plotter.",
  },
  {
    id: "q_it_cf_18",
    q: "An optical input device that interprets pencil marks on paper media is",
    opts: ["OMR", "Punch card reader", "Optical scanners", "Magnetic tape"],
    ans: 0,
    exp: "OMR (Optical Mark Recognition) is an optical input technology used to detect marks made on specially designed forms. It is commonly used for multiple-choice examination answer sheets, surveys, and questionnaires. OMR identifies the presence and position of marks rather than recognizing normal printed characters. Therefore, the correct answer is OMR.",
  },
  {
    id: "q_it_cf_19",
    q: "A pen shaped device which can sense light, and is used to point at spots on a video screen.",
    opts: ["Mouse", "Light pen", "Joystick", "Plotter"],
    ans: 1,
    exp: "A light pen is a pen-shaped pointing device that can detect light from a computer display. It allows the user to point at or select objects directly on the screen. Light pens were historically used mainly with CRT displays. Although they are largely obsolete today, they are an important part of computer input-device history.",
  },
  {
    id: "q_it_cf_20",
    q: "What is the name of the computer which was first used for programming and playing of music?",
    opts: ["ELLIAC", "ENIAC", "UNIVAC", "All of the above"],
    ans: 0,
    exp: "ILLIAC was an early computer associated with experiments in computer-generated music. The ILLIAC computer at the University of Illinois was used in the creation of the ILLIAC Suite, an early example of music composed with assistance from a computer. This demonstrated that computers could be used not only for numerical calculations but also for creative and artistic applications.",
  },
  {
    id: "q_it_cf_21",
    q: "Which of the following devices can be used to directly input printed text?",
    opts: ["OCR", "OMR", "MICR", "All of the above"],
    ans: 0,
    exp: "OCR (Optical Character Recognition) converts printed or scanned characters into machine-readable text. This allows the computer to store, search, edit, and process the recognized text. OMR is used to detect marked areas, while MICR is primarily used to read specially printed magnetic characters on bank cheques. Therefore, the intended answer is OCR.",
  },
  {
    id: "q_it_cf_22",
    q: "Dot-matrix is a type of—",
    opts: ["Tape", "Printer", "Disk", "Bus"],
    ans: 1,
    exp: "A dot-matrix printer is an impact printer that creates characters and images using a matrix of small dots. Its print head contains pins that strike an ink ribbon against the paper to produce the output. Dot-matrix printers were commonly used for invoices, receipts, and continuous-form printing. Therefore, Printer is the correct answer.",
  },
];

// Replaces existing questions in Job Solution > IT > Computer Fundamental with clean formatted MCQs.
function qbReplaceCompFundV8(d) {
  const job = d.subjects.find((s) => s.id === "job" || String(s.name).trim().toLowerCase() === "job solution");
  if (!job) return { deleted: [], added: [] };
  const hasPid = (t) => !!(t.parentId && d.topics.some((x) => x.id === t.parentId));
  const itNode = d.topics.find((t) => t.subjectId === job.id && !hasPid(t) && qbNorm(t.name) === qbNorm("IT"));
  if (!itNode) return { deleted: [], added: [] };
  const targetName = qbNorm("Computer Fundamental / Introduction to Computer Systems");
  const cf = d.topics.find((t) => t.subjectId === job.id && t.parentId === itNode.id && qbNorm(t.name) === targetName);
  if (!cf) return { deleted: [], added: [] };
  const existing = d.questions.filter((q) => q.topicId === cf.id);
  if (existing.some((q) => String(q.id).startsWith("q_it_cf_"))) return { deleted: [], added: [] };
  const deleted = existing.map((q) => q.id);
  const delSet = new Set(deleted);
  if (delSet.size) {
    d.questions = d.questions.filter((q) => !delSet.has(q.id));
    if (d.stats) deleted.forEach((id) => delete d.stats[id]);
  }
  const base = Date.now();
  const added = SEED_CF_QUESTIONS.map((item, i) => ({
    id: item.id,
    topicId: cf.id,
    q: item.q,
    opts: item.opts.slice(),
    ans: item.ans,
    exp: item.exp,
    added: base + i,
  }));
  d.questions.push(...added);
  return { deleted, added };
}

// Idempotent. Builds the Job Solution > Math tree. Older flat topics (v4: group/parent strings)
// keep their ids, so questions you already pasted stay attached.
function qbSeedJobMath(d) {
  if (!d.subjects.some((s) => s.id === "job" || String(s.name).trim().toLowerCase() === "job solution")) {
    d.subjects.push({ id: "job", name: "Job Solution" });
  }
  const job = d.subjects.find((s) => s.id === "job") || d.subjects.find((s) => String(s.name).trim().toLowerCase() === "job solution");
  if (!job) return;
  const sid = job.id;
  const legacy = d.topics.filter((t) => t.subjectId === sid && t.group && !t.parentId);
  const claimed = new Set();
  const qbPidIn = (dd, t) => !!(t.parentId && dd.topics.some((x) => x.id === t.parentId));
  const mkId = () => "top" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const walk = (nodes, parentId, trail) => nodes.forEach((nd, i) => {
    let t = d.topics.find((x) => x.subjectId === sid && (x.parentId || null) === parentId && qbNorm(x.name) === qbNorm(nd.name));
    if (!t && trail.length >= 2) {
      const cat = trail[1], par = trail[2] || "";
      t = legacy.find((x) => !claimed.has(x.id) && qbNorm(x.name) === qbNorm(nd.name) && qbNorm(x.group) === qbNorm(cat) && qbNorm(x.parent || "") === qbNorm(par));
    }
    // fallback: an unattached topic with the same name (keeps its id and questions)
    if (!t) t = d.topics.find((x) => x.subjectId === sid && !qbPidIn(d, x) && !claimed.has(x.id) && qbNorm(x.name) === qbNorm(nd.name));
    if (!t) { t = { id: mkId(), subjectId: sid, name: nd.name }; d.topics.push(t); }
    claimed.add(t.id);
    t.parentId = parentId;
    t.order = i;
    if (nd.official != null) t.official = nd.official;
    delete t.group; delete t.parent; delete t.area;
    walk(nd.children, t.id, trail.concat(nd.name));
  });
  walk(JOB_MATH_TREE, null, []);
  d.topics.forEach((t) => { if (t.subjectId === sid) { delete t.group; delete t.parent; delete t.area; } });
}

const qb = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(QB_KEY) || "null");
    if (raw && Array.isArray(raw.subjects) && Array.isArray(raw.topics) && Array.isArray(raw.questions)) {
      const d = Object.assign(qbDefault(), raw);
      if (!Array.isArray(d.attempts)) d.attempts = [];
      if (!d.stats || typeof d.stats !== "object") d.stats = {};
      // v2 adds IT; v3 adds Job Solution; v5 makes topics a tree and seeds Job Solution > Math; v6 seeds Job Solution > IT.
      if (!(raw.v >= 2)) {
        if (!d.subjects.some((s) => s.id === "it" || String(s.name).trim().toLowerCase() === "it")) d.subjects.push({ id: "it", name: "IT" });
        d.v = 2;
      }
      if (!(raw.v >= 3)) {
        if (!d.subjects.some((s) => s.id === "job" || String(s.name).trim().toLowerCase() === "job solution")) {
          d.subjects.push({ id: "job", name: "Job Solution" });
        }
        d.v = 3;
      }
      if (!(raw.v >= 5)) {
        qbSeedJobMath(d);
        d.v = 5;
      }
      if (!(raw.v >= 7)) {
        qbSeedJobIT(d);
        d.v = 7;
      }
      if (!(raw.v >= 8)) {
        qbReplaceCompFundV8(d);
        d.v = 8;
      }
      return d;
    }
  } catch (e) { /* fall through to defaults */ }
  const fresh = qbDefault();
  qbSeedJobMath(fresh);
  qbSeedJobIT(fresh);
  qbReplaceCompFundV8(fresh);
  return fresh;
})();

let qbSaveFailed = false;
function qbSave(localOnly) {
  try { localStorage.setItem(QB_KEY, JSON.stringify(qb)); qbSaveFailed = false; }
  catch (e) { qbSaveFailed = true; }
  if (!localOnly && window.Sync && typeof Sync.queueQbank === "function") Sync.queueQbank();
  return !qbSaveFailed;
}
qbSave(true); // persist Job Math seed, Job IT seed, subject migrations

const qbId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const bnDigits = (s) => String(s).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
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

const qbStripMd = (s) => String(s || "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1");
const QB_RX_SEP = /^(?:-{3,}|\*{3,}|_{3,}|—{2,})$/;

function qbSplitBlocks(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let cur = [], hasAns = false, optCount = 0, gap = false;
  const push = () => { if (cur.length) blocks.push(cur); cur = []; hasAns = false; optCount = 0; };
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) { gap = true; continue; }
    if (QB_RX_SEP.test(t)) { push(); gap = true; continue; }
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
  item.q = qbStripMd(item.q).trim();
  item.exp = qbStripMd(item.exp).trim();
  item.opts = Array.from({ length: optMap.length }, (_, i) => qbStripMd(optMap[i] || "").trim());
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
/* ---------- topic tree ---------- */
// A topic whose parent is missing counts as a root, so nothing can become unreachable.
const qbPid = (t) => (t && t.parentId && qb.topics.some((x) => x.id === t.parentId) ? t.parentId : null);
function qbKids(sid, parentId) {
  return qb.topics
    .map((t, i) => ({ t, i }))
    .filter((x) => x.t.subjectId === sid && qbPid(x.t) === (parentId || null))
    .sort((a, b) => (a.t.order != null ? a.t.order : 1e6 + a.i) - (b.t.order != null ? b.t.order : 1e6 + b.i))
    .map((x) => x.t);
}
const qbChildren = (id) => { const p = qbTopic(id); return p ? qbKids(p.subjectId, id) : []; };
// depth-first list of every topic in a subject, parents before children
function qbTopicsOf(sid) {
  const out = [], seen = new Set();
  const walk = (pid) => qbKids(sid, pid).forEach((t) => { if (seen.has(t.id)) return; seen.add(t.id); out.push(t); walk(t.id); });
  walk(null);
  return out;
}
// the node itself plus everything below it
function qbDescIds(id) {
  const out = [], seen = new Set();
  const walk = (x) => { if (seen.has(x)) return; seen.add(x); out.push(x); qbChildren(x).forEach((c) => walk(c.id)); };
  if (qbTopic(id)) walk(id);
  return out;
}
function qbPath(id) {
  const out = [];
  let t = qbTopic(id), guard = 0;
  while (t && guard++ < 20) { out.unshift(t); t = qbPid(t) ? qbTopic(t.parentId) : null; }
  return out;
}
const qbDepth = (t) => Math.max(0, qbPath(t.id).length - 1);
const qbHasTree = (sid) => qb.topics.some((t) => t.subjectId === sid && qbPid(t));
// Scope: questions attached to the node or to anything beneath it.
function qbScopeQuestions(ids) {
  const set = new Set();
  (Array.isArray(ids) ? ids : [ids]).forEach((id) => qbDescIds(id).forEach((x) => set.add(x)));
  return qb.questions.filter((q) => set.has(q.topicId));
}
const qbQuestionsOf = (tid) => qbScopeQuestions([tid]);
const qbOwnQuestionsOf = (tid) => qb.questions.filter((q) => q.topicId === tid);
const qbSubjectQuestions = (sid) => { const set = new Set(qbTopicsOf(sid).map((t) => t.id)); return qb.questions.filter((q) => set.has(q.topicId)); };
// share of the scope answered at least once (right or wrong)
function qbProgress(tid) {
  const qs = qbQuestionsOf(tid);
  const done = qs.filter((q) => { const s = qb.stats[q.id]; return s && ((s.right || 0) + (s.wrong || 0)) > 0; }).length;
  return { total: qs.length, done, pct: qs.length ? (100 * done) / qs.length : 0 };
}
const qbClean = (s) => String(s || "").replace(/\s+/g, " ").trim();

function qbAddSubject(name) {
  name = qbClean(name);
  if (!name) return null;
  const ex = qb.subjects.find((s) => qbNorm(s.name) === qbNorm(name));
  if (ex) return ex.id;
  const s = { id: qbId("sub"), name };
  qb.subjects.push(s);
  qbSave(true);
  if (window.Sync && typeof Sync.queueSubjects === "function") Sync.queueSubjects([s]);
  return s.id;
}
function qbDeleteSubject(id) {
  if (qbTopicsOf(id).length) return false;
  qb.subjects = qb.subjects.filter((s) => s.id !== id);
  qbSave(true);
  if (window.Sync && typeof Sync.queueDeleteSubjects === "function") Sync.queueDeleteSubjects([id]);
  return true;
}
function qbAddTopic(subjectId, name, parentId) {
  name = qbClean(name);
  if (!name || !qbSubject(subjectId)) return null;
  const pid = parentId && qbTopic(parentId) && qbTopic(parentId).subjectId === subjectId ? parentId : null;
  const ex = qbKids(subjectId, pid).find((t) => qbNorm(t.name) === qbNorm(name));
  if (ex) return ex.id;
  const t = { id: qbId("top"), subjectId, name, parentId: pid, order: qbKids(subjectId, pid).length };
  qb.topics.push(t);
  qbSave(true);
  if (window.Sync && typeof Sync.queueTopics === "function") Sync.queueTopics([t]);
  return t.id;
}
function qbRenameTopic(id, name) {
  const t = qbTopic(id);
  name = qbClean(name);
  if (!t || !name) return false;
  t.name = name;
  qbSave(true);
  if (window.Sync && typeof Sync.queueTopics === "function") Sync.queueTopics([t]);
  return true;
}
// removes the topic, everything below it, and all their questions
function qbDeleteTopic(id) {
  const gone = new Set(qbDescIds(id));
  qb.questions.filter((q) => gone.has(q.topicId)).forEach((q) => delete qb.stats[q.id]);
  qb.questions = qb.questions.filter((q) => !gone.has(q.topicId));
  qb.topics = qb.topics.filter((t) => !gone.has(t.id));
  qbSave(true);
  if (window.Sync && typeof Sync.queueDeleteTopics === "function") Sync.queueDeleteTopics([...gone]);
}
function qbAddQuestions(topicId, items) {
  const added = [];
  items.forEach((it) => {
    const q = { id: qbId("q"), topicId, q: it.q, opts: it.opts.slice(), ans: it.ans, exp: it.exp || "", added: Date.now() };
    qb.questions.push(q);
    added.push(q);
  });
  qbSave(true);
  if (added.length && window.Sync && typeof Sync.queueQuestions === "function") Sync.queueQuestions(added);
  return added.length;
}
function qbUpdateQuestion(id, patch) {
  const q = qb.questions.find((x) => x.id === id);
  if (!q) return false;
  Object.assign(q, patch);
  qbSave(true);
  if (window.Sync && typeof Sync.queueQuestions === "function") Sync.queueQuestions([q]);
  return true;
}
function qbDeleteQuestion(id) {
  qb.questions = qb.questions.filter((q) => q.id !== id);
  delete qb.stats[id];
  qbSave(true);
  if (window.Sync && typeof Sync.queueDeleteQuestions === "function") Sync.queueDeleteQuestions([id]);
}
function qbTopicStats(tid, own) {
  const qs = own ? qbOwnQuestionsOf(tid) : qbQuestionsOf(tid);
  let right = 0, wrong = 0;
  qs.forEach((q) => { const s = qb.stats[q.id]; if (s) { right += s.right || 0; wrong += s.wrong || 0; } });
  const attempted = right + wrong;
  return { n: qs.length, attempted, acc: attempted ? Math.round((100 * right) / attempted) : null };
}
function qbPoolCounts(topicIds) {
  const pool = qbScopeQuestions(topicIds);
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
    const topics = qbTopicsOf(s.id).filter((t) => qbOwnQuestionsOf(t.id).length || !qbChildren(t.id).length).map((t) => {
      const ts = qbTopicStats(t.id, true);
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
  st.mastered = true; st.streak = QB_MASTER_STREAK; qbSave(true);
  if (window.Sync && typeof Sync.queueStats === "function") Sync.queueStats([qid]);
}
function qbReopen(qid) {
  const st = qb.stats[qid]; if (!st) return;
  st.mastered = false; st.streak = 0; qbSave(true);
  if (window.Sync && typeof Sync.queueStats === "function") Sync.queueStats([qid]);
}
function qbMistakeNote(qid, text) {
  const st = qb.stats[qid]; if (!st) return;
  st.note = String(text || "").slice(0, 600); qbSave(true);
  if (window.Sync && typeof Sync.queueStats === "function") Sync.queueStats([qid]);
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
    pool = qbScopeQuestions(o.topicIds);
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
  qbSave(true);
  if (window.Sync) {
    if (typeof Sync.queueStats === "function") Sync.queueStats(s.items.map((it) => it.id));
    if (typeof Sync.queueAttempts === "function") Sync.queueAttempts();
  }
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
  // parents first, so a child can find or join its parent
  const byId = {};
  d.topics.forEach((t) => { if (t && t.id) byId[t.id] = t; });
  const depthOf = (t) => { let n = 0, x = t; while (x && x.parentId && byId[x.parentId] && n < 20) { n++; x = byId[x.parentId]; } return n; };
  d.topics.filter((t) => t && t.id && t.name).sort((a, b) => depthOf(a) - depthOf(b)).forEach((t) => {
    const sid = subMap[t.subjectId] || t.subjectId;
    if (!qbSubject(sid)) return;
    const pid = t.parentId ? topMap[t.parentId] || null : null;
    let ex = qb.topics.find((x) => x.id === t.id && x.subjectId === sid) ||
      qb.topics.find((x) => x.subjectId === sid && (x.parentId || null) === pid && qbNorm(x.name) === qbNorm(t.name));
    if (!ex) {
      ex = { id: t.id, subjectId: sid, name: t.name, parentId: pid };
      if (t.order != null) ex.order = t.order;
      if (t.official != null) ex.official = t.official;
      qb.topics.push(ex);
    }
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

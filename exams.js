/* ==========================================================================
   Question bank core: storage, paste parser, exam sessions, scoring, backup.
   No DOM access here. The Exam tab UI lives in exam-ui.js.
   ========================================================================== */
const QB_KEY = "bcs-qbank";
const QB_ATTEMPTS_KEY = "bcs-qbank-attempts";
const QB_LETTERS = "ABCDE";
const QB_BN = "কখগঘঙ";
const QB_ATTEMPT_LIMIT = 120;

/** Merge attempt lists by id (prefer newer date). Never drops an id that only exists on one side. */
function qbMergeAttempts(localList, remoteList, limit) {
  const cap = typeof limit === "number" ? limit : QB_ATTEMPT_LIMIT;
  const by = new Map();
  (localList || []).forEach((a) => { if (a && a.id) by.set(String(a.id), a); });
  (remoteList || []).forEach((a) => {
    if (!a || !a.id) return;
    const id = String(a.id);
    const prev = by.get(id);
    if (!prev || (a.date || 0) >= (prev.date || 0)) by.set(id, a);
  });
  return [...by.values()]
    .sort((a, b) => (b.date || 0) - (a.date || 0))
    .slice(0, cap);
}

function qbReadAttemptBackup() {
  try {
    const raw = JSON.parse(localStorage.getItem(QB_ATTEMPTS_KEY) || "null");
    return Array.isArray(raw) ? raw.filter((a) => a && a.id && Array.isArray(a.items)) : [];
  } catch (e) {
    return [];
  }
}

function qbWriteAttemptBackup(list) {
  try {
    const rows = (list || []).filter((a) => a && a.id).slice(0, QB_ATTEMPT_LIMIT);
    localStorage.setItem(QB_ATTEMPTS_KEY, JSON.stringify(rows));
    return true;
  } catch (e) {
    return false;
  }
}

/** Compact attempt items for durable storage (hydrate from the bank when reviewing). */
function qbCompactAttemptItems(items) {
  return (items || []).map((it) => ({
    id: it.id,
    topicId: it.topicId,
    pick: it.pick,
    ans: it.ans,
    flag: !!it.flag,
    peeked: !!it.peeked,
  }));
}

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

/** Index of a trailing (source) group, including nested brackets; -1 if none. */
function qbSrcIndex(str) {
  const end = String(str ?? "").trimEnd();
  if (end.endsWith(")")) {
    let depth = 0;
    for (let k = end.length - 1; k >= 0; k--) {
      if (end[k] === ")") depth++;
      else if (end[k] === "(" && --depth === 0) return k;
    }
    return -1;
  }
  const open = end.lastIndexOf("(");
  if (open > 0 && !end.slice(open).includes(")")) return open;
  return -1;
}

/** Match key for parent/child duplicates: text without trailing source + sorted options. */
function qbDupKey(q) {
  const raw = String(q && q.q != null ? q.q : "");
  const end = raw.trimEnd();
  const i = qbSrcIndex(raw);
  const body = i > 0 ? end.slice(0, i) : end;
  const opts = (q && Array.isArray(q.opts) ? q.opts : []).map((o) => qbNorm(o)).filter(Boolean).sort();
  return qbNorm(body) + "|" + opts.join("\u0001");
}

function qbDefault() {
  return {
    v: 11,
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
    browse: null,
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

// Idempotent. Seeds the IT subject with the same top-level subtopic names as Job Solution > IT (empty, no questions).
function qbSeedSubjectIT(d) {
  const it = d.subjects.find((s) => s.id === "it" || String(s.name).trim().toLowerCase() === "it");
  if (!it) return [];
  const sid = it.id;
  const added = [];
  const hasPid = (t) => !!(t.parentId && d.topics.some((x) => x.id === t.parentId));
  const mkId = () => "top" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  JOB_IT_TOPICS.forEach((name, i) => {
    const ex = d.topics.find((t) => t.subjectId === sid && !hasPid(t) && qbNorm(t.name) === qbNorm(name));
    if (!ex) {
      const node = { id: mkId(), subjectId: sid, name, parentId: null, order: i };
      d.topics.push(node);
      added.push(node);
    } else {
      ex.order = i;
    }
  });
  return added;
}

// Idempotent. Seeds Math > পাটিগণিত / বীজগণিত / জ্যামিতি > chapters > sections from MATH_KB_TREE.
// Existing topics with the same (or alias) name are reused; nothing is renamed or deleted.
// New topics get deterministic ids ("mkb-...") so several devices seeding the same tree never duplicate it.
function qbSeedMathKB(d) {
  if (typeof MATH_KB_TREE === "undefined") return [];
  const math = d.subjects.find((s) => s.id === "math" || String(s.name).trim().toLowerCase() === "math");
  if (!math) return [];
  const sid = math.id;
  const added = [];
  const flat = (s) => qbNorm(s).replace(/\s+/g, "");
  const hasPid = (t) => !!(t.parentId && d.topics.some((x) => x.id === t.parentId));
  const kidsOf = (pid) => d.topics.filter((t) => t.subjectId === sid && (pid ? t.parentId === pid : !hasPid(t)));
  const ensure = (name, aliases, pid, id, order) => {
    const keys = [name].concat(aliases || []).map(flat);
    let t = kidsOf(pid).find((x) => keys.includes(flat(x.name)));
    if (!t) {
      t = d.topics.find((x) => x.id === id);
      if (t && (t.subjectId !== sid || (t.parentId || null) !== (pid || null))) t = null;
    }
    if (!t) {
      t = { id, subjectId: sid, name, parentId: pid || null, order };
      d.topics.push(t);
      added.push(t);
    }
    return t;
  };
  const rootMax = kidsOf(null).reduce((m, t) => Math.max(m, Number.isFinite(+t.order) ? +t.order : -1), -1);
  MATH_KB_TREE.forEach((g, gi) => {
    const gid = "mkb-" + gi;
    const root = ensure(g.name, g.aliases, null, gid, rootMax + 1 + gi);
    g.chapters.forEach((ch, ci) => {
      const cid = gid + "-" + ci;
      const cnode = ensure(ch.name, null, root.id, cid, ci);
      (ch.sections || []).forEach((sec, si) => {
        ensure(sec, null, cnode.id, cid + "-" + si, si);
      });
    });
  });
  return added;
}

const SEED_CF_QUESTIONS = [
  {
    id: "q_it_cf2_01",
    q: "নিচের কোন ডিভাইসটি ইনপুট ও আউটপুট ডিভাইস হিসেবে কাজ করে? (44th BCS)",
    opts: ["Scanner", "Mouse", "Touch Screen", "Projector"],
    ans: 2,
    exp: "A touch screen একইসাথে input এবং output device হিসেবে কাজ করে। এটি screen-এর মাধ্যমে তথ্য প্রদর্শন করে, তাই এটি output device। আবার ব্যবহারকারী screen-এ touch করে command বা data প্রদান করতে পারে, তাই এটি input device-ও। Scanner, mouse এবং projector মূলত input অথবা output-এর নির্দিষ্ট ভূমিকা পালন করে।",
  },
  {
    id: "q_it_cf2_02",
    q: "How many core/threads does the Intel Core i7-9700K processor have? (Combined Bank, SO (IT) 2021)",
    opts: ["6/12", "4/8", "8/8", "8/16"],
    ans: 2,
    exp: "Intel Core i7-9700K একটি 9th-generation desktop processor। এতে মোট 8টি physical CPU cores রয়েছে। এই প্রসেসরে Hyper-Threading support নেই, তাই প্রতিটি core একটি করে thread পরিচালনা করে। ফলে এর মোট configuration হলো 8 cores / 8 threads। তাই সঠিক উত্তর C।",
  },
  {
    id: "q_it_cf2_03",
    q: "In which year were chips used inside the computer for the first time? (Combined Bank, SO (IT) 2021)",
    opts: ["1964", "1974", "1975", "1981"],
    ans: 1,
    exp: "এখানে computer-এর electronic development-এর ইতিহাস বোঝানো হয়েছে। Integrated circuit বা chip technology computer-এর উন্নয়নে গুরুত্বপূর্ণ ভূমিকা রাখে। প্রদত্ত question bank অনুযায়ী প্রথমবার computer-এর ভিতরে chip ব্যবহারের বছর হিসেবে 1974 দেওয়া হয়েছে। তাই এই প্রশ্নের source answer হলো B।",
  },
  {
    id: "q_it_cf2_04",
    q: "কম্পিউটার মনিটরকে আরও বলা হয়— (BPSC SI 2021)",
    opts: ["DVU", "UVD", "VDU", "CCTV"],
    ans: 2,
    exp: "VDU এর পূর্ণরূপ হলো Visual Display Unit। এটি computer-এর visual information যেমন text, image ও graphics প্রদর্শন করে। Monitor-কে প্রচলিত computer terminology-তে VDU বলা হয়। অন্যদিকে CCTV হলো surveillance system-এর অংশ। তাই সঠিক উত্তর হলো VDU।",
  },
  {
    id: "q_it_cf2_05",
    q: "Which one is output device? (BREB AEC 2021)",
    opts: ["Microphone", "CD-Drive", "Monitor", "None of them"],
    ans: 2,
    exp: "Monitor একটি output device কারণ এটি computer-এর processed information ব্যবহারকারীর কাছে visual form-এ প্রদর্শন করে। Microphone input device হিসেবে sound গ্রহণ করে। CD-Drive-এর কাজ storage media পড়া বা লেখা হতে পারে, কিন্তু প্রদত্ত options-এর মধ্যে standard output device হলো Monitor। তাই C সঠিক।",
  },
  {
    id: "q_it_cf2_06",
    q: "Data are entered into a computer through; (BREB AEC 2021)",
    opts: ["Software", "Output device", "Input device", "Memory"],
    ans: 2,
    exp: "Computer-এ data বা instruction প্রবেশ করানোর জন্য input device ব্যবহার করা হয়। Keyboard, mouse, scanner এবং microphone হলো input device-এর উদাহরণ। Input device user-এর data বা command computer-এর processing system-এর কাছে পাঠায়। Output device-এর কাজ হলো processed result ব্যবহারকারীর কাছে উপস্থাপন করা। তাই সঠিক উত্তর C।",
  },
  {
    id: "q_it_cf2_07",
    q: "কি-বোর্ড একটি— (BREB AGM 2021)",
    opts: ["ইনপুটডিভাইস", "আউটপুটডিভাইস", "চ্যানেল", "সব কটি"],
    ans: 0,
    exp: "Keyboard একটি input device। ব্যবহারকারী keyboard-এর মাধ্যমে letters, numbers, symbols এবং বিভিন্ন commands computer-এ প্রবেশ করায়। Computer keyboard-এর key press-কে input হিসেবে গ্রহণ করে এবং processing-এর জন্য ব্যবহার করে। তাই keyboard output device বা channel নয়। সঠিক উত্তর হলো ইনপুট ডিভাইস।",
  },
  {
    id: "q_it_cf2_08",
    q: "Which one is the 7th Generation intel processor? (Combined Bank O (IT) 2021)",
    opts: ["Intel core i7-9850HL", "Intel core i5-7200U", "Intel core i5-9400H", "Intel core i9-10900K"],
    ans: 0,
    exp: "Intel-এর processor generation সাধারণত processor-এর architecture এবং release period অনুযায়ী চিহ্নিত করা হয়। Intel Core i7-9850HL 8th-generation Coffee Lake processor family-এর অন্তর্ভুক্ত। তবে প্রদত্ত বইয়ের question bank-এ এটিকে 7th-generation হিসেবে marked করা হয়েছে এবং answer হিসেবে A দেওয়া হয়েছে। এখানে source-এর printed answer অনুসরণ করা হয়েছে।",
  },
  {
    id: "q_it_cf2_09",
    q: "Which one is not contained in MICR code? (Combined Bank O (IT) 2021)",
    opts: ["Account number", "Bank number", "Cheque number", "Country code"],
    ans: 1,
    exp: "MICR (Magnetic Ink Character Recognition) technology মূলত bank cheque processing-এ ব্যবহৃত হয়। MICR code-এ সাধারণত cheque-related banking information থাকে, যেমন account-related information এবং cheque identification information। প্রদত্ত question bank অনুযায়ী Bank number MICR code-এর অংশ নয়। তাই source অনুযায়ী সঠিক উত্তর B।",
  },
  {
    id: "q_it_cf2_10",
    q: "The job of ______ is to translate the array of dots into text. (Combined Bank O (IT) 2021)",
    opts: ["MICR", "VGA", "OMR", "OCR"],
    ans: 3,
    exp: "OCR (Optical Character Recognition) printed বা scanned characters-কে machine-readable text-এ রূপান্তর করে। কোনো document-এর characters image বা dots-এর pattern হিসেবে থাকলে OCR সেই pattern বিশ্লেষণ করে text তৈরি করতে পারে। MICR magnetic characters পড়ে এবং OMR marked areas শনাক্ত করে। তাই এখানে সঠিক উত্তর হলো OCR।",
  },
  {
    id: "q_it_cf2_11",
    q: "MIIRIC Means— (FBRC AGM 2019)",
    opts: ["Magnetic Ink Character Reader", "Magnetic Ink Code Reader", "Magnetic Ink Case Reader", "None"],
    ans: 3,
    exp: "এই প্রশ্নে source-এ “MIIRIC” লেখা হয়েছে। সাধারণ computer terminology-তে প্রচলিত term হলো MICR, যার পূর্ণরূপ Magnetic Ink Character Recognition। কিন্তু প্রদত্ত বইয়ের question-এ “MIIRIC” এবং options-এর wording অনুযায়ী printed answer D দেওয়া আছে। তাই source-এর answer পরিবর্তন না করে D রাখা হয়েছে।",
  },
  {
    id: "q_it_cf2_12",
    q: "Who invented QWERTY keyboard? (SBL, JBL AP 2018)",
    opts: ["Steve Jobs", "Christopher Latham Sholes", "Brain Sams", "Anderson Palimar"],
    ans: 1,
    exp: "Christopher Latham Sholes QWERTY keyboard layout-এর সঙ্গে ঐতিহাসিকভাবে যুক্ত inventor। তিনি 19th century-তে typewriter development-এর সময় এই keyboard arrangement তৈরি করেন। QWERTY নামটি keyboard-এর top alphabetic row-এর প্রথম ছয়টি letters—Q, W, E, R, T এবং Y—থেকে এসেছে। তাই সঠিক উত্তর B।",
  },
  {
    id: "q_it_cf2_13",
    q: "Which was the most popular first-generation computer? (BB AD(IT) 2016)",
    opts: ["IBM 1650", "IBM 360", "IBM 1130", "IBM 650"],
    ans: 3,
    exp: "First-generation computers মূলত vacuum tube technology ব্যবহার করত। IBM 650 ছিল IBM-এর একটি গুরুত্বপূর্ণ early computer এবং এটি প্রথম generation-এর computer হিসেবে পরিচিত। অন্যদিকে IBM System/360 third-generation computer family-এর অন্তর্ভুক্ত। তাই প্রদত্ত question bank অনুযায়ী সঠিক উত্তর হলো IBM 650।",
  },
  {
    id: "q_it_cf2_14",
    q: "Common keyboard arrangement is called ______. (SBL O/T 2016)",
    opts: ["QWETRY", "QWRETY", "QWRTEY", "QWERTY"],
    ans: 3,
    exp: "QWERTY হলো সবচেয়ে পরিচিত এবং widely used keyboard layout। এর নাম এসেছে keyboard-এর alphabetic row-এর প্রথম ছয়টি letters থেকে—Q-W-E-R-T-Y। এটি typewriter-এর সময় থেকেই ব্যবহৃত হয়ে আসছে এবং পরবর্তীতে computer keyboard-এ ব্যাপকভাবে ব্যবহৃত হয়। তাই সঠিক answer হলো D।",
  },
  {
    id: "q_it_cf2_15",
    q: "OCR Stands for— (BREB AGM(IT) 2016)",
    opts: ["Optical CPU recognition", "Optical character recognition", "Optical character reading", "Other character reading"],
    ans: 1,
    exp: "OCR এর পূর্ণরূপ হলো Optical Character Recognition। এটি scanned বা photographed document-এর printed characters শনাক্ত করে editable বা machine-readable text-এ রূপান্তর করে। উদাহরণস্বরূপ, একটি printed বই scan করার পর OCR ব্যবহার করে তার text computer-এ ব্যবহার করা যায়। তাই সঠিক উত্তর B।",
  },
  {
    id: "q_it_cf2_16",
    q: "Remote processing and time sharing was introduced in ____ generation. (AB Bank Ltd. Management Trainee 16)",
    opts: ["first", "second", "third", "fourth", "None"],
    ans: 1,
    exp: "Time-sharing technology-তে একাধিক user একই computer system-এর processing resources ভাগ করে ব্যবহার করতে পারে। Remote processing-এর development-এর সঙ্গে এই ধরনের multi-user computing-এর প্রসার ঘটে। প্রদত্ত question bank-এর classification অনুযায়ী remote processing এবং time-sharing second generation-এ introduced হয়। তাই source answer B।",
  },
  {
    id: "q_it_cf2_17",
    q: "Remedy in first generation computer was— (RAJUK Senior Officer 2012)",
    opts: ["small size", "large size", "Micro", "Mini", "None"],
    ans: 4,
    exp: "First-generation computers-এর প্রধান সমস্যা ছিল তাদের বড় আকার, বেশি power consumption, বেশি heat generation এবং high maintenance cost। “Remedy” বলতে সাধারণত সমস্যার সমাধান বোঝায়। প্রদত্ত options-এর কোনোটিই first-generation computer-এর প্রকৃত remedy হিসেবে সঠিকভাবে প্রযোজ্য নয়। তাই source-এর printed answer হলো None (E)।",
  },
  {
    id: "q_it_cf2_18",
    q: "What is a main characteristic of computer in the following options? (Mercantile Bank Ltd. Officer 12)",
    opts: ["File", "Game", "Speed", "CD", "Floppy"],
    ans: 2,
    exp: "Computer-এর একটি গুরুত্বপূর্ণ বৈশিষ্ট্য হলো high speed। Computer খুব অল্প সময়ে বিপুল পরিমাণ arithmetic এবং logical operation সম্পন্ন করতে পারে। অন্যান্য বৈশিষ্ট্যের মধ্যে accuracy, diligence, storage capacity এবং versatility উল্লেখযোগ্য। File, game, CD ও floppy computer-এর বৈশিষ্ট্য নয়। তাই সঠিক উত্তর Speed (C)।",
  },
  {
    id: "q_it_cf2_19",
    q: "Main electronic part in first generation computer was— (Standard Bank Ltd. TAO 2017; Basic Bank Ltd. Assistant Manager-17)",
    opts: ["Transistor", "VLSI", "Vacuum tube", "IC", "None"],
    ans: 2,
    exp: "First-generation computers-এর প্রধান electronic component ছিল vacuum tube। Vacuum tube electrical signals amplify ও switch করার কাজে ব্যবহৃত হতো। এগুলো আকারে বড় ছিল, প্রচুর electricity ব্যবহার করত এবং অনেক heat উৎপন্ন করত। পরবর্তীতে second generation-এ vacuum tube-এর পরিবর্তে transistor ব্যবহৃত হয়। তাই সঠিক উত্তর C।",
  },
  {
    id: "q_it_cf2_20",
    q: "Which one is not a type of computer on the basis of size? (Pubali Bank Ltd. Senior Officer '12)",
    opts: ["Micro computer", "Mini computer", "Super Mini computer", "Mainframe computer", "Optical computer"],
    ans: 4,
    exp: "Computer-কে size অনুযায়ী traditional classification-এ microcomputer, minicomputer এবং mainframe computer ইত্যাদি ভাগে আলোচনা করা হয়। “Optical computer” size-based classification নয়; এটি computing technology-এর একটি ভিন্ন ধারণা। Optical computing-এ light/photonic technology ব্যবহার করে information process করার ধারণা বোঝায়। তাই সঠিক উত্তর E।",
  },
  {
    id: "q_it_cf2_21",
    q: "______ is not a microcomputer— (Uttara Bank Bangladesh Ltd. Probationary Officer 2011)",
    opts: ["Home computer", "Personal computer", "Laptop", "Atomic computer", "None"],
    ans: 3,
    exp: "Microcomputer হলো এমন computer যেখানে microprocessor CPU হিসেবে ব্যবহৃত হয়। Personal computer, home computer এবং laptop microcomputer-এর উদাহরণ। Atomic computer নামে traditional microcomputer classification-এর কোনো সাধারণ category নেই। তাই প্রদত্ত options অনুযায়ী সঠিক উত্তর Atomic computer (D)।",
  },
  {
    id: "q_it_cf2_22",
    q: "Modern computer was developed in— (Bangladesh Commerce Bank Ltd. Officer '11)",
    opts: ["1946", "1950", "1960", "1965", "None"],
    ans: 0,
    exp: "আধুনিক electronic computer-এর development-এর ইতিহাসে 1940s অত্যন্ত গুরুত্বপূর্ণ। ENIAC 1945 সালে operational হয় এবং 1946 সালে publicভাবে introduced হয়। এটি general-purpose electronic digital computing-এর development-এ গুরুত্বপূর্ণ milestone। প্রদত্ত question bank অনুযায়ী modern computer-এর development year হিসেবে 1946 দেওয়া হয়েছে। তাই সঠিক উত্তর A।",
  },
];

// Replaces existing questions in Job Solution > IT > Computer Fundamental with clean formatted MCQs (v9).
function qbReplaceCompFundV9(d) {
  const job = d.subjects.find((s) => s.id === "job" || String(s.name).trim().toLowerCase() === "job solution");
  if (!job) return { deleted: [], added: [] };
  const hasPid = (t) => !!(t.parentId && d.topics.some((x) => x.id === t.parentId));
  const itNode = d.topics.find((t) => t.subjectId === job.id && !hasPid(t) && qbNorm(t.name) === qbNorm("IT"));
  if (!itNode) return { deleted: [], added: [] };
  const targetName = qbNorm("Computer Fundamental / Introduction to Computer Systems");
  const cf = d.topics.find((t) => t.subjectId === job.id && t.parentId === itNode.id && qbNorm(t.name) === targetName);
  if (!cf) return { deleted: [], added: [] };
  const existing = d.questions.filter((q) => q.topicId === cf.id);
  if (existing.some((q) => String(q.id).startsWith("q_it_cf2_"))) return { deleted: [], added: [] };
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
      if (!(raw.v >= 9)) {
        qbReplaceCompFundV9(d);
        d.v = 9;
      }
      if (!(raw.v >= 10)) {
        qbSeedSubjectIT(d);
        d.v = 10;
      }
      if (!(raw.v >= 11)) {
        qbSeedMathKB(d);
        d.v = 11;
      }
      // Recover attempts from the dedicated backup if the main bank lost them.
      d.attempts = qbMergeAttempts(d.attempts, qbReadAttemptBackup());
      return d;
    }
  } catch (e) { /* fall through to defaults */ }
  const fresh = qbDefault();
  qbSeedJobMath(fresh);
  qbSeedJobIT(fresh);
  qbReplaceCompFundV9(fresh);
  qbSeedSubjectIT(fresh);
  qbSeedMathKB(fresh);
  fresh.attempts = qbMergeAttempts(fresh.attempts, qbReadAttemptBackup());
  return fresh;
})();

let qbSaveFailed = false;
function qbSave(localOnly) {
  // Attempts live in their own key so a huge question bank never blocks report saves.
  const attemptsOk = qbWriteAttemptBackup(qb.attempts);
  try {
    const copy = Object.assign({}, qb, { attempts: [] });
    localStorage.setItem(QB_KEY, JSON.stringify(copy));
    qbSaveFailed = !attemptsOk;
  } catch (e) {
    qbSaveFailed = true;
  }
  if (window.Sync) {
    Sync.storageError = qbSaveFailed ? (attemptsOk ? "Bank cache full" : "Storage full — reports may not persist offline") : "";
  }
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

const qbStripMd = (s) => String(s || "")
  .replace(/\*\*(.+?)\*\*/g, "$1")
  .replace(/__(.+?)__/g, "$1")
  .replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, "$1");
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
/** Stable bank order: insertion time, then id (numeric-aware). Never reshuffle on edit/sync. */
function qbCmpQuestion(a, b) {
  const aa = Number(a && a.added) || 0;
  const ba = Number(b && b.added) || 0;
  if (aa !== ba) return aa - ba;
  return String((a && a.id) || "").localeCompare(String((b && b.id) || ""), "en", { numeric: true });
}
function qbSortQuestions(list) {
  return (list || []).slice().sort(qbCmpQuestion);
}

// Scope: questions attached to the node or to anything beneath it.
function qbScopeQuestions(ids) {
  const set = new Set();
  (Array.isArray(ids) ? ids : [ids]).forEach((id) => qbDescIds(id).forEach((x) => set.add(x)));
  return qbSortQuestions(qb.questions.filter((q) => set.has(q.topicId)));
}
const qbQuestionsOf = (tid) => qbScopeQuestions([tid]);
const qbOwnQuestionsOf = (tid) => qbSortQuestions(qb.questions.filter((q) => q.topicId === tid));
const qbSubjectQuestions = (sid) => {
  const set = new Set(qbTopicsOf(sid).map((t) => t.id));
  return qbSortQuestions(qb.questions.filter((q) => set.has(q.topicId)));
};

/** Ids of own questions on parent topics in this scope that also appear in a subtopic below. */
function qbParentDupIds(tid) {
  const out = new Set();
  const desc = qbDescIds(tid);
  if (desc.length <= 1) return out;
  const descSet = new Set(desc);
  const byTopic = new Map();
  qb.questions.forEach((q) => {
    if (!descSet.has(q.topicId)) return;
    let arr = byTopic.get(q.topicId);
    if (!arr) byTopic.set(q.topicId, (arr = []));
    arr.push(q);
  });
  desc.forEach((id) => {
    if (!qbChildren(id).length) return;
    const belowIds = qbDescIds(id).slice(1);
    if (!belowIds.length) return;
    const childKeys = new Set();
    belowIds.forEach((cid) => {
      (byTopic.get(cid) || []).forEach((q) => {
        const k = qbDupKey(q);
        if (k && k !== "|") childKeys.add(k);
      });
    });
    if (!childKeys.size) return;
    (byTopic.get(id) || []).forEach((q) => {
      const k = qbDupKey(q);
      if (k && childKeys.has(k)) out.add(q.id);
    });
  });
  return out;
}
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
  const base = Date.now();
  items.forEach((it, i) => {
    const q = { id: qbId("q"), topicId, q: it.q, opts: it.opts.slice(), ans: it.ans, exp: it.exp || "", added: base + i };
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
  // Keep insertion order — never bump `added` when editing text/explanation.
  const next = Object.assign({}, patch);
  delete next.added;
  delete next.id;
  delete next.topicId;
  Object.assign(q, next);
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
      addedByMe: !!st.addedByMe,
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
function qbScore(items, neg = 0) {
  neg = +neg || 0;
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
  const marks = Math.max(0, correct - wrong * neg);
  return { total, correct, wrong, skipped, byTopic, pct: total ? Math.round((100 * correct) / total) : 0, marks, neg };
}
function qbFinish(s) {
  const att = qbRecordAttempt({
    items: s.items,
    mode: s.mode,
    topicIds: s.topicIds,
    startedAt: s.startedAt,
    endAt: s.endAt,
    neg: s.neg || 0,
    retakeOf: s.retakeOf || null,
  });
  qb.active = null;
  return att;
}

function qbRecordAttempt(o) {
  const items = o.items || [];
  const topicIds = (o.topicIds || []).slice();
  const startedAt = o.startedAt || Date.now();
  const endAt = o.endAt || null;
  const mode = o.mode || "exam";
  const neg = +o.neg || 0;
  const now = Date.now();
  const end = endAt ? Math.min(now, endAt) : now;

  const ids = items.map((it) => it.id).filter(Boolean);
  const openBefore = new Set(ids.filter((id) => qbIsOpen(qb.stats[id])));

  const sc = qbScore(items, neg);

  // Update per-question stats from pick correctness (peeked/skipped are pick=null).
  items.forEach((it) => {
    const st = qb.stats[it.id] || (qb.stats[it.id] = { seen: 0, right: 0, wrong: 0, last: "" });
    st.seen++;
    if (it.pick == null) return;
    if (it.pick === it.ans) {
      st.right++;
      st.last = "r";
      st.addedByMe = false;
      if (st.wrong > 0 && !st.mastered) {
        st.streak = (st.streak == null ? 1 : st.streak) + 1;
        if (st.streak >= QB_MASTER_STREAK) st.mastered = true;
      }
    } else {
      st.wrong++;
      st.last = "w";
      st.streak = 0;
      st.mastered = false;
      st.lastWrong = now;
      st.addedByMe = false;
      if (!st.firstWrong) st.firstWrong = now;
      const txt = it.opts && it.opts.length ? it.opts[it.pick] : "";
      st.picks = st.picks || {};
      if (txt) st.picks[txt] = (st.picks[txt] || 0) + 1;
    }
  });

  const newOpenIds = ids.filter((id) => qbIsOpen(qb.stats[id]) && !openBefore.has(id));

  // Always compact: full question text hydrates from the bank on review.
  const attItems = qbCompactAttemptItems(items);

  // Stamp subject at record time so Progress still works if topics are renamed/moved later.
  let subjectId = null;
  for (let i = 0; i < topicIds.length && !subjectId; i++) {
    const t = qbTopic(topicIds[i]);
    if (t && t.subjectId) subjectId = t.subjectId;
  }
  if (!subjectId) {
    for (let i = 0; i < items.length && !subjectId; i++) {
      const t = qbTopic(items[i].topicId);
      if (t && t.subjectId) subjectId = t.subjectId;
    }
  }

  const att = {
    id: qbId("a"),
    date: now,
    mode,
    topicIds,
    subjectId,
    retakeOf: o.retakeOf || null,
    total: sc.total,
    correct: sc.correct,
    wrong: sc.wrong,
    skipped: sc.skipped,
    secs: Math.max(0, Math.round((end - startedAt) / 1000)),
    neg,
    marks: sc.marks,
    compact: true,
    newOpen: newOpenIds.length,
    newOpenIds,
    items: attItems,
  };

  qb.attempts.unshift(att);
  qb.attempts = qb.attempts.slice(0, QB_ATTEMPT_LIMIT);
  qbWriteAttemptBackup(qb.attempts);

  qbSave(true);
  if (window.Sync) {
    if (typeof Sync.queueStats === "function") Sync.queueStats(ids);
    if (typeof Sync.queueAttempt === "function") Sync.queueAttempt(att);
    else if (typeof Sync.queueAttempts === "function") Sync.queueAttempts();
    if (typeof Sync.flushSoon === "function") Sync.flushSoon();
  }
  return att;
}

function qbPrevAttempt(topicIds, beforeId) {
  const ids = (topicIds || []).slice();
  const idsSet = new Set(ids);
  const setEq = (aIds) => {
    const a = (aIds || []).slice();
    if (a.length !== ids.length) return false;
    for (const x of a) if (!idsSet.has(x)) return false;
    return true;
  };

  const idx = qb.attempts.findIndex((a) => a.id === beforeId);
  for (let i = idx + 1; i < qb.attempts.length; i++) {
    if (setEq(qb.attempts[i].topicIds)) return qb.attempts[i];
  }
  return null;
}

function qbMarkMistake(qid) {
  if (!qid) return false;
  const st = qb.stats[qid] || (qb.stats[qid] = { seen: 0, right: 0, wrong: 0, last: "" });
  const now = Date.now();
  st.seen = (st.seen || 0) + 1;
  st.wrong = (st.wrong || 0) + 1;
  st.last = "w";
  st.streak = 0;
  st.mastered = false;
  st.lastWrong = now;
  if (!st.firstWrong) st.firstWrong = now;
  st.addedByMe = true;
  qbSave(true);
  if (window.Sync && typeof Sync.queueStats === "function") Sync.queueStats([qid]);
  return true;
}

function qbAttemptRootId(a) {
  if (!a) return null;
  return a.retakeOf || a.id || null;
}

function qbAttemptChain(a) {
  const root = qbAttemptRootId(a);
  if (!root) return [];
  const chain = qb.attempts
    .filter((x) => qbAttemptRootId(x) === root)
    .slice()
    .sort((x, y) => (x.date || 0) - (y.date || 0));
  return chain;
}

function qbAttemptOrdinal(a) {
  const chain = qbAttemptChain(a);
  const idx = chain.findIndex((x) => x.id === a.id);
  return { index: idx >= 0 ? idx + 1 : 1, total: chain.length || 1, rootId: qbAttemptRootId(a) };
}

/** Collect topic ids referenced by an attempt (scope + items + live question lookup). */
function qbAttemptTopicIds(a) {
  const out = [];
  const seen = new Set();
  const add = (id) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  (a && a.topicIds ? a.topicIds : []).forEach(add);
  (a && a.items ? a.items : []).forEach((it) => {
    if (!it) return;
    add(it.topicId);
    if (!it.topicId && it.id) {
      const q = qb.questions.find((x) => x.id === it.id);
      if (q) add(q.topicId);
    }
  });
  return out;
}

/** Subject id for an attempt, from stamp, topicIds, or item topicIds. */
function qbAttemptSubjectId(a) {
  if (a && a.subjectId) return a.subjectId;
  const tids = qbAttemptTopicIds(a);
  for (let i = 0; i < tids.length; i++) {
    const t = qbTopic(tids[i]);
    if (t && t.subjectId) return t.subjectId;
  }
  return null;
}

/** Job Solution subject, if present. */
function qbJobSubject() {
  return qb.subjects.find((s) => s.id === "job" || qbNorm(s.name) === qbNorm("Job Solution")) || null;
}

/** Top-level Job Solution branch (Math / IT / …). */
function qbJobBranchRoot(branchName) {
  const job = qbJobSubject();
  if (!job || !branchName) return null;
  return qb.topics.find((t) => t.subjectId === job.id && !qbPid(t) && qbNorm(t.name) === qbNorm(branchName)) || null;
}

/** Job Solution > IT root topic, if present. */
function qbJobITRoot() {
  return qbJobBranchRoot("IT");
}

function qbIsITSubjectId(subjectId) {
  if (!subjectId) return false;
  if (subjectId === "it") return true;
  const s = qbSubject(subjectId);
  return !!(s && qbNorm(s.name) === qbNorm("IT"));
}

function qbIsJobSubjectId(subjectId) {
  if (!subjectId) return false;
  if (subjectId === "job") return true;
  const s = qbSubject(subjectId);
  return !!(s && qbNorm(s.name) === qbNorm("Job Solution"));
}

/** True when topic lives under a Job Solution branch root. */
function qbTopicInJobBranch(tid, branchName) {
  const root = qbJobBranchRoot(branchName);
  if (!root || !tid) return false;
  return qbPath(tid).some((t) => t.id === root.id);
}

/** True when topic lives under Job Solution > IT. */
function qbTopicInJobIT(tid) {
  return qbTopicInJobBranch(tid, "IT");
}

function qbTopicMatchesProgressSubject(topic, subjectId) {
  if (!subjectId || subjectId === "all") return true;
  if (!topic) return false;
  if (topic.subjectId === subjectId) return true;
  // Standalone IT Progress also includes Job Solution > IT work.
  if (qbIsITSubjectId(subjectId) && qbTopicInJobIT(topic.id)) return true;
  return false;
}

function qbAttemptMatchesProgressSubject(a, subjectId) {
  if (!subjectId || subjectId === "all") return true;
  if (qbAttemptSubjectId(a) === subjectId) return true;
  const tids = qbAttemptTopicIds(a);
  if (qbIsITSubjectId(subjectId)) return tids.some((id) => qbTopicInJobIT(id));
  return false;
}

/** Progress scope: all | subjectId | job:<BranchName> */
function qbAttemptMatchesProgressScope(a, scope) {
  if (!scope || scope === "all") return true;
  if (scope.indexOf("job:") === 0) {
    const branch = scope.slice(4);
    return qbAttemptTopicIds(a).some((id) => qbTopicInJobBranch(id, branch));
  }
  return qbAttemptMatchesProgressSubject(a, scope);
}

// Backfill subjectId on older attempts so Progress filters stay reliable.
(function qbBackfillAttemptSubjects() {
  let changed = false;
  (qb.attempts || []).forEach((a) => {
    if (!a || a.subjectId) return;
    const sid = qbAttemptSubjectId(a);
    if (sid) { a.subjectId = sid; changed = true; }
  });
  if (changed) qbSave(true);
})();

function qbSuggestions(subjectId) {
  const out = [];
  const atAll = qb.attempts || [];
  const at = (subjectId ? atAll.filter((a) => qbAttemptMatchesProgressSubject(a, subjectId)) : atAll).slice(0, 40);
  let weakRows = qbWeakness()
    .flatMap((s) => (s.topics || []).map((t) => ({ subject: s.id, ...t })))
    .filter((t) => t.attempted >= 5 && t.acc != null);
  if (subjectId) {
    weakRows = weakRows.filter((t) => {
      if (t.subject === subjectId) return true;
      return qbIsITSubjectId(subjectId) && qbTopicInJobIT(t.id);
    });
  }
  weakRows.sort((a, b) => a.acc - b.acc);
  if (weakRows.length) {
    const w = weakRows[0];
    out.push({
      type: "weak-topic",
      score: 100 - (w.acc || 0),
      title: `Strengthen ${w.name}`,
      reason: `${w.acc}% accuracy with ${w.open} open mistake${w.open === 1 ? "" : "s"}.`,
      action: { kind: "topic-practice", topicId: w.id },
    });
  }

  let open = qbMistakes("open").slice().sort((a, b) => (b.st.wrong - a.st.wrong) || (a.lastWrong - b.lastWrong));
  if (subjectId) {
    open = open.filter((m) => qbTopicMatchesProgressSubject(qbTopic(m.q.topicId), subjectId));
  }
  if (open.length) {
    const ids = open.slice(0, 10).map((m) => m.q.id);
    out.push({
      type: "stuck-mistakes",
      score: 88,
      title: "Drill your open mistakes",
      reason: `${open.length} open mistakes; top ones were repeated multiple times.`,
      action: { kind: "drill-open", ids },
    });
  }

  if (at.length >= 3) {
    const recent = at.slice(0, 3).map((a) => (a.total ? Math.round((100 * a.correct) / a.total) : 0)).reverse();
    const delta = recent[recent.length - 1] - recent[0];
    if (delta <= 0) {
      out.push({
        type: "stagnant",
        score: 76,
        title: "Retake one recent paper today",
        reason: `Last 3 attempts changed by ${delta} point${Math.abs(delta) === 1 ? "" : "s"}.`,
        action: { kind: "retake-latest" },
      });
    }
  }

  const skipStats = at.slice(0, 8).reduce((acc, a) => {
    acc.total += a.total || 0;
    acc.skipped += a.skipped || 0;
    return acc;
  }, { total: 0, skipped: 0 });
  if (skipStats.total) {
    const skipPct = Math.round((100 * skipStats.skipped) / skipStats.total);
    if (skipPct >= 20) {
      out.push({
        type: "skips",
        score: 64,
        title: "Reduce skipped questions",
        reason: `${skipPct}% skipped across recent tests. Train timed sets of 20.`,
        action: { kind: "retake-latest" },
      });
    }
  }

  const attemptedTopicIds = new Set();
  at.forEach((a) => (a.topicIds || []).forEach((id) => attemptedTopicIds.add(id)));
  const untouched = qb.topics.filter((t) =>
    qbTopicMatchesProgressSubject(t, subjectId) &&
    qbOwnQuestionsOf(t.id).length > 0 &&
    !attemptedTopicIds.has(t.id)
  );
  if (untouched.length) {
    out.push({
      type: "untouched",
      score: 58,
      title: `Start ${untouched[0].name}`,
      reason: `${untouched.length} topic${untouched.length === 1 ? "" : "s"} with questions have no attempts yet.`,
      action: { kind: "topic-practice", topicId: untouched[0].id },
    });
  }

  const timeSplit = {
    weak: out.some((x) => x.type === "weak-topic") ? 50 : 35,
    mistakes: out.some((x) => x.type === "stuck-mistakes") ? 30 : 25,
    newTopics: out.some((x) => x.type === "untouched") ? 20 : 40,
  };

  out.sort((a, b) => b.score - a.score);
  return { list: out.slice(0, 5), timeSplit };
}

/* ---------- browse (All Questions) state ---------- */
function qbBrowseEnsure(nodeId) {
  if (!nodeId) return;
  if (qb.browse && qb.browse.nodeId === nodeId) return;
  qb.browse = {
    nodeId,
    picks: {},
    flags: {},
    peeked: {},
    startedAt: Date.now(),
    neg: 0,
  };
  qbSave(true);
}

function qbBrowseClear() {
  qb.browse = null;
  qbSave(true);
}

function qbBuildBrowseItems(topicId) {
  if (!topicId) return null;
  const b = qb.browse && qb.browse.nodeId === topicId ? qb.browse : null;
  const picks = (b && b.picks) || {};
  const flags = (b && b.flags) || {};
  const peeked = (b && b.peeked) || {};
  return qbQuestionsOf(topicId).map((q) => ({
    id: q.id,
    topicId: q.topicId,
    q: q.q,
    opts: q.opts,
    ans: q.ans,
    exp: q.exp || "",
    pick: typeof picks[q.id] === "number" ? picks[q.id] : null,
    flag: !!flags[q.id],
    peeked: !!peeked[q.id],
  }));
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

/* ==========================================================================
   Compact IT Job Solution (Preliminary): the book index as data.
   Page numbers come straight from the printed index. A chapter runs from its
   own start page to the page before the next chapter starts.
   ========================================================================== */
const IT_BOOK = "Compact IT Job Solution";

// [no, name, short name, start page, kind, area]
const IT_CH_RAW = [
  [1, "Computer Fundamental / Introduction to Computer Systems", "Computer Fundamentals", 2, "theory", "Computing Basics"],
  [2, "Website Based Practice MCQ (Computer Fundamental)", "Fundamentals MCQ", 24, "mcq", "Computing Basics"],
  [3, "Computer Programming (Structured & OOP)", "Programming (Structured & OOP)", 64, "theory", "Computing Basics"],
  [4, "Website Based Practice MCQ (Computer Programming)", "Programming MCQ", 96, "mcq", "Computing Basics"],
  [5, "Programming in Java", "Java", 120, "theory", "Computing Basics"],
  [6, "Website Based Practice MCQ (Programming in Java)", "Java MCQ", 130, "mcq", "Computing Basics"],
  [7, "Data Structures & Algorithm", "Data Structures & Algorithms", 153, "theory", "Computing Basics"],
  [8, "Website Based Practice MCQ (Data Structures & Algorithm)", "DSA MCQ", 174, "mcq", "Computing Basics"],
  [9, "Database Management System / Database Systems", "DBMS", 186, "theory", "Database"],
  [10, "Website Based Practice MCQ (DBMS)", "DBMS MCQ", 216, "mcq", "Database"],
  [11, "Website Based Practice MCQ (SQL Queries)", "SQL Queries MCQ", 250, "mcq", "Database"],
  [12, "Data Communication", "Data Communication", 258, "theory", "Networking"],
  [13, "Computer Networking", "Computer Networking", 276, "theory", "Networking"],
  [14, "Website Based Practice MCQ (Data Communication & Computer Network)", "Networking MCQ", 303, "mcq", "Networking"],
  [15, "Digital Electronics / Digital System / Digital Logic Design", "Digital Electronics", 334, "theory", "Systems & Architecture"],
  [16, "Website Based Practice MCQ (Digital Electronics / Digital System / DLD)", "Digital Electronics MCQ", 353, "mcq", "Systems & Architecture"],
  [17, "Operating System", "Operating System", 358, "theory", "Systems & Architecture"],
  [18, "Website Based Practice MCQ (Operating System)", "OS MCQ", 383, "mcq", "Systems & Architecture"],
  [19, "Basic Linux", "Basic Linux", 399, "theory", "Systems & Architecture"],
  [20, "Website Based Practice MCQ (Linux Basic)", "Linux MCQ", 405, "mcq", "Systems & Architecture"],
  [21, "Software Engineering", "Software Engineering", 408, "theory", "Systems & Architecture"],
  [22, "Website Based Practice MCQ (Software Engineering)", "Software Engineering MCQ", 420, "mcq", "Systems & Architecture"],
  [23, "Software Architecture / Information System Design", "Software Architecture", 425, "theory", "Systems & Architecture"],
  // The index lists both of these at page 443, so they are one block here.
  ["24-25", "Computer Architecture & Organization; Microprocessor & Interfacing, Assembly Language", "Computer Architecture & Microprocessor", 443, "theory", "Systems & Architecture"],
  [26, "Website Based Practice MCQ (Microprocessor & Interfacing)", "Microprocessor MCQ", 449, "mcq", "Systems & Architecture"],
  [27, "Web Technology (HTML, CSS, PHP & JavaScript)", "Web Technology", 456, "theory", "Web & Security"],
  [28, "Cyber Security / Information Security", "Cyber Security", 484, "theory", "Web & Security"],
  [29, "Internet of Things (IOT)", "IoT", 491, "theory", "Emerging & Theory"],
  [30, "Cloud Computing", "Cloud Computing", 494, "theory", "Emerging & Theory"],
  [31, "Website Based Practice MCQ (Cloud Computing)", "Cloud MCQ", 497, "mcq", "Emerging & Theory"],
  [32, "Artificial Intelligence", "Artificial Intelligence", 499, "theory", "Emerging & Theory"],
  [33, "Discrete Mathematics", "Discrete Mathematics", 507, "theory", "Emerging & Theory"],
  [34, "Compiler Design", "Compiler Design", 514, "theory", "Emerging & Theory"],
  [35, "Automata Theory / Theory of Computation & Basic Graph Theory", "Automata & Graph Theory", 520, "theory", "Emerging & Theory"],
  [36, "Very Large-Scale Integration (VLSI)", "VLSI", 528, "theory", "Emerging & Theory"],
  [37, "Numerical Analysis", "Numerical Analysis", 531, "theory", "Emerging & Theory"],
  [38, "Basic Electronics", "Basic Electronics", 536, "theory", "Emerging & Theory"],
  [39, "Electrical Circuits", "Electrical Circuits", 542, "theory", "Emerging & Theory"],
  [40, "Acronym", "Acronyms", 547, "theory", "Emerging & Theory"],
];
const IT_LAST_PAGE = 556; // Model Test 1 starts on page 557

const IT_CHAPTERS = IT_CH_RAW.map((c, i, a) => {
  const to = i + 1 < a.length ? a[i + 1][3] - 1 : IT_LAST_PAGE;
  return { n: c[0], name: c[1], short: c[2], from: c[3], to, pages: to - c[3] + 1, kind: c[4], area: c[5] };
});

// Model tests: start page of each, test 10 ends on page 600, the answer key starts on 601.
const IT_MODEL_START = [557, 562, 566, 570, 574, 579, 583, 587, 592, 596];
const IT_MODEL_ANSWERS = 601;
const IT_MODELS = IT_MODEL_START.map((from, i) => ({
  n: i + 1, name: `Model Test ${i + 1}`, from, to: i + 1 < 10 ? IT_MODEL_START[i + 1] - 1 : 600,
}));

// Previous-year papers: [name, start page, pattern]
const IT_PYQ_RAW = [
  ["Combined Bank, Officer IT-2026", 653, "Bank"],
  ["Bangladesh Bank, Assistant Director (ICT)-2025", 663, "Bank"],
  ["Combined Bank, Senior Officer (IT)-2025", 668, "Bank"],
  ["Combined Bank, Senior Officer (IT)-2024", 672, "Bank"],
  ["Combined Bank, Officer (IT)-2024", 675, "Bank"],
  ["Combined Bank, Assistant Programmer-2024", 684, "Bank"],
  ["Bangladesh Bank, Assistant Maintenance Engineer-2023", 687, "Bank"],
  ["Bangladesh Bank, Assistant Programmer-2023", 691, "Bank"],
  ["Rupali Bank PLC, Assistant Network Engineer (ANE)-2021", 695, "Bank"],
  ["Combined 6 Banks & Financial Institutions, Assistant Programmer-2021", 702, "Bank"],
  ["Combined Bank, Senior Officer (IT)-2021", 712, "Bank"],
  ["Combined Bank, Assistant Database Administrator-2021", 722, "Bank"],
  ["Combined Bank, Assistant Hardware Engineer/AME/AE (IT)-2021", 732, "Bank"],
  ["Combined 4 Bank, Assistant Programmer-2020", 740, "Bank"],
  ["Combined Bank, Officer (IT)-2020", 748, "Bank"],
  ["Sonali Bank PLC, Assistant Database Administrator-2020", 753, "Bank"],
  ["Combined Two Banks, Senior Officer (IT)-2020", 759, "Bank"],
  ["Combined Bank, AE (IT)/AHME/AME-2020", 763, "Bank"],
  ["Janata Bank PLC, Assistant Network Engineer-2020", 769, "Bank"],
  ["Combined Bank, Officer (IT/ICT)-2019", 775, "Bank"],
  ["Probashi Kallyan Bank, Programmer-2019", 781, "Bank"],
  ["Probashi Kallyan Bank, Assistant Programmer-2019", 786, "Bank"],
  ["Combined Bank, Senior Officer (IT/ICT)-2018", 789, "Bank"],
  ["Combined Bank, Assistant Maintenance Engineer-2018", 793, "Bank"],
  ["Combined 3 Bank, Assistant Programmer-2018", 797, "Bank"],
  ["Probashi Kallyan Bank, Assistant Programmer-2018", 802, "Bank"],
  ["Combined Bank, Assistant Programmer-2018", 806, "Bank"],
  ["Bangladesh Bank, Assistant Director (IT)-2016", 808, "Bank"],
  ["Bangladesh Bank, Assistant Programmer-2016", 811, "Bank"],
  ["Sonali Bank PLC, Officer (IT)-2016", 814, "Bank"],
  ["Sonali Bank PLC, Assistant Engineer (IT)-2016", 815, "Bank"],
  ["Sonali Bank PLC, Assistant Programmer-2016", 820, "Bank"],
  ["Janata Bank PLC, Assistant Engineer (IT)-2015", 821, "Bank"],
  ["Pubali Bank Limited, Officer (IT)-2012", 824, "Bank"],
  ["49th BCS (Special), CSE-971-2025", 831, "BPSC"],
  ["49th BCS (Special), ICT-281-2025", 845, "BPSC"],
  ["BPSC (Ministry), Assistant Maintenance Engineer-2022", 861, "BPSC"],
  ["BPSC (Multiple Ministry), Assistant Programmer-2022", 869, "BPSC"],
  ["BPSC, Instructor (TTC)-2022", 875, "BPSC"],
  ["BPSC, Senior Instructor (Ministry of Expatriates Welfare)-2021", 880, "BPSC"],
  ["BPSC, Assistant Programmer (Dept. of ICT)-2020", 886, "BPSC"],
  ["BPSC, Assistant Maintenance Engineer (AME)-2019", 888, "BPSC"],
  ["BPSC, Assistant Network Engineer-2019", 893, "BPSC"],
  ["50th BCS (General), Preliminary Exam-2026", 895, "BCS"],
  ["47th BCS (General), Preliminary Exam-2025", 897, "BCS"],
  ["46th BCS (General), Preliminary Exam-2024", 899, "BCS"],
  ["45th BCS (General), Preliminary Exam-2023", 900, "BCS"],
  ["44th BCS (General), Preliminary Exam-2022", 901, "BCS"],
  ["43rd BCS (General), Preliminary Exam-2020", 903, "BCS"],
  ["41st BCS (General), Preliminary Exam-2019", 904, "BCS"],
  ["40th to 11th BCS (General), Preliminary Exam", 905, "BCS"],
  ["BCIC, Assistant Programmer-2025", 911, "BUET"],
  ["DPDC, Assistant Manager (ICT)-2025", 912, "BUET"],
  ["Rural Power Company Ltd. (RPCL), Sub-Assistant Engineer-2025", 913, "BUET"],
  ["BPDB, Assistant Engineer (CSE)-2023", 915, "BUET"],
  ["BDCCL, Assistant Manager (Transmission)-2023", 918, "BUET"],
  ["RPGCL, Assistant Engineer-2023", 920, "BUET"],
  ["NPCBL, Executive Trainee (Software)-2022", 920, "BUET"],
  ["BTRC, Assistant Director (Technical)-2022", 924, "BUET"],
  ["BTCL, Junior Assistant Manager (JAM)-2022", 925, "BUET"],
  ["BCIC, Assistant Programmer-2022", 928, "BUET"],
  ["EGCB, Sub-Assistant Engineer (ICT)-2022", 930, "BUET"],
  ["BDCCL, Assistant Manager (Transmission)-2022", 931, "BUET"],
  ["EGCB, Assistant Engineer (ICT)-2022", 933, "BUET"],
  ["Petrobangla, Assistant Engineer-2022", 933, "BUET"],
  ["BDCCL, Assistant Manager (Cloud)-2022", 934, "BUET"],
  ["BCPCL, Assistant Engineer-2022", 935, "BUET"],
  ["NPCBL, Assistant Engineer-2022", 936, "BUET"],
  ["BUET M.Sc. Admission, Department of ICT-2021", 936, "BUET"],
  ["PGCB, Sub-Assistant Engineer (Computer)-2021", 942, "BUET"],
  ["DESCO, Assistant Engineer (CSE)-2016", 943, "BUET"],
  ["PGCB, Assistant Engineer (CSE)-2024", 945, "Others"],
  ["BREB, Assistant Programmer-2023", 949, "Others"],
  ["BCC, Assistant Programmer-2023", 951, "Others"],
  ["National Security Intelligence (NSI), Assistant Programmer-2021", 952, "Others"],
  ["BREB, Assistant General Manager (O&M/E&C)-2021", 957, "Others"],
  ["BREB, Assistant Enforcement Coordinator-2021", 960, "Others"],
  ["BTRC, Sub-Assistant Director (Tech.)-2021", 963, "Others"],
  ["BREB, Assistant Junior Engineer (IT)-2019", 965, "Others"],
  ["BREB, Assistant General Manager (IT)-2016", 967, "Others"],
];
const IT_PYQ_LAST_PAGE = 971; // the Extra Part starts on page 972
const IT_PYQ = IT_PYQ_RAW.map((p, i, a) => ({
  n: i + 1, name: p[0], from: p[1], to: i + 1 < a.length ? a[i + 1][1] - 1 : IT_PYQ_LAST_PAGE, pattern: p[2],
}));
// Papers that share a start page occupy a single page: fix the end so it is never before the start.
IT_PYQ.forEach((p) => { if (p.to < p.from) p.to = p.from; });

// Extra part of the book
const IT_EXTRA = [
  { name: "Non-Departmental Important MCQ", from: 972, to: 985 },
  { name: "Important Technical Topics + Reference", from: 986, to: 988 },
];

// The 15 previous-year-paper days of the final phase, in book order.
// Each batch is [pattern, first paper no, last paper no]; the last two are the Extra Part.
const IT_PYQ_BATCH_DEF = [
  ["Bank pattern", 1, 6],
  ["Bank pattern", 7, 11],
  ["Bank pattern", 12, 16],
  ["Bank pattern", 17, 22],
  ["Bank pattern", 23, 29],
  ["Bank pattern", 30, 34],
  ["BPSC pattern", 35, 36],
  ["BPSC pattern", 37, 43],
  ["BCS Preliminary", 44, 51],
  ["BUET pattern", 52, 62],
  ["BUET pattern", 63, 71],
  ["Other pattern", 72, 76],
  ["Other pattern", 77, 80],
];
const IT_PYQ_BATCHES = IT_PYQ_BATCH_DEF.map(([pat, a, b]) => ({
  name: `${pat}: papers ${a}–${b}`, from: IT_PYQ[a - 1].from, to: IT_PYQ[b - 1].to, papers: b - a + 1,
})).concat(IT_EXTRA.map((e) => ({ name: e.name, from: e.from, to: e.to, papers: 0 })));

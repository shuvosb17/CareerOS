/* Cloud sync for CareerOS — Supabase workspace content + per-user progress.
   Keeps in-memory qb / state; localStorage is a cache + outbox. */
(function (global) {
  const OUTBOX_KEY = "bcs-outbox";
  const DEAD_KEY = "bcs-outbox-dead";
  const META_KEY = "bcs-sync-meta";
  const ATTEMPTS_KEY = "bcs-qbank-attempts";
  const SYNC_SCHEMA_V = 2;
  const BATCH = 400;
  const ATTEMPT_CHUNK = 50;
  const LEDGER_DEBOUNCE_MS = 2500;
  const PULL_THROTTLE_MS = 15000;
  const MAX_JOB_TRIES = 5;
  const RETRY_BACKOFF_MS = [5000, 30000, 120000, 300000, 600000];

  const Sync = {
    client: null,
    user: null,
    workspaceId: null,
    status: "boot", // boot | need-config | need-auth | syncing | ok | offline | error
    lastError: "",
    storageError: "",
    syncedAttemptIds: new Set(),
    pendingAttempts: 0,
    _ledgerTimer: null,
    _flushing: false,
    _pulling: false,
    _flushTimer: null,
    _lastPullAt: 0,
    _lastFp: "",
    _memOutbox: null,
  };

  const meta = () => {
    try { return JSON.parse(localStorage.getItem(META_KEY) || "{}") || {}; }
    catch (e) { return {}; }
  };
  const setMeta = (patch) => {
    try { localStorage.setItem(META_KEY, JSON.stringify(Object.assign(meta(), patch))); }
    catch (e) { /* ignore quota */ }
  };

  const outboxRead = () => {
    if (Array.isArray(Sync._memOutbox)) return Sync._memOutbox.slice();
    try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]") || []; }
    catch (e) { return []; }
  };
  const outboxWrite = (arr) => {
    const trimmed = arr.slice(-200);
    try {
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(trimmed));
      Sync._memOutbox = null;
    } catch (e) {
      // Prefer keeping attempt jobs in localStorage; drop heavy bank jobs first.
      const essential = trimmed.filter((j) => j && (j.type === "attempt" || j.type === "stats" || j.type === "attempts"));
      try {
        localStorage.setItem(OUTBOX_KEY, JSON.stringify(essential.slice(-80)));
        Sync._memOutbox = null;
      } catch (e2) {
        Sync._memOutbox = essential.slice(-40);
      }
    }
    Sync.pendingAttempts = trimmed.filter((j) => j && (j.type === "attempt" || j.type === "attempts")).length;
  };

  const deadRead = () => {
    try { return JSON.parse(localStorage.getItem(DEAD_KEY) || "[]") || []; }
    catch (e) { return []; }
  };
  const deadWrite = (arr) => {
    try { localStorage.setItem(DEAD_KEY, JSON.stringify((arr || []).slice(-50))); }
    catch (e) { /* ignore */ }
  };

  function jobPriority(job) {
    if (!job) return 99;
    if (job.type === "attempt" || job.type === "attempts") return 0;
    if (job.type === "stats") return 1;
    if (job.type === "subjects" || job.type === "topics" || job.type === "questions") return 2;
    if (job.type === "qbank-full") return 8;
    return 5;
  }

  function setStatus(s, err) {
    Sync.status = s;
    if (s === "error") {
      if (err !== undefined) Sync.lastError = err || "";
    } else if (s !== "syncing") {
      // Keep lastError visible in title while pending, but clear chip error state when ok.
      if (s === "ok") Sync.lastError = Sync.lastError && outboxRead().length ? Sync.lastError : "";
    }
    if (s === "error" && Sync.lastError) {
      console.error("[Sync]", Sync.lastError);
    }
    const el = document.getElementById("syncChip");
    if (!el) return;
    const pending = outboxRead().filter((j) => j && (j.type === "attempt" || j.type === "attempts" || j.type === "stats")).length;
    Sync.pendingAttempts = pending;
    const labels = {
      boot: "Starting…",
      "need-config": "Cloud off",
      "need-auth": "Sign in",
      syncing: pending ? `Syncing ${pending}…` : "Syncing…",
      ok: pending ? `Pending ${pending}` : (Sync.storageError ? "Local warn" : "Synced"),
      offline: pending ? `Offline · ${pending}` : "Offline",
      error: pending ? `Sync err · ${pending}` : "Sync error",
    };
    el.hidden = s === "need-config" && !document.getElementById("authGate");
    el.dataset.state = pending && s === "ok" ? "syncing" : s;
    el.textContent = labels[s] || s;
    const bits = [];
    if (Sync.lastError) bits.push(Sync.lastError);
    if (Sync.storageError) bits.push(Sync.storageError);
    if (pending) bits.push(`${pending} report(s) waiting to upload`);
    bits.push("Click to retry / refresh");
    el.title = bits.join(" — ");
  }

  function markAttemptsSynced(ids) {
    (ids || []).forEach((id) => { if (id) Sync.syncedAttemptIds.add(String(id)); });
  }

  Sync.isAttemptSynced = function (id) {
    if (!id) return false;
    return Sync.syncedAttemptIds.has(String(id));
  };

  function env() {
    const e = global.__ENV || {};
    return { url: (e.SUPABASE_URL || "").trim(), key: (e.SUPABASE_ANON_KEY || "").trim() };
  }

  function configured() {
    const { url, key } = env();
    return !!(url && key && !url.includes("YOUR_PROJECT") && key !== "YOUR_ANON_KEY");
  }

  function createClient() {
    if (!configured()) return null;
    if (!global.supabase || !global.supabase.createClient) throw new Error("Supabase JS failed to load.");
    if (Sync.client) return Sync.client;
    const { url, key } = env();
    Sync.client = global.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    return Sync.client;
  }

  function errMsg(e) {
    if (!e) return "Unknown error";
    if (typeof e === "string") return e;
    const parts = [e.message, e.details, e.hint].filter(Boolean);
    return parts.length ? parts.join(" — ") : String(e);
  }

  function dedupBy(rows, keyFn) {
    const map = new Map();
    (rows || []).forEach((r) => {
      if (!r) return;
      const k = keyFn(r);
      if (k != null && k !== "") map.set(k, r);
    });
    return Array.from(map.values());
  }

  async function fetchAll(table, filter) {
    const rows = [];
    let from = 0;
    for (;;) {
      let q = Sync.client.from(table).select("*").range(from, from + BATCH - 1);
      if (filter) q = filter(q);
      const { data, error } = await q;
      if (error) throw error;
      if (!data || !data.length) break;
      rows.push.apply(rows, data);
      if (data.length < BATCH) break;
      from += BATCH;
    }
    return rows;
  }

  async function upsertChunks(table, rows, onConflict) {
    for (let i = 0; i < rows.length; i += BATCH) {
      const chunk = rows.slice(i, i + BATCH);
      const { error } = await Sync.client.from(table).upsert(chunk, { onConflict });
      if (error) throw error;
    }
  }

  async function deleteInChunks(table, ws, ids) {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    for (let i = 0; i < uniq.length; i += 200) {
      const chunk = uniq.slice(i, i + 200);
      const { error } = await Sync.client.from(table).delete().eq("workspace_id", ws).in("id", chunk);
      if (error) throw error;
    }
  }

  async function ensureWorkspace() {
    const uid = Sync.user.id;
    const { data: mems, error: mErr } = await Sync.client
      .from("workspace_members")
      .select("workspace_id, role")
      .eq("user_id", uid)
      .order("created_at", { ascending: true });
    if (mErr) throw mErr;
    if (mems && mems.length) {
      Sync.workspaceId = mems[0].workspace_id;
      return Sync.workspaceId;
    }
    const { data: owned, error: oErr } = await Sync.client
      .from("workspaces")
      .select("id")
      .eq("created_by", uid)
      .order("created_at", { ascending: true })
      .limit(1);
    if (oErr) throw oErr;
    let wsId = owned && owned.length ? owned[0].id : null;
    if (!wsId) {
      const { data: ws, error: wErr } = await Sync.client
        .from("workspaces")
        .insert({ name: "CareerOS", created_by: uid })
        .select("id")
        .single();
      if (wErr) throw wErr;
      wsId = ws.id;
    }
    const { error: joinErr } = await Sync.client
      .from("workspace_members")
      .upsert({ workspace_id: wsId, user_id: uid, role: "owner" }, { onConflict: "workspace_id,user_id", ignoreDuplicates: true });
    if (joinErr) throw joinErr;
    Sync.workspaceId = wsId;
    return wsId;
  }

  const getQb = () => (typeof qb !== "undefined" ? qb : global.qb);
  const getState = () => (typeof state !== "undefined" ? state : global.state);

  function fingerprint() {
    const q = getQb() || {};
    const st = getState() || {};
    return JSON.stringify({
      s: q.subjects || [],
      t: q.topics || [],
      q: q.questions || [],
      st: q.stats || {},
      at: q.attempts || [],
      l: {
        v: st.v, checks: st.checks, over: st.over, notes: st.notes, conf: st.conf,
        resProg: st.resProg, customRes: st.customRes, shelfReset: st.shelfReset || 0,
        mathPlanV: st.mathPlanV || 0,
        sessions: st.sessions, time: st.time, recovery: st.recovery, cad: st.cad,
      },
    });
  }

  function applyQbFromCloud(subjects, topics, questions, statsRows, attemptRows) {
    const bank = getQb();
    if (!bank) return;
    const prevActive = bank.active || null;
    if (subjects && subjects.length) {
      bank.subjects = subjects.map((s) => ({ id: s.id, name: s.name }));
    } else if (typeof qbDefault === "function") {
      bank.subjects = qbDefault().subjects;
    }
    bank.topics = (topics || []).map((t) => {
      const o = { id: t.id, subjectId: t.subject_id, name: t.name, parentId: t.parent_id || null };
      if (t.ord != null) o.order = t.ord;
      if (t.official != null) o.official = t.official;
      return o;
    });
    if (!bank.topics.length) {
      if (typeof qbSeedJobMath === "function") qbSeedJobMath(bank);
      if (typeof qbSeedJobIT === "function") qbSeedJobIT(bank);
    }
    {
      // Preserve local sequence. Replacing with raw cloud rows reshuffles after any
      // UPDATE (e.g. adding an explanation) because Postgres has no row order.
      const cmp = typeof qbCmpQuestion === "function"
        ? qbCmpQuestion
        : (a, b) => (Number(a.added) || 0) - (Number(b.added) || 0)
          || String(a.id).localeCompare(String(b.id), "en", { numeric: true });
      const incoming = (questions || []).map((q) => ({
        id: q.id, topicId: q.topic_id, q: q.q, opts: q.opts, ans: q.ans, exp: q.exp || "", added: q.added || Date.now(),
      }));
      const byId = new Map(incoming.map((q) => [String(q.id), q]));
      const prev = Array.isArray(bank.questions) ? bank.questions : [];
      if (!prev.length) {
        bank.questions = incoming.slice().sort(cmp);
      } else {
        const next = [];
        const seen = new Set();
        prev.forEach((q) => {
          if (!q || !q.id) return;
          const id = String(q.id);
          const cloud = byId.get(id);
          if (!cloud) return;
          if (!(Number(cloud.added) > 0) && Number(q.added) > 0) cloud.added = q.added;
          next.push(cloud);
          seen.add(id);
        });
        const fresh = incoming.filter((q) => !seen.has(String(q.id))).sort(cmp);
        bank.questions = next.concat(fresh);
      }
    }
    // Merge stats — never wipe local answer history that has not synced yet.
    const nextStats = Object.assign({}, bank.stats || {});
    (statsRows || []).forEach((r) => {
      if (!r || !r.question_id) return;
      const cloud = r.data || {};
      const local = nextStats[r.question_id];
      if (!local) {
        nextStats[r.question_id] = cloud;
        return;
      }
      nextStats[r.question_id] = {
        ...cloud,
        ...local,
        seen: Math.max(Number(local.seen) || 0, Number(cloud.seen) || 0),
        right: Math.max(Number(local.right) || 0, Number(cloud.right) || 0),
        wrong: Math.max(Number(local.wrong) || 0, Number(cloud.wrong) || 0),
        last: local.last || cloud.last || "",
        streak: Math.max(Number(local.streak) || 0, Number(cloud.streak) || 0),
        mastered: !!(local.mastered || cloud.mastered),
        lastWrong: Math.max(Number(local.lastWrong) || 0, Number(cloud.lastWrong) || 0) || undefined,
        firstWrong: Math.min(
          Number(local.firstWrong) || Infinity,
          Number(cloud.firstWrong) || Infinity
        ),
      };
      if (!Number.isFinite(nextStats[r.question_id].firstWrong)) delete nextStats[r.question_id].firstWrong;
    });
    bank.stats = nextStats;

    // Merge cloud + local + backup attempts so a pull never erases papers.
    {
      const limit = typeof QB_ATTEMPT_LIMIT === "number" ? QB_ATTEMPT_LIMIT : 120;
      const cloudAttempts = (attemptRows || []).map((r) => r && r.data).filter(Boolean);
      let backup = [];
      try {
        const raw = JSON.parse(localStorage.getItem("bcs-qbank-attempts") || "null");
        if (Array.isArray(raw)) backup = raw;
      } catch (e) { /* ignore */ }
      if (typeof qbMergeAttempts === "function") {
        bank.attempts = qbMergeAttempts(qbMergeAttempts(bank.attempts, backup, limit), cloudAttempts, limit);
      } else {
        const by = new Map();
        [...(bank.attempts || []), ...backup, ...cloudAttempts].forEach((a) => {
          if (!a || !a.id) return;
          const id = String(a.id);
          const prev = by.get(id);
          if (!prev || (a.date || 0) >= (prev.date || 0)) by.set(id, a);
        });
        bank.attempts = [...by.values()].sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, limit);
      }
      cloudAttempts.forEach((a) => { if (a && a.id) Sync.syncedAttemptIds.add(String(a.id)); });
    }
    bank.active = prevActive;
    bank.v = Math.max(Number(bank.v) || 0, 10);
    try {
      const copy = Object.assign({}, bank, { attempts: [] });
      localStorage.setItem("bcs-qbank", JSON.stringify(copy));
    } catch (e) { /* cache full */ }
    try {
      localStorage.setItem(ATTEMPTS_KEY, JSON.stringify((bank.attempts || []).slice(0, typeof QB_ATTEMPT_LIMIT === "number" ? QB_ATTEMPT_LIMIT : 120)));
    } catch (e) { /* cache full */ }
  }

  function ledgerVersion(data) {
    return Number((data && data.v) || 2);
  }

  function isStaleLedger(data) {
    const need = (typeof LEDGER_V === "number") ? LEDGER_V : 3;
    return ledgerVersion(data) < need;
  }

  function applyLedgerFromCloud(row) {
    const st = getState();
    if (!st || !row || !row.data) return false;
    if (isStaleLedger(row.data)) return false;
    const run = st.run;
    const d = row.data;
    const cad = d.cad && typeof d.cad === "object"
      ? {
          blocks: d.cad.blocks && typeof d.cad.blocks === "object" ? d.cad.blocks : {},
          queue: Array.isArray(d.cad.queue) ? d.cad.queue : [],
          uid: d.cad.uid || 1,
        }
      : (st.cad || { blocks: {}, queue: [], uid: 1 });
    Object.assign(st, {
      v: d.v || ((typeof LEDGER_V === "number") ? LEDGER_V : 3),
      checks: d.checks || {},
      over: d.over || {},
      notes: d.notes || {},
      conf: d.conf || {},
      resProg: d.resProg || {},
      customRes: Array.isArray(d.customRes) ? d.customRes : [],
      shelfReset: d.shelfReset || st.shelfReset || 0,
      mathPlanV: d.mathPlanV || st.mathPlanV || 0,
      sessions: d.sessions || {},
      time: d.time || {},
      recovery: d.recovery || { dailyMins: 45, mode: "deadline", deferred: {} },
      cad,
      run,
    });
    if (!st.shelfReset) {
      st.customRes = (st.customRes || []).filter((r) => r && r.fromExam);
      st.shelfReset = 1;
    }
    if (!st.mathPlanV) {
      Object.keys(st.conf || {}).forEach((k) => { if (k.startsWith("math-")) delete st.conf[k]; });
      st.mathPlanV = 1;
    }
    try {
      const copy = Object.assign({}, st);
      localStorage.setItem("bcs-ledger", JSON.stringify(copy));
    } catch (e) { /* ignore */ }
    return true;
  }

  async function upsertFreshLedger() {
    const { error } = await Sync.client.from("ledgers").upsert({
      user_id: Sync.user.id, workspace_id: Sync.workspaceId, data: ledgerPayload(), updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,workspace_id" });
    if (error) throw error;
  }

  function ledgerPayload() {
    const st = getState() || {};
    return {
      v: st.v,
      checks: st.checks,
      over: st.over,
      notes: st.notes,
      conf: st.conf,
      resProg: st.resProg,
      customRes: st.customRes,
      shelfReset: st.shelfReset || 0,
      mathPlanV: st.mathPlanV || 0,
      sessions: st.sessions,
      time: st.time,
      recovery: st.recovery,
      cad: st.cad || { blocks: {}, queue: [], uid: 1 },
    };
  }

  function mapSubjectRow(ws, s) {
    return { workspace_id: ws, id: String(s.id), name: String(s.name || "") };
  }
  function mapTopicRow(ws, t) {
    return {
      workspace_id: ws,
      id: String(t.id),
      subject_id: String(t.subjectId),
      name: String(t.name || ""),
      parent_id: t.parentId || null,
      ord: t.order != null ? Math.round(Number(t.order)) : null,
      official: t.official != null ? Math.round(Number(t.official)) : null,
    };
  }
  function mapQuestionRow(ws, q) {
    const opts = Array.isArray(q.opts) ? q.opts.map((o) => String(o ?? "")) : [];
    const ans = Number.isInteger(q.ans) ? q.ans : 0;
    return {
      workspace_id: ws,
      id: String(q.id),
      topic_id: String(q.topicId),
      q: String(q.q || ""),
      opts,
      ans,
      exp: String(q.exp || ""),
      added: Math.round(Number(q.added) || Date.now()),
    };
  }

  async function pullAll() {
    const ws = Sync.workspaceId;
    const uid = Sync.user.id;
    const [subjects, topics, questions, statsRows, attemptRows, ledgerRows] = await Promise.all([
      fetchAll("subjects", (q) => q.eq("workspace_id", ws)),
      fetchAll("topics", (q) => q.eq("workspace_id", ws)),
      fetchAll("questions", (q) => q.eq("workspace_id", ws).order("added", { ascending: true }).order("id", { ascending: true })),
      fetchAll("question_stats", (q) => q.eq("workspace_id", ws).eq("user_id", uid)),
      fetchAll("attempts", (q) => q.eq("workspace_id", ws).eq("user_id", uid)),
      Sync.client.from("ledgers").select("*").eq("workspace_id", ws).eq("user_id", uid).maybeSingle().then((r) => {
        if (r.error) throw r.error;
        return r.data ? [r.data] : [];
      }),
    ]);
    return { subjects, topics, questions, statsRows, attemptRows, ledger: ledgerRows[0] || null };
  }

  async function pushFullBank() {
    const ws = Sync.workspaceId;
    const uid = Sync.user.id;
    const subRows = dedupBy((qb.subjects || []).map((s) => mapSubjectRow(ws, s)), (r) => r.id);
    const subIds = new Set(subRows.map((s) => s.id));
    if (subRows.length) await upsertChunks("subjects", subRows, "workspace_id,id");

    const topRows = dedupBy(
      (qb.topics || []).filter((t) => t && subIds.has(String(t.subjectId))).map((t) => mapTopicRow(ws, t)),
      (r) => r.id
    );
    const topIds = new Set(topRows.map((t) => t.id));
    if (topRows.length) await upsertChunks("topics", topRows, "workspace_id,id");

    const qRows = dedupBy(
      (qb.questions || []).filter((q) => q && topIds.has(String(q.topicId))).map((q) => mapQuestionRow(ws, q)),
      (r) => r.id
    );
    if (qRows.length) await upsertChunks("questions", qRows, "workspace_id,id");

    const stats = dedupBy(
      Object.keys(qb.stats || {})
        .filter((qid) => qb.stats[qid] && typeof qb.stats[qid] === "object")
        .map((qid) => ({ user_id: uid, workspace_id: ws, question_id: String(qid), data: qb.stats[qid] })),
      (r) => r.question_id
    );
    if (stats.length) await upsertChunks("question_stats", stats, "user_id,workspace_id,question_id");

    const attempts = dedupBy(
      (qb.attempts || []).filter((a) => a && a.id).map((a) => ({
        user_id: uid, workspace_id: ws, id: String(a.id), data: a, date_ms: a.date ? Math.round(Number(a.date)) : null,
      })),
      (r) => r.id
    );
    if (attempts.length) await upsertChunks("attempts", attempts, "user_id,workspace_id,id");

    const { error } = await Sync.client.from("ledgers").upsert({
      user_id: uid, workspace_id: ws, data: ledgerPayload(), updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,workspace_id" });
    if (error) throw error;
  }

  function mergeCloudIntoLocal(cloud) {
    const prevActive = qb.active || null;
    const subIds = new Set((qb.subjects || []).map((s) => s.id));
    (cloud.subjects || []).forEach((s) => {
      if (!subIds.has(s.id)) { qb.subjects.push({ id: s.id, name: s.name }); subIds.add(s.id); }
    });
    const topIds = new Set((qb.topics || []).map((t) => t.id));
    (cloud.topics || []).forEach((t) => {
      if (!topIds.has(t.id)) {
        const o = { id: t.id, subjectId: t.subject_id, name: t.name, parentId: t.parent_id || null };
        if (t.ord != null) o.order = t.ord;
        if (t.official != null) o.official = t.official;
        qb.topics.push(o);
        topIds.add(t.id);
      }
    });
    const qIds = new Set((qb.questions || []).map((q) => q.id));
    (cloud.questions || []).forEach((q) => {
      if (!qIds.has(q.id)) {
        qb.questions.push({
          id: q.id, topicId: q.topic_id, q: q.q, opts: q.opts, ans: q.ans, exp: q.exp || "", added: q.added || Date.now(),
        });
        qIds.add(q.id);
      }
    });
    (cloud.statsRows || []).forEach((r) => {
      if (!qb.stats[r.question_id]) qb.stats[r.question_id] = r.data || {};
    });
    const aIds = new Set((qb.attempts || []).map((a) => a.id));
    (cloud.attemptRows || []).forEach((r) => {
      if (r.data && r.data.id && !aIds.has(r.data.id)) { qb.attempts.push(r.data); aIds.add(r.data.id); }
    });
    qb.attempts.sort((a, b) => (b.date || 0) - (a.date || 0));
    qb.attempts = qb.attempts.slice(0, typeof QB_ATTEMPT_LIMIT === "number" ? QB_ATTEMPT_LIMIT : 120);
    (cloud.attemptRows || []).forEach((r) => {
      const id = r && ((r.data && r.data.id) || r.id);
      if (id) Sync.syncedAttemptIds.add(String(id));
    });
    qb.active = prevActive;
    try {
      const copy = Object.assign({}, qb, { attempts: [] });
      localStorage.setItem("bcs-qbank", JSON.stringify(copy));
    } catch (e) { /* cache full */ }
    try {
      localStorage.setItem(ATTEMPTS_KEY, JSON.stringify((qb.attempts || []).slice(0, typeof QB_ATTEMPT_LIMIT === "number" ? QB_ATTEMPT_LIMIT : 120)));
    } catch (e) { /* cache full */ }
  }

  async function seedJobITIfNeeded(m) {
    const SEED_V = 7;
    if ((m && m.seedV >= SEED_V) || typeof qbSeedJobIT !== "function") return;
    const bank = getQb();
    if (!bank) return;
    const added = qbSeedJobIT(bank) || [];
    bank.v = SEED_V;
    if (added.length) {
      try { localStorage.setItem("bcs-qbank", JSON.stringify(bank)); } catch (e) { /* cache full */ }
      const ws = Sync.workspaceId;
      const rows = dedupBy(added.map((t) => mapTopicRow(ws, t)), (r) => r.id);
      if (rows.length) {
        try {
          await upsertChunks("topics", rows, "workspace_id,id");
        } catch (e) {
          if (e && e.code === "23503") await pushFullBank();
          else throw e;
        }
      }
    }
    setMeta({ seedV: SEED_V });
  }

  async function seedCompFundIfNeeded(m) {
    const CF_V = 9;
    if ((m && m.seedV >= CF_V) || typeof qbReplaceCompFundV9 !== "function") return;
    const bank = getQb();
    if (!bank) return;
    const res = qbReplaceCompFundV9(bank) || { deleted: [], added: [] };
    bank.v = CF_V;
    if (res.deleted.length || res.added.length) {
      try { localStorage.setItem("bcs-qbank", JSON.stringify(bank)); } catch (e) { /* cache full */ }
      const ws = Sync.workspaceId;
      if (res.deleted.length) await deleteInChunks("questions", ws, res.deleted);
      if (res.added.length) {
        const rows = dedupBy(res.added.map((q) => mapQuestionRow(ws, q)), (r) => r.id);
        if (rows.length) {
          try {
            await upsertChunks("questions", rows, "workspace_id,id");
          } catch (e) {
            if (e && e.code === "23503") await pushFullBank();
            else throw e;
          }
        }
      }
    }
    setMeta({ seedV: CF_V });
  }

  async function seedSubjectITIfNeeded(m) {
    const IT_SUBJ_V = 1;
    if ((m && m.itSubjV >= IT_SUBJ_V) || typeof qbSeedSubjectIT !== "function") return;
    const bank = getQb();
    if (!bank) return;
    const added = qbSeedSubjectIT(bank) || [];
    bank.v = Math.max(Number(bank.v) || 0, 10);
    if (added.length) {
      try { localStorage.setItem("bcs-qbank", JSON.stringify(bank)); } catch (e) { /* cache full */ }
      const ws = Sync.workspaceId;
      const rows = dedupBy(added.map((t) => mapTopicRow(ws, t)), (r) => r.id);
      if (rows.length) {
        try {
          await upsertChunks("topics", rows, "workspace_id,id");
        } catch (e) {
          if (e && e.code === "23503") await pushFullBank();
          else throw e;
        }
      }
    }
    setMeta({ itSubjV: IT_SUBJ_V });
  }

  // Math > পাটিগণিত / বীজগণিত / জ্যামিতি chapter tree. Seeded topics have stable "mkb-" ids, so every
  // device upserts the same rows and nothing is duplicated.
  async function seedMathKBIfNeeded(m) {
    const MATH_KB_V = 1;
    if ((m && m.mathKbV >= MATH_KB_V) || typeof qbSeedMathKB !== "function") return;
    const bank = getQb();
    if (!bank) return;
    qbSeedMathKB(bank);
    bank.v = Math.max(Number(bank.v) || 0, 11);
    try { localStorage.setItem("bcs-qbank", JSON.stringify(bank)); } catch (e) { /* cache full */ }
    const seeded = (bank.topics || []).filter((t) => t && String(t.id).indexOf("mkb-") === 0);
    const ws = Sync.workspaceId;
    const rows = dedupBy(seeded.map((t) => mapTopicRow(ws, t)), (r) => r.id);
    if (rows.length) {
      try {
        await upsertChunks("topics", rows, "workspace_id,id");
      } catch (e) {
        if (e && e.code === "23503") await pushFullBank();
        else throw e;
      }
    }
    setMeta({ mathKbV: MATH_KB_V });
  }

  async function syncOnBoot() {
    const m = meta();
    const ws = Sync.workspaceId;
    const firstForWs = m.migrated !== ws;

    if (firstForWs) {
      const cloud = await pullAll();
      const localQ = (() => {
        try { return JSON.parse(localStorage.getItem("bcs-qbank") || "null"); }
        catch (e) { return null; }
      })();
      if (localQ && Array.isArray(localQ.questions)) {
        Object.assign(qb, localQ);
        // Attempts are stored separately — restore them after assign.
        recoverAttemptsFromLocalSources();
        if (typeof qbSeedJobMath === "function" && !(localQ.v >= 5)) {
          qbSeedJobMath(qb);
        }
        if (typeof qbSeedJobIT === "function" && !(localQ.v >= 7)) {
          qbSeedJobIT(qb);
        }
        qb.v = Math.max(Number(localQ.v) || 0, 7);
      }
      const localHasQuestions = Array.isArray(qb.questions) && qb.questions.length > 0;
      const cloudEmpty = !cloud.questions.length && !cloud.topics.length;

      if ((cloudEmpty && (localHasQuestions || qb.topics.length)) || (!cloud.questions.length && localHasQuestions)) {
        setStatus("syncing");
        mergeCloudIntoLocal(cloud);
        await pushFullBank();
      } else if (localHasQuestions) {
        // First time this device connects, and both sides have questions: preserve local unsynced questions too.
        const cloudIds = new Set(cloud.questions.map((q) => q.id));
        const hasLocalOnly = qb.questions.some((q) => !cloudIds.has(q.id));
        if (hasLocalOnly) {
          setStatus("syncing");
          mergeCloudIntoLocal(cloud);
          await pushFullBank();
        } else {
          applyQbFromCloud(cloud.subjects, cloud.topics, cloud.questions, cloud.statsRows, cloud.attemptRows);
        }
      } else {
        applyQbFromCloud(cloud.subjects, cloud.topics, cloud.questions, cloud.statsRows, cloud.attemptRows);
      }
      try { await reconcileAttempts(cloud.attemptRows); } catch (e) { /* queued */ }
      await seedJobITIfNeeded(m);
      await seedCompFundIfNeeded(m);
      await seedSubjectITIfNeeded(m);
      await seedMathKBIfNeeded(m);

      if (cloud.ledger && applyLedgerFromCloud(cloud.ledger)) {
        /* cloud ledger is current */
      } else {
        await upsertFreshLedger();
      }
      setMeta({ migrated: ws, syncV: SYNC_SCHEMA_V, migratedAt: new Date().toISOString() });
      Sync._lastPullAt = Date.now();
      Sync._lastFp = fingerprint();
      return;
    }

    // Already migrated device: push any queued local edits first, then pull latest from cloud.
    try { await flushOutbox(); } catch (e) { /* continue to pull */ }
    const cloud = await pullAll();

    // One-time recovery if upgrading from v1 where SYNC ERROR / missing pull left unsynced local questions.
    if (!(m.syncV >= SYNC_SCHEMA_V) && Array.isArray(qb.questions) && qb.questions.length) {
      const cloudIds = new Set(cloud.questions.map((q) => q.id));
      const hasLocalOnly = qb.questions.some((q) => !cloudIds.has(q.id));
      if (hasLocalOnly) {
        mergeCloudIntoLocal(cloud);
        await pushFullBank();
        try { await reconcileAttempts(cloud.attemptRows); } catch (e) { /* queued */ }
        await seedJobITIfNeeded(m);
        await seedCompFundIfNeeded(m);
        await seedSubjectITIfNeeded(m);
        await seedMathKBIfNeeded(m);
        setMeta({ syncV: SYNC_SCHEMA_V });
        Sync._lastPullAt = Date.now();
        Sync._lastFp = fingerprint();
        return;
      }
    }
    if (!(m.syncV >= SYNC_SCHEMA_V)) setMeta({ syncV: SYNC_SCHEMA_V });

    applyQbFromCloud(cloud.subjects, cloud.topics, cloud.questions, cloud.statsRows, cloud.attemptRows);
    try { await reconcileAttempts(cloud.attemptRows); } catch (e) { /* queued */ }
    await seedJobITIfNeeded(m);
    await seedCompFundIfNeeded(m);
    await seedSubjectITIfNeeded(m);
    await seedMathKBIfNeeded(m);
    if (cloud.ledger) {
      if (!applyLedgerFromCloud(cloud.ledger)) await upsertFreshLedger();
    }
    Sync._lastPullAt = Date.now();
    Sync._lastFp = fingerprint();
  }

  function mapAttemptRow(ws, uid, a) {
    return {
      user_id: uid,
      workspace_id: ws,
      id: String(a.id),
      data: a,
      date_ms: a.date ? Math.round(Number(a.date)) : null,
    };
  }

  async function upsertAttemptRows(rows) {
    if (!rows.length) return;
    await upsertChunks("attempts", rows, "user_id,workspace_id,id");
    markAttemptsSynced(rows.map((r) => r.id));
    if (typeof global.onSyncPulled === "function") {
      try { global.onSyncPulled(); } catch (e) { /* ignore */ }
    }
  }

  async function flushOutbox() {
    if (Sync._flushing || !Sync.client || !Sync.user || !Sync.workspaceId) return;
    if (!navigator.onLine) { setStatus("offline"); return; }
    let box = outboxRead();
    if (!box.length) return;
    // Drop stale ledger jobs so an old phone cannot push a pre-reset ledger back up.
    const cleaned = box.filter((j) => !(j && j.type === "ledger" && isStaleLedger(j.data)));
    if (cleaned.length !== box.length) {
      outboxWrite(cleaned);
      box = cleaned;
      if (!box.length) return;
    }
    Sync._flushing = true;
    setStatus("syncing");
    let hardError = null;
    try {
      // Prefer attempt/stats jobs so reports never wait behind a full-bank push.
      box = box.slice().sort((a, b) => jobPriority(a) - jobPriority(b) || (a.ts || 0) - (b.ts || 0));
      outboxWrite(box);

      let guard = 0;
      while (outboxRead().length && guard++ < 300) {
        const next = outboxRead();
        const job = next[0];
        if (!job) { outboxWrite(next.slice(1)); continue; }

        const tries = Number(job.tries) || 0;
        const notBefore = Number(job.notBefore) || 0;
        if (notBefore > Date.now()) {
          // Defer: rotate to back and stop this flush pass for this job.
          outboxWrite(next.slice(1).concat([job]));
          break;
        }

        try {
          await runJob(job);
          outboxWrite(next.slice(1));
        } catch (e) {
          const msg = errMsg(e);
          hardError = msg;
          const nextTries = tries + 1;
          if (nextTries >= MAX_JOB_TRIES) {
            const dead = deadRead();
            dead.push(Object.assign({}, job, { tries: nextTries, lastError: msg, deadAt: Date.now() }));
            deadWrite(dead);
            outboxWrite(next.slice(1));
            console.error("[Sync] dead-lettered job", job.type, msg);
          } else {
            const wait = RETRY_BACKOFF_MS[Math.min(nextTries - 1, RETRY_BACKOFF_MS.length - 1)] || 600000;
            const deferred = Object.assign({}, job, {
              tries: nextTries,
              lastError: msg,
              notBefore: Date.now() + wait,
            });
            outboxWrite(next.slice(1).concat([deferred]));
            console.warn("[Sync] job deferred", job.type, nextTries, msg);
          }
          // Continue with other jobs — never jam the whole queue.
        }
      }
      Sync._lastFp = fingerprint();
      if (hardError && outboxRead().length) setStatus("error", hardError);
      else setStatus(outboxRead().length ? "syncing" : "ok", hardError || undefined);
    } finally {
      Sync._flushing = false;
    }
  }

  async function runJob(job) {
    const ws = Sync.workspaceId;
    const uid = Sync.user.id;
    if (job.type === "ledger") {
      if (isStaleLedger(job.data)) return; // drop old v2 ledger writes from the outbox
      const { error } = await Sync.client.from("ledgers").upsert({
        user_id: uid, workspace_id: ws, data: job.data, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,workspace_id" });
      if (error) throw error;
      return;
    }
    if (job.type === "qbank-full") {
      await pushFullBank();
      return;
    }
    if (job.type === "subjects") {
      const rows = dedupBy((job.rows || []).map((s) => mapSubjectRow(ws, s)), (r) => r.id);
      if (rows.length) await upsertChunks("subjects", rows, "workspace_id,id");
      return;
    }
    if (job.type === "topics") {
      const rows = dedupBy((job.rows || []).map((t) => mapTopicRow(ws, t)), (r) => r.id);
      if (!rows.length) return;
      try {
        await upsertChunks("topics", rows, "workspace_id,id");
      } catch (e) {
        if (e && e.code === "23503") { await pushFullBank(); return; }
        throw e;
      }
      return;
    }
    if (job.type === "questions") {
      const rows = dedupBy((job.rows || []).map((q) => mapQuestionRow(ws, q)), (r) => r.id);
      if (!rows.length) return;
      try {
        await upsertChunks("questions", rows, "workspace_id,id");
      } catch (e) {
        if (e && e.code === "23503") { await pushFullBank(); return; }
        throw e;
      }
      return;
    }
    if (job.type === "delete-questions") {
      await deleteInChunks("questions", ws, job.ids);
      return;
    }
    if (job.type === "delete-topics") {
      await deleteInChunks("topics", ws, job.ids);
      return;
    }
    if (job.type === "delete-subjects") {
      await deleteInChunks("subjects", ws, job.ids);
      return;
    }
    if (job.type === "stats") {
      const rows = dedupBy(
        (job.rows || []).filter((r) => r && r.id && r.data).map((r) => ({
          user_id: uid, workspace_id: ws, question_id: String(r.id), data: r.data,
        })),
        (r) => r.question_id
      );
      if (rows.length) await upsertChunks("question_stats", rows, "user_id,workspace_id,question_id");
      return;
    }
    if (job.type === "attempt") {
      const bank = getQb();
      const att = (bank.attempts || []).find((a) => a && String(a.id) === String(job.id));
      if (!att) return; // already gone locally; skip
      await upsertAttemptRows([mapAttemptRow(ws, uid, att)]);
      return;
    }
    if (job.type === "attempts") {
      const rows = dedupBy(
        (job.rows || []).filter((a) => a && a.id).map((a) => mapAttemptRow(ws, uid, a)),
        (r) => r.id
      );
      if (rows.length) await upsertAttemptRows(rows);
      return;
    }
  }

  function enqueue(job) {
    if (!configured() || !Sync.user) return;
    const box = outboxRead();
    if (job.type === "ledger") {
      const i = box.findIndex((j) => j.type === "ledger");
      if (i >= 0) box[i] = job; else box.push(job);
    } else if (job.type === "qbank-full") {
      const i = box.findIndex((j) => j.type === "qbank-full");
      if (i >= 0) box[i] = job; else box.push(job);
    } else if (job.type === "stats") {
      const last = box[box.length - 1];
      if (last && last.type === "stats") {
        const merged = dedupBy((last.rows || []).concat(job.rows || []), (r) => r.id);
        box[box.length - 1] = { type: "stats", rows: merged, ts: job.ts };
      } else box.push(job);
    } else if (job.type === "attempt") {
      const i = box.findIndex((j) => j.type === "attempt" && String(j.id) === String(job.id));
      if (i >= 0) box[i] = job; else box.push(job);
    } else {
      box.push(job);
    }
    outboxWrite(box);
    flushOutbox().catch(() => { /* status already set */ });
  }

  /** Recover attempts trapped in old bulk outbox jobs / memory / backup. */
  function recoverAttemptsFromLocalSources() {
    const bank = getQb();
    if (!bank) return 0;
    let found = [];
    const take = (list) => {
      (list || []).forEach((a) => { if (a && a.id && Array.isArray(a.items)) found.push(a); });
    };
    try {
      const raw = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || "null");
      if (Array.isArray(raw)) take(raw);
    } catch (e) { /* ignore */ }
    outboxRead().forEach((job) => {
      if (!job) return;
      if (job.type === "attempts") take(job.rows);
      if (job.type === "attempt" && job.snapshot) take([job.snapshot]);
    });
    deadRead().forEach((job) => {
      if (!job) return;
      if (job.type === "attempts") take(job.rows);
      if (job.type === "attempt" && job.snapshot) take([job.snapshot]);
    });
    if (!found.length) return 0;
    const before = (bank.attempts || []).length;
    bank.attempts = typeof qbMergeAttempts === "function"
      ? qbMergeAttempts(bank.attempts, found)
      : qbMergeAttemptsFallback(bank.attempts, found);
    try {
      localStorage.setItem(ATTEMPTS_KEY, JSON.stringify((bank.attempts || []).slice(0, typeof QB_ATTEMPT_LIMIT === "number" ? QB_ATTEMPT_LIMIT : 120)));
    } catch (e) { /* ignore */ }
    return Math.max(0, (bank.attempts || []).length - before);
  }

  function qbMergeAttemptsFallback(localList, remoteList) {
    const by = new Map();
    (localList || []).forEach((a) => { if (a && a.id) by.set(String(a.id), a); });
    (remoteList || []).forEach((a) => {
      if (!a || !a.id) return;
      const id = String(a.id);
      const prev = by.get(id);
      if (!prev || (a.date || 0) >= (prev.date || 0)) by.set(id, a);
    });
    return [...by.values()].sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 120);
  }

  /** Upload any local attempts missing from the cloud (and mark cloud ones synced). */
  async function reconcileAttempts(cloudAttemptRows) {
    const bank = getQb();
    if (!bank || !Sync.user || !Sync.workspaceId) return;
    const ws = Sync.workspaceId;
    const uid = Sync.user.id;
    const cloudIds = new Set();
    (cloudAttemptRows || []).forEach((r) => {
      const a = r && (r.data || r);
      if (a && a.id) {
        cloudIds.add(String(a.id));
        Sync.syncedAttemptIds.add(String(a.id));
      } else if (r && r.id) {
        cloudIds.add(String(r.id));
        Sync.syncedAttemptIds.add(String(r.id));
      }
    });
    const localOnly = (bank.attempts || []).filter((a) => a && a.id && !cloudIds.has(String(a.id)));
    for (let i = 0; i < localOnly.length; i += ATTEMPT_CHUNK) {
      const chunk = localOnly.slice(i, i + ATTEMPT_CHUNK).map((a) => mapAttemptRow(ws, uid, a));
      try {
        await upsertAttemptRows(chunk);
      } catch (e) {
        // Queue individually so a flush can retry later without losing the rest.
        chunk.forEach((row) => {
          enqueue({ type: "attempt", id: row.id, ts: Date.now() });
        });
        throw e;
      }
    }
  }

  function flushPendingLedger() {
    if (!Sync._ledgerTimer) return;
    clearTimeout(Sync._ledgerTimer);
    Sync._ledgerTimer = null;
    if (!configured() || !Sync.user) return;
    const box = outboxRead();
    const job = { type: "ledger", data: ledgerPayload(), ts: Date.now() };
    const i = box.findIndex((j) => j.type === "ledger");
    if (i >= 0) box[i] = job; else box.push(job);
    outboxWrite(box);
  }

  Sync.queueLedger = function () {
    if (!configured() || !Sync.user) return;
    clearTimeout(Sync._ledgerTimer);
    Sync._ledgerTimer = setTimeout(() => {
      Sync._ledgerTimer = null;
      enqueue({ type: "ledger", data: ledgerPayload(), ts: Date.now() });
    }, LEDGER_DEBOUNCE_MS);
  };

  Sync.queueQbank = function () {
    if (!configured() || !Sync.user) return;
    enqueue({ type: "qbank-full", ts: Date.now() });
  };

  Sync.queueSubjects = function (rows) {
    if (!configured() || !Sync.user || !rows || !rows.length) return;
    enqueue({ type: "subjects", rows: rows.map((s) => ({ id: s.id, name: s.name })), ts: Date.now() });
  };

  Sync.queueTopics = function (rows) {
    if (!configured() || !Sync.user || !rows || !rows.length) return;
    enqueue({
      type: "topics",
      rows: rows.map((t) => ({
        id: t.id, subjectId: t.subjectId, name: t.name, parentId: t.parentId || null,
        order: t.order != null ? t.order : null, official: t.official != null ? t.official : null,
      })),
      ts: Date.now(),
    });
  };

  Sync.queueQuestions = function (rows) {
    if (!configured() || !Sync.user || !rows || !rows.length) return;
    enqueue({
      type: "questions",
      rows: rows.map((q) => ({
        id: q.id, topicId: q.topicId, q: q.q, opts: q.opts.slice(), ans: q.ans, exp: q.exp || "", added: q.added || Date.now(),
      })),
      ts: Date.now(),
    });
  };

  Sync.queueDeleteQuestions = function (ids) {
    if (!configured() || !Sync.user || !ids || !ids.length) return;
    enqueue({ type: "delete-questions", ids: ids.slice(), ts: Date.now() });
  };

  Sync.queueDeleteTopics = function (ids) {
    if (!configured() || !Sync.user || !ids || !ids.length) return;
    enqueue({ type: "delete-topics", ids: ids.slice(), ts: Date.now() });
  };

  Sync.queueDeleteSubjects = function (ids) {
    if (!configured() || !Sync.user || !ids || !ids.length) return;
    enqueue({ type: "delete-subjects", ids: ids.slice(), ts: Date.now() });
  };

  Sync.queueStats = function (ids) {
    if (!configured() || !Sync.user) return;
    const list = ids || Object.keys(qb.stats || {});
    const rows = list.filter((id) => qb.stats[id]).map((id) => ({ id, data: qb.stats[id] }));
    if (!rows.length) return;
    enqueue({ type: "stats", rows, ts: Date.now() });
  };

  Sync.queueAttempt = function (att) {
    if (!configured() || !Sync.user || !att || !att.id) return;
    enqueue({ type: "attempt", id: String(att.id), ts: Date.now() });
  };

  Sync.queueAttempts = function () {
    if (!configured() || !Sync.user) return;
    (qb.attempts || []).slice(0, typeof QB_ATTEMPT_LIMIT === "number" ? QB_ATTEMPT_LIMIT : 120).forEach((a) => {
      if (a && a.id) enqueue({ type: "attempt", id: String(a.id), ts: Date.now() });
    });
  };

  /** Push queued attempts/stats soon without waiting for the next full pull. */
  Sync.flushSoon = function () {
    if (!configured() || !Sync.user) return;
    if (Sync._flushTimer) clearTimeout(Sync._flushTimer);
    Sync._flushTimer = setTimeout(() => {
      Sync._flushTimer = null;
      flushOutbox().catch(() => { /* offline / transient */ });
    }, 250);
  };

  Sync.syncNow = async function (opts) {
    const quiet = opts && opts.quiet;
    if (!configured()) return { ok: true, mode: "local" };
    if (!Sync.client || !Sync.user) return { ok: true, mode: "auth" };
    if (!navigator.onLine) { setStatus("offline"); return { ok: false, mode: "offline" }; }
    if (Sync._pulling) return { ok: true, mode: "busy" };
    Sync._pulling = true;
    if (!quiet) setStatus("syncing");
    try {
      if (!Sync.workspaceId) await ensureWorkspace();
      recoverAttemptsFromLocalSources();
      flushPendingLedger();
      // Flush what we can; never abort the pull if some jobs fail.
      try { await flushOutbox(); } catch (e) { /* continue */ }
      const cloud = await pullAll();
      applyQbFromCloud(cloud.subjects, cloud.topics, cloud.questions, cloud.statsRows, cloud.attemptRows);
      try { await reconcileAttempts(cloud.attemptRows); } catch (e) { /* queued for retry */ }
      await seedJobITIfNeeded(meta());
      await seedCompFundIfNeeded(meta());
      await seedSubjectITIfNeeded(meta());
      await seedMathKBIfNeeded(meta());
      if (cloud.ledger) {
        if (!applyLedgerFromCloud(cloud.ledger)) await upsertFreshLedger();
      }
      Sync._lastPullAt = Date.now();
      const fp = fingerprint();
      const changed = fp !== Sync._lastFp;
      Sync._lastFp = fp;
      setStatus(outboxRead().length ? "syncing" : "ok");
      if (changed && typeof global.onSyncPulled === "function") global.onSyncPulled();
      return { ok: true, changed, mode: "cloud" };
    } catch (e) {
      setStatus(navigator.onLine ? "error" : "offline", errMsg(e));
      return { ok: false, error: e, mode: "cloud" };
    } finally {
      Sync._pulling = false;
    }
  };

  Sync.boot = async function () {
    if (!configured()) {
      setStatus("need-config");
      return { ok: true, mode: "local" };
    }
    try {
      createClient();
    } catch (e) {
      setStatus("error", errMsg(e));
      return { ok: false, error: e };
    }
    try {
      const { data: { session }, error: sErr } = await Sync.client.auth.getSession();
      if (sErr) throw sErr;
      if (!session) {
        Sync.user = null;
        setStatus("need-auth");
        return { ok: true, mode: "auth" };
      }
      Sync.user = session.user;
      setStatus("syncing");
      await ensureWorkspace();
      recoverAttemptsFromLocalSources();
      await syncOnBoot();
      setStatus(outboxRead().length ? "syncing" : "ok");
      return { ok: true, mode: "cloud" };
    } catch (e) {
      setStatus(navigator.onLine ? "error" : "offline", errMsg(e));
      return { ok: false, error: e, mode: "cloud" };
    }
  };

  Sync.signIn = async function (email, password) {
    createClient();
    const { data, error } = await Sync.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    Sync.user = data.user;
    return data;
  };

  Sync.signUp = async function (email, password) {
    createClient();
    const { data, error } = await Sync.client.auth.signUp({ email, password });
    if (error) throw error;
    Sync.user = data.user;
    return data;
  };

  Sync.signOut = async function () {
    if (Sync.client) await Sync.client.auth.signOut();
    Sync.user = null;
    Sync.workspaceId = null;
    Sync._lastFp = "";
    setStatus("need-auth");
  };

  Sync.configured = configured;
  Sync.setStatus = setStatus;

  function maybeBackgroundPull() {
    if (document.visibilityState === "hidden") return;
    if (!configured() || !Sync.user || !Sync.workspaceId || !navigator.onLine) return;
    if (Sync._pulling || Sync._flushing || Sync._ledgerTimer || outboxRead().length) return;
    if (Date.now() - Sync._lastPullAt < PULL_THROTTLE_MS) return;
    Sync.syncNow({ quiet: true });
  }

  global.addEventListener("online", () => {
    flushOutbox().then(() => Sync.syncNow({ quiet: true })).catch(() => {});
  });
  global.addEventListener("focus", maybeBackgroundPull);
  document.addEventListener("visibilitychange", maybeBackgroundPull);
  global.Sync = Sync;
})(window);

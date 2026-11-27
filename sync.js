/* Cloud sync for CareerOS — Supabase workspace content + per-user progress.
   Keeps in-memory qb / state; localStorage is a cache + outbox. */
(function (global) {
  const OUTBOX_KEY = "bcs-outbox";
  const META_KEY = "bcs-sync-meta";
  const BATCH = 400;
  const LEDGER_DEBOUNCE_MS = 2500;

  const Sync = {
    client: null,
    user: null,
    workspaceId: null,
    status: "boot", // boot | need-config | need-auth | syncing | ok | offline | error
    lastError: "",
    _ledgerTimer: null,
    _flushing: false,
  };

  const meta = () => {
    try { return JSON.parse(localStorage.getItem(META_KEY) || "{}") || {}; }
    catch (e) { return {}; }
  };
  const setMeta = (patch) => localStorage.setItem(META_KEY, JSON.stringify(Object.assign(meta(), patch)));

  const outboxRead = () => {
    try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]") || []; }
    catch (e) { return []; }
  };
  const outboxWrite = (arr) => localStorage.setItem(OUTBOX_KEY, JSON.stringify(arr.slice(-200)));

  function setStatus(s, err) {
    Sync.status = s;
    Sync.lastError = err || "";
    const el = document.getElementById("syncChip");
    if (!el) return;
    const labels = {
      boot: "Starting…",
      "need-config": "Cloud off",
      "need-auth": "Sign in",
      syncing: "Syncing…",
      ok: "Synced",
      offline: "Offline",
      error: "Sync error",
    };
    el.hidden = s === "need-config" && !document.getElementById("authGate");
    el.dataset.state = s;
    el.textContent = labels[s] || s;
    el.title = Sync.lastError || "";
  }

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
    const { url, key } = env();
    Sync.client = global.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    return Sync.client;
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

  async function ensureWorkspace() {
    const uid = Sync.user.id;
    const { data: mems, error: mErr } = await Sync.client
      .from("workspace_members")
      .select("workspace_id, role")
      .eq("user_id", uid);
    if (mErr) throw mErr;
    if (mems && mems.length) {
      Sync.workspaceId = mems[0].workspace_id;
      return Sync.workspaceId;
    }
    const { data: ws, error: wErr } = await Sync.client
      .from("workspaces")
      .insert({ name: "CareerOS", created_by: uid })
      .select("id")
      .single();
    if (wErr) throw wErr;
    const { error: joinErr } = await Sync.client
      .from("workspace_members")
      .insert({ workspace_id: ws.id, user_id: uid, role: "owner" });
    if (joinErr) throw joinErr;
    Sync.workspaceId = ws.id;
    return ws.id;
  }

  function applyQbFromCloud(subjects, topics, questions, statsRows, attemptRows) {
    if (!global.qb) return;
    qb.subjects = subjects.map((s) => ({ id: s.id, name: s.name }));
    qb.topics = topics.map((t) => {
      const o = { id: t.id, subjectId: t.subject_id, name: t.name, parentId: t.parent_id || null };
      if (t.ord != null) o.order = t.ord;
      if (t.official != null) o.official = t.official;
      return o;
    });
    qb.questions = questions.map((q) => ({
      id: q.id, topicId: q.topic_id, q: q.q, opts: q.opts, ans: q.ans, exp: q.exp || "", added: q.added || Date.now(),
    }));
    qb.stats = {};
    (statsRows || []).forEach((r) => { qb.stats[r.question_id] = r.data || {}; });
    qb.attempts = (attemptRows || [])
      .map((r) => r.data)
      .filter(Boolean)
      .sort((a, b) => (b.date || 0) - (a.date || 0))
      .slice(0, typeof QB_ATTEMPT_LIMIT === "number" ? QB_ATTEMPT_LIMIT : 15);
    qb.active = null;
    qb.v = 5;
    try { localStorage.setItem("bcs-qbank", JSON.stringify(qb)); } catch (e) { /* cache full */ }
  }

  function applyLedgerFromCloud(row) {
    if (!global.state || !row || !row.data) return;
    const run = state.run;
    const d = row.data;
    Object.assign(state, {
      v: d.v || 2,
      checks: d.checks || {},
      over: d.over || {},
      notes: d.notes || {},
      conf: d.conf || {},
      resProg: d.resProg || {},
      customRes: Array.isArray(d.customRes) ? d.customRes : [],
      sessions: d.sessions || {},
      time: d.time || {},
      run,
    });
    try {
      const copy = Object.assign({}, state);
      localStorage.setItem("bcs-ledger", JSON.stringify(copy));
    } catch (e) { /* ignore */ }
  }

  function ledgerPayload() {
    return {
      v: state.v,
      checks: state.checks,
      over: state.over,
      notes: state.notes,
      conf: state.conf,
      resProg: state.resProg,
      customRes: state.customRes,
      sessions: state.sessions,
      time: state.time,
    };
  }

  async function pullAll() {
    const ws = Sync.workspaceId;
    const uid = Sync.user.id;
    const [subjects, topics, questions, statsRows, attemptRows, ledgerRows] = await Promise.all([
      fetchAll("subjects", (q) => q.eq("workspace_id", ws)),
      fetchAll("topics", (q) => q.eq("workspace_id", ws)),
      fetchAll("questions", (q) => q.eq("workspace_id", ws)),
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
    await upsertChunks("subjects", qb.subjects.map((s) => ({
      workspace_id: ws, id: s.id, name: s.name,
    })), "workspace_id,id");
    await upsertChunks("topics", qb.topics.map((t) => ({
      workspace_id: ws,
      id: t.id,
      subject_id: t.subjectId,
      name: t.name,
      parent_id: t.parentId || null,
      ord: t.order != null ? t.order : null,
      official: t.official != null ? t.official : null,
    })), "workspace_id,id");
    await upsertChunks("questions", qb.questions.map((q) => ({
      workspace_id: ws,
      id: q.id,
      topic_id: q.topicId,
      q: q.q,
      opts: q.opts,
      ans: q.ans,
      exp: q.exp || "",
      added: q.added || Date.now(),
    })), "workspace_id,id");
    const stats = Object.keys(qb.stats || {}).map((qid) => ({
      user_id: uid, workspace_id: ws, question_id: qid, data: qb.stats[qid],
    }));
    if (stats.length) await upsertChunks("question_stats", stats, "user_id,workspace_id,question_id");
    const attempts = (qb.attempts || []).map((a) => ({
      user_id: uid, workspace_id: ws, id: a.id, data: a, date_ms: a.date || null,
    }));
    if (attempts.length) await upsertChunks("attempts", attempts, "user_id,workspace_id,id");
    const { error } = await Sync.client.from("ledgers").upsert({
      user_id: uid, workspace_id: ws, data: ledgerPayload(), updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,workspace_id" });
    if (error) throw error;
  }

  async function maybeMigrate() {
    const m = meta();
    if (m.migrated === Sync.workspaceId) return;
    const cloud = await pullAll();
    const empty = !cloud.questions.length && !cloud.topics.length;
    const localQ = (() => {
      try { return JSON.parse(localStorage.getItem("bcs-qbank") || "null"); }
      catch (e) { return null; }
    })();
    const hasLocal = localQ && Array.isArray(localQ.questions) && (localQ.questions.length || localQ.topics.length);
    if (empty && hasLocal) {
      setStatus("syncing");
      // ensure in-memory matches local before push
      if (typeof qbSeedJobMath === "function" && !(localQ.v >= 5)) {
        Object.assign(qb, localQ);
        qbSeedJobMath(qb);
        qb.v = 5;
      } else {
        Object.assign(qb, localQ);
      }
      await pushFullBank();
      setMeta({ migrated: Sync.workspaceId, migratedAt: new Date().toISOString() });
      return;
    }
    applyQbFromCloud(cloud.subjects, cloud.topics, cloud.questions, cloud.statsRows, cloud.attemptRows);
    if (cloud.ledger) applyLedgerFromCloud(cloud.ledger);
    else if (!m.migrated) {
      // first login, empty ledger in cloud — push local ledger once
      await Sync.client.from("ledgers").upsert({
        user_id: Sync.user.id, workspace_id: Sync.workspaceId, data: ledgerPayload(),
      }, { onConflict: "user_id,workspace_id" });
    }
    setMeta({ migrated: Sync.workspaceId, migratedAt: new Date().toISOString() });
  }

  async function flushOutbox() {
    if (Sync._flushing || !Sync.client || !Sync.user || !Sync.workspaceId) return;
    if (!navigator.onLine) { setStatus("offline"); return; }
    const box = outboxRead();
    if (!box.length) return;
    Sync._flushing = true;
    setStatus("syncing");
    try {
      while (outboxRead().length) {
        const next = outboxRead();
        const job = next[0];
        await runJob(job);
        outboxWrite(next.slice(1));
      }
      setStatus("ok");
    } catch (e) {
      setStatus(navigator.onLine ? "error" : "offline", e.message || String(e));
    } finally {
      Sync._flushing = false;
    }
  }

  async function runJob(job) {
    const ws = Sync.workspaceId;
    const uid = Sync.user.id;
    if (job.type === "ledger") {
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
      await upsertChunks("subjects", job.rows.map((s) => ({ workspace_id: ws, id: s.id, name: s.name })), "workspace_id,id");
      return;
    }
    if (job.type === "topics") {
      await upsertChunks("topics", job.rows.map((t) => ({
        workspace_id: ws, id: t.id, subject_id: t.subjectId, name: t.name,
        parent_id: t.parentId || null, ord: t.order != null ? t.order : null, official: t.official != null ? t.official : null,
      })), "workspace_id,id");
      return;
    }
    if (job.type === "questions") {
      await upsertChunks("questions", job.rows.map((q) => ({
        workspace_id: ws, id: q.id, topic_id: q.topicId, q: q.q, opts: q.opts, ans: q.ans, exp: q.exp || "", added: q.added || Date.now(),
      })), "workspace_id,id");
      return;
    }
    if (job.type === "delete-questions") {
      const { error } = await Sync.client.from("questions").delete().eq("workspace_id", ws).in("id", job.ids);
      if (error) throw error;
      return;
    }
    if (job.type === "delete-topics") {
      const { error } = await Sync.client.from("topics").delete().eq("workspace_id", ws).in("id", job.ids);
      if (error) throw error;
      return;
    }
    if (job.type === "delete-subjects") {
      const { error } = await Sync.client.from("subjects").delete().eq("workspace_id", ws).in("id", job.ids);
      if (error) throw error;
      return;
    }
    if (job.type === "stats") {
      await upsertChunks("question_stats", job.rows.map((r) => ({
        user_id: uid, workspace_id: ws, question_id: r.id, data: r.data,
      })), "user_id,workspace_id,question_id");
      return;
    }
    if (job.type === "attempts") {
      await upsertChunks("attempts", job.rows.map((a) => ({
        user_id: uid, workspace_id: ws, id: a.id, data: a, date_ms: a.date || null,
      })), "user_id,workspace_id,id");
      return;
    }
  }

  function enqueue(job) {
    if (!configured() || !Sync.user) return;
    const box = outboxRead();
    // coalesce ledger / full bank
    if (job.type === "ledger") {
      const i = box.findIndex((j) => j.type === "ledger");
      if (i >= 0) box[i] = job; else box.push(job);
    } else if (job.type === "qbank-full") {
      const i = box.findIndex((j) => j.type === "qbank-full");
      if (i >= 0) box[i] = job; else box.push(job);
    } else box.push(job);
    outboxWrite(box);
    flushOutbox();
  }

  Sync.queueLedger = function () {
    if (!configured() || !Sync.user) return;
    clearTimeout(Sync._ledgerTimer);
    Sync._ledgerTimer = setTimeout(() => {
      enqueue({ type: "ledger", data: ledgerPayload(), ts: Date.now() });
    }, LEDGER_DEBOUNCE_MS);
  };

  Sync.queueQbank = function () {
    if (!configured() || !Sync.user) return;
    enqueue({ type: "qbank-full", ts: Date.now() });
  };

  Sync.queueStats = function (ids) {
    if (!configured() || !Sync.user) return;
    const list = ids || Object.keys(qb.stats || {});
    enqueue({
      type: "stats",
      rows: list.filter((id) => qb.stats[id]).map((id) => ({ id, data: qb.stats[id] })),
      ts: Date.now(),
    });
  };

  Sync.queueAttempts = function () {
    if (!configured() || !Sync.user) return;
    enqueue({ type: "attempts", rows: (qb.attempts || []).slice(0, 15), ts: Date.now() });
  };

  Sync.boot = async function () {
    if (!configured()) {
      setStatus("need-config");
      return { ok: true, mode: "local" };
    }
    try {
      createClient();
    } catch (e) {
      setStatus("error", e.message);
      return { ok: false, error: e };
    }
    const { data: { session } } = await Sync.client.auth.getSession();
    if (!session) {
      Sync.user = null;
      setStatus("need-auth");
      return { ok: true, mode: "auth" };
    }
    Sync.user = session.user;
    setStatus("syncing");
    try {
      await ensureWorkspace();
      await maybeMigrate();
      await flushOutbox();
      setStatus("ok");
      return { ok: true, mode: "cloud" };
    } catch (e) {
      setStatus("error", e.message || String(e));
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
    setStatus("need-auth");
  };

  Sync.configured = configured;
  Sync.setStatus = setStatus;

  global.addEventListener("online", () => flushOutbox());
  global.Sync = Sync;
})(window);

/* Auth gate + sync boot. Defers the ledger until cloud (or local-only) is ready. */
(function () {
  const gate = () => document.getElementById("authGate");
  const appRoot = () => document.getElementById("appRoot");
  const errEl = () => document.getElementById("authErr");

  function showGate(mode) {
    const g = gate();
    if (!g) return;
    g.hidden = false;
    if (appRoot()) appRoot().hidden = true;
    g.dataset.mode = mode || "auth";
    const cfg = g.querySelector("[data-auth-cfg]");
    const form = g.querySelector("[data-auth-form]");
    if (cfg) cfg.hidden = mode !== "config";
    if (form) form.hidden = mode === "config";
  }

  function hideGate() {
    const g = gate();
    if (g) g.hidden = true;
    if (appRoot()) appRoot().hidden = false;
  }

  function setErr(msg) {
    const el = errEl();
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function paintUser() {
    const wrap = document.getElementById("authUser");
    const initial = document.getElementById("profileInitial");
    const emailEl = document.getElementById("profileEmail");
    if (!wrap) return;
    if (Sync.user && Sync.user.email) {
      wrap.hidden = false;
      const email = Sync.user.email;
      if (initial) initial.textContent = email[0].toUpperCase();
      if (emailEl) emailEl.textContent = email;
    } else {
      wrap.hidden = true;
    }
  }

  async function startApp() {
    hideGate();
    paintUser();
    Sync.setStatus(Sync.status === "need-config" ? "need-config" : Sync.status || "ok", Sync.lastError);
    if (typeof window.startCareerApp === "function") window.startCareerApp();
    else if (typeof renderAll === "function") renderAll();
  }

  window.onSyncPulled = function () {
    if (!window.__careerStarted) return;
    const ae = document.activeElement;
    if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    if (typeof renderAll === "function") renderAll();
  };

  async function boot() {
    setErr("");
    if (!window.Sync) {
      showGate("config");
      setErr("Sync layer missing.");
      return;
    }
    if (!Sync.configured()) {
      Sync.setStatus("need-config");
      await startApp();
      showGate("config");
      if (appRoot()) appRoot().hidden = false;
      const chip = document.getElementById("syncChip");
      if (chip) { chip.hidden = false; chip.dataset.state = "need-config"; chip.textContent = "Cloud off"; }
      return;
    }
    const chip = document.getElementById("syncChip");
    if (chip) chip.hidden = false;
    const res = await Sync.boot();
    if (res.mode === "auth") {
      showGate("auth");
      return;
    }
    if (!res.ok && res.mode === "cloud") {
      setErr(Sync.lastError || "Could not sync. Using local cache.");
      await startApp();
      return;
    }
    await startApp();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const g = gate();
    if (!g) return;

    g.addEventListener("submit", async (e) => {
      const form = e.target.closest("[data-auth-form]");
      if (!form) return;
      e.preventDefault();
      setErr("");
      const email = form.email.value.trim();
      const password = form.password.value;
      const mode = form.dataset.mode || "signin";
      try {
        if (mode === "signup") await Sync.signUp(email, password);
        else await Sync.signIn(email, password);
        const res = await Sync.boot();
        if (!res.ok) setErr(Sync.lastError || "Signed in, but sync failed.");
        await startApp();
      } catch (err) {
        setErr(err.message || String(err));
      }
    });

    g.addEventListener("click", (e) => {
      const t = e.target.closest("[data-auth-switch],[data-auth-skip],[data-auth-dismiss]");
      if (!t) return;
      if (t.hasAttribute("data-auth-skip") || t.hasAttribute("data-auth-dismiss")) {
        hideGate();
        if (appRoot()) appRoot().hidden = false;
        if (typeof window.startCareerApp === "function" && !window.__careerStarted) window.startCareerApp();
        return;
      }
      if (t.hasAttribute("data-auth-switch")) {
        const form = g.querySelector("[data-auth-form]");
        const next = form.dataset.mode === "signup" ? "signin" : "signup";
        form.dataset.mode = next;
        form.querySelector("[data-auth-submit]").textContent = next === "signup" ? "Create account" : "Sign in";
        t.textContent = next === "signup" ? "Have an account? Sign in" : "Need an account? Sign up";
        setErr("");
      }
    });

    document.addEventListener("click", async (e) => {
      // Profile button: toggle dropdown
      if (e.target.closest("#profileBtn")) {
        const drop = document.getElementById("profileDrop");
        const btn = document.getElementById("profileBtn");
        const open = !drop.hidden;
        drop.hidden = open;
        btn.setAttribute("aria-expanded", String(!open));
        return;
      }
      // Click outside dropdown: close it
      if (!e.target.closest("#authUser")) {
        const drop = document.getElementById("profileDrop");
        const btn = document.getElementById("profileBtn");
        if (drop && !drop.hidden) {
          drop.hidden = true;
          if (btn) btn.setAttribute("aria-expanded", "false");
        }
      }
      const chip = e.target.closest("#syncChip");
      if (chip) {
        if (Sync.status === "need-auth") { showGate("auth"); return; }
        if (Sync.status === "need-config") { showGate("config"); return; }
        const res = await Sync.syncNow();
        if (res && !res.ok && Sync.lastError) {
          alert("Sync error: " + Sync.lastError);
        }
        return;
      }
      const t = e.target.closest("[data-signout]");
      if (!t) return;
      e.preventDefault();
      try { await Sync.signOut(); } catch (err) { /* ignore */ }
      location.reload();
    });

    boot();
  });
})();

// Copy to config.js and fill in from Supabase → Project Settings → API.
// config.js is gitignored. Only the anon (publishable) key belongs here — never the service role.
window.__ENV = {
  SUPABASE_URL: "https://YOUR_PROJECT_REF.supabase.co",
  SUPABASE_ANON_KEY: "YOUR_ANON_KEY",
};

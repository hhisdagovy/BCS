"use strict";
/* Deploy fills the two Supabase placeholders, exactly the way the
   dashboard build fills them in src/lib/supabase-browser.js (the
   inject-config convention). If a placeholder survives to the phone,
   bcs-client.js refuses to start and says so on screen instead of
   dying inside a login that can never work. The publishable key is
   public by design; row-level security is the gate, not this file. */
window.BCS_APP_CONFIG = {
  supabaseUrl: "%%VITE_SUPABASE_URL%%",
  supabasePublishableKey: "%%VITE_SUPABASE_PUBLISHABLE_KEY%%",
  apiBase: "https://api.bcs.ad",
  dashboardUrl: "https://dashboard.bcs.ad",
  demoUrl: "https://calendly.com/bluechipsignals/30min"
};

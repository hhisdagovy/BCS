// The one thing the pricing sheet needs to know: where the Supabase
// functions live. The URL is injected at deploy from the same value
// supabase-browser.js gets, so the two can't drift. No keys here. The
// Stripe publishable key arrives from create-checkout-session itself.
export const SUPABASE_URL = '%%VITE_SUPABASE_URL%%';

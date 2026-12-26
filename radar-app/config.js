/* ============================================================
   AION Product Radar — deployment config (edit ONLY this file)
   ============================================================
   CHECKOUT_STARTER_URL / CHECKOUT_PRO_URL are intentionally empty.
   While they are empty, the Pricing buttons open the honest
   email-capture waitlist modal (local save + mailto fallback).
   Once the Gumroad / Payhip products exist, paste the checkout
   links below — no other file needs to change.
   ============================================================ */
window.AION_RADAR_CONFIG = {
  /* Canonical site root (used for canonical link, share links, JSON-LD). */
  SITE_URL: "https://radar.aionindustry.com",

  /* Support + free-access inbox (mailto fallback until a form backend is connected). */
  CONTACT_EMAIL: "tnc.studio1@gmail.com",

  /* Leave "" until verified Gumroad (or other) checkout products are live. */
  CHECKOUT_STARTER_URL: "",
  CHECKOUT_PRO_URL: "",

  /* Data + attribution */
  FEED_URL: "data/radar-feed.json",
  UTM_STORAGE_KEY: "aion_radar_utm_v1",
  WAITLIST_STORAGE_KEY: "aion_radar_waitlist_v1",
  /* Reverse Sourcing (Amazon / TikTok → max factory price) local request queue. */
  REVERSE_REQ_STORAGE_KEY: "aion_radar_reverse_requests_v1",
  /* Live auto-lookup API is NOT connected yet. Planned (do not call): https://api.aionindustry.com/api/v1/radar/check-reverse */
  RADAR_API_BASE: "",

  /* Launch pricing (USD / month) — shown on the pricing cards and in JSON-LD. */
  PRICING: {
    free: 0,
    starter: 19,
    pro: 29
  }
};

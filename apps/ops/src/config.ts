// Cloudflare Turnstile site key — public by design (the paired secret lives
// in Secret Manager as TURNSTILE_SECRET_KEY). The default below is
// Cloudflare's documented always-pass test key so dev + emulator flows work
// before a real Turnstile site exists; set VITE_TURNSTILE_SITE_KEY at launch.
export const TURNSTILE_SITE_KEY =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ||
  '1x00000000000000000000AA';

export const PLATFORM_NAME = 'Total Meat Platform';
export const SUPPORT_EMAIL = 'ops@total-meat.web.app';

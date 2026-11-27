# Decision log

- **2026-11-27 — Project:** `total-meat` (clean, user-created). EU pinning: create Firestore `(default)` in `europe-west3` FIRST — it sets the project's default resource location; Storage then inherits it. Functions region `europe-west3` in code.
- **2026-11-27 — Not reusing farmfresh-5e95e:** shared (default) DB + rules-clobbering risk with 2 live sites (utilities, games-hub); ~30 orphaned meat functions already there. Project-per-brand instead — symmetric cloning + clean EU story.
- **2026-11-27 — Auth is global** on any Firebase project; documented EU caveat, accepted.
- **2026-11-27 — COD only** at launch; variable weight settled at weigh-in + paid on delivery. Payment-provider seam left in types for Stripe/myPOS later.
- **2026-11-27 — Middle-path security:** client SDK reads + callable writes, not farmfresh's Express+session "fortress".
- **2026-11-27 — Design (v2, supersedes smokehouse dark):** compliance-audit.eu light discipline — white surfaces, warm hairlines (#e9e3d9), near-black ink, single oxblood accent, butcher-paper tint for price stickers/receipts. Tokens in `brands/<brand>/theme.css`.
- **2026-11-27 — brand.json** is the data file (vite.config reads it via fs); brand.config.ts is the typed wrapper for app code.
- **2026-11-27 — Mail transport:** `mail/{id}` docs (Trigger-Email convention) sent via `sendMail` onDocumentCreated → Brevo REST API; `MAIL_PROVIDER` param leaves a Resend seam. No key → safe no-op with `delivery.state` recorded on the doc.
- **2026-11-27 — Email verification required for registered orders:** `sendEmailVerification` on register; checkout + `placeOrder` server check via `request.auth.token.email_verified`. Guests unaffected (phone OTP remains the fraud gate).

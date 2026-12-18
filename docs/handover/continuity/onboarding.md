# Onboarding — zero to running

Prereqs on this machine: Windows Node (`C:\Program Files\nodejs\node.exe`),
portable JDK 21 (`C:\tools\jdk-21.0.13.1+2`), gcloud SDK, firebase-tools logged
in (`terry` account has access to `total-meat`).

```bash
cd "/mnt/c/Users/terry/total meat"
NODE="/mnt/c/Program Files/nodejs/node.exe"
NPM="C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js"

"$NODE" "$NPM" install                          # workspace install

# 1. Local env files (gitignored — create before first emulator run):
#    functions/.env.local      → MAIL_PROVIDER=brevo, MAIL_FROM=...
#    functions/.secret.local   → BREVO_API_KEY=dummy, RESEND_API_KEY=dummy

# 2. Start emulators (JDK 21 on PATH via WSLENV):
#    PATH="/mnt/c/tools/jdk-21.0.13.1+2/bin:$PATH" WSLENV=PATH/p \
#      "$NODE" "$FIREBASE" emulators:start

# 3. Seed + test accounts (separate shell, Windows node):
#    "$NODE" scripts/seed.mjs
#    "$NODE" scripts/make-test-accounts.mjs

# 4. Dev server (hot reload):  "$NODE" "$NPM" run dev   → :5173
#    or emulated hosting        → :5000

# 5. Verify:  "$NODE" scripts/e2e-test.mjs            (13 checks)
#             "$NODE" scripts/cost-check.mjs     (needs gcloud auth)
```

Access checklist for the project: Firebase console on `total-meat`, gcloud
auth, Brevo account (mail key), and nothing else — no service-account JSONs
should ever be on disk or in the repo.

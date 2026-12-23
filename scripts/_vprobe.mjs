import { readFileSync } from 'node:fs';
const cfg = JSON.parse(
  readFileSync('C:\\Users\\terry\\.config\\configstore\\firebase-tools.json', 'utf8'),
);
let at = cfg.tokens.access_token;
if (!cfg.tokens.expires_at || cfg.tokens.expires_at < Date.now() + 120_000) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
      client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
      refresh_token: cfg.tokens.refresh_token,
      grant_type: 'refresh_token',
    }),
  }).then((x) => x.json());
  at = r.access_token;
}
const P = 'platform-ops-tm';
const loc = 'europe-west4';
const model = 'gemini-2.5-flash-lite';
const r = await fetch(
  `https://${loc}-aiplatform.googleapis.com/v1/projects/${P}/locations/${loc}/publishers/google/models/${model}:generateContent`,
  {
    method: 'POST',
    headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'Reply with exactly {"ok":true}' }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  },
);
console.log('vertex', loc, model, '→', r.status, (await r.text()).slice(0, 300));

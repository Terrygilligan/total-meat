// generateSiteDraft — "describe my business" → Gemini structured draft.
// Stateless: returns the draft to the client, which reviews/regenerates and
// only persists anything via startProvisioning on Approve (abandoned drafts
// create zero docs and zero GCP projects).
// Vertex AI on platform-ops-tm. The function deploys europe-west3, but the
// publisher-model catalog is regional: ew3 serves only gemini-2.5-flash /
// gemini-3.5-flash, while europe-west4 serves flash-lite — so the REST call
// targets DRAFT_LOCATION (still EU). ~€0.003/draft.
// DRAFT_PROVIDER=cfai switches to Cloudflare Workers AI REST (free tier
// ~10k neurons/day — the billing account is prepay-gated for Gemini, so
// cfai is the working path until prepay/postpaid access exists).
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { defineString, defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { z } from 'zod';
import { requireVerified } from '../lib/auth.js';
import { accessToken } from '../lib/gcp.js';

const REGION = 'europe-west3';
const PROJECT = 'platform-ops-tm';
const draftModel = defineString('DRAFT_MODEL', { default: 'gemini-2.5-flash-lite' });
const draftLocation = defineString('DRAFT_LOCATION', { default: 'europe-west4' });
const draftProvider = defineString('DRAFT_PROVIDER', { default: 'vertex' });
const cfAiToken = defineSecret('CF_AI_TOKEN');
// Workers AI REST — account id is not a secret (appears in dashboard URLs).
const CF_ACCOUNT = '81ad5ec01426ebdd01f561559d39dc41';
const CF_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// Mirror of the platform's preset catalogue — keep in sync with
// apps/ops/src/presets/catalog.ts and presets/<slug> dirs.
const PRESET_IDS = [
  'restaurant-menu', 'trades-service', 'retail-bee', 'collectibles',
  'bakery', 'beauty-salon', 'farm-produce', 'estate-residential',
  'estate-lettings', 'estate-premium', 'florist', 'fitness-studio',
  'dental-clinic', 'barber', 'patisserie', 'garage', 'welder', 'courier',
  'taxi', 'cleaning', 'dogwalker',
  'guest-house', 'coffee-roastery', 'greengrocer',
] as const;

// Mirror of packages/shared ALLERGENS (EU FIC 1169/2011) — ops functions
// don't compile packages/shared; the enum is stable.
const ALLERGENS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts',
  'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
] as const;

// Theme token subset the draft may set — hex colors only. --ink and
// --accent-primary-ink get a WCAG contrast clamp after validation.
const THEME_VARS = [
  '--bg-base', '--bg-raised', '--bg-sunken', '--bg-hover',
  '--ink', '--ink-muted', '--ink-faint',
  '--accent-primary', '--accent-primary-hover', '--accent-primary-ink',
  '--line', '--line-strong',
] as const;

const localized = z.object({ bg: z.string().min(1).max(160), en: z.string().min(1).max(160) });

const draftSchema = z.object({
  // LLMs decorate enum values (":bakery", "Bakery") — normalize before match.
  suggestedPresetId: z.preprocess(
    (v) => String(v).trim().toLowerCase().replace(/[^a-z0-9-]/g, ''),
    z.enum(PRESET_IDS),
  ),
  displayName: z.string().min(1).max(60),
  tagline: localized,
  themeVars: z
    .record(z.enum(THEME_VARS), z.string().regex(/^#[0-9a-fA-F]{6}$/))
    .refine((v) => v['--bg-base'] && v['--ink'] && v['--accent-primary'], {
      message: 'themeVars needs --bg-base, --ink and --accent-primary',
    }),
  products: z
    .array(
      z.object({
        name: localized,
        description: localized,
        pricePerUnit: z.coerce.number().positive().max(10000),
        // llama returns local units ("буханка", "шт") — map to the enum
        // rather than failing the whole draft.
        unit: z.preprocess(
          (v) => {
            const s = String(v).trim().toLowerCase();
            return ['kg', 'кг', 'kilogram', 'kilo'].includes(s) ? 'kg' : 'piece';
          },
          z.enum(['kg', 'piece']),
        ),
        allergens: z.preprocess(
          (v) =>
            Array.isArray(v)
              ? v.filter((a): a is (typeof ALLERGENS)[number] =>
                  (ALLERGENS as readonly string[]).includes(String(a)),
                )
              : [],
          z.array(z.enum(ALLERGENS)),
        ),
      }),
    )
    .min(2)
    .max(6),
});
type Draft = z.infer<typeof draftSchema>;

// ——— WCAG contrast clamp — LLMs regularly emit light-on-cream pairs ———
function luminance(hex: string): number {
  const ch = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
}
const contrast = (a: string, b: string) => {
  const [l1, l2] = [luminance(a), luminance(b)];
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

function clampContrast(vars: Record<string, string>): void {
  const bg = vars['--bg-base'];
  const bgIsLight = luminance(bg) > 0.25;
  if (contrast(vars['--ink'], bg) < 4.5) vars['--ink'] = bgIsLight ? '#211A16' : '#FFFFFF';
  if (vars['--ink-muted'] && contrast(vars['--ink-muted'], bg) < 3) {
    vars['--ink-muted'] = bgIsLight ? '#53433A' : '#E8E0D8';
  }
  const ink = vars['--accent-primary-ink'] || '#FFFFFF';
  const acc = vars['--accent-primary'];
  if (contrast(ink, acc) < 4.5) {
    vars['--accent-primary-ink'] = contrast('#FFFFFF', acc) >= 4.5 ? '#FFFFFF' : '#211A16';
  }
}

// ——— Vertex generateContent ———
const responseSchema = {
  type: 'object',
  properties: {
    suggestedPresetId: { type: 'string', enum: [...PRESET_IDS] },
    displayName: { type: 'string' },
    tagline: {
      type: 'object',
      properties: { bg: { type: 'string' }, en: { type: 'string' } },
      required: ['bg', 'en'],
    },
    themeVars: {
      type: 'object',
      properties: Object.fromEntries(THEME_VARS.map((k) => [k, { type: 'string' }])),
      required: ['--bg-base', '--ink', '--accent-primary'],
    },
    products: {
      type: 'array',
      minItems: 4,
      maxItems: 6,
      items: {
        type: 'object',
        properties: {
          name: { type: 'object', properties: { bg: { type: 'string' }, en: { type: 'string' } }, required: ['bg', 'en'] },
          description: { type: 'object', properties: { bg: { type: 'string' }, en: { type: 'string' } }, required: ['bg', 'en'] },
          pricePerUnit: { type: 'number' },
          unit: { type: 'string', enum: ['kg', 'piece'] },
          allergens: { type: 'array', items: { type: 'string', enum: [...ALLERGENS] } },
        },
        required: ['name', 'description', 'pricePerUnit', 'unit'],
      },
    },
  },
  required: ['suggestedPresetId', 'displayName', 'tagline', 'themeVars', 'products'],
};

const SYSTEM = `You are designing a Bulgarian small-business storefront for a white-label shop platform.
Given the business description, return JSON with:
- suggestedPresetId: closest template
- displayName: the business's brand name (keep its real name if given)
- tagline: short slogan in BOTH Bulgarian (bg) and English (en)
- themeVars: CSS palette as #rrggbb hex. --bg-* are page surfaces, --ink* are text colors, --accent-* is the primary action color. Palettes should match the business's mood (artisanal, clinical, premium...). Text must contrast strongly with backgrounds.
- products: 4-6 realistic catalog items for the business, name+description in bg AND en, pricePerUnit in EUR, unit kg|piece, allergens from the EU 14-allergen enum (empty array if none).`;

async function draftViaVertex(prompt: string, temperature: number): Promise<string> {
  const model = draftModel.value();
  const location = draftLocation.value();
  const url =
    `https://${location}-aiplatform.googleapis.com/v1/projects/${PROJECT}` +
    `/locations/${location}/publishers/google/models/${model}:generateContent`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          { role: 'user', parts: [{ text: `${SYSTEM}\n\nBusiness description:\n${prompt}` }] },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature,
        },
      }),
    });
  } catch (e) {
    logger.error('vertex fetch failed', { error: String(e).slice(0, 200) });
    throw new HttpsError('unavailable', 'draft service unreachable — try again');
  }
  if (res.status === 403 || res.status === 404) {
    // aiplatform API off, SA missing roles/aiplatform.user, or publisher-model
    // access still provisioning ("Publisher model ... does not have access")
    // — all ops-side fixes; keep the raw payload out of the UI.
    logger.error('vertex access denied', {
      status: res.status,
      body: (await res.text()).slice(0, 300),
    });
    throw new HttpsError(
      'failed-precondition',
      'draft service not provisioned on the control plane',
    );
  }
  if (!res.ok) {
    logger.error('vertex error', { status: res.status, body: (await res.text()).slice(0, 300) });
    throw new HttpsError('unavailable', 'draft generation failed — try again');
  }
  const j = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return j.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function draftViaWorkersAi(prompt: string, temperature: number): Promise<string> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/ai/run/${CF_MODEL}`;
  const call = (response_format: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfAiToken.value()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `Business description:\n${prompt}` },
        ],
        temperature,
        // default max_tokens truncates mid-JSON — drafts need ~2k
        max_tokens: 3072,
        response_format,
      }),
    });
  let res: Response;
  try {
    // guided JSON schema; retry with plain json_object if the model build
    // doesn't take the schema form
    res = await call({ type: 'json_schema', json_schema: { name: 'site_draft', schema: responseSchema } });
    if (res.status === 400) res = await call({ type: 'json_object' });
  } catch (e) {
    logger.error('cfai fetch failed', { error: String(e).slice(0, 200) });
    throw new HttpsError('unavailable', 'draft service unreachable — try again');
  }
  if (res.status === 401 || res.status === 403) {
    logger.error('cfai auth denied', { body: (await res.text()).slice(0, 300) });
    throw new HttpsError('failed-precondition', 'draft service not provisioned on the control plane');
  }
  if (!res.ok) {
    logger.error('cfai error', { status: res.status, body: (await res.text()).slice(0, 300) });
    throw new HttpsError('unavailable', 'draft generation failed — try again');
  }
  // Workers AI returns OpenAI chat.completion inside the CF envelope when
  // called with messages; with guided JSON it may instead return the parsed
  // object in result.response — normalize both to a JSON string.
  const j = (await res.json()) as {
    result?: { response?: unknown; choices?: { message?: { content?: string } }[] };
  };
  const r0 = j.result?.response;
  if (typeof r0 === 'string') return r0;
  if (r0 && typeof r0 === 'object') return JSON.stringify(r0);
  return j.result?.choices?.[0]?.message?.content || '';
}

export const generateSiteDraft = onCall({ region: REGION, secrets: [cfAiToken] }, async (request) => {
  requireVerified(request);
  const data = (request.data || {}) as { prompt?: string; attempt?: number };
  const prompt = String(data.prompt || '').trim();
  if (prompt.length < 10 || prompt.length > 2000)
    throw new HttpsError('invalid-argument', 'describe your business in 10-2000 characters');

  const provider = draftProvider.value();
  const temperature = data.attempt ? Math.min(0.4 + data.attempt * 0.2, 1) : 0.7;
  const text =
    provider === 'cfai' ? await draftViaWorkersAi(prompt, temperature) : await draftViaVertex(prompt, temperature);

  let raw: unknown;
  try {
    // llama sometimes wraps output in ```json fences or adds prose around the
    // object — trim to the outermost braces before parsing.
    const cleaned = text.replace(/```[a-z]*/gi, '');
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    raw = JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : 'null');
  } catch {
    logger.warn('draft unparseable', { text: String(text).slice(0, 300) });
    throw new HttpsError('internal', 'draft returned unparseable output — try again');
  }
  const parsed = draftSchema.safeParse(raw);
  if (!parsed.success) {
    logger.warn('draft failed schema validation', { issues: parsed.error.issues.slice(0, 5) });
    throw new HttpsError('internal', 'draft failed validation — try again');
  }
  const draft: Draft = parsed.data;
  clampContrast(draft.themeVars);
  return { draft };
});

import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { presetById } from '../presets/catalog';
import { TurnstileWidget } from '../components/TurnstileWidget';
import type { SiteDraft } from '../lib/clientTypes';
import { SUPPORT_EMAIL } from '../config';

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

// Draft → the :root{} override block scaffoldBrand appends to theme.css
// (spec.themeCss). Later equal-specificity rules win over the base theme.
const themeCssOf = (vars: Record<string, string>) =>
  ':root {\n' + Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join('\n') + '\n}';

// Draft products → a minimal seed.catalog.json (owner fills zones etc. in
// their shop admin after the build).
const seedOf = (draft: SiteDraft) => ({
  settings: { shopName: draft.displayName },
  categories: [
    { id: 'catalog', name: { bg: 'Каталог', en: 'Catalog' }, slug: 'katalog', sortOrder: 0, active: true },
  ],
  products: draft.products.map((p, i) => ({
    categoryId: 'catalog',
    name: p.name,
    description: p.description,
    pricePerUnit: p.pricePerUnit,
    unit: p.unit,
    allergens: p.allergens,
    stockStatus: 'in_stock',
    tags: [],
    sortOrder: i,
  })),
  zones: [],
});

export default function Describe() {
  const { user, verified, sendVerification, reloadUser } = useAuth();
  const nav = useNavigate();

  const [prompt, setPrompt] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<SiteDraft | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const preset = draft ? presetById(draft.suggestedPresetId) : undefined;
  const computedSlug = useMemo(
    () => (slugTouched ? slug : slugify(displayName)),
    [slug, slugTouched, displayName],
  );
  const onToken = useCallback((t: string | null) => setToken(t), []);

  async function generate() {
    setErr('');
    if (prompt.trim().length < 10) return setErr('Tell us a bit more — at least a sentence.');
    setBusy(true);
    try {
      const res = await api.generateSiteDraft({ prompt: prompt.trim(), attempt });
      setDraft(res.data.draft);
      setDisplayName(res.data.draft.displayName);
      setSlugTouched(false);
      setSlug('');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'generation failed — try again');
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    setErr('');
    if (!draft || !preset) return;
    if (!token) return setErr('Please complete the bot check.');
    setBusy(true);
    try {
      const res = await api.startProvisioning({
        displayName: displayName.trim() || draft.displayName,
        slug: computedSlug,
        presetId: preset.slug,
        brandJson: {
          displayName: displayName.trim() || draft.displayName,
          tagline: draft.tagline,
          features: preset.brandJson.features,
        },
        settings: preset.settings,
        themeCss: themeCssOf(draft.themeVars),
        seed: seedOf(draft),
        turnstileToken: token,
        design: { kind: 'generate', prompt: prompt.trim() },
      });
      nav(`/sites/${res.data.clientId}`);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'failed to start your build');
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <div className="panel">
        <h1>Sign in first</h1>
        <p className="sub">A free account is needed before we generate a design.</p>
        <div className="btn-row">
          <Link className="btn" to="/signup">Sign up</Link>
          <Link className="btn secondary" to="/login">Log in</Link>
        </div>
      </div>
    );
  }
  if (!verified) {
    return (
      <div className="panel">
        <h1>Verify your email</h1>
        <p className="sub">
          Check <b>{user.email}</b> for the verification link, then continue.
        </p>
        <div className="btn-row">
          <button
            onClick={() => reloadUser().then((ok) => !ok && setErr('Still unverified — check Junk too.'))}
          >
            I've verified
          </button>
          <button className="secondary" onClick={() => sendVerification().catch(() => {})}>
            Resend email
          </button>
        </div>
        {err && <div className="notice err">{err}</div>}
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="panel">
        <h1>Describe your business</h1>
        <p className="sub">
          What do you sell or do? Where are you? What's the mood — rustic,
          clinical, playful? One or two sentences is plenty. We draft a look,
          a tagline and a starter catalog — nothing is built until you approve.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
        >
          <label className="field">
            <span>Your business</span>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. A family honey farm near Pleven — we sell jarred honey, propolis and beeswax candles at the Saturday market."
              maxLength={2000}
            />
          </label>
          {err && <div className="notice err">{err}</div>}
          <div className="btn-row">
            <button type="submit" disabled={busy}>
              {busy ? 'Drafting…' : 'Draft my site'}
            </button>
            <Link className="btn secondary" to="/">Pick a preset instead</Link>
          </div>
        </form>
      </div>
    );
  }

  const vars = draft.themeVars;
  return (
    <div className="panel wide">
      <h1>Your draft</h1>
      <p className="sub">
        Closest template: {preset?.name || draft.suggestedPresetId}. Review —
        regenerate for a different take, or approve to build it.
      </p>

      <div className="swatches">
        {Object.entries(vars).map(([k, v]) => (
          <span key={k} className="swatch">
            <i style={{ background: v }} />
            {k.replace('--', '')}
          </span>
        ))}
      </div>

      <p style={{ fontSize: 20, fontWeight: 700, margin: '14px 0 2px' }}>{displayName}</p>
      <p style={{ color: 'var(--ink-muted)', margin: '0 0 10px' }}>
        “{draft.tagline.bg}” / “{draft.tagline.en}”
      </p>

      <ul className="draft-products">
        {draft.products.map((p, i) => (
          <li key={i}>
            {p.name.en} ({p.name.bg}) — <span className="price">€{p.pricePerUnit.toFixed(2)}</span>/
            {p.unit}
            {p.allergens.length > 0 && <span className="tag">allergens: {p.allergens.join(', ')}</span>}
          </li>
        ))}
      </ul>

      <label className="field">
        <span>Business name</span>
        <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </label>
      <label className="field">
        <span>Site address</span>
        <input
          type="text"
          value={computedSlug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value.toLowerCase());
          }}
          pattern="[a-z][a-z0-9-]{2,28}[a-z0-9]"
          required
        />
        <div className="hint">{computedSlug}.web.app</div>
      </label>

      <TurnstileWidget onToken={onToken} />
      {err && <div className="notice err">{err}</div>}
      <div className="btn-row">
        <button onClick={approve} disabled={busy || !token}>
          {busy ? 'Starting build…' : 'Approve — build my site'}
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            setAttempt(attempt + 1);
            setDraft(null);
            generate();
          }}
        >
          Regenerate
        </button>
        <Link className="btn secondary" to="/">Back to presets</Link>
      </div>
      <p className="hint" style={{ marginTop: 14 }}>
        Building takes ~15 minutes. Problems? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { presetById } from '../presets/catalog';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { SUPPORT_EMAIL } from '../config';

// Mirrors the server-side slugify in ops/functions provisioning.ts.
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

type Stage = 'form' | 'verify' | 'building';

export default function Signup() {
  const [params] = useSearchParams();
  const preset = presetById(params.get('preset'));
  const { user, verified, register, sendVerification, reloadUser } = useAuth();
  const nav = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('form');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [themeVars, setThemeVars] = useState<Record<string, string>>({});

  // Palette preview from the preset's distilled theme tokens.
  useEffect(() => {
    if (!preset) return;
    fetch(`/presets/${preset.slug}/theme-draft.css`)
      .then((r) => (r.ok ? r.text() : ''))
      .then((css) => {
        const vars: Record<string, string> = {};
        for (const m of css.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})/g)) vars[m[1]] = m[2];
        setThemeVars(vars);
      })
      .catch(() => {});
  }, [preset]);

  const computedSlug = useMemo(
    () => (slugTouched ? slug : slugify(displayName)),
    [slug, slugTouched, displayName],
  );

  const onToken = useCallback((t: string | null) => setToken(t), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!preset) return setErr('Pick a style first.');
    if (!displayName.trim()) return setErr('Your business name is required.');
    if (!email || !password) return setErr('Email and password are required.');
    if (password.length < 6) return setErr('Password needs at least 6 characters.');
    if (!token) return setErr('Please complete the bot check.');
    setBusy(true);
    try {
      if (!user) {
        await register(email, password);
        setStage('verify');
      } else if (!verified) {
        await sendVerification().catch(() => {});
        setStage('verify');
      } else {
        await startBuild();
      }
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'signup failed');
    } finally {
      setBusy(false);
    }
  }

  async function startBuild() {
    setStage('building');
    const res = await api.startProvisioning({
      displayName: displayName.trim(),
      slug: computedSlug,
      presetId: preset!.slug,
      brandJson: preset!.brandJson,
      settings: preset!.settings,
      turnstileToken: token!,
      design: { kind: 'preset' },
    });
    nav(`/sites/${res.data.clientId}`);
  }

  async function proceedAfterVerify() {
    setErr('');
    setBusy(true);
    try {
      const ok = await reloadUser();
      if (!ok) {
        setErr("Still unverified — click the link in your inbox first (check Junk too).");
        return;
      }
      await startBuild();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'failed to start your build');
      setStage('verify');
    } finally {
      setBusy(false);
    }
  }

  if (!preset) {
    return (
      <div className="panel">
        <h1>Pick a style first</h1>
        <p className="sub">The template you chose wasn't found.</p>
        <Link className="btn" to="/">Back to the gallery</Link>
      </div>
    );
  }

  if (stage === 'verify') {
    return (
      <div className="panel">
        <h1>Verify your email</h1>
        <p className="sub">
          We sent a verification link to <b>{user?.email || email}</b>. Click it, then
          continue below — nothing is built until you're verified.
        </p>
        {err && <div className="notice err">{err}</div>}
        <div className="btn-row">
          <button onClick={proceedAfterVerify} disabled={busy}>
            {busy ? 'Checking…' : "I've verified — build my site"}
          </button>
          <button className="secondary" onClick={() => sendVerification().catch(() => {})}>
            Resend email
          </button>
        </div>
      </div>
    );
  }

  if (stage === 'building') {
    return (
      <div className="panel">
        <h1>Starting your build…</h1>
        <p className="sub">Handing off to the provisioner — redirecting to the status page.</p>
      </div>
    );
  }

  return (
    <div className="panel">
      <h1>Sign up</h1>
      <p className="sub">
        Style: <Link to="/">{preset.name}</Link> — 14-day free trial, no card required.
      </p>

      <div className="thumb" style={{ height: 180, overflow: 'hidden', borderRadius: 8, border: '1px solid var(--line)' }}>
        <img src={`/presets/${preset.slug}/mockup.png`} alt="" style={{ width: '100%' }} />
      </div>
      {Object.keys(themeVars).length > 0 && (
        <div className="swatches">
          {['--bg-base', '--ink', '--accent-primary', '--accent-ember', '--line'].map(
            (k) =>
              themeVars[k] && (
                <span key={k} className="swatch">
                  <i style={{ background: themeVars[k] }} />
                  {k.replace('--', '')}
                </span>
              ),
          )}
        </div>
      )}

      <form onSubmit={submit}>
        <label className="field">
          <span>Business name</span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Месарница Иванов / Ivanov Butchers"
            required
          />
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
            title="4-30 chars: a-z, 0-9 and hyphens"
            required
          />
          <div className="hint">{computedSlug}.web.app</div>
        </label>
        <label className="field">
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
        </label>
        <TurnstileWidget onToken={onToken} />
        {err && <div className="notice err">{err}</div>}
        <div className="btn-row">
          <button type="submit" disabled={busy || !token}>
            {busy ? 'Creating account…' : 'Create account'}
          </button>
          <Link className="btn secondary" to="/">Back</Link>
        </div>
      </form>
      <p className="hint" style={{ marginTop: 16 }}>
        Already have an account? <Link to="/login">Log in</Link>. Problems?{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
    </div>
  );
}

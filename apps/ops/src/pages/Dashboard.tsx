import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { StatusChip } from '../components/StatusChip';
import { stepLabel } from '../lib/steps';
import type { ClientDoc } from '../lib/clientTypes';
import { PLATFORM_NAME, SUPPORT_EMAIL } from '../config';

const DAY = 24 * 3600 * 1000;

function trialDaysLeft(c: ClientDoc): number | null {
  if (!c.trialEndsAt) return null;
  return Math.ceil((c.trialEndsAt.toMillis() - Date.now()) / DAY);
}

export default function Dashboard() {
  const { user, loading, signOut } = useAuth();
  const [clients, setClients] = useState<(ClientDoc & { id: string })[] | null>(null);
  const [err, setErr] = useState('');
  const [exportNote, setExportNote] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!user) return;
    // rules: owner-read only — the where clause is what makes the list pass.
    // No orderBy → no composite index needed.
    const q = query(collection(db, 'clients'), where('ownerUid', '==', user.uid));
    return onSnapshot(
      q,
      (snap) =>
        setClients(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as ClientDoc) }))
            .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)),
        ),
      (e) => setErr(e.message),
    );
  }, [user]);

  if (loading) return <div className="panel"><h1>Loading…</h1></div>;
  if (!user) return <Navigate to="/login" replace />;

  async function doExport(id: string) {
    try {
      const res = await api.requestExport({ clientId: id });
      setExportNote((n) => ({ ...n, [id]: res.data.note }));
    } catch (ex) {
      setExportNote((n) => ({ ...n, [id]: ex instanceof Error ? ex.message : 'export failed' }));
    }
  }

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">{PLATFORM_NAME}</Link>
        <nav>
          <Link to="/">New site</Link>
          <a href="#" onClick={(e) => { e.preventDefault(); signOut(); }}>Sign out</a>
        </nav>
      </header>

      <section className="hero" style={{ paddingBottom: 0 }}>
        <h1>Your sites</h1>
        <p>{user.email}</p>
      </section>

      {err && <div className="notice err" style={{ margin: '0 40px' }}>{err}</div>}

      <div className="site-list">
        {clients?.length === 0 && (
          <div className="site-card">
            <h2>No sites yet</h2>
            <p>Pick a style from the gallery — your shop is live in about 15 minutes.</p>
            <Link className="btn" to="/">Browse the gallery</Link>
          </div>
        )}
        {clients?.map((c) => {
          const days = trialDaysLeft(c);
          const events = (c.events ?? []).slice(-4).reverse();
          return (
            <div key={c.id} className="site-card">
              <h2>
                {c.displayName} <StatusChip status={c.status} />
              </h2>
              <div className="url">
                {c.siteUrl ? (
                  <a href={c.siteUrl} target="_blank" rel="noreferrer">{c.siteUrl.replace('https://', '')}</a>
                ) : (
                  `${c.slug}.web.app (pending)`
                )}
                {days !== null && c.status === 'trial' && (
                  <span className="tag" style={{ marginLeft: 8 }}>
                    {days > 0 ? `${days} day${days === 1 ? '' : 's'} left on trial` : 'trial ends today'}
                  </span>
                )}
              </div>

              {c.status === 'provisioning' && (
                <p>Building: {stepLabel(c.provisioningStep)} — <Link to={`/sites/${c.id}`}>watch progress</Link></p>
              )}
              {c.status === 'failed' && (
                <p className="notice err" style={{ margin: '8px 0' }}>
                  Build failed{c.lastError ? ` — ${c.lastError}` : ''}. Email{' '}
                  <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> to retry.
                </p>
              )}

              <div className="row">
                {c.siteUrl && (
                  <a className="btn secondary" href={`${c.siteUrl}/admin`} target="_blank" rel="noreferrer">
                    Shop admin ↗
                  </a>
                )}
                {c.ctx?.ownerSetupUrl && (c.status === 'trial' || c.status === 'live') && (
                  <a className="btn secondary" href={c.ctx.ownerSetupUrl} target="_blank" rel="noreferrer">
                    Set shop password ↗
                  </a>
                )}
                {(c.status === 'trial' || c.status === 'live' || c.status === 'active') && !c.ctx?.exportRequested && (
                  <button className="secondary" onClick={() => doExport(c.id)}>
                    Export my data
                  </button>
                )}
                <Link className="btn secondary" to={`/sites/${c.id}`}>Details</Link>
              </div>
              {c.ctx?.ownerSetupUrl && (c.status === 'trial' || c.status === 'live') && (
                <p className="hint">
                  The setup link expires in about an hour — if it's stale, use
                  “forgot password” on your shop's login page.
                </p>
              )}
              {(exportNote[c.id] || c.ctx?.exportRequested) && (
                <p className="hint">{exportNote[c.id] || 'export queued — a download link is mailed when ready'}</p>
              )}

              {events.length > 0 && (
                <ul className="events">
                  {events.map((e, i) => (
                    <li key={i}>
                      {e.at.slice(0, 16).replace('T', ' ')} — {e.type}
                      {e.detail ? ` (${e.detail})` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

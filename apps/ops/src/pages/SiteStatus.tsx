import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { StatusChip } from '../components/StatusChip';
import { stepIndex, stepLabel, stepProgress, STEP_ORDER } from '../lib/steps';
import type { ClientDoc } from '../lib/clientTypes';
import { SUPPORT_EMAIL } from '../config';

export default function SiteStatus() {
  const { clientId } = useParams<{ clientId: string }>();
  const { user, loading } = useAuth();
  const [client, setClient] = useState<ClientDoc | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!clientId || !user) return;
    // Owner-read per ops/firestore.rules — the doc is the progress feed.
    return onSnapshot(
      doc(db, 'clients', clientId),
      (snap) => {
        setMissing(!snap.exists());
        setClient(snap.exists() ? (snap.data() as ClientDoc) : null);
      },
      () => setMissing(true),
    );
  }, [clientId, user]);

  if (loading) return <div className="panel"><h1>Loading…</h1></div>;
  if (!user) {
    return (
      <div className="panel">
        <h1>Sign in to watch the build</h1>
        <Link className="btn" to="/login">Log in</Link>
      </div>
    );
  }
  if (missing) {
    return (
      <div className="panel">
        <h1>Site not found</h1>
        <p className="sub">Either it doesn't exist or this account doesn't own it.</p>
        <Link className="btn" to="/dashboard">Dashboard</Link>
      </div>
    );
  }
  if (!client) return <div className="panel"><h1>Loading…</h1></div>;

  const live = client.status === 'trial' || client.status === 'live' || client.status === 'active';
  const pct = stepProgress(client.provisioningStep);
  const idx = stepIndex(client.provisioningStep);

  return (
    <div className="panel">
      <h1>
        {client.displayName} <StatusChip status={client.status} />
      </h1>
      <p className="sub">{client.slug}.web.app — we email you when it's ready.</p>

      {client.status === 'provisioning' && (
        <>
          <div className="progress"><div style={{ width: `${pct}%` }} /></div>
          <div className="step-label">{stepLabel(client.provisioningStep)}</div>
          <div className="step-count">
            step {Math.max(idx + 1, 0)} of {STEP_ORDER.length + 1} — usually 10–15 minutes total
          </div>
        </>
      )}

      {client.status === 'failed' && (
        <div className="notice err">
          The build hit a problem{client.failedStep ? ` at “${client.failedStep}”` : ''}
          {client.lastError ? `: ${client.lastError}` : ''}. A retry is safe —
          email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we'll resume it.
        </div>
      )}

      {live && (
        <div className="notice ok">
          <b>Your site is live!</b>
          <div className="btn-row">
            <a className="btn" href={client.siteUrl} target="_blank" rel="noreferrer">
              Visit {client.slug}.web.app
            </a>
            <a className="btn secondary" href={`${client.siteUrl}/admin`} target="_blank" rel="noreferrer">
              Open your admin
            </a>
            <Link className="btn secondary" to="/dashboard">Dashboard</Link>
          </div>
          {client.ctx?.ownerSetupUrl && (
            <p className="hint" style={{ marginTop: 12 }}>
              First time in your admin?{' '}
              <a href={client.ctx.ownerSetupUrl}>Set your shop password</a> — the link
              expires in about an hour. If it's stale, use “forgot password” on your
              shop's login page instead.
            </p>
          )}
        </div>
      )}

      {(client.status === 'suspended' || client.status === 'archived' || client.status === 'deleted') && (
        <div className="notice">
          This site is {client.status}
          {client.suspendReason === 'trial_expired'
            ? ' — the trial ended. Reply to our email or contact support to reactivate; your data export stays retrievable during the archive window.'
            : '.'}
        </div>
      )}
    </div>
  );
}

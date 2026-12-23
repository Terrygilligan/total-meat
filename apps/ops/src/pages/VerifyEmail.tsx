import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function VerifyEmail() {
  const { user, verified, sendVerification, reloadUser } = useAuth();
  const nav = useNavigate();
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <div className="panel">
        <h1>Sign in first</h1>
        <Link className="btn" to="/login">Log in</Link>
      </div>
    );
  }
  if (verified) return <Navigate to="/dashboard" replace />;

  return (
    <div className="panel">
      <h1>Verify your email</h1>
      <p className="sub">
        We sent a verification link to <b>{user.email}</b>. Click it, then continue —
        nothing is built until you're verified.
      </p>
      {err && <div className="notice err">{err}</div>}
      {sent && <div className="notice ok">Verification email sent — check Junk too.</div>}
      <div className="btn-row">
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await reloadUser();
            setBusy(false);
            if (ok) nav('/dashboard');
            else setErr('Still unverified — click the link in your inbox first.');
          }}
        >
          I've verified
        </button>
        <button
          className="secondary"
          onClick={() => sendVerification().then(() => setSent(true)).catch(() => {})}
        >
          Resend email
        </button>
      </div>
    </div>
  );
}

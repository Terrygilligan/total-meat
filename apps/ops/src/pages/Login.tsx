import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { user, signIn, signOut } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await signIn(email, password);
      nav('/dashboard');
    } catch {
      setErr('Wrong email or password.');
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    return (
      <div className="panel">
        <h1>Signed in</h1>
        <p className="sub">{user.email}</p>
        <div className="btn-row">
          <Link className="btn" to="/dashboard">Dashboard</Link>
          <button className="secondary" onClick={() => signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <h1>Log in</h1>
      <p className="sub">Your platform account — manage your sites and trials.</p>
      <form onSubmit={submit}>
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
            required
          />
        </label>
        {err && <div className="notice err">{err}</div>}
        <div className="btn-row">
          <button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Log in'}</button>
          <Link className="btn secondary" to="/">Back</Link>
        </div>
      </form>
      <p className="hint" style={{ marginTop: 16 }}>
        No account yet? <Link to="/signup">Sign up</Link>
      </p>
    </div>
  );
}

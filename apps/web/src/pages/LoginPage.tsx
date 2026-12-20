import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import PasswordInput from '../components/PasswordInput';
import brand from '@brand/brand.config';

export default function LoginPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { signIn, register, signInWithGoogle } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [resetSent, setResetSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expired] = useState(() => {
    const flag = sessionStorage.getItem('session_expired');
    if (flag) sessionStorage.removeItem('session_expired');
    return flag === '1';
  });

  const mismatch = mode === 'register' && password !== confirm;

  const submit = async () => {
    if (mismatch) { setError(t('auth.mismatch')); return; }
    setBusy(true);
    setError('');
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        await register(email, password);
        await api.upsertProfile({ displayName: name, phone: '', addresses: [] });
      }
      nav('/');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const reset = async () => {
    setBusy(true);
    setError('');
    try {
      await sendPasswordResetEmail(auth, email);
      setResetSent(true);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const google = async () => {
    setBusy(true);
    setError('');
    try {
      const cred = await signInWithGoogle();
      // Create the profile doc only on first sign-in — never overwrite phone/addresses.
      const snap = await getDoc(doc(db, 'users', cred.user.uid));
      if (!snap.exists()) {
        await api.upsertProfile({
          displayName: cred.user.displayName || cred.user.email?.split('@')[0] || 'customer',
          phone: cred.user.phoneNumber ?? '',
          addresses: [],
        });
      }
      nav('/');
    } catch (e) {
      if ((e as { code?: string }).code !== 'auth/popup-closed-by-user') {
        setError((e as Error).message);
      }
    }
    setBusy(false);
  };

  if (mode === 'reset') {
    return (
      <div className="card stack mt-3" style={{ maxWidth: 400, margin: '2rem auto' }}>
        <h2>{t('auth.reset_password')}</h2>
        {resetSent ? (
          <div className="notice notice-ok">{t('auth.reset_sent')}</div>
        ) : (
          <>
            <div className="field"><label>{t('auth.email')}</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            {error && <div className="notice notice-err">{error}</div>}
            <button className="btn-primary" disabled={busy || !email} onClick={reset}>
              {t('auth.send_reset')}
            </button>
          </>
        )}
        <button className="btn-ghost" onClick={() => { setMode('login'); setResetSent(false); setError(''); }}>
          {t('common.back')}
        </button>
      </div>
    );
  }

  return (
    <div className="card stack mt-3" style={{ maxWidth: 400, margin: '2rem auto' }}>
      <h2>{mode === 'login' ? t('auth.login') : t('auth.register')}</h2>
      {expired && <div className="notice notice-warn">{t('auth.session_expired')}</div>}
      {mode === 'register' && (
        <div className="field"><label>{t('auth.name')}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} /></div>
      )}
      <div className="field"><label>{t('auth.email')}</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="field"><label>{t('auth.password')}</label>
        <PasswordInput value={password} onChange={setPassword}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></div>
      {mode === 'register' && (
        <div className="field"><label>{t('auth.confirm')}</label>
          <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" /></div>
      )}
      {error && <div className="notice notice-err">{error}</div>}
      <button className="btn-primary" disabled={busy || !email || password.length < 6 || mismatch} onClick={submit}>
        {mode === 'login' ? t('auth.submit_login') : t('auth.submit_register')}
      </button>
      <div className="divider"><span>{t('auth.or')}</span></div>
      <button className="btn-secondary" disabled={busy} onClick={google}>
        <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" style={{ marginRight: '0.5rem', verticalAlign: '-2px' }}>
          <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.2 6.1 29.4 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
          <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
        </svg>
        {t('auth.google')}
      </button>
      {mode === 'login' && (
        <button className="btn-ghost" onClick={() => { setMode('reset'); setError(''); }}>
          {t('auth.forgot')}
        </button>
      )}
      <button className="btn-ghost" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? t('auth.need_account') : t('auth.have_account')}
      </button>
      {brand.features.guestCheckout && <p className="muted small">{t('auth.guest_ok')}</p>}
      <Link to="/" className="muted small">{t('common.back')}</Link>
    </div>
  );
}

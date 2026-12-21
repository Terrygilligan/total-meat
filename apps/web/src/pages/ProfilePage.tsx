import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  EmailAuthProvider,
  GoogleAuthProvider,
} from 'firebase/auth';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import type { UserProfile, Address } from '@shared/index';
import brand from '@brand/brand.config';

export default function ProfilePage() {
  const { t } = useTranslation();
  const { user, signOut, sendVerification, reloadUser } = useAuth();
  const nav = useNavigate();
  const [verifySent, setVerifySent] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [saved, setSaved] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delPw, setDelPw] = useState('');
  const [delPhone, setDelPhone] = useState('');
  const [delErr, setDelErr] = useState('');
  const [delBusy, setDelBusy] = useState(false);

  const providers = user?.providerData.map((p) => p.providerId) ?? [];

  // Treats +359/00359/leading-0 formats as equivalent; compares last 9 digits.
  const normPhone = (v: string) => {
    let d = v.replace(/\D/g, '');
    if (d.startsWith('00359')) d = d.slice(2);
    if (d.startsWith('0')) d = `359${d.slice(1)}`;
    return d;
  };

  const eraseAccount = async () => {
    if (!user) return;
    setDelErr('');
    setDelBusy(true);
    try {
      if (providers.includes('password')) {
        await reauthenticateWithCredential(
          user,
          EmailAuthProvider.credential(user.email ?? '', delPw),
        );
      } else if (providers.includes('google.com')) {
        await reauthenticateWithPopup(user, new GoogleAuthProvider());
      } else {
        const expected = profile?.phone || user.phoneNumber || '';
        if (!expected || normPhone(delPhone).slice(-9) !== normPhone(expected).slice(-9)) {
          setDelErr(t('profile.delete_wrong_phone'));
          setDelBusy(false);
          return;
        }
      }
      await api.deleteAccount({});
      await signOut();
      nav('/', { replace: true });
    } catch (e) {
      setDelErr((e as Error).message);
      setDelBusy(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    const load = () =>
      getDoc(doc(db, 'users', user.uid)).then((snap) => {
        if (snap.exists()) {
          const p = snap.data() as UserProfile;
          setProfile(p);
          setName(p.displayName);
          setPhone(p.phone);
          setAddresses(p.addresses ?? []);
        } else {
          setName(user.displayName ?? '');
        }
      });
    // Token-propagation race right after sign-in can deny this read —
    // retry once, then degrade to a blank-but-editable profile.
    load().catch(() => {
      setTimeout(() => load().catch(() => setName(user.displayName ?? '')), 800);
    });
  }, [user]);

  const save = async () => {
    await api.upsertProfile({ displayName: name, phone, addresses });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const addAddress = () =>
    setAddresses((a) => [...a, { recipientName: name, phone, street: '', locality: '' }]);

  return (
    <div className="two-col mt-2">
      <div className="card stack">
        <h2>{t('profile.title')}</h2>
        {user?.email && !user.emailVerified && (
          <div className="notice notice-warn stack">
            <span>{t('auth.email_verify_needed')}</span>
            {verifySent ? (
              <span className="small">{t('auth.email_verify_sent', { email: user.email })}</span>
            ) : (
              <div className="row">
                <button className="btn-secondary" onClick={async () => { await sendVerification(); setVerifySent(true); }}>
                  {t('auth.resend')}
                </button>
              </div>
            )}
            <button className="btn-ghost" onClick={() => reloadUser()}>{t('auth.verified_refresh')}</button>
          </div>
        )}
        <div className="field"><label>{t('checkout.name')}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label>{t('checkout.phone')}</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <h3>{t('profile.addresses')}</h3>
        {addresses.map((a, i) => (
          <div className="card" key={i}>
            <div className="row">
              <div className="field" style={{ flex: 1 }}><label>{t('checkout.name')}</label>
                <input value={a.recipientName} onChange={(e) => {
                  const next = [...addresses]; next[i] = { ...a, recipientName: e.target.value }; setAddresses(next);
                }} /></div>
              <div className="field" style={{ flex: 1 }}><label>{t('checkout.phone')}</label>
                <input value={a.phone} onChange={(e) => {
                  const next = [...addresses]; next[i] = { ...a, phone: e.target.value }; setAddresses(next);
                }} /></div>
            </div>
            <div className="row">
              <div className="field" style={{ flex: 2 }}><label>{t('checkout.street')}</label>
                <input value={a.street} onChange={(e) => {
                  const next = [...addresses]; next[i] = { ...a, street: e.target.value }; setAddresses(next);
                }} /></div>
              <div className="field" style={{ flex: 1 }}><label>{t('checkout.locality')}</label>
                <input value={a.locality} onChange={(e) => {
                  const next = [...addresses]; next[i] = { ...a, locality: e.target.value }; setAddresses(next);
                }} /></div>
              <div className="field" style={{ flex: 1 }}><label>{t('checkout.postcode')}</label>
                <input value={a.postalCode ?? ''} onChange={(e) => {
                  const next = [...addresses]; next[i] = { ...a, postalCode: e.target.value }; setAddresses(next);
                }} /></div>
            </div>
          </div>
        ))}
        <button className="btn-secondary" onClick={addAddress}>{t('profile.add_address')}</button>
        <button className="btn-primary" onClick={save}>{t('profile.save')}</button>
        {saved && <div className="notice notice-ok">✓</div>}
        <button
          type="button"
          className="btn-danger"
          style={{ alignSelf: 'flex-start' }}
          onClick={async () => { await signOut(); nav('/', { replace: true }); }}
        >
          {t('nav.logout')}
        </button>
        <div className="notice notice-warn stack" style={{ color: 'var(--ink)' }}>
          {!delOpen ? (
            <button
              type="button"
              className="btn-danger"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => setDelOpen(true)}
            >
              {t('profile.delete_account')}
            </button>
          ) : (
            <>
              <strong>{t('profile.delete_title')}</strong>
              <span className="small">{t('profile.delete_explain')}</span>
              {providers.includes('password') && (
                <div className="field">
                  <label>{t('profile.delete_pw_prompt')}</label>
                  <input
                    type="password"
                    value={delPw}
                    onChange={(e) => setDelPw(e.target.value)}
                  />
                </div>
              )}
              {!providers.includes('password') && providers.includes('google.com') && (
                <span className="small">{t('profile.delete_google_prompt')}</span>
              )}
              {!providers.includes('password') && !providers.includes('google.com') && (
                <div className="field">
                  <label>{t('profile.delete_phone_prompt')}</label>
                  <input value={delPhone} onChange={(e) => setDelPhone(e.target.value)} />
                </div>
              )}
              {delErr && (
                <span className="small" style={{ color: 'var(--status-error)' }}>{delErr}</span>
              )}
              <div className="row">
                <button
                  type="button"
                  className="btn-danger"
                  disabled={delBusy}
                  onClick={eraseAccount}
                >
                  {t('profile.delete_confirm')}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setDelOpen(false)}>
                  {t('common.cancel')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {brand.features.loyalty && (
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--accent-ember)' }}>
            {profile?.loyaltyPoints ?? 0}
          </div>
          <div className="muted">{t('profile.loyalty')}</div>
          <div className="muted small">{t('profile.loyalty_hint')}</div>
        </div>
      )}
    </div>
  );
}

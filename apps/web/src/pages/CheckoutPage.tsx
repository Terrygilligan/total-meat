import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { api } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import type { DeliverySlot, DeliveryZone } from '@shared/index';
import { eur } from '../lib/format';
import brand from '@brand/brand.config';

export default function CheckoutPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { lines, subtotal, clear } = useCart();
  const { user, sendVerification, reloadUser } = useAuth();
  const [verifySent, setVerifySent] = useState(false);

  const [name, setName] = useState(user?.displayName ?? '');
  const [phone, setPhone] = useState('');
  const [street, setStreet] = useState('');
  const [locality, setLocality] = useState('');
  const [postcode, setPostcode] = useState('');
  const [notes, setNotes] = useState('');
  const [zone, setZone] = useState<DeliveryZone | null>(null);
  const [zoneChecked, setZoneChecked] = useState(false);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [slotId, setSlotId] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<{ code: string; kind: string; discount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Phone OTP (first order / unverified users)
  const [otpStep, setOtpStep] = useState<'idle' | 'sent' | 'verified'>('idle');
  const [otpCode, setOtpCode] = useState('');
  const confirmRef = useRef<ConfirmationResult | null>(null);
  const recaptchaDiv = useRef<HTMLDivElement>(null);

  const needOtp = brand.features.phoneVerification && otpStep !== 'verified';
  // Registered email/password accounts must verify email before ordering.
  // Google accounts arrive verified; phone-auth users have no email to verify.
  const needsEmailVerify = !!user?.email && !user.emailVerified;

  const checkZone = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.checkZone({ locality, postalCode: postcode || undefined });
      setZone((res.data.zone as DeliveryZone) ?? null);
      setZoneChecked(true);
      if (res.data.served && res.data.zone) {
        const s = await api.listSlots({ zoneId: (res.data.zone as DeliveryZone).id });
        setSlots(s.data.slots as DeliverySlot[]);
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const applyPromo = async () => {
    if (!promoInput.trim()) return;
    const res = await api.applyPromo({ code: promoInput.trim(), subtotal });
    if (res.data.valid) {
      setPromo({ code: promoInput.trim().toUpperCase(), kind: res.data.kind!, discount: res.data.discount ?? 0 });
      setError('');
    } else {
      setPromo(null);
      setError(t('common.error') + ': promo');
    }
  };

  const sendOtp = async () => {
    setBusy(true);
    setError('');
    try {
      const verifier = new RecaptchaVerifier(auth, recaptchaDiv.current!, { size: 'invisible' });
      confirmRef.current = await signInWithPhoneNumber(auth, phone, verifier);
      setOtpStep('sent');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const verifyOtp = async () => {
    setBusy(true);
    try {
      await confirmRef.current?.confirm(otpCode);
      await api.markPhoneVerified({});
      setOtpStep('verified');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const placeOrder = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.placeOrder({
        items: lines.map((l) => ({ productId: l.productId, requestedQty: l.qty })),
        zoneId: zone!.id,
        slotId,
        address: { recipientName: name, phone, street, locality, postalCode: postcode || undefined, notes: notes || undefined },
        customerName: name,
        phone,
        promoCode: promo?.code,
      });
      clear();
      nav(`/order-success/${res.data.orderId}?num=${res.data.orderNumber}`);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const fee = promo?.kind === 'free_delivery' ? 0 : zone?.deliveryFee ?? 0;
  const total = Math.max(0, subtotal + fee - (promo?.discount ?? 0));

  if (lines.length === 0) {
    return <p className="muted mt-3">{t('cart.empty')}</p>;
  }

  return (
    <div className="two-col mt-2">
      <div className="stack">
        <h2>{t('checkout.title')}</h2>

        <div className="card stack">
          <h3 style={{ margin: 0 }}>{t('checkout.your_details')}</h3>
          <div className="field"><label>{t('checkout.name')}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label>{t('checkout.phone')}</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+359" /></div>
          <div className="field"><label>{t('checkout.street')}</label>
            <input value={street} onChange={(e) => setStreet(e.target.value)} /></div>
          <div className="row">
            <div className="field" style={{ flex: 2 }}><label>{t('checkout.locality')}</label>
              <input value={locality} onChange={(e) => { setLocality(e.target.value); setZoneChecked(false); setZone(null); }} /></div>
            <div className="field" style={{ flex: 1 }}><label>{t('checkout.postcode')}</label>
              <input value={postcode} onChange={(e) => setPostcode(e.target.value)} /></div>
          </div>
          <div className="field"><label>{t('checkout.notes')}</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></div>
          <button className="btn-secondary" disabled={busy || !locality} onClick={checkZone}>
            {t('checkout.zone_check')}
          </button>
          {zoneChecked && zone && (
            <div className="notice notice-ok">{t('checkout.zone_ok', { zone: zone.name, fee: zone.deliveryFee })}</div>
          )}
          {zoneChecked && !zone && (
            <div className="notice notice-err">{t('checkout.zone_fail')}</div>
          )}
        </div>

        {zone && (
          <div className="card stack">
            <h3 style={{ margin: 0 }}>{t('checkout.pick_slot')}</h3>
            <div className="slot-grid">
              {slots.map((s) => (
                <div
                  key={s.id}
                  className={`slot ${slotId === s.id ? 'selected' : ''}`}
                  onClick={() => setSlotId(s.id)}
                >
                  <div className="slot-date">{s.date}</div>
                  <div style={{ fontWeight: 700 }}>{s.windowLabel}</div>
                  <div className="slot-date">{s.capacity - s.booked} left</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {needsEmailVerify && (
          <div className="card stack">
            <h3 style={{ margin: 0 }}>{t('auth.email_verify_needed')}</h3>
            {verifySent ? (
              <div className="notice notice-ok">{t('auth.email_verify_sent', { email: user?.email })}</div>
            ) : (
              <button
                className="btn-secondary"
                disabled={busy}
                onClick={async () => { await sendVerification(); setVerifySent(true); }}
              >
                {t('auth.resend')}
              </button>
            )}
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={async () => { setBusy(true); await reloadUser(); setBusy(false); }}
            >
              {t('auth.verified_refresh')}
            </button>
          </div>
        )}

        {zone && brand.features.phoneVerification && (
          <div className="card stack">
            <h3 style={{ margin: 0 }}>{t('checkout.verify_phone_title')}</h3>
            {otpStep === 'verified' ? (
              <div className="notice notice-ok">✓ {t('checkout.verify')}</div>
            ) : (
              <>
                <p className="muted small">{t('checkout.verify_phone_body')}</p>
                {otpStep === 'sent' && (
                  <div className="row">
                    <input value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder={t('checkout.code')} style={{ maxWidth: 140 }} />
                    <button className="btn-primary" disabled={busy || otpCode.length < 4} onClick={verifyOtp}>{t('checkout.verify')}</button>
                  </div>
                )}
                {otpStep === 'idle' && (
                  <button className="btn-secondary" disabled={busy || phone.length < 8} onClick={sendOtp}>
                    {t('checkout.send_code')}
                  </button>
                )}
                <div ref={recaptchaDiv} />
              </>
            )}
          </div>
        )}

        {error && <div className="notice notice-err">{error}</div>}
      </div>

      <div className="card stack">
        <h3 style={{ margin: 0 }}>{t('checkout.summary')}</h3>
        {lines.map((l) => (
          <div className="row-between small" key={l.productId}>
            <span>{l.name} × {l.qty}{l.unit === 'kg' ? 'kg' : 'pc'}</span>
            <span>{eur(l.qty * l.pricePerUnit)}</span>
          </div>
        ))}
        <div className="row-between"><span className="muted">{t('cart.est_subtotal')}</span><span>{eur(subtotal)}</span></div>
        <div className="row-between"><span className="muted">{t('checkout.delivery_fee')}</span><span>{eur(fee)}</span></div>
        {promo && promo.discount > 0 && (
          <div className="row-between" style={{ color: 'var(--status-success)' }}>
            <span>{t('checkout.discount')} ({promo.code})</span><span>-{eur(promo.discount)}</span>
          </div>
        )}
        {brand.features.promos && (
          <div className="row">
            <input placeholder={t('checkout.promo')} value={promoInput} onChange={(e) => setPromoInput(e.target.value)} />
            <button className="btn-secondary" onClick={applyPromo}>{t('checkout.apply')}</button>
          </div>
        )}
        <div className="row-between" style={{ fontSize: '1.15rem', fontWeight: 800, borderTop: '1px solid var(--line-strong)', paddingTop: '0.6rem' }}>
          <span>{t('checkout.est_total')}</span>
          <span>{eur(total)}</span>
        </div>
        <p className="muted small">{t('checkout.cod_note')}</p>
        <button
          className="btn-primary"
          disabled={busy || !zone || !slotId || !name || !street || needOtp || needsEmailVerify}
          onClick={placeOrder}
        >
          {t('checkout.place_order')}
        </button>
      </div>
    </div>
  );
}

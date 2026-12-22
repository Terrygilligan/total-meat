import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCart } from '../context/CartContext';
import WeightStepper from '../components/WeightStepper';
import { eur } from '../lib/format';
import brand from '@brand/brand.config';

export default function CartPage() {
  const { t } = useTranslation();
  const { lines, setQty, setNote, remove, subtotal } = useCart();

  if (lines.length === 0) {
    return (
      <div className="card mt-3" style={{ textAlign: 'center', padding: '3rem' }}>
        <p className="muted">{t('cart.empty')}</p>
        <Link to="/" className="btn-primary" style={{ display: 'inline-block', padding: '0.6rem 1.2rem', marginTop: '1rem' }}>
          {t('home.cta_browse')}
        </Link>
      </div>
    );
  }

  return (
    <div className="two-col mt-2">
      <div className="stack">
        <h2>{t('cart.title')}</h2>
        {lines.map((l) => (
          <div className="card row-between" key={l.key}>
            <div>
              <div style={{ fontWeight: 600 }}>
                {l.name}
                {l.variantName && <span className="muted small"> · {l.variantName}</span>}
              </div>
              <div className="muted small">
                {eur(l.pricePerUnit)} / {l.unit === 'kg' ? 'kg' : 'pc'}
              </div>
              <input
                className="line-note"
                placeholder={t('cart.line_note_ph')}
                value={l.note ?? ''}
                onChange={(e) => setNote(l.key, e.target.value)}
                maxLength={300}
              />
            </div>
            <div className="row">
              <WeightStepper
                qty={l.qty}
                onChange={(q) => setQty(l.key, q)}
                unit={l.unit}
                stepKg={l.stepKg ?? 0.5}
                min={l.unit === 'kg' ? (l.minOrderKg ?? 0.5) : 1}
              />
              <strong style={{ minWidth: 70, textAlign: 'right' }}>
                {eur(l.qty * l.pricePerUnit)}
              </strong>
              <button className="btn-ghost" onClick={() => remove(l.key)}>✕</button>
            </div>
          </div>
        ))}
      </div>
      <div className="card stack">
        <h3 style={{ margin: 0 }}>{t('checkout.summary')}</h3>
        <div className="row-between">
          <span className="muted">{t(brand.features.variableWeight === false ? 'cart.subtotal' : 'cart.est_subtotal')}</span>
          <strong>{eur(subtotal)}</strong>
        </div>
        {brand.features.variableWeight !== false && <p className="muted small">{t('cart.note')}</p>}
        <Link to="/checkout" className="btn-primary" style={{ textAlign: 'center', padding: '0.7rem' }}>
          {t('cart.checkout')}
        </Link>
      </div>
    </div>
  );
}

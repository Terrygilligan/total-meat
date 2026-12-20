import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import type { Product } from '@shared/index';
import WeightStepper from '../components/WeightStepper';
import { useCart } from '../context/CartContext';
import { eur } from '../lib/format';

export default function ProductPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const { add } = useCart();
  const [product, setProduct] = useState<Product | null>(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    getDoc(doc(db, 'products', id)).then((snap) => {
      if (snap.exists()) {
        const p = { id: snap.id, ...snap.data() } as Product;
        setProduct(p);
        setQty(p.unit === 'kg' ? Math.max(p.minOrderKg, p.avgPackKg) : 1);
      }
      setLoading(false);
    });
  }, [id]);

  if (loading) return <p className="muted">{t('common.loading')}</p>;
  if (!product) return <p>{t('common.error')}</p>;

  const name = product.name[i18n.language] ?? product.name.bg;
  const desc = product.description?.[i18n.language] ?? product.description?.bg;
  const est = qty * product.pricePerUnit;

  return (
    <div className="two-col mt-2">
      <div className="stack">
        {product.imageUrls[0] && (
          <img
            src={product.imageUrls[0]}
            alt={name}
            style={{ width: '100%', borderRadius: 'var(--radius-md)' }}
          />
        )}
        {(desc || product.origin || product.storageLife || product.cookingTips || product.bestFor?.length) && (
          <div className="card stack">
            <h3 style={{ margin: 0 }}>{t('product.details')}</h3>
            {desc && <p className="muted" style={{ margin: 0 }}>{desc}</p>}
            {(product.origin || product.storageLife) && (
              <table className="spec-table">
                <tbody>
                  {product.origin && (
                    <tr><th>{t('product.origin')}</th><td>{product.origin[i18n.language] ?? product.origin.bg}</td></tr>
                  )}
                  {product.storageLife && (
                    <tr><th>{t('product.storage')}</th><td>{product.storageLife[i18n.language] ?? product.storageLife.bg}</td></tr>
                  )}
                </tbody>
              </table>
            )}
            {product.cookingTips && (
              <p style={{ margin: 0 }}>
                <strong>{t('product.cooking_tips')}: </strong>
                {product.cookingTips[i18n.language] ?? product.cookingTips.bg}
              </p>
            )}
            {product.bestFor && product.bestFor.length > 0 && (
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <span className="muted">{t('product.best_for')}:</span>
                {product.bestFor.map((k) => (
                  <span key={k} className="chip">{t(`product.uses.${k}`)}</span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="card stack">
        <h2 style={{ margin: 0 }}>{name}</h2>
        <span className="product-price">
          {product.pricePerUnit.toFixed(2)}
          <span className="unit">{t(product.unit === 'kg' ? 'catalog.per_kg' : 'catalog.per_piece')}</span>
        </span>
        <div className="notice notice-warn">{t('product.weight_notice')}</div>
        <div className="field">
          <label>{t('product.quantity')}</label>
          <WeightStepper
            qty={qty}
            onChange={setQty}
            unit={product.unit}
            stepKg={product.stepKg}
            min={product.unit === 'kg' ? product.minOrderKg : 1}
            max={product.maxOrderKg}
          />
        </div>
        <div className="row-between">
          <span className="muted">{t('product.est_total')}</span>
          <strong>{eur(est)}</strong>
        </div>
        <button
          className="btn-primary"
          disabled={product.stockStatus === 'out'}
          onClick={() => {
            add(product, qty);
            nav('/cart');
          }}
        >
          {t('product.add_to_cart')}
        </button>
        <button className="btn-ghost" onClick={() => nav('/')}>
          ← {t('product.continue_shopping')}
        </button>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import type { Product } from '@shared/index';
import WeightStepper from '../components/WeightStepper';
import { useCart } from '../context/CartContext';
import { eur } from '../lib/format';
import brand from '@brand/brand.config';

export default function ProductPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const nav = useNavigate();
  const { add } = useCart();
  const [product, setProduct] = useState<Product | null>(null);
  const [qty, setQty] = useState(1);
  const [variantId, setVariantId] = useState('');
  const [loading, setLoading] = useState(true);

  const variableWeight = brand.features.variableWeight !== false;
  const ordering = brand.features.ordering !== false;

  useEffect(() => {
    if (!id) return;
    getDoc(doc(db, 'products', id)).then((snap) => {
      if (snap.exists()) {
        const p = { id: snap.id, ...snap.data() } as Product;
        setProduct(p);
        setQty(p.unit === 'kg' ? Math.max(p.minOrderKg ?? 0.5, p.avgPackKg ?? 0.5) : 1);
      }
      setLoading(false);
    });
  }, [id]);

  if (loading) return <p className="muted">{t('common.loading')}</p>;
  if (!product) return <p>{t('common.error')}</p>;

  const name = product.name[lang] ?? product.name.bg;
  const desc = product.description?.[lang] ?? product.description?.bg;
  const variants = (product.variants ?? []).filter((v) => v.available);
  const needsVariant = (product.variants?.length ?? 0) > 0;
  const variant = variants.find((v) => v.id === variantId);
  const price = variant?.pricePerUnit ?? product.pricePerUnit;
  const est = qty * price;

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
        {(desc || product.origin || product.storageLife || product.cookingTips || product.bestFor?.length || product.allergens?.length) && (
          <div className="card stack">
            <h3 style={{ margin: 0 }}>{t('product.details')}</h3>
            {desc && <p className="muted" style={{ margin: 0 }}>{desc}</p>}
            {(product.origin || product.storageLife) && (
              <table className="spec-table">
                <tbody>
                  {product.origin && (
                    <tr><th>{t('product.origin')}</th><td>{product.origin[lang] ?? product.origin.bg}</td></tr>
                  )}
                  {product.storageLife && (
                    <tr><th>{t('product.storage')}</th><td>{product.storageLife[lang] ?? product.storageLife.bg}</td></tr>
                  )}
                </tbody>
              </table>
            )}
            {product.cookingTips && (
              <p style={{ margin: 0 }}>
                <strong>{t('product.cooking_tips')}: </strong>
                {product.cookingTips[lang] ?? product.cookingTips.bg}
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
            {product.allergens && product.allergens.length > 0 && (
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <span className="muted">{t('product.allergens')}:</span>
                {product.allergens.map((k) => (
                  <span key={k} className="chip chip-warn">{t(`allergen.${k}`)}</span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="card stack">
        <h2 style={{ margin: 0 }}>{name}</h2>
        <span className="product-price">
          {price.toFixed(2)}
          <span className="unit">{t(product.unit === 'kg' ? 'catalog.per_kg' : 'catalog.per_piece')}</span>
        </span>
        {variableWeight && <div className="notice notice-warn">{t('product.weight_notice')}</div>}
        {needsVariant && (
          <div className="field">
            <label>{t('product.choose_variant')}</label>
            <div className="slot-grid">
              {variants.map((v) => (
                <div
                  key={v.id}
                  className={`slot ${variantId === v.id ? 'selected' : ''}`}
                  onClick={() => setVariantId(v.id)}
                >
                  <div style={{ fontWeight: 700 }}>{v.name[lang] ?? v.name.bg}</div>
                  {v.pricePerUnit != null && <div className="slot-date">{eur(v.pricePerUnit)}</div>}
                </div>
              ))}
            </div>
            {variants.length === 0 && <div className="notice notice-err">{t('catalog.out_of_stock')}</div>}
          </div>
        )}
        {ordering && (
          <>
            <div className="field">
              <label>{t('product.quantity')}</label>
              <WeightStepper
                qty={qty}
                onChange={setQty}
                unit={product.unit}
                stepKg={product.stepKg ?? 0.5}
                min={product.unit === 'kg' ? (product.minOrderKg ?? 0.5) : 1}
                max={product.maxOrderKg}
              />
            </div>
            <div className="row-between">
              <span className="muted">{variableWeight ? t('product.est_total') : t('product.total')}</span>
              <strong>{eur(est)}</strong>
            </div>
            <button
              className="btn-primary"
              disabled={product.stockStatus === 'out' || (needsVariant && !variant)}
              onClick={() => {
                add(product, qty, variant, variant ? (variant.name[lang] ?? variant.name.bg) : undefined);
                nav('/cart');
              }}
            >
              {t('product.add_to_cart')}
            </button>
          </>
        )}
        <button className="btn-ghost" onClick={() => nav('/')}>
          ← {ordering ? t('product.continue_shopping') : t('product.back')}
        </button>
      </div>
    </div>
  );
}

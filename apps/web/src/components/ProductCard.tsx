import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Product } from '@shared/index';
import { eur } from '../lib/format';

export default function ProductCard({ product }: { product: Product }) {
  const { t, i18n } = useTranslation();
  const name = product.name[i18n.language] ?? product.name.bg;
  const out = product.stockStatus === 'out' || !product.available;

  return (
    <Link to={`/product/${product.id}`} className="card product-card" style={{ textDecoration: 'none', color: 'inherit' }}>
      {product.imageUrls[0] ? (
        <img src={product.imageUrls[0]} alt={name} loading="lazy" />
      ) : (
        <img src="/brand/logo.svg" alt="" style={{ objectFit: 'contain', padding: '2rem', opacity: 0.4 }} />
      )}
      <div className="body">
        <span className="product-name">{name}</span>
        <span className="price-tag">
          {eur(product.pricePerUnit)} {t(product.unit === 'kg' ? 'catalog.per_kg' : 'catalog.per_piece')}
        </span>
        {product.unit === 'kg' && (
          <span className="meta">{t('catalog.avg_pack', { kg: product.avgPackKg })}</span>
        )}
        <span className="row mt-1" style={{ gap: '0.4rem' }}>
          {out ? (
            <span className="stamp stamp-out">{t('catalog.out_of_stock')}</span>
          ) : (
            <>
              <span className="stamp stamp-fresh">{t('home.fresh_badge')}</span>
              {product.stockStatus === 'low' && (
                <span className="stamp stamp-local">{t('catalog.low_stock')}</span>
              )}
            </>
          )}
        </span>
      </div>
    </Link>
  );
}

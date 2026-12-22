import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Product } from '@shared/index';

export default function ProductCard({ product }: { product: Product }) {
  const { t, i18n } = useTranslation();
  const name = product.name[i18n.language] ?? product.name.bg;
  const out = product.stockStatus === 'out' || !product.available;
  const hasVariants = (product.variants?.length ?? 0) > 0;
  const fromPrice = hasVariants
    ? Math.min(
        ...(product.variants ?? [])
          .filter((v) => v.available)
          .map((v) => v.pricePerUnit ?? product.pricePerUnit),
        product.pricePerUnit,
      )
    : product.pricePerUnit;

  return (
    <Link to={`/product/${product.id}`} className="card product-card" style={{ textDecoration: 'none', color: 'inherit' }}>
      {product.imageUrls[0] ? (
        <img src={product.imageUrls[0]} alt={name} loading="lazy" />
      ) : (
        <img src="/brand/logo.svg" alt="" style={{ objectFit: 'contain', padding: '2rem', opacity: 0.4 }} />
      )}
      <div className="body">
        <span className="product-name">{name}</span>
        <span className="product-price">
          {hasVariants && <span className="unit">{t('catalog.from')} </span>}
          {fromPrice.toFixed(2)}
          <span className="unit">{t(product.unit === 'kg' ? 'catalog.per_kg' : 'catalog.per_piece')}</span>
        </span>
        {product.unit === 'kg' && product.avgPackKg != null && (
          <span className="meta">{t('catalog.avg_pack', { kg: product.avgPackKg })}</span>
        )}
        {(out || product.stockStatus === 'low') && (
          <span className="row mt-1" style={{ gap: '0.4rem' }}>
            <span className={`stamp ${out ? 'stamp-out' : 'stamp-local'}`}>
              {t(out ? 'catalog.out_of_stock' : 'catalog.low_stock')}
            </span>
          </span>
        )}
      </div>
    </Link>
  );
}

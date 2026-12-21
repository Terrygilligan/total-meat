import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import type { PickupPoint, Product } from '@shared/index';
import ProductCard from '../components/ProductCard';
import PorkCutsDiagram from '../components/PorkCutsDiagram';
import brand from '@brand/brand.config';

const StoreLocatorMap = lazy(() => import('../components/StoreLocatorMap'));

export default function Home() {
  const { t, i18n } = useTranslation();
  const [products, setProducts] = useState<Product[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const loc = (rec?: Record<string, string>) =>
    rec ? rec[i18n.language] ?? rec.bg : undefined;

  useEffect(() => {
    getDocs(query(collection(db, 'products'), where('available', '==', true))).then((ps) => {
      setProducts(ps.docs.map((d) => ({ id: d.id, ...d.data() }) as Product));
      setLoading(false);
    });
    if (brand.features.storeLocator) {
      getDocs(query(collection(db, 'pickupPoints'), where('active', '==', true), orderBy('sortOrder'))).then((ps) =>
        setPickupPoints(
          ps.docs.map((d) => ({ id: d.id, ...d.data() }) as PickupPoint).filter((p) => p.active),
        ),
      );
    }
  }, []);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products
      .filter(
        (p) =>
          !needle ||
          Object.values(p.name).some((n) => n?.toLowerCase().includes(needle)),
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [products, search]);

  return (
    <>
      <section className="hero">
        {brand.hero?.image ? (
          <div className="hero-inner">
            <div>
              {brand.hero.kicker && <div className="hero-kicker">{loc(brand.hero.kicker)}</div>}
              <h1>{t('home.hero_title')}</h1>
              <p>{brand.tagline[i18n.language] ?? brand.tagline.bg}</p>
              {brand.hero.cta && (
                <a className="btn-primary hero-cta" href="#catalog">
                  {loc(brand.hero.cta)}
                </a>
              )}
              {brand.hero.stats && (
                <div className="hero-meta">
                  {brand.hero.stats.map((s) => (
                    <div key={s.value}>
                      <b>{s.value}</b>
                      {loc(s.label)}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <figure className="hero-photo">
              <img src={brand.hero.image} alt="" fetchPriority="high" />
              {brand.hero.caption && <figcaption>{loc(brand.hero.caption)}</figcaption>}
            </figure>
          </div>
        ) : (
          <>
            <h1>{t('home.hero_title')}</h1>
            <p>{brand.tagline[i18n.language] ?? brand.tagline.bg}</p>
            {brand.features.cutsDiagram !== false && <PorkCutsDiagram />}
          </>
        )}
      </section>

      <div className="row-between mt-3 mb-2" style={{ flexWrap: 'wrap' }} id="catalog">
        <input
          style={{ maxWidth: 220, marginLeft: 'auto' }}
          placeholder={t('catalog.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="grid-skeleton"><p className="muted">{t('common.loading')}</p></div>
      ) : (
        <div className="grid">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}

      {pickupPoints.length > 0 && (
        <section className="mt-3">
          <h2>{t('home.our_stores')}</h2>
          <Suspense fallback={null}>
            <StoreLocatorMap points={pickupPoints} lang={i18n.language} />
          </Suspense>
          <div className="store-list">
            {pickupPoints.map((p) => (
              <div className="store-item small" key={p.id}>
                <b>{p.name[i18n.language] ?? p.name.bg}</b> — {p.address}, {p.locality}
                {p.hours?.[i18n.language] && <span className="muted"> · {p.hours[i18n.language]}</span>}
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

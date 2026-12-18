import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import type { Product } from '@shared/index';
import ProductCard from '../components/ProductCard';
import PorkCutsDiagram from '../components/PorkCutsDiagram';
import brand from '@brand/brand.config';

export default function Home() {
  const { t, i18n } = useTranslation();
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const loc = (rec?: Record<string, string>) =>
    rec ? rec[i18n.language] ?? rec.bg : undefined;

  useEffect(() => {
    getDocs(query(collection(db, 'products'), where('available', '==', true))).then((ps) => {
      setProducts(ps.docs.map((d) => ({ id: d.id, ...d.data() }) as Product));
      setLoading(false);
    });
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
              <img src={brand.hero.image} alt="" />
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
    </>
  );
}

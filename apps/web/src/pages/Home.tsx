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
        <h1>{t('home.hero_title')}</h1>
        <p>{brand.tagline[i18n.language] ?? brand.tagline.bg}</p>
        <PorkCutsDiagram />
      </section>

      <div className="row-between mt-3 mb-2" style={{ flexWrap: 'wrap' }}>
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

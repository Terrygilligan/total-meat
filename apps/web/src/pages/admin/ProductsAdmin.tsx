import { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import type { Category, Product, ProductVariant } from '@shared/index';
import { ALLERGENS, BEST_FOR_TAGS } from '@shared/index';
import { eur } from '../../lib/format';
import brand from '@brand/brand.config';

const variableWeight = brand.features.variableWeight !== false;

type ProductForm = Omit<Product, 'id' | 'createdAt' | 'updatedAt'>;
const EMPTY_PRODUCT: ProductForm = {
  categoryId: '', name: { bg: '', en: '' }, description: { bg: '', en: '' },
  pricePerUnit: 0, unit: 'kg', avgPackKg: 0.5, stepKg: 0.5, minOrderKg: 0.5,
  imageUrls: [], available: true, stockStatus: 'in_stock',
  tags: [], sortOrder: 0,
};

export default function ProductsAdmin() {
  const { t } = useTranslation();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<(Partial<ProductForm> & { id?: string }) | null>(null);
  const [newCat, setNewCat] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    getDocs(query(collection(db, 'products'), orderBy('sortOrder'))).then((s) =>
      setProducts(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Product)));
    getDocs(query(collection(db, 'categories'), orderBy('sortOrder'))).then((s) =>
      setCategories(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Category)));
  };
  useEffect(load, []);

  const save = async () => {
    if (!editing) return;
    setError('');
    try {
      const payload = { ...EMPTY_PRODUCT, ...editing };
      if (!variableWeight) {
        delete payload.avgPackKg;
        delete payload.stepKg;
        delete payload.minOrderKg;
      }
      await api.upsertProduct(payload);
      setEditing(null);
      load();
    } catch (e) { setError((e as Error).message); }
  };

  const setVariant = (i: number, patch: Partial<ProductVariant>) =>
    setEditing((e) => e && {
      ...e,
      variants: (e.variants ?? []).map((v, j) => (j === i ? { ...v, ...patch } : v)),
    });

  const addCategory = async () => {
    if (!newCat.trim()) return;
    const res = await api.upsertCategory({
      name: { bg: newCat.trim() },
      slug: newCat.trim().toLowerCase().replace(/[^\wа-я]+/gi, '-'),
      sortOrder: categories.length,
      active: true,
    });
    setNewCat('');
    setShowNewCat(false);
    setEditing((e) => (e ? { ...e, categoryId: res.data.id } : e));
    load();
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h2>{t('admin.products')}</h2>
        <button className="btn-primary" onClick={() => setEditing({ ...EMPTY_PRODUCT })}>+ {t('common.add')}</button>
      </div>
      {error && <div className="notice notice-err">{error}</div>}

      {editing && (
        <div className="card stack">
          <h3>{editing.id ? t('common.edit') : t('common.add')}</h3>
          <div className="row">
            <div className="field" style={{ flex: 1 }}><label>{t('admin.name_bg')}</label>
              <input value={editing.name?.bg ?? ''} onChange={(e) => setEditing({ ...editing, name: { ...editing.name, bg: e.target.value } })} /></div>
            <div className="field" style={{ flex: 1 }}><label>{t('admin.name_en')}</label>
              <input value={editing.name?.en ?? ''} onChange={(e) => setEditing({ ...editing, name: { bg: editing.name?.bg ?? '', ...editing.name, en: e.target.value } })} /></div>
          </div>
          <div className="row">
            <div className="field"><label>{t('admin.categories')}</label>
              <div className="row">
                <select value={editing.categoryId} onChange={(e) => setEditing({ ...editing, categoryId: e.target.value })}>
                  <option value="">—</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name.bg}</option>)}
                </select>
                <button type="button" className="btn-secondary" title={t('admin.new_category')} onClick={() => setShowNewCat(!showNewCat)}>+</button>
              </div>
              {showNewCat && (
                <div className="row" style={{ marginTop: '0.4rem' }}>
                  <input placeholder={t('admin.new_category')} value={newCat} onChange={(e) => setNewCat(e.target.value)} />
                  <button type="button" className="btn-secondary" onClick={addCategory}>{t('common.add')}</button>
                </div>
              )}
            </div>
            <div className="field"><label>€/{editing.unit === 'kg' ? 'kg' : 'pc'}</label>
              <input type="number" step="0.01" value={editing.pricePerUnit ?? 0} onChange={(e) => setEditing({ ...editing, pricePerUnit: +e.target.value })} /></div>
            <div className="field"><label>{t('admin.unit')}</label>
              <select value={editing.unit} onChange={(e) => setEditing({ ...editing, unit: e.target.value as 'kg' | 'piece' })}>
                <option value="kg">kg</option><option value="piece">piece</option>
              </select></div>
          </div>
          <div className="row">
            {variableWeight && (
              <>
                <div className="field"><label>{t('admin.avg_pack')}</label>
                  <input type="number" step="0.1" value={editing.avgPackKg ?? 0.5} onChange={(e) => setEditing({ ...editing, avgPackKg: +e.target.value })} /></div>
                <div className="field"><label>{t('admin.step')}</label>
                  <input type="number" step="0.1" value={editing.stepKg ?? 0.5} onChange={(e) => setEditing({ ...editing, stepKg: +e.target.value })} /></div>
                <div className="field"><label>{t('admin.min_order_kg')}</label>
                  <input type="number" step="0.1" value={editing.minOrderKg ?? 0.5} onChange={(e) => setEditing({ ...editing, minOrderKg: +e.target.value })} /></div>
              </>
            )}
            <div className="field"><label>{t('admin.slots')}</label>
              <select value={editing.stockStatus} onChange={(e) => setEditing({ ...editing, stockStatus: e.target.value as typeof EMPTY_PRODUCT.stockStatus })}>
                <option value="in_stock">in_stock</option><option value="low">low</option>
                <option value="cut_to_order">cut_to_order</option><option value="out">out</option>
              </select></div>
          </div>
          <div className="field">
            <label>{t('admin.variants')}</label>
            {(editing.variants ?? []).map((v, i) => (
              <div className="row" key={v.id} style={{ alignItems: 'center' }}>
                <input placeholder={t('admin.variant_name') + ' (bg)'} value={v.name.bg ?? ''}
                  onChange={(e) => setVariant(i, { name: { ...v.name, bg: e.target.value } })} />
                <input placeholder={t('admin.variant_name') + ' (en)'} value={v.name.en ?? ''}
                  onChange={(e) => setVariant(i, { name: { ...v.name, en: e.target.value } })} />
                <input type="number" step="0.01" placeholder={t('admin.variant_price')} style={{ maxWidth: 100 }}
                  value={v.pricePerUnit ?? ''}
                  onChange={(e) => setVariant(i, { pricePerUnit: e.target.value === '' ? undefined : +e.target.value })} />
                <input type="number" step="1" placeholder={t('admin.variant_stock')} style={{ maxWidth: 80 }}
                  value={v.stockQty ?? ''}
                  onChange={(e) => setVariant(i, { stockQty: e.target.value === '' ? undefined : Math.max(0, Math.round(+e.target.value)) })} />
                <label className="row" style={{ gap: '0.3rem' }}>
                  <input type="checkbox" style={{ width: 'auto' }} checked={v.available}
                    onChange={(e) => setVariant(i, { available: e.target.checked })} />
                  {t('admin.available')}
                </label>
                <button type="button" className="btn-ghost"
                  onClick={() => setEditing({ ...editing, variants: (editing.variants ?? []).filter((_, j) => j !== i) })}>✕</button>
              </div>
            ))}
            <button type="button" className="btn-secondary" style={{ alignSelf: 'flex-start' }}
              onClick={() => setEditing({
                ...editing,
                variants: [...(editing.variants ?? []), { id: crypto.randomUUID(), name: { bg: '', en: '' }, available: true }],
              })}>
              + {t('admin.add_variant')}
            </button>
          </div>
          <div className="field"><label>{t('admin.image_url')}</label>
            <input value={editing.imageUrls?.[0] ?? ''} onChange={(e) => setEditing({ ...editing, imageUrls: e.target.value ? [e.target.value] : [] })} placeholder="https://firebasestorage..." /></div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}><label>{t('product.origin')} (bg)</label>
              <input value={editing.origin?.bg ?? ''} onChange={(e) => setEditing({ ...editing, origin: { ...editing.origin, bg: e.target.value } })} /></div>
            <div className="field" style={{ flex: 1 }}><label>{t('product.origin')} (en)</label>
              <input value={editing.origin?.en ?? ''} onChange={(e) => setEditing({ ...editing, origin: { bg: editing.origin?.bg ?? '', ...editing.origin, en: e.target.value } })} /></div>
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}><label>{t('product.storage')} (bg)</label>
              <input value={editing.storageLife?.bg ?? ''} onChange={(e) => setEditing({ ...editing, storageLife: { ...editing.storageLife, bg: e.target.value } })} /></div>
            <div className="field" style={{ flex: 1 }}><label>{t('product.storage')} (en)</label>
              <input value={editing.storageLife?.en ?? ''} onChange={(e) => setEditing({ ...editing, storageLife: { bg: editing.storageLife?.bg ?? '', ...editing.storageLife, en: e.target.value } })} /></div>
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}><label>{t('product.cooking_tips')} (bg)</label>
              <input value={editing.cookingTips?.bg ?? ''} onChange={(e) => setEditing({ ...editing, cookingTips: { ...editing.cookingTips, bg: e.target.value } })} /></div>
            <div className="field" style={{ flex: 1 }}><label>{t('product.cooking_tips')} (en)</label>
              <input value={editing.cookingTips?.en ?? ''} onChange={(e) => setEditing({ ...editing, cookingTips: { bg: editing.cookingTips?.bg ?? '', ...editing.cookingTips, en: e.target.value } })} /></div>
          </div>
          <div className="field"><label>{t('product.best_for')}</label>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {BEST_FOR_TAGS.map((k) => (
                <label key={k} className="row" style={{ gap: '0.3rem' }}>
                  <input
                    type="checkbox" style={{ width: 'auto' }}
                    checked={editing.bestFor?.includes(k) ?? false}
                    onChange={(e) => setEditing({
                      ...editing,
                      bestFor: e.target.checked
                        ? [...(editing.bestFor ?? []), k]
                        : (editing.bestFor ?? []).filter((v) => v !== k),
                    })}
                  />
                  {t(`product.uses.${k}`)}
                </label>
              ))}
            </div>
          </div>
          <div className="field"><label>{t('product.allergens')}</label>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {ALLERGENS.map((k) => (
                <label key={k} className="row" style={{ gap: '0.3rem' }}>
                  <input
                    type="checkbox" style={{ width: 'auto' }}
                    checked={editing.allergens?.includes(k) ?? false}
                    onChange={(e) => setEditing({
                      ...editing,
                      allergens: e.target.checked
                        ? [...(editing.allergens ?? []), k]
                        : (editing.allergens ?? []).filter((v) => v !== k),
                    })}
                  />
                  {t(`allergen.${k}`)}
                </label>
              ))}
            </div>
          </div>
          <div className="row">
            <label className="row" style={{ gap: '0.4rem' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={editing.available ?? true} onChange={(e) => setEditing({ ...editing, available: e.target.checked })} />
              {t('admin.available')}
            </label>
            <button className="btn-primary" onClick={save}>{t('common.save')}</button>
            <button className="btn-ghost" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
          </div>
        </div>
      )}

      <table>
        <thead><tr><th>{t('admin.products')}</th><th>{t('admin.categories')}</th><th>€</th><th>{t('admin.stock')}</th><th></th></tr></thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>{p.name.bg}{!p.available && <span className="muted"> (off)</span>}</td>
              <td className="small">{categories.find((c) => c.id === p.categoryId)?.name.bg ?? '—'}</td>
              <td>{eur(p.pricePerUnit)}/{p.unit}</td>
              <td className="small">{p.stockStatus}</td>
              <td className="row">
                <button className="btn-ghost" onClick={() => setEditing({ ...p })}>{t('common.edit')}</button>
                <button className="btn-ghost" onClick={async () => { await api.deleteProduct({ id: p.id }); load(); }}>✕</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

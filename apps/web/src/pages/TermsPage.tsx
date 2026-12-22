import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import type { ShopSettings } from '@shared/index';
import brand from '@brand/brand.config';

/** General terms: trader identity, ordering/COD, delivery, withdrawal/returns. */
export default function TermsPage() {
  const { t } = useTranslation();
  const [legal, setLegal] = useState<ShopSettings['legal'] | null>(null);
  const [shopName, setShopName] = useState<string | null>(null);
  const perishable = brand.features.perishableGoods !== false;

  useEffect(() => {
    getDoc(doc(db, 'settings', 'shop')).then((s) => {
      if (!s.exists()) return;
      const d = s.data() as ShopSettings;
      setLegal(d.legal ?? null);
      setShopName(d.shopName ?? null);
    });
  }, []);

  const trader = legal?.companyName || shopName || brand.displayName;

  return (
    <div className="card stack" style={{ maxWidth: 760 }}>
      <h2>{t('terms.title')}</h2>

      <h3>{t('terms.trader_h')}</h3>
      <p>
        <strong>{trader}</strong>
        {legal?.eik && <><br />{t('terms.eik')}: {legal.eik}</>}
        {legal?.vatNo && <><br />{t('terms.vat')}: {legal.vatNo}</>}
        {legal?.address && <><br />{t('terms.address')}: {legal.address}</>}
        <br />{brand.contact.phone} · {brand.contact.email}
      </p>

      <h3>{t('terms.orders_h')}</h3>
      <p>{t('terms.orders_body')}</p>

      <h3>{t('terms.delivery_h')}</h3>
      <p>{t('terms.delivery_body')}</p>

      <h3>{t('terms.withdrawal_h')}</h3>
      <p>{t(perishable ? 'terms.withdrawal_perishable' : 'terms.withdrawal_standard')}</p>

      <h3>{t('terms.complaints_h')}</h3>
      <p>{t('terms.complaints_body', { email: brand.contact.email, phone: brand.contact.phone })}</p>
    </div>
  );
}

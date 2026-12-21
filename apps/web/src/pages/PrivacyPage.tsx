import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import brand from '@brand/brand.config';

export default function PrivacyPage() {
  const { t } = useTranslation();
  const necessaryItems = t('privacy.necessary_items', { returnObjects: true }) as string[];

  return (
    <div className="card stack" style={{ maxWidth: 760 }}>
      <h2>{t('privacy.title')}</h2>
      <p>{t('privacy.intro')}</p>

      <h3>{t('privacy.necessary_h')}</h3>
      <p>{t('privacy.necessary_body')}</p>
      <ul>
        {(Array.isArray(necessaryItems) ? necessaryItems : []).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <h3>{t('privacy.analytics_h')}</h3>
      <p>{t('privacy.analytics_body')}</p>

      <h3>{t('privacy.push_h')}</h3>
      <p>{t('privacy.push_body')}</p>

      <h3>{t('privacy.jobs_h')}</h3>
      <p>{t('privacy.jobs_body')}</p>

      <h3>{t('privacy.rights_h')}</h3>
      <p>{t('privacy.rights_body')}</p>
      <p>
        <Link to="/profile">{t('privacy.rights_link')}</Link>
      </p>

      <h3>{t('privacy.contact_h')}</h3>
      <p>{t('privacy.contact_body', { email: brand.contact.email, phone: brand.contact.phone })}</p>
    </div>
  );
}

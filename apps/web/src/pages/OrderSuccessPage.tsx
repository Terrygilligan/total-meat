import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function OrderSuccessPage() {
  const { t } = useTranslation();
  const { orderId } = useParams();
  const [params] = useSearchParams();

  return (
    <div className="card mt-3" style={{ textAlign: 'center', padding: '3rem' }}>
      <h2>{t('order.success_title')}</h2>
      <p className="muted">{t('order.success_body', { num: params.get('num') })}</p>
      <Link to={`/orders/${orderId}`} className="btn-primary" style={{ display: 'inline-block', padding: '0.7rem 1.4rem', marginTop: '1rem' }}>
        {t('order.track')}
      </Link>
    </div>
  );
}

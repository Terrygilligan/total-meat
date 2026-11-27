import { useTranslation } from 'react-i18next';
import type { OrderStatus } from '@shared/index';

export default function StatusChip({ status }: { status: OrderStatus }) {
  const { t } = useTranslation();
  return <span className={`chip chip-${status}`}>{t(`order.status.${status}`)}</span>;
}

import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import type { Permission } from '@shared/index';
import { useTranslation } from 'react-i18next';

export default function StaffRoute({ perm, children }: { perm?: Permission; children: ReactNode }) {
  const { user, loading, hasPerm, staff } = useAuth();
  const { t } = useTranslation();
  if (loading) return <p className="muted">{t('common.loading')}</p>;
  if (!user || !staff) return <Navigate to="/login" replace />;
  if (perm && !hasPerm(perm)) {
    return <div className="notice notice-err">{t('admin.no_access')}</div>;
  }
  return <>{children}</>;
}

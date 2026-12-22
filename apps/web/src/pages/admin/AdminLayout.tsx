import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import type { Permission } from '@shared/index';
import brand from '@brand/brand.config';

const ordering = brand.features.ordering !== false;

const SECTIONS: { to: string; label: string; perm?: Permission; visible?: boolean }[] = [
  { to: '/admin', label: 'admin.dashboard', perm: 'orders.view' },
  { to: '/admin/orders', label: 'admin.orders', perm: 'orders.view', visible: ordering },
  { to: '/admin/weigh', label: 'admin.weigh', perm: 'orders.weigh', visible: ordering && brand.features.variableWeight !== false },
  { to: '/admin/catalog', label: 'admin.products', perm: 'products.manage' },
  { to: '/admin/delivery', label: 'admin.slots', perm: 'slots.manage', visible: ordering },
  { to: '/admin/customers', label: 'admin.customers', perm: 'customers.view' },
  { to: '/admin/promos', label: 'admin.promos', perm: 'promos.manage', visible: ordering },
  { to: '/admin/jobs', label: 'admin.jobs', perm: 'jobs.manage' },
  { to: '/admin/staff', label: 'admin.staff', perm: 'staff.manage' },
  { to: '/admin/settings', label: 'admin.settings', perm: 'settings.manage' },
];

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'scroll', 'touchstart'] as const;

export default function AdminLayout() {
  const { t } = useTranslation();
  const { hasPerm, signOut } = useAuth();
  const nav = useNavigate();
  const lastActivity = useRef(Date.now());

  // Idle-timeout: force sign-out after `adminSessionMinutes` of no interaction.
  useEffect(() => {
    const timeoutMs = Math.max(1, brand.features.adminSessionMinutes ?? 10) * 60_000;
    const mark = () => { lastActivity.current = Date.now(); };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const timer = setInterval(async () => {
      if (Date.now() - lastActivity.current < timeoutMs) return;
      clearInterval(timer);
      sessionStorage.setItem('session_expired', '1');
      await signOut();
      nav('/login', { replace: true });
    }, 15_000);
    return () => {
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, mark));
    };
  }, [signOut, nav]);

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        {SECTIONS.filter((s) => (s.visible !== false) && (!s.perm || hasPerm(s.perm))).map((s) => (
          <NavLink key={s.to} to={s.to} end={s.to === '/admin'}>
            {t(s.label)}
          </NavLink>
        ))}
        <button
          type="button"
          className="admin-signout"
          onClick={async () => { await signOut(); nav('/', { replace: true }); }}
        >
          {t('nav.logout')}
        </button>
      </aside>
      <div className="admin-main">
        <Outlet />
      </div>
    </div>
  );
}

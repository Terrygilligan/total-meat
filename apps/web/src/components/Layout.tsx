import { Link, NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import LangToggle from './LangToggle';
import ConsentBanner from './ConsentBanner';
import { CONSENT_OPEN_EVENT } from '../lib/consent';
import brand from '@brand/brand.config';

export default function Layout() {
  const { t } = useTranslation();
  const { user, staff, signOut } = useAuth();
  const { count } = useCart();

  return (
    <>
      <header className="site-header">
        <div className="container">
          <Link to="/" className="site-logo">
            <img src="/brand/logo.svg" alt={brand.displayName} width="120" height="40" />
          </Link>
          <nav className="site-nav">
            <NavLink to="/" end>{t('nav.shop')}</NavLink>
            {brand.features.ordering !== false && (
              <NavLink to="/cart">
                {t('nav.cart')}
                {count > 0 && <span className="cart-badge">{count}</span>}
              </NavLink>
            )}
            {user && brand.features.ordering !== false && (
              <NavLink to="/orders">{t('nav.orders')}</NavLink>
            )}
            {user && <NavLink to="/profile">{t('nav.profile')}</NavLink>}
            {user && staff && <NavLink to="/admin">{t('nav.admin')}</NavLink>}
            {user ? (
              <button type="button" className="nav-btn" onClick={() => signOut()}>
                {t('nav.logout')}
              </button>
            ) : (
              <NavLink to="/login">{t('nav.login')}</NavLink>
            )}
            <LangToggle />
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="container" style={{ paddingTop: '1.5rem' }}>
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container row-between">
          <span>{brand.displayName} · {brand.serviceArea}</span>
          <span className="row">
            <Link to="/jobs">{t('footer.jobs')}</Link>
            <Link to="/privacy">{t('footer.privacy')}</Link>
            <Link to="/terms">{t('footer.terms')}</Link>
            <button
              type="button"
              className="btn-ghost small"
              onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
            >
              {t('footer.cookie_settings')}
            </button>
          </span>
          <span>{brand.contact.phone} · {brand.contact.email}</span>
        </div>
      </footer>
      <ConsentBanner />
    </>
  );
}

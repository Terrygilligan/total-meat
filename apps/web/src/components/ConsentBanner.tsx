import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import brand from '@brand/brand.config';
import {
  getConsent,
  setConsent,
  analyticsAllowed,
  loadCfBeacon,
  CONSENT_OPEN_EVENT,
} from '../lib/consent';

/**
 * ePrivacy/GDPR consent gate. Renders until the visitor makes a choice —
 * there is no dismiss-without-choice path (scroll/× are not consent).
 * Non-essential loading (Cloudflare RUM) fires only after analytics opt-in.
 */
export default function ConsentBanner() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(() => getConsent() === null);
  const [customizing, setCustomizing] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  // Apply an existing choice on mount (returning visitor who accepted).
  useEffect(() => {
    if (analyticsAllowed()) loadCfBeacon(brand.cfBeaconToken ?? '');
  }, []);

  // Footer "Cookie settings" reopens the banner for easy withdrawal.
  useEffect(() => {
    const open = () => {
      setAnalytics(getConsent()?.analytics ?? false);
      setCustomizing(true);
      setVisible(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, open);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, open);
  }, []);

  if (!visible) return null;

  const choose = (allow: boolean) => {
    setConsent(allow);
    if (allow) loadCfBeacon(brand.cfBeaconToken ?? '');
    setVisible(false);
  };

  return (
    <div className="consent-banner" role="dialog" aria-label={t('consent.title')}>
      <div className="container">
        <p className="consent-text">
          {t('consent.text')} <Link to="/privacy">{t('consent.learn_more')}</Link>
        </p>
        {customizing && (
          <div className="consent-options">
            <label className="consent-option">
              <input type="checkbox" checked disabled />
              <span>
                <strong>{t('consent.necessary')}</strong>
                <small>{t('consent.necessary_desc')}</small>
              </span>
            </label>
            <label className="consent-option">
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
              />
              <span>
                <strong>{t('consent.analytics')}</strong>
                <small>{t('consent.analytics_desc')}</small>
              </span>
            </label>
          </div>
        )}
        <div className="row consent-actions">
          {!customizing ? (
            <>
              <button type="button" className="btn-secondary" onClick={() => choose(false)}>
                {t('consent.reject')}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setCustomizing(true)}>
                {t('consent.customize')}
              </button>
              <button type="button" className="btn-secondary" onClick={() => choose(true)}>
                {t('consent.accept')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-secondary" onClick={() => choose(analytics)}>
                {t('consent.save')}
              </button>
              <button type="button" className="btn-secondary" onClick={() => choose(true)}>
                {t('consent.accept')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

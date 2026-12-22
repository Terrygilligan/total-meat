import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import type { ShopSettings } from '@shared/index';

const TEMPLATE_KEYS = [
  'order_placed', 'order_confirmed', 'order_weighing', 'order_packed',
  'order_out_for_delivery', 'order_delivered', 'order_cancelled',
];

export default function SettingsAdmin() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<Partial<ShopSettings>>({});
  const [tpl, setTpl] = useState({ id: 'order_placed', subjectBg: '', subjectEn: '', bodyBg: '', bodyEn: '' });
  const [saved, setSaved] = useState('');

  useEffect(() => {
    getDoc(doc(db, 'settings', 'shop')).then((s) => {
      if (s.exists()) setSettings(s.data() as ShopSettings);
    });
  }, []);

  const saveSettings = async () => {
    await api.updateSettings(settings as Record<string, unknown>);
    setSaved('settings');
    setTimeout(() => setSaved(''), 2000);
  };

  // Legacy docs store flat strings — treat them as Bulgarian.
  const loc = (v: unknown) => (typeof v === 'string' ? { bg: v, en: '' } : { bg: (v as Record<string, string>)?.bg ?? '', en: (v as Record<string, string>)?.en ?? '' });

  const loadTpl = async (id: string) => {
    const s = await getDoc(doc(db, 'emailTemplates', id));
    const d = s.data();
    const subj = loc(d?.subject);
    const body = loc(d?.bodyText);
    setTpl({ id, subjectBg: subj.bg, subjectEn: subj.en, bodyBg: body.bg, bodyEn: body.en });
  };

  const saveTpl = async () => {
    const pack = (bg: string, en: string) => (en ? { bg, en } : bg);
    await api.upsertEmailTemplate({
      id: tpl.id,
      subject: pack(tpl.subjectBg, tpl.subjectEn),
      bodyText: pack(tpl.bodyBg, tpl.bodyEn),
    } as Record<string, unknown>);
    setSaved('tpl');
    setTimeout(() => setSaved(''), 2000);
  };

  const field = (key: keyof ShopSettings, label: string, type = 'text') => (
    <div className="field">
      <label>{label}</label>
      <input
        type={type}
        value={(settings[key] as string | number) ?? ''}
        onChange={(e) => setSettings({ ...settings, [key]: type === 'number' ? +e.target.value : e.target.value })}
      />
    </div>
  );

  return (
    <div className="stack">
      <h2>{t('admin.settings')}</h2>
      <div className="card stack" style={{ maxWidth: 480 }}>
        {field('shopName', t('admin.shop_name'))}
        {field('phone', t('admin.phone'))}
        {field('email', t('admin.email'))}
        {field('minOrderValue', t('admin.min_order_eur'), 'number')}
        {field('orderCutoffHour', t('admin.cutoff_hour'), 'number')}
        {field('estimatedToleranceNote', t('admin.tolerance_note'))}
        <label className="row" style={{ gap: '0.4rem' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={settings.showBgnDual ?? false}
            onChange={(e) => setSettings({ ...settings, showBgnDual: e.target.checked })} />
          {t('admin.show_bgn')}
        </label>
        <label className="row" style={{ gap: '0.4rem' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={settings.phoneVerificationRequired ?? true}
            onChange={(e) => setSettings({ ...settings, phoneVerificationRequired: e.target.checked })} />
          {t('admin.require_phone')}
        </label>
        <label className="row" style={{ gap: '0.4rem' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={settings.variableWeight ?? true}
            onChange={(e) => setSettings({ ...settings, variableWeight: e.target.checked })} />
          {t('admin.variable_weight')}
        </label>
        <label className="row" style={{ gap: '0.4rem' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={settings.orderingEnabled ?? true}
            onChange={(e) => setSettings({ ...settings, orderingEnabled: e.target.checked })} />
          {t('admin.ordering_enabled')}
        </label>
        <h4 style={{ margin: '0.5rem 0 0' }}>{t('admin.legal_h')}</h4>
        {(['companyName', 'eik', 'vatNo', 'address'] as const).map((k) => (
          <div className="field" key={k}>
            <label>{t(`admin.legal_${k}`)}</label>
            <input
              value={settings.legal?.[k] ?? ''}
              onChange={(e) =>
                setSettings({ ...settings, legal: { ...settings.legal, [k]: e.target.value } })
              }
            />
          </div>
        ))}
        <button className="btn-primary" onClick={saveSettings}>{t('common.save')}</button>
        {saved === 'settings' && <div className="notice notice-ok">✓</div>}
      </div>

      <div className="card stack">
        <h3>{t('admin.templates')}</h3>
        <div className="row">
          <select value={tpl.id} onChange={(e) => loadTpl(e.target.value)} style={{ maxWidth: 260 }}>
            {TEMPLATE_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>
        <div className="field"><label>{t('admin.subject')} (BG)</label>
          <input value={tpl.subjectBg} onChange={(e) => setTpl({ ...tpl, subjectBg: e.target.value })} /></div>
        <div className="field"><label>{t('admin.subject')} (EN)</label>
          <input value={tpl.subjectEn} onChange={(e) => setTpl({ ...tpl, subjectEn: e.target.value })} /></div>
        <div className="field"><label>{t('admin.body_text')} (BG)</label>
          <textarea rows={4} value={tpl.bodyBg} onChange={(e) => setTpl({ ...tpl, bodyBg: e.target.value })} /></div>
        <div className="field"><label>{t('admin.body_text')} (EN)</label>
          <textarea rows={4} value={tpl.bodyEn} onChange={(e) => setTpl({ ...tpl, bodyEn: e.target.value })} /></div>
        <button className="btn-primary" onClick={saveTpl} style={{ alignSelf: 'flex-start' }}>{t('common.save')}</button>
        {saved === 'tpl' && <div className="notice notice-ok">✓</div>}
      </div>
    </div>
  );
}

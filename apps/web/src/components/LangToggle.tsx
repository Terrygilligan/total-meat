import { useTranslation } from 'react-i18next';
import brand from '@brand/brand.config';

export default function LangToggle() {
  const { i18n } = useTranslation();
  if (brand.locales.length < 2) return null;
  return (
    <span className="lang-toggle">
      {brand.locales.map((l) => (
        <button
          key={l}
          type="button"
          className={i18n.language === l ? 'active' : ''}
          onClick={() => i18n.changeLanguage(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </span>
  );
}

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import brand from '@brand/brand.config';

// Bundle all locale jsons under the active brand at build time.
const modules = import.meta.glob<Record<string, unknown>>('@brand/i18n/*.json', {
  eager: true,
  import: 'default',
});

const resources: Record<string, { translation: Record<string, unknown> }> = {};
for (const [file, data] of Object.entries(modules)) {
  const locale = file.match(/i18n\/(.+)\.json$/)?.[1];
  if (locale) resources[locale] = { translation: data };
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    lng: brand.defaultLocale,
    fallbackLng: 'en',
    supportedLngs: brand.locales,
    interpolation: { escapeValue: false },
  });

export default i18n;

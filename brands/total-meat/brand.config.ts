import data from './brand.json';

/** Typed brand shape — data lives in brand.json (read by vite.config too). */
export interface BrandConfig {
  brandId: string;
  displayName: string;
  tagline: Record<string, string>;
  defaultLocale: string;
  locales: string[];
  currency: 'EUR';
  showBgnDual: boolean;
  serviceArea: string;
  contact: { phone: string; email: string };
  features: {
    loyalty: boolean;
    promos: boolean;
    phoneVerification: boolean;
    guestCheckout: boolean;
    /** Idle minutes before an admin session is force-signed-out. */
    adminSessionMinutes: number;
  };
  pwa: { themeColor: string; backgroundColor: string; shortName: string };
  firebaseProjectId: string;
}

const brand: BrandConfig = data as BrandConfig;
export default brand;

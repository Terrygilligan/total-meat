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
    /** Show the pork-cuts diagram in the home hero (default true). */
    cutsDiagram?: boolean;
    /** Offer click & collect at pickup points (default false). */
    pickup?: boolean;
    /** Show the store locator map on the home page (default false). */
    storeLocator?: boolean;
  };
  /** Optional rich hero: photo card + stats strip instead of the diagram. */
  hero?: {
    kicker?: Record<string, string>;
    cta?: Record<string, string>;
    image?: string;
    caption?: Record<string, string>;
    stats?: { value: string; label: Record<string, string> }[];
  };
  pwa: { themeColor: string; backgroundColor: string; shortName: string };
  firebaseProjectId: string;
  /** Cloudflare RUM beacon token — injected into index.html when set. */
  cfBeaconToken?: string;
}

const brand: BrandConfig = data as BrandConfig;
export default brand;

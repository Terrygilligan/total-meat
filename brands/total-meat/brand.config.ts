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
    /**
     * Weighed-goods pipeline: weigh-in admin, 'weighing' status, weight
     * fields on products, estimate/actual totals (default true). Fixed-price
     * brands set false — orders skip weighing and totals auto-fill.
     */
    variableWeight?: boolean;
    /**
     * Perishables are exempt from the 14-day withdrawal right (default true).
     * Non-food brands set false → /terms + checkout show returns/withdrawal.
     */
    perishableGoods?: boolean;
    /**
     * Ordering pipeline on (default true). false = catalog-only brand (menus,
     * brochures): cart/checkout/orders hidden, admin ordering nav hidden;
     * pair with settings/shop.orderingEnabled=false for server-side rejection.
     */
    ordering?: boolean;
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

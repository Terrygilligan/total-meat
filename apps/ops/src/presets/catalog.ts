// The signup cafeteria — all 13 committed presets.
// Keep in sync with ops/functions/src/callables/draft.ts PRESET_IDS and the
// presets/<slug>/ folders. `brandJson.features` + `settings` are sent as
// `spec` on startProvisioning — the provisioner merges them over
// brands/_template (settings twins keep server-side checks consistent).
export type PresetMode = 'shop' | 'catalog' | 'booking';

export interface Preset {
  slug: string;
  name: string;
  blurb: string;
  mode: PresetMode;
  seeded: boolean; // has seed.catalog.json → the trial shop arrives stocked
  brandJson: {
    features: Record<string, boolean | number>;
  };
  settings: {
    orderingEnabled: boolean;
    variableWeight: boolean;
  };
}

const catalogFlags = {
  ordering: false,
  variableWeight: false,
  perishableGoods: false,
  cutsDiagram: false,
};
const catalogSettings = { orderingEnabled: false, variableWeight: false };

const shopFlags = (variableWeight: boolean, perishableGoods: boolean) => ({
  ordering: true,
  variableWeight,
  perishableGoods,
  cutsDiagram: false,
});
const shopSettings = (variableWeight: boolean) => ({
  orderingEnabled: true,
  variableWeight,
});

// Booking = services as orderable items (appointment/visit flow). Trades use
// the weighed-goods flow as estimate→final-invoice (variableWeight: true);
// fixed-price services (salon, fitness, dental) keep it off.
const bookingFlags = (estimateFlow: boolean) => ({
  ordering: true,
  variableWeight: estimateFlow,
  perishableGoods: false,
  cutsDiagram: false,
});
const bookingSettings = (estimateFlow: boolean) => ({
  orderingEnabled: true,
  variableWeight: estimateFlow,
});

export const PRESETS: Preset[] = [
  {
    slug: 'restaurant-menu',
    name: 'Градска Къща — restaurant menu',
    blurb: 'Catalog mode, allergen chips, category pills — EU FIC-compliant menu.',
    mode: 'catalog',
    seeded: true,
    brandJson: { features: catalogFlags },
    settings: catalogSettings,
  },
  {
    slug: 'trades-service',
    name: 'Майстор Плюс — trades & services',
    blurb: 'Booking + estimates, coverage areas, от XX € pricing.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(true) },
    settings: bookingSettings(true),
  },
  {
    slug: 'retail-bee',
    name: 'Медена Ската — fixed-price retail',
    blurb: 'Ordering on, jar-size variants, pickup point.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(false, false) },
    settings: shopSettings(false),
  },
  {
    slug: 'collectibles',
    name: 'Фила-Колект — collectibles',
    blurb: 'Ordering on, condition/grade badges as variants.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(false, false) },
    settings: shopSettings(false),
  },
  {
    slug: 'bakery',
    name: 'Златна Кора — bakery',
    blurb: 'Order-for-tomorrow flow, freshness strip, category pills.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(false, true) },
    settings: shopSettings(false),
  },
  {
    slug: 'beauty-salon',
    name: 'Салон Елеганс — beauty salon',
    blurb: 'Booking-first, weekly slot calendar, services with duration+price.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'farm-produce',
    name: 'Зелена Нива — farm produce',
    blurb: 'Seasonal box cards, delivery days, weighed goods.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(true, true) },
    settings: shopSettings(true),
  },
  {
    slug: 'estate-residential',
    name: 'ДомВек — estate agency, residential',
    blurb: 'Locality/type/price search, listing grid with badges.',
    mode: 'catalog',
    seeded: false,
    brandJson: { features: catalogFlags },
    settings: catalogSettings,
  },
  {
    slug: 'estate-lettings',
    name: 'РентМастер — estate agency, lettings',
    blurb: 'Landlord dashboard feel, €-tier management plans.',
    mode: 'catalog',
    seeded: false,
    brandJson: { features: catalogFlags },
    settings: catalogSettings,
  },
  {
    slug: 'estate-premium',
    name: 'Престиж Естейтс — estate agency, premium',
    blurb: 'Midnight navy + electric blue, dark hero, new-development cards.',
    mode: 'catalog',
    seeded: false,
    brandJson: { features: catalogFlags },
    settings: catalogSettings,
  },
  {
    slug: 'florist',
    name: 'Цветя Розалия — florist',
    blurb: 'Same-day delivery banner, occasion chips, bouquet order flow.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(false, true) },
    settings: shopSettings(false),
  },
  {
    slug: 'fitness-studio',
    name: 'Студио Пулс — fitness studio',
    blurb: 'Class formats, weekly schedule, membership tiers.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'barber',
    name: 'Барбер Класик — barbershop',
    blurb: 'Booking-first, price list with durations, weekly free slots.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'patisserie',
    name: 'Сладкарница Макарон — patisserie',
    blurb: 'Vitrine grid, custom-cake order card, occasion chips.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(false, true) },
    settings: shopSettings(false),
  },
  {
    slug: 'garage',
    name: 'АвтоСервиз Мастер — auto garage',
    blurb: 'Booking + от XX € diagnostics, weekly free slots, trust strip.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(true) },
    settings: bookingSettings(true),
  },
  {
    slug: 'welder',
    name: 'МеталАрт Заварки — welder',
    blurb: 'Quote-request flow, от XX € services, portfolio, process steps.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(true) },
    settings: bookingSettings(true),
  },
  {
    slug: 'courier',
    name: 'ДоставиБГ — courier service',
    blurb: 'Fixed price tiers, tracking widget, business accounts.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'taxi',
    name: 'ТрансферПро — long-distance taxi',
    blurb: 'Fixed route prices, airport transfers, booking form.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'cleaning',
    name: 'Блясък и Ред — cleaning service',
    blurb: 'Home-size pricing, weekly slots, subscription strip.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'dogwalker',
    name: 'Лапи на Разходка — dog walker',
    blurb: 'Walk tiers, recurring-day schedule, GPS reports.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'dental-clinic',
    name: 'Дентал Кер — dental clinic',
    blurb: 'Clinical teal/blue, transparent price list, book-appointment card.',
    mode: 'booking',
    seeded: false,
    brandJson: { features: bookingFlags(false) },
    settings: bookingSettings(false),
  },
  {
    slug: 'guest-house',
    name: 'Вила Слънчев Бряг — guest house',
    blurb: 'Room cards with лв/нощ, availability calendar, amenity chips.',
    mode: 'catalog',
    seeded: false,
    brandJson: { features: catalogFlags },
    settings: catalogSettings,
  },
  {
    slug: 'coffee-roastery',
    name: 'Кафе Ростерия Аромат — coffee roastery',
    blurb: 'Origin cards with tasting notes, subscription strip, brew guide.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(false, false) },
    settings: shopSettings(false),
  },
  {
    slug: 'greengrocer',
    name: 'Зеленчукова Борса — greengrocer',
    blurb: 'Per-kg produce grid, seasonal strip, delivery slots, weighed goods.',
    mode: 'shop',
    seeded: false,
    brandJson: { features: shopFlags(true, true) },
    settings: shopSettings(true),
  },
];

export const presetById = (slug: string | null): Preset | undefined =>
  PRESETS.find((p) => p.slug === slug);

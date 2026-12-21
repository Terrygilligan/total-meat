export interface ConsentState {
  v: 1;
  analytics: boolean;
  updatedAt: string;
}

const KEY = 'tm_consent_v1';

export function getConsent(): ConsentState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentState;
    return parsed?.v === 1 ? parsed : null;
  } catch {
    return null;
  }
}

export function setConsent(analytics: boolean): ConsentState {
  const state: ConsentState = { v: 1, analytics, updatedAt: new Date().toISOString() };
  localStorage.setItem(KEY, JSON.stringify(state));
  return state;
}

export function analyticsAllowed(): boolean {
  return getConsent()?.analytics === true;
}

/** Footer "Cookie settings" dispatches this to reopen the banner. */
export const CONSENT_OPEN_EVENT = 'tm:consent-open';

let beaconLoaded = false;

/** Injects the Cloudflare RUM beacon once — call only after analytics consent. */
export function loadCfBeacon(token: string): void {
  if (beaconLoaded || !token) return;
  beaconLoaded = true;
  const s = document.createElement('script');
  s.defer = true;
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.setAttribute('data-cf-beacon', JSON.stringify({ token }));
  document.body.appendChild(s);
}

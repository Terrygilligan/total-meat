import { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';
import { app } from './firebase';
import { api } from './api';
import { firebaseConfig } from '@brand/firebase';

/**
 * Registers for order-status push. Opt-in: the browser permission prompt
 * fires on first call (after sign-in). No-ops cleanly when the brand has no
 * vapidKey configured, when unsupported, or when permission is denied.
 */
export async function initPush() {
  try {
    const vapidKey = (firebaseConfig as { vapidKey?: string }).vapidKey;
    if (!vapidKey || !(await isSupported())) return;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    const registration = await navigator.serviceWorker.register(
      `/firebase-messaging-sw.js?config=${encodeURIComponent(JSON.stringify(firebaseConfig))}`,
    );
    const messaging = getMessaging(app);
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
    if (token) await api.saveFcmToken({ token });

    onMessage(messaging, (payload) => {
      const n = payload.notification ?? {};
      new Notification(n.title ?? '', { body: n.body });
    });
  } catch {
    // Push is best-effort — never block the app on it.
  }
}

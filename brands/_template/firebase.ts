/**
 * Firebase web SDK config — REPLACE with the brand's own project config
 * (Firebase console → project → web app). Public by design, not a secret.
 * On localhost the app connects to the emulators regardless of these values.
 */
export const firebaseConfig = {
  projectId: 'your-project-id',
  appId: '',
  storageBucket: 'your-project-id.firebasestorage.app',
  apiKey: '',
  authDomain: 'your-project-id.firebaseapp.com',
  messagingSenderId: '',
  // FCM Web Push certificate (console → Cloud Messaging → Web configuration).
  // Empty string = order-status push stays off.
  vapidKey: '',
};

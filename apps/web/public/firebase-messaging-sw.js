// Firebase Cloud Messaging background handler.
// Registered separately from the PWA service worker (workbox generateSW keeps its own).
// The firebase config is passed in via the registration URL query (?config=<json>)
// because public/ files are static — the brand config lives in the bundle, not here.
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

const params = new URL(self.location.href).searchParams;
const config = JSON.parse(decodeURIComponent(params.get('config') || '{}'));
firebase.initializeApp(config);

const messaging = firebase.messaging();
messaging.onBackgroundMessage((payload) => {
  const n = payload.notification || {};
  self.registration.showNotification(n.title || '', {
    body: n.body || '',
    icon: '/brand/logo.svg',
    badge: '/brand/logo.svg',
    data: { url: n.click_action || '/' },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(clients.openWindow(url));
});

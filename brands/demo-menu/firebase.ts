/**
 * Firebase web SDK config — TEMPORARY: reuses the total-meat project until a
 * dedicated `goliamo-vranovo` project is provisioned (phase C). On localhost
 * the app talks to the emulators regardless; replace before real deploy.
 */
export const firebaseConfig = {
  projectId: 'total-meat',
  appId: '1:729269065760:web:cb122fdb0d4618b9dd0445',
  storageBucket: 'total-meat.firebasestorage.app',
  apiKey: 'AIzaSyDXRhK3Vd1L9YqK9Eb0DaTSibyEH5xBbNQ',
  authDomain: 'total-meat.firebaseapp.com',
  messagingSenderId: '729269065760',
  measurementId: 'G-HB0SVG4QJ4',
  vapidKey: '',
};

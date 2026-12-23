import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import type { Functions } from 'firebase/functions';

// platform-ops-tm web SDK config — public by design, NOT a secret
// (same contract as brands/<brand>/firebase.ts on the storefronts).
const firebaseConfig = {
  projectId: 'platform-ops-tm',
  appId: '1:866614126936:web:42412228db66c7b45e1d2d',
  storageBucket: 'platform-ops-tm.firebasestorage.app',
  apiKey: 'AIzaSyDAPDp3EeEt-WdeDY4aDKUJrLjiayaXXjg',
  authDomain: 'platform-ops-tm.firebaseapp.com',
  messagingSenderId: '866614126936',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Functions SDK is lazy — nothing calls a callable at boot.
let _functions: Functions | null = null;
export async function getFunctionsInstance() {
  if (!_functions) {
    const { getFunctions, connectFunctionsEmulator } = await import('firebase/functions');
    _functions = getFunctions(app, 'europe-west3');
    if (onLocalhost && import.meta.env.VITE_USE_EMULATORS !== 'false') {
      connectFunctionsEmulator(_functions, 'localhost', 5101);
    }
  }
  return _functions;
}

const onLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
if (onLocalhost && import.meta.env.VITE_USE_EMULATORS !== 'false') {
  // ops emulators run on non-colliding ports (ops/firebase.json emulators block)
  connectAuthEmulator(auth, 'http://localhost:9100', { disableWarnings: true });
  connectFirestoreEmulator(db, 'localhost', 8180);
}

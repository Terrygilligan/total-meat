import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';
import type { Functions } from 'firebase/functions';
import { firebaseConfig } from '@brand/firebase';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Functions/Storage are lazy — nothing needs them at boot (callables are only
// invoked from checkout/admin), and eager SDK imports bloat the main chunk.
let _functions: Functions | null = null;
export async function getFunctionsInstance() {
  if (!_functions) {
    const { getFunctions, connectFunctionsEmulator } = await import('firebase/functions');
    _functions = getFunctions(app, 'europe-west3');
    if (onLocalhost && import.meta.env.VITE_USE_EMULATORS !== 'false') {
      connectFunctionsEmulator(_functions, 'localhost', 5001);
    }
  }
  return _functions;
}

let _storage: FirebaseStorage | null = null;
export async function getStorageInstance() {
  if (!_storage) {
    const { getStorage, connectStorageEmulator } = await import('firebase/storage');
    _storage = getStorage(app);
    if (onLocalhost && import.meta.env.VITE_USE_EMULATORS !== 'false') {
      connectStorageEmulator(_storage, 'localhost', 9199);
    }
  }
  return _storage;
}

const onLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
if (onLocalhost && import.meta.env.VITE_USE_EMULATORS !== 'false') {
  connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, 'localhost', 8080);
}

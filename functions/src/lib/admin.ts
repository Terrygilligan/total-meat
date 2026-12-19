import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

initializeApp();

export const db = getFirestore();
export const REGION = 'europe-west3';
export { FieldValue };

export const nowIso = () => new Date().toISOString();

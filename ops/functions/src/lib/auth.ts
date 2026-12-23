// Shared auth gate for ops callables: signed-in AND email_verified.
import { HttpsError } from 'firebase-functions/v2/https';

export function requireVerified(request: {
  auth?: { uid?: string; token?: Record<string, unknown> };
}): string {
  const auth = request.auth;
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'sign in first');
  if (auth.token?.email_verified !== true)
    throw new HttpsError('failed-precondition', 'verify your email first');
  return auth.uid;
}

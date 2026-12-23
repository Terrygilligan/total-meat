import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { auth } from '../lib/firebase';

interface AuthState {
  user: User | null;
  loading: boolean;
  verified: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  sendVerification: () => Promise<void>;
  reloadUser: () => Promise<boolean>; // returns fresh emailVerified
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => onAuthStateChanged(auth, (u) => { setUser(u); setLoading(false); }), []);

  const value: AuthState = {
    user,
    loading,
    verified: !!user?.emailVerified,
    signIn: async (email, password) => {
      await signInWithEmailAndPassword(auth, email, password);
    },
    register: async (email, password) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await sendEmailVerification(cred.user);
    },
    sendVerification: async () => {
      if (!auth.currentUser) throw new Error('not signed in');
      await sendEmailVerification(auth.currentUser);
    },
    reloadUser: async () => {
      if (!auth.currentUser) return false;
      await auth.currentUser.reload();
      // Force-refresh the ID token — callables check the email_verified
      // claim, which stays stale until the token rotates.
      await auth.currentUser.getIdToken(true);
      setUser({ ...auth.currentUser });
      return auth.currentUser.emailVerified;
    },
    signOut: () => fbSignOut(auth),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

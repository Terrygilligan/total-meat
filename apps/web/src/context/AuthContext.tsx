import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as fbSignOut,
  type User,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { StaffMember, Permission } from '@shared/index';

interface AuthState {
  user: User | null;
  loading: boolean;
  staff: StaffMember | null;
  hasPerm: (p: Permission | 'owner') => boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<UserCredential>;
  sendVerification: () => Promise<void>;
  reloadUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [staff, setStaff] = useState<StaffMember | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setStaff(null);
      if (u) {
        // The staff read can fire before Firestore's auth token propagates
        // after sign-in (rules see anonymous → denied). Retry once, then give
        // up quietly — a missed read just hides the admin tab for this load.
        let snap;
        try {
          snap = await getDoc(doc(db, 'staff', u.uid));
        } catch {
          await new Promise((r) => setTimeout(r, 800));
          snap = await getDoc(doc(db, 'staff', u.uid)).catch(() => null);
        }
        // Guard: only apply if this auth state is still current — a slow read
        // must not grant the admin tab after sign-out / account switch.
        if (snap && auth.currentUser?.uid === u.uid && snap.exists() && snap.data().active) {
          setStaff({ uid: snap.id, ...snap.data() } as StaffMember);
        }
        // Order-status push — opt-in browser prompt, no-op without a vapidKey.
        // Dynamic import keeps firebase/messaging + api.ts out of the main chunk.
        if (auth.currentUser?.uid === u.uid) {
          void import('../lib/messaging').then((m) => m.initPush());
        }
      }
      setLoading(false);
    });
  }, []);

  const hasPerm = (p: Permission | 'owner') =>
    !!staff &&
    (staff.permissions.includes(p as Permission) ||
      staff.permissions.includes('owner'));

  return (
    <Ctx.Provider
      value={{
        user,
        loading,
        staff,
        hasPerm,
        signIn: async (email, password) => {
          await signInWithEmailAndPassword(auth, email, password);
        },
        register: async (email, password) => {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          await sendEmailVerification(cred.user);
        },
        signInWithGoogle: () => signInWithPopup(auth, new GoogleAuthProvider()),
        sendVerification: async () => {
          if (auth.currentUser) await sendEmailVerification(auth.currentUser);
        },
        reloadUser: async () => {
          await auth.currentUser?.reload();
          setUser(auth.currentUser);
        },
        signOut: () => fbSignOut(auth),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth outside provider');
  return ctx;
}

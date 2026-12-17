'use client';

import React, { createContext, useContext, useEffect, useLayoutEffect, useState, ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  AuthError,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';

/** Display fields of the last signed-in user, kept on this device. While Firebase
    is still restoring the session after a reload, the UI shows this profile
    instead of a sign-in button or an empty placeholder. */
export interface CachedProfile {
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

const PROFILE_HINT = 'dl_auth_profile';

/* Read the hint before the first paint on the client, with a server fallback */
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  /** Profile from the last session on this device; null once Firebase says signed out */
  cachedProfile: CachedProfile | null;
  signInWithGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  error: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser]       = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [cachedProfile, setCachedProfile] = useState<CachedProfile | null>(null);

  useIsoLayoutEffect(() => {
    try {
      const raw = localStorage.getItem(PROFILE_HINT);
      if (raw) setCachedProfile(JSON.parse(raw));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      try {
        if (u) {
          const p: CachedProfile = { displayName: u.displayName, email: u.email, photoURL: u.photoURL };
          localStorage.setItem(PROFILE_HINT, JSON.stringify(p));
          setCachedProfile(p);
        } else {
          localStorage.removeItem(PROFILE_HINT);
          setCachedProfile(null);
        }
      } catch { /* ignore */ }
    });
    return unsub;
  }, []);

  const handleAuthError = (e: unknown) => {
    const code = (e as AuthError)?.code ?? '';
    const msgs: Record<string, string> = {
      'auth/user-not-found':       'Kein Konto mit dieser E-Mail gefunden.',
      'auth/wrong-password':       'Falsches Passwort.',
      'auth/email-already-in-use': 'Diese E-Mail ist bereits registriert.',
      'auth/weak-password':        'Passwort muss mindestens 6 Zeichen haben.',
      'auth/invalid-email':        'Ungültige E-Mail-Adresse.',
      'auth/popup-closed-by-user': 'Anmeldung abgebrochen.',
      'auth/too-many-requests':    'Zu viele Versuche. Bitte warte kurz.',
    };
    setError(msgs[code] ?? 'Fehler bei der Anmeldung. Bitte versuche es erneut.');
  };

  const signInWithGoogle = async () => {
    setError(null);
    if (Capacitor.isNativePlatform()) {
      // Use the native Google Sign-In flow (avoids the WebView OAuth-popup
      // dead end), then hand the resulting credential to the Firebase JS SDK
      // so `auth` / `onAuthStateChanged` work the same as on web.
      try {
        const result = await FirebaseAuthentication.signInWithGoogle();
        const idToken = result.credential?.idToken;
        if (!idToken) throw new Error('auth/no-id-token');
        const credential = GoogleAuthProvider.credential(idToken, result.credential?.accessToken);
        await signInWithCredential(auth, credential);
      } catch (e) { handleAuthError(e); }
      return;
    }
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (e) { handleAuthError(e); }
  };

  const signInEmail = async (email: string, password: string) => {
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (e) { handleAuthError(e); }
  };

  const registerEmail = async (email: string, password: string) => {
    setError(null);
    try {
      await createUserWithEmailAndPassword(auth, email, password);
    } catch (e) { handleAuthError(e); }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  return (
    <AuthContext.Provider value={{
      user, loading, cachedProfile, signInWithGoogle, signInEmail, registerEmail, signOut,
      error, clearError: () => setError(null),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

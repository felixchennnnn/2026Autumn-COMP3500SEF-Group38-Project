import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import type { Role } from '@wms/shared';
import { auth } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useI18n } from '../../i18n/LanguageProvider';

interface AuthContextValue {
  user: User | null;
  role: Role | null;
  loading: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const syncRole = useCallback(async (nextUser: User) => {
    const result = await callFunction<Record<string, never>, { role: Role }>(
      'syncMyRole',
      {},
    );
    const token = await nextUser.getIdTokenResult(true);
    setRole((token.claims.role as Role | undefined) ?? result.role);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setError(null);
      if (!nextUser) {
        setRole(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        await syncRole(nextUser);
      } catch (cause) {
        setRole(null);
        setError(cause instanceof Error ? cause.message : tRef.current('login.roleFailed'));
      } finally {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [syncRole]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    await signInWithPopup(auth, new GoogleAuthProvider());
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setError(null);
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const refreshRole = useCallback(async () => {
    if (!user) return;
    await syncRole(user);
  }, [syncRole, user]);

  const value = useMemo(
    () => ({
      user,
      role,
      loading,
      error,
      signInWithGoogle,
      signInWithEmail,
      signOut,
      refreshRole,
    }),
    [user, role, loading, error, signInWithGoogle, signInWithEmail, signOut, refreshRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

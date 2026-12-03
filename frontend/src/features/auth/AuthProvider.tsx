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
import { isRole, type Role } from '@wms/shared';
import { auth } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useI18n } from '../../i18n/LanguageProvider';

export type AuthErrorKind =
  | 'EMAIL_NOT_ALLOWED'
  | 'EMAIL_NOT_VERIFIED'
  | 'ROLE_NOT_ASSIGNED'
  | 'ROLE_SYNC_FAILED';

interface AuthContextValue {
  user: User | null;
  /** Active role used for routing and Firestore/callable authorization. */
  role: Role | null;
  /** Every role this account may switch between (multi-role login). */
  roles: Role[];
  companyId: string | null;
  companyName: string | null;
  loading: boolean;
  error: string | null;
  /** Classified role-sync failure so the login page can guide the user. */
  errorKind: AuthErrorKind | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  switchRole: (role: Role) => Promise<void>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeRoles(value: unknown): Role[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((item): item is Role => isRole(item))));
}

/** Read the domain reason/code from a FunctionsError details payload. */
function errorReason(cause: unknown): string | null {
  const details = (cause as { details?: unknown } | null)?.details;
  const candidates = Array.isArray(details) ? details : [details];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    const value = candidate as { reason?: unknown; code?: unknown };
    if (typeof value.reason === 'string') return value.reason;
    if (typeof value.code === 'string') return value.code;
  }
  return null;
}

function companyFromClaims(
  claims: Record<string, unknown>,
  result?: { companyId?: string | null; companyName?: string | null },
): { companyId: string | null; companyName: string | null } {
  const claimId = typeof claims.companyId === 'string' ? claims.companyId : null;
  const claimName = typeof claims.companyName === 'string' ? claims.companyName : null;
  return {
    companyId: claimId ?? result?.companyId ?? null,
    companyName: claimName ?? result?.companyName ?? null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<AuthErrorKind | null>(null);

  const syncRole = useCallback(async (nextUser: User) => {
    const result = await callFunction<
      Record<string, never>,
      {
        role: Role;
        roles?: Role[];
        companyId?: string | null;
        companyName?: string | null;
      }
    >('syncMyRole', {});
    const token = await nextUser.getIdTokenResult(true);
    const activeRole = isRole(token.claims.role) ? token.claims.role : result.role;
    const tokenRoles = sanitizeRoles(token.claims.roles);
    const available = tokenRoles.length > 0 ? tokenRoles : sanitizeRoles(result.roles);
    const company = companyFromClaims(
      token.claims as Record<string, unknown>,
      result,
    );
    setRole(activeRole);
    setRoles(available.includes(activeRole) ? available : [activeRole]);
    setCompanyId(company.companyId);
    setCompanyName(company.companyName);
    setError(null);
    setErrorKind(null);
  }, []);

  const handleSyncError = useCallback((cause: unknown) => {
    const reason = errorReason(cause);
    const kind: AuthErrorKind =
      reason === 'EMAIL_NOT_ALLOWED'
        ? 'EMAIL_NOT_ALLOWED'
        : reason === 'EMAIL_NOT_VERIFIED'
          ? 'EMAIL_NOT_VERIFIED'
          : reason === 'ROLE_NOT_ASSIGNED'
            ? 'ROLE_NOT_ASSIGNED'
            : 'ROLE_SYNC_FAILED';
    setRole(null);
    setRoles([]);
    setCompanyId(null);
    setCompanyName(null);
    setErrorKind(kind);
    setError(
      kind === 'EMAIL_NOT_ALLOWED'
        ? tRef.current('login.notAllowed.title')
        : kind === 'EMAIL_NOT_VERIFIED'
          ? tRef.current('login.emailNotVerified.title')
          : kind === 'ROLE_NOT_ASSIGNED'
            ? tRef.current('login.noRole.title')
            : cause instanceof Error
              ? cause.message
              : tRef.current('login.roleFailed'),
    );
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setError(null);
      setErrorKind(null);
      if (!nextUser) {
        setRole(null);
        setRoles([]);
        setCompanyId(null);
        setCompanyName(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        await syncRole(nextUser);
      } catch (cause) {
        handleSyncError(cause);
      } finally {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [handleSyncError, syncRole]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setErrorKind(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setError(null);
    setErrorKind(null);
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setError(null);
    setErrorKind(null);
  }, []);

  const switchRole = useCallback(
    async (nextRole: Role) => {
      if (!user) throw new Error('not signed in');
      const result = await callFunction<
        { role: Role },
        {
          role: Role;
          roles?: Role[];
          companyId?: string | null;
          companyName?: string | null;
        }
      >('selectMyRole', { role: nextRole });
      // The active role lives on the ID token; force a refresh before routing.
      const token = await user.getIdTokenResult(true);
      setRole(result.role);
      const available = sanitizeRoles(result.roles);
      if (available.length > 0) {
        setRoles(available.includes(result.role) ? available : [result.role]);
      }
      const company = companyFromClaims(
        token.claims as Record<string, unknown>,
        result,
      );
      setCompanyId(company.companyId);
      setCompanyName(company.companyName);
      setError(null);
      setErrorKind(null);
    },
    [user],
  );

  const refreshRole = useCallback(async () => {
    if (!user) return;
    try {
      await syncRole(user);
    } catch (cause) {
      handleSyncError(cause);
    }
  }, [handleSyncError, syncRole, user]);

  const value = useMemo(
    () => ({
      user,
      role,
      roles,
      companyId,
      companyName,
      loading,
      error,
      errorKind,
      signInWithGoogle,
      signInWithEmail,
      signOut,
      switchRole,
      refreshRole,
    }),
    [
      user,
      role,
      roles,
      companyId,
      companyName,
      loading,
      error,
      errorKind,
      signInWithGoogle,
      signInWithEmail,
      signOut,
      switchRole,
      refreshRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

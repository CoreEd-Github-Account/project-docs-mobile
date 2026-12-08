import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import * as SecureStore from 'expo-secure-store';
import { authenticate, validateSession, type AuthInput, type AuthSession } from '@/lib/auth';

type AuthContextValue = {
  session: AuthSession | null;
  isInitializing: boolean;
  restoreFailed: boolean;
  retryRestore: () => Promise<boolean>;
  signIn: (input: AuthInput, rememberMe?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);
const savedTokenKey = 'template-studio.auth-token.v1';

async function readSavedSession(): Promise<{ session: AuthSession | null; failed: boolean }> {
  try {
    const token = await SecureStore.getItemAsync(savedTokenKey);
    if (!token) return { session: null, failed: false };
    const session = await validateSession(token);
    if (!session) {
      await SecureStore.deleteItemAsync(savedTokenKey);
      return { session: null, failed: false };
    }
    return { session, failed: false };
  } catch {
    // A network or storage error must not erase a token that may still be valid.
    return { session: null, failed: true };
  }
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [restoreFailed, setRestoreFailed] = useState(false);

  const restoreSavedSession = useCallback(async () => {
    const result = await readSavedSession();
    setSession(result.session);
    setRestoreFailed(result.failed);
    return result.session !== null;
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      const result = await readSavedSession();
      if (!active) return;
      setSession(result.session);
      setRestoreFailed(result.failed);
      setIsInitializing(false);
    }
    void initialize();
    return () => { active = false; };
  }, []);

  const signIn = useCallback(async (input: AuthInput, rememberMe = false) => {
    const nextSession = await authenticate(input);
    if (rememberMe) {
      try { await SecureStore.setItemAsync(savedTokenKey, nextSession.token); }
      catch { throw new Error('Could not securely save your session. Try again or turn off Remember Me.'); }
    } else {
      try { await SecureStore.deleteItemAsync(savedTokenKey); }
      catch { throw new Error('Could not clear the saved session. Please try again.'); }
    }
    setRestoreFailed(false);
    setSession(nextSession);
  }, []);

  const signOut = useCallback(async () => {
    setSession(null);
    setRestoreFailed(false);
    await SecureStore.deleteItemAsync(savedTokenKey);
  }, []);

  return (
    <AuthContext.Provider value={{
      session, isInitializing, restoreFailed, retryRestore: restoreSavedSession, signIn, signOut,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be inside AuthProvider');
  return context;
}

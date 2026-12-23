import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase";
import type { AppRole, UserContext } from "@/types/database";

interface AuthState {
  session: Session | null;
  user: User | null;
  context: UserContext | null;
  loading: boolean;
  signInWithIdentifier: (identifier: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshContext: () => Promise<void>;
  hasRole: (...roles: AppRole[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [context, setContext] = useState<UserContext | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadContext() {
    const { data, error } = await supabase.rpc("get_my_context");
    if (!error && data) {
      setContext(data as UserContext);
    } else {
      setContext(null);
    }
  }

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) {
        await loadContext();
      }
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        await loadContext();
      } else {
        setContext(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signInWithIdentifier(identifier: string, password: string) {
    const trimmed = identifier.trim();
    if (!trimmed || !password) {
      return { error: "Please enter your Locum ID / Email and password." };
    }

    if (trimmed.includes("@")) {
      const { error } = await supabase.auth.signInWithPassword({ email: trimmed, password });
      if (error) return { error: "Invalid credentials." };
      await loadContext();
      return { error: null };
    }

    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/locum-login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ locum_id: trimmed.toUpperCase(), password }),
      });
      const payload = await res.json();
      if (!res.ok || !payload?.session) {
        return { error: payload?.error ?? "Invalid Locum ID or password." };
      }
      await supabase.auth.setSession({
        access_token: payload.session.access_token,
        refresh_token: payload.session.refresh_token,
      });
      await loadContext();
      return { error: null };
    } catch {
      return { error: "Unable to reach authentication service. Please check your connection." };
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setContext(null);
  }

  function hasRole(...roles: AppRole[]) {
    if (!context) return false;
    return roles.some((r) => context.roles.includes(r));
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        context,
        loading,
        signInWithIdentifier,
        signOut,
        refreshContext: loadContext,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

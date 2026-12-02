/**
 * Authentication and workspace state.
 *
 * One account can hold several workspaces (student, talent, each partner
 * organisation). The server decides what an account may do on every request;
 * the workspace chosen here only decides which tab set is on screen.
 */
import { isApiError, type MeResponse, type Workspace, type WorkspaceOption } from "@afterclass/api-client";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { api, clearToken, loadToken, onUnauthenticated, readPreference, saveToken, writePreference } from "./api";

export type AuthStatus = "loading" | "signedOut" | "mfa" | "signedIn" | "unreachable";

interface AuthValue {
  status: AuthStatus;
  me: MeResponse | null;
  lastMe: MeResponse | null;
  workspace: Workspace | null;
  workspaces: WorkspaceOption[];
  signIn(email: string, password: string): Promise<void>;
  verifyMfa(code: string): Promise<void>;
  signOut(): Promise<void>;
  /** Re-reads the session, roles, memberships and unread counts. */
  refresh(): Promise<void>;
  selectWorkspace(workspace: Workspace): void;
  retry(): void;
}

const AuthContext = createContext<AuthValue | null>(null);
const WORKSPACE_KEY = "afterclass.workspace";

export function workspaceKey(workspace: Workspace): string {
  return workspace.kind === "partner" ? `partner:${workspace.orgId}` : workspace.kind;
}

export function workspaceRoute(workspace: Workspace): string {
  if (workspace.kind === "partner") return `/partner/${workspace.orgId}`;
  if (workspace.kind === "talent") return "/talent";
  return "/student";
}

function pickWorkspace(options: WorkspaceOption[], preferredKey: string | null): Workspace | null {
  const usable = options.filter((o) => o.workspace.kind !== "ops");
  const preferred = usable.find((o) => workspaceKey(o.workspace) === preferredKey);
  return (preferred ?? usable[0])?.workspace ?? null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [me, setMe] = useState<MeResponse | null>(null);
  // Kept through sign-out so screens that are still unmounting can finish rendering; replaced at the next sign-in.
  const [lastMe, setLastMe] = useState<MeResponse | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [attempt, setAttempt] = useState(0);

  const loadMe = useCallback(async () => {
    try {
      const next = await api.me.get();
      const stored = await readPreference(WORKSPACE_KEY);
      setMe(next);
      setLastMe(next);
      setWorkspace((current) => pickWorkspace(next.session.workspaces, current ? workspaceKey(current) : stored));
      setStatus("signedIn");
    } catch (error) {
      if (isApiError(error) && error.code === "MFA_REQUIRED") {
        setStatus("mfa");
      } else if (isApiError(error) && error.code === "NETWORK") {
        setStatus("unreachable");
      } else {
        await clearToken();
        setMe(null);
        setStatus("signedOut");
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const token = await loadToken();
      if (cancelled) return;
      if (!token) {
        setStatus("signedOut");
        return;
      }
      await loadMe();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadMe, attempt]);

  // Any request that comes back 401 ends the local session.
  useEffect(
    () =>
      onUnauthenticated(() => {
        void clearToken();
        setMe(null);
        setWorkspace(null);
        setStatus("signedOut");
      }),
    [],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      setLastMe(null);
      const grant = await api.auth.login({ email: email.trim(), password, deviceLabel: Platform.OS === "ios" ? "iPhone or iPad" : "Android device" });
      if (!grant.token) throw new Error("The server did not return a session for this device.");
      await saveToken(grant.token);
      if (grant.mfaRequired) {
        setStatus("mfa");
        return;
      }
      await loadMe();
    },
    [loadMe],
  );

  const verifyMfa = useCallback(
    async (code: string) => {
      await api.auth.verifyMfa(code.trim());
      await loadMe();
    },
    [loadMe],
  );

  const signOut = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Signing out locally must always work, even offline.
    }
    await clearToken();
    setMe(null);
    setWorkspace(null);
    setStatus("signedOut");
  }, []);

  const selectWorkspace = useCallback((next: Workspace) => {
    setWorkspace(next);
    void writePreference(WORKSPACE_KEY, workspaceKey(next));
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      me,
      lastMe,
      workspace,
      workspaces: (me?.session.workspaces ?? []).filter((o) => o.workspace.kind !== "ops"),
      signIn,
      verifyMfa,
      signOut,
      refresh: loadMe,
      selectWorkspace,
      retry: () => {
        setStatus("loading");
        setAttempt((n) => n + 1);
      },
    }),
    [status, me, lastMe, workspace, signIn, verifyMfa, signOut, loadMe, selectWorkspace],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthValue {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

/** The signed-in account. Only call from screens behind the signed-in guard. */
export function useMe(): MeResponse {
  const { me, lastMe } = useAuth();
  const current = me ?? lastMe;
  if (!current) throw new Error("useMe() was called before any session was loaded");
  return current;
}

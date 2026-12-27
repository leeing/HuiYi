import { apiClient } from "@/api/client";
import type { AppConfigResponse } from "@/api/types";
import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { z } from "zod";

type AuthState =
  | { status: "loading" }
  | { status: "anonymous" }
  | {
      status: "authenticated";
      userId: string;
      username: string;
      avatar: string;
      signature: string;
    };

export type ProfilePatch = {
  avatar?: string;
  signature?: string;
  username?: string;
};

type AuthContextValue = AuthState & {
  isSingleUserMode: boolean;
  login: (
    userId: string,
    username: string,
    avatar: string,
    signature: string,
  ) => void;
  logout: () => void;
  updateProfile: (patch: ProfilePatch) => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

const STORAGE_KEY = "huiyi_auth";

const StoredAuthSchema = z.object({
  userId: z.string().describe("UUID user ID from the backend"),
  username: z.string().describe("Display name of the authenticated user"),
  avatar: z.string().describe("URL or path to the user's avatar image"),
  signature: z.string().describe("User's personal signature or bio"),
});

type StoredAuth = z.infer<typeof StoredAuthSchema>;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const [isSingleUserMode, setIsSingleUserMode] = useState(false);
  const stateRef = useRef<AuthState>(state);
  const manualAuthRef = useRef(false);

  stateRef.current = state;

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        const parsed = StoredAuthSchema.parse(JSON.parse(stored));
        const next: AuthState = {
          status: "authenticated",
          userId: parsed.userId,
          username: parsed.username,
          avatar: parsed.avatar,
          signature: parsed.signature,
        };
        stateRef.current = next;
        setState(next);
      } catch (err) {
        if (!(err instanceof SyntaxError) && !(err instanceof z.ZodError))
          throw err;
        localStorage.removeItem(STORAGE_KEY);
        const next: AuthState = { status: "anonymous" };
        stateRef.current = next;
        setState(next);
      }
      return;
    }

    // Set anonymous synchronously so consumers see an immediate resolved state
    // when localStorage is empty, then check single-user mode asynchronously.
    const anon: AuthState = { status: "anonymous" };
    stateRef.current = anon;
    setState(anon);

    const controller = new AbortController();
    let cancelled = false;

    void (async () => {
      try {
        const config = await apiClient<AppConfigResponse>("/app_config", {
          signal: controller.signal,
        });
        if (cancelled || manualAuthRef.current) return;
        if (config.single_user_mode && config.default_user) {
          const next: AuthState = {
            status: "authenticated",
            userId: config.default_user.user_id,
            username: config.default_user.username,
            avatar: config.default_user.avatar,
            signature: config.default_user.signature,
          };
          stateRef.current = next;
          setIsSingleUserMode(true);
          setState(next);
        }
      } catch {
        // Ignore network/abort/API errors and stay anonymous.
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const login = useCallback(
    (userId: string, username: string, avatar: string, signature: string) => {
      manualAuthRef.current = true;
      const stored: StoredAuth = { userId, username, avatar, signature };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      const next: AuthState = {
        status: "authenticated",
        userId,
        username,
        avatar,
        signature,
      };
      stateRef.current = next;
      setIsSingleUserMode(false);
      setState(next);
    },
    [],
  );

  const logout = useCallback(() => {
    manualAuthRef.current = true;
    localStorage.removeItem(STORAGE_KEY);
    const next: AuthState = { status: "anonymous" };
    stateRef.current = next;
    setIsSingleUserMode(false);
    setState(next);
  }, []);

  const updateProfile = useCallback((patch: ProfilePatch) => {
    const curr = stateRef.current;
    if (curr.status !== "authenticated") return;
    const next: AuthState = {
      status: "authenticated",
      userId: curr.userId,
      username: patch.username ?? curr.username,
      avatar: patch.avatar ?? curr.avatar,
      signature: patch.signature ?? curr.signature,
    };
    const stored: StoredAuth = {
      userId: next.userId,
      username: next.username,
      avatar: next.avatar,
      signature: next.signature,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    stateRef.current = next;
    setState(next);
  }, []);

  return (
    <AuthContext.Provider
      value={{ ...state, isSingleUserMode, login, logout, updateProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

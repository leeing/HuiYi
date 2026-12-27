import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { HuiYiClient, normalizeBaseUrl } from "../api/client";
import type {
  AppConfigResponse,
  LoginRequest,
  RegisterRequest,
  UpdateUserProfileRequest,
} from "../api/types";

const STORAGE_SERVER_URL = "huiyi_mobile_server_url";
const STORAGE_AUTH_STATE = "huiyi_mobile_auth_state";

export interface AuthState {
  userId: string;
  username: string;
  avatar: string;
  signature: string;
}

export interface AuthContextValue {
  isReady: boolean;
  serverUrl: string | null;
  client: HuiYiClient | null;
  appConfig: AppConfigResponse | null;
  authState: AuthState | null;
  setServerUrl: (rawUrl: string) => Promise<AppConfigResponse>;
  clearServerUrl: () => Promise<void>;
  refreshAppConfig: () => Promise<AppConfigResponse | null>;
  login: (req: LoginRequest) => Promise<AuthState>;
  register: (req: RegisterRequest) => Promise<AuthState>;
  logout: () => Promise<void>;
  updateProfile: (patch: Omit<UpdateUserProfileRequest, "user_id">) => Promise<AuthState>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function saveAuthState(state: AuthState | null): Promise<void> {
  if (state) {
    await AsyncStorage.setItem(STORAGE_AUTH_STATE, JSON.stringify(state));
  } else {
    await AsyncStorage.removeItem(STORAGE_AUTH_STATE);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [serverUrl, setServerUrlState] = useState<string | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfigResponse | null>(null);
  const [authState, setAuthState] = useState<AuthState | null>(null);

  const client = useMemo(
    () => (serverUrl ? new HuiYiClient(serverUrl) : null),
    [serverUrl],
  );

  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const [savedUrl, savedAuth] = await Promise.all([
          AsyncStorage.getItem(STORAGE_SERVER_URL),
          AsyncStorage.getItem(STORAGE_AUTH_STATE),
        ]);

        if (!active) return;

        let parsedAuth: AuthState | null = null;
        if (savedAuth) {
          try {
            const candidate = JSON.parse(savedAuth) as Partial<AuthState>;
            if (candidate.userId && candidate.username) {
              parsedAuth = {
                userId: candidate.userId,
                username: candidate.username,
                avatar: candidate.avatar ?? "default_avatar_1.svg",
                signature: candidate.signature ?? "",
              };
            }
          } catch {
            parsedAuth = null;
          }
        }

        if (savedUrl) {
          const normalized = normalizeBaseUrl(savedUrl);
          setServerUrlState(normalized);
          const api = new HuiYiClient(normalized);

          try {
            const cfg = await api.getAppConfig();
            if (!active) return;
            setAppConfig(cfg);
            if (!parsedAuth && cfg.single_user_mode && cfg.default_user) {
              const autoAuth: AuthState = {
                userId: cfg.default_user.user_id,
                username: cfg.default_user.username,
                avatar: cfg.default_user.avatar,
                signature: cfg.default_user.signature,
              };
              setAuthState(autoAuth);
              await saveAuthState(autoAuth);
            } else {
              setAuthState(parsedAuth);
            }
          } catch {
            if (!active) return;
            setAuthState(parsedAuth);
          }
        } else {
          setAuthState(null);
        }
      } finally {
        if (active) setIsReady(true);
      }
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const setServerUrl = useCallback(
    async (rawUrl: string): Promise<AppConfigResponse> => {
      const normalized = normalizeBaseUrl(rawUrl);
      const api = new HuiYiClient(normalized);
      const cfg = await api.getAppConfig();

      await AsyncStorage.setItem(STORAGE_SERVER_URL, normalized);
      const serverChanged = normalized !== serverUrl;
      setServerUrlState(normalized);
      setAppConfig(cfg);

      if (cfg.single_user_mode && cfg.default_user) {
        const autoAuth: AuthState = {
          userId: cfg.default_user.user_id,
          username: cfg.default_user.username,
          avatar: cfg.default_user.avatar,
          signature: cfg.default_user.signature,
        };
        setAuthState(autoAuth);
        await saveAuthState(autoAuth);
      } else if (serverChanged) {
        setAuthState(null);
        await saveAuthState(null);
      }

      return cfg;
    },
    [serverUrl],
  );

  const clearServerUrl = useCallback(async () => {
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_SERVER_URL),
      AsyncStorage.removeItem(STORAGE_AUTH_STATE),
    ]);
    setServerUrlState(null);
    setAppConfig(null);
    setAuthState(null);
  }, []);

  const refreshAppConfig = useCallback(async (): Promise<AppConfigResponse | null> => {
    if (!client) return null;
    const cfg = await client.getAppConfig();
    setAppConfig(cfg);
    return cfg;
  }, [client]);

  const login = useCallback(
    async (req: LoginRequest): Promise<AuthState> => {
      if (!client) {
        throw new Error("请先配置服务器地址");
      }
      const res = await client.login(req);
      const next: AuthState = {
        userId: res.user_id,
        username: req.username.trim(),
        avatar: res.avatar,
        signature: res.signature,
      };
      setAuthState(next);
      await saveAuthState(next);
      return next;
    },
    [client],
  );

  const register = useCallback(
    async (req: RegisterRequest): Promise<AuthState> => {
      if (!client) {
        throw new Error("请先配置服务器地址");
      }
      const res = await client.register(req);
      const next: AuthState = {
        userId: res.user_id,
        username: req.username.trim(),
        avatar: res.avatar,
        signature: res.signature,
      };
      setAuthState(next);
      await saveAuthState(next);
      return next;
    },
    [client],
  );

  const logout = useCallback(async () => {
    setAuthState(null);
    await saveAuthState(null);
  }, []);

  const updateProfile = useCallback(
    async (patch: Omit<UpdateUserProfileRequest, "user_id">): Promise<AuthState> => {
      if (!client || !authState) {
        throw new Error("尚未登录");
      }
      const updated = await client.updateUserProfile({
        user_id: authState.userId,
        ...patch,
      });
      const next: AuthState = {
        userId: authState.userId,
        username: updated.username,
        avatar: updated.avatar,
        signature: updated.signature,
      };
      setAuthState(next);
      await saveAuthState(next);
      return next;
    },
    [authState, client],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isReady,
      serverUrl,
      client,
      appConfig,
      authState,
      setServerUrl,
      clearServerUrl,
      refreshAppConfig,
      login,
      register,
      logout,
      updateProfile,
    }),
    [
      isReady,
      serverUrl,
      client,
      appConfig,
      authState,
      setServerUrl,
      clearServerUrl,
      refreshAppConfig,
      login,
      register,
      logout,
      updateProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

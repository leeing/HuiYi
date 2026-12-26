import { server } from "@/test/server";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";

function wrapper({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe("AuthContext", () => {
  it("is anonymous when no stored auth in localStorage", () => {
    localStorage.clear();
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.status).toBe("anonymous");
    expect(result.current.isSingleUserMode).toBe(false);
  });

  it("is authenticated when valid auth is in localStorage", () => {
    localStorage.setItem(
      "huiyi_auth",
      JSON.stringify({
        userId: "00000000-0000-0000-0000-000000000042",
        username: "alice",
        avatar: "",
        signature: "",
      }),
    );
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.status).toBe("authenticated");
    if (result.current.status === "authenticated") {
      expect(result.current.userId).toBe(
        "00000000-0000-0000-0000-000000000042",
      );
      expect(result.current.username).toBe("alice");
    }
  });

  it("login() updates state to authenticated", () => {
    localStorage.clear();
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.status).toBe("anonymous");
    act(() => {
      result.current.login(
        "00000000-0000-0000-0000-000000000001",
        "bob",
        "",
        "",
      );
    });
    expect(result.current.status).toBe("authenticated");
  });

  it("logout() resets state to anonymous and clears localStorage", () => {
    localStorage.setItem(
      "huiyi_auth",
      JSON.stringify({
        userId: "00000000-0000-0000-0000-000000000001",
        username: "bob",
        avatar: "",
        signature: "",
      }),
    );
    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <AuthProvider>{children}</AuthProvider>
      ),
    });
    expect(result.current.status).toBe("authenticated");
    act(() => {
      result.current.logout();
    });
    expect(result.current.status).toBe("anonymous");
    expect(localStorage.getItem("huiyi_auth")).toBeNull();
  });

  it("starts in loading state before useEffect fires", () => {
    localStorage.clear();
    // Use renderHook with no act wrapping to capture the initial synchronous state
    let initialStatus: string | undefined;
    renderHook(
      () => {
        const auth = useAuth();
        if (initialStatus === undefined) {
          initialStatus = auth.status;
        }
        return auth;
      },
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <AuthProvider>{children}</AuthProvider>
        ),
      },
    );
    // The very first render (before useEffect) should be "loading"
    expect(initialStatus).toBe("loading");
  });

  it("auto-authenticates in single-user mode when localStorage is empty", async () => {
    localStorage.clear();
    server.use(
      http.get("/api/app_config", () =>
        Response.json({
          single_user_mode: true,
          has_default_ai_key: true,
          default_user: {
            user_id: "single-user-1",
            username: "会意读者",
            avatar: "default_avatar_2.svg",
            signature: "行万里路，读万卷书",
          },
        }),
      ),
    );

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));
    expect(result.current.isSingleUserMode).toBe(true);
    if (result.current.status === "authenticated") {
      expect(result.current.userId).toBe("single-user-1");
      expect(result.current.username).toBe("会意读者");
      expect(result.current.avatar).toBe("default_avatar_2.svg");
      expect(result.current.signature).toBe("行万里路，读万卷书");
    }
  });

  it("falls back gracefully to anonymous when /api/app_config fails", async () => {
    localStorage.clear();
    server.use(
      http.get("/api/app_config", () =>
        Response.json({ detail: "boom" }, { status: 500 }),
      ),
    );

    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.status).toBe("anonymous");
    expect(result.current.isSingleUserMode).toBe(false);
  });

  it("updateProfile() updates authenticated state and persists to localStorage", () => {
    localStorage.setItem(
      "huiyi_auth",
      JSON.stringify({
        userId: "u-1",
        username: "alice",
        avatar: "default_avatar_1.svg",
        signature: "旧签名",
      }),
    );
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => {
      result.current.updateProfile({
        avatar: "default_avatar_4.svg",
        signature: "新签名",
      });
    });
    expect(result.current.status).toBe("authenticated");
    if (result.current.status === "authenticated") {
      expect(result.current.username).toBe("alice");
      expect(result.current.avatar).toBe("default_avatar_4.svg");
      expect(result.current.signature).toBe("新签名");
    }
    const stored = JSON.parse(localStorage.getItem("huiyi_auth") ?? "{}");
    expect(stored).toEqual({
      userId: "u-1",
      username: "alice",
      avatar: "default_avatar_4.svg",
      signature: "新签名",
    });
  });
});

import { useAuth } from "@/app/AuthContext";
import type React from "react";
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  icon: (active: boolean) => React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: "/",
    label: "书架",
    end: true,
    icon: (active) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    ),
  },
  {
    to: "/library",
    label: "书库",
    icon: (active) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M3 21h18" />
        <path d="M5 21V7l7-4 7 4v14" />
        <path d="M9 21v-8h6v8" />
      </svg>
    ),
  },
  {
    to: "/notes",
    label: "笔记",
    icon: (active) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    ),
  },
  {
    to: "/chat",
    label: "会意",
    icon: (active) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    to: "/profile",
    label: "我的",
    icon: (active) => (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c0-3.8 3.6-6 8-6s8 2.2 8 6" />
      </svg>
    ),
  },
];

function resolveAvatarSrc(avatar: string): string {
  if (!avatar) return "";
  if (avatar.startsWith("/") || avatar.startsWith("http")) return avatar;
  return `/static/avatars/${avatar}`;
}

export function UserAvatar({
  avatar,
  username,
  sizeClass = "h-8 w-8 text-xs",
}: {
  avatar: string;
  username: string;
  sizeClass?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = resolveAvatarSrc(avatar);
  const failed = failedSrc === src;

  if (!src || failed) {
    const initial = username.trim().charAt(0).toUpperCase() || "读";
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full border border-warm-red/25 bg-warm-red/10 font-medium text-warm-red ${sizeClass}`}
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={username}
      onError={() => setFailedSrc(src)}
      className={`shrink-0 rounded-full border border-ink-dark/10 bg-white object-cover ${sizeClass}`}
    />
  );
}

export interface AppShellProps {
  children?: React.ReactNode;
}

export default function AppShell({ children }: AppShellProps) {
  const auth = useAuth();
  const navigate = useNavigate();

  const username = auth.status === "authenticated" ? auth.username : "读者";
  const avatar = auth.status === "authenticated" ? auth.avatar : "";

  function handleLogout() {
    auth.logout();
    void navigate("/login", { replace: true });
  }

  return (
    <div className="min-h-screen bg-xuan-paper text-ink-dark">
      {/* Desktop sticky top header */}
      <header className="sticky top-0 z-30 hidden border-b border-ink-dark/10 bg-xuan-paper/95 backdrop-blur-sm md:block">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 text-lg font-semibold tracking-wide text-ink-dark transition hover:text-warm-red"
          >
            <span aria-hidden="true">🏮</span>
            <span>会意</span>
          </Link>

          <nav aria-label="主导航" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={Boolean(item.end)}
                className={({ isActive }) =>
                  `rounded-full px-4 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-[#A64D4D]/10 text-[#A64D4D]"
                      : "text-ink-dark/70 hover:bg-ink-dark/5 hover:text-ink-dark"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <Link
              to="/profile"
              className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition hover:bg-ink-dark/5"
            >
              <UserAvatar avatar={avatar} username={username} />
              <span className="max-w-[7rem] truncate text-sm text-ink-dark/80">
                {username}
              </span>
            </Link>
            {!auth.isSingleUserMode && (
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-ink-dark/15 px-3 py-1 text-xs text-ink-dark/70 transition hover:border-warm-red/40 hover:text-warm-red"
              >
                退出
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile compact top header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-ink-dark/10 bg-xuan-paper/95 px-4 backdrop-blur-sm md:hidden">
        <Link
          to="/"
          className="flex items-center gap-1.5 text-base font-semibold tracking-wide text-ink-dark"
        >
          <span aria-hidden="true">🏮</span>
          <span>会意</span>
        </Link>

        <div className="flex items-center gap-2.5">
          <Link
            to="/profile"
            aria-label={`个人主页：${username}`}
            className="flex items-center gap-1.5"
          >
            <UserAvatar
              avatar={avatar}
              username={username}
              sizeClass="h-7 w-7 text-xs"
            />
          </Link>
          {!auth.isSingleUserMode && (
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md border border-ink-dark/15 px-2.5 py-1 text-xs text-ink-dark/70 transition hover:border-warm-red/40 hover:text-warm-red"
            >
              退出
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-5 pb-24 md:px-6 md:py-7 md:pb-10">
        {children ?? <Outlet />}
      </main>

      {/* Mobile fixed bottom navigation bar */}
      <nav
        aria-label="底部导航"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-dark/10 bg-xuan-paper/95 backdrop-blur-sm md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={Boolean(item.end)}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition ${
                  isActive ? "text-[#A64D4D]" : "text-ink-dark/60"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {item.icon(isActive)}
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

import { ApiError } from "@/api/client";
import { useUpdateProfile } from "@/api/hooks/useAuth";
import { useStats } from "@/api/hooks/useStats";
import { useAuth } from "@/app/AuthContext";
import { UserAvatar } from "@/components/AppShell";
import LLMSettingsPanel from "@/features/settings/LLMSettingsPanel";
import type React from "react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ReadingCalendar, { formatReadingDuration } from "./ReadingCalendar";

const AVATAR_OPTIONS = [
  { id: "default_avatar_1.svg", label: "头像 1" },
  { id: "default_avatar_2.svg", label: "头像 2" },
  { id: "default_avatar_3.svg", label: "头像 3" },
  { id: "default_avatar_4.svg", label: "头像 4" },
  { id: "default_avatar_5.svg", label: "头像 5" },
] as const;

type ProfileTab = "stats" | "ai";

function formatShortDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function ProfilePage() {
  const auth = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedYear, setSelectedYear] = useState(() =>
    new Date().getFullYear(),
  );

  const userId = auth.status === "authenticated" ? auth.userId : "";
  const username = auth.status === "authenticated" ? auth.username : "";
  const avatar =
    auth.status === "authenticated"
      ? auth.avatar || "default_avatar_1.svg"
      : "default_avatar_1.svg";
  const signature = auth.status === "authenticated" ? auth.signature : "";

  const activeTab: ProfileTab =
    searchParams.get("tab") === "ai" ? "ai" : "stats";

  const statsQuery = useStats(userId, selectedYear);
  const updateProfileMutation = useUpdateProfile();

  const [editing, setEditing] = useState(false);
  const [draftUsername, setDraftUsername] = useState(username);
  const [draftSignature, setDraftSignature] = useState(signature);
  const [draftAvatar, setDraftAvatar] = useState(avatar);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (!editing) {
      setDraftUsername(username);
      setDraftSignature(signature);
      setDraftAvatar(avatar);
    }
  }, [username, signature, avatar, editing]);

  function switchTab(tab: ProfileTab) {
    const next = new URLSearchParams(searchParams);
    if (tab === "ai") {
      next.set("tab", "ai");
    } else {
      next.delete("tab");
    }
    setSearchParams(next, { replace: true });
  }

  function handleStartEdit() {
    setDraftUsername(username);
    setDraftSignature(signature);
    setDraftAvatar(avatar);
    setProfileError(null);
    setProfileSaved(false);
    setEditing(true);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = draftUsername.trim();
    if (!trimmedName) {
      setProfileError("用户名不能为空");
      return;
    }
    setProfileError(null);
    setProfileSaved(false);
    try {
      const updated = await updateProfileMutation.mutateAsync({
        user_id: userId,
        username: trimmedName,
        signature: draftSignature.trim(),
        avatar: draftAvatar,
      });
      auth.updateProfile({
        username: updated.username,
        signature: updated.signature,
        avatar: updated.avatar,
      });
      setEditing(false);
      setProfileSaved(true);
    } catch (err) {
      setProfileError(
        err instanceof ApiError ? err.detail : "保存失败，请稍后重试",
      );
    }
  }

  const stats = statsQuery.data;

  return (
    <div className="space-y-6">
      {/* User Profile Card */}
      <section className="rounded-2xl border border-ink-dark/10 bg-white/95 p-5 shadow-sm md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <UserAvatar
              avatar={avatar}
              username={username || "读"}
              sizeClass="h-16 w-16 text-xl"
            />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold text-ink-dark">
                {username || "读者"}
              </h1>
              <p className="mt-1 text-sm text-ink-dark/60">
                {signature || "暂无签名，写一句喜欢的读书格言吧"}
              </p>
              {stats && (
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-ink-dark/55">
                  <span className="rounded-full bg-xuan-paper px-2.5 py-0.5">
                    已读 {stats.active_days} 天
                  </span>
                  <span className="rounded-full bg-warm-red/10 px-2.5 py-0.5 text-warm-red">
                    连续 {stats.current_streak_days} 天
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : handleStartEdit())}
            className="rounded-lg border border-ink-dark/15 px-3.5 py-1.5 text-sm text-ink-dark/80 transition hover:border-warm-red/40 hover:text-warm-red"
          >
            {editing ? "收起编辑" : "编辑资料"}
          </button>
        </div>

        {profileSaved && !editing && (
          <output className="mt-3 block rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            资料已保存
          </output>
        )}

        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-5 space-y-4 border-t border-ink-dark/10 pt-5"
          >
            <fieldset>
              <legend className="mb-2 text-xs font-medium text-ink-dark/70">
                选择头像
              </legend>
              <div className="flex flex-wrap gap-3">
                {AVATAR_OPTIONS.map((option) => {
                  const selected = draftAvatar === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-label={option.label}
                      aria-pressed={selected}
                      onClick={() => setDraftAvatar(option.id)}
                      className={`rounded-full p-0.5 transition ${
                        selected
                          ? "ring-2 ring-warm-red ring-offset-2"
                          : "opacity-75 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={`/static/avatars/${option.id}`}
                        alt={option.label}
                        className="h-12 w-12 rounded-full border border-ink-dark/10 bg-white object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-username"
                  className="mb-1 block text-xs font-medium text-ink-dark/70"
                >
                  用户名
                </label>
                <input
                  id="profile-username"
                  type="text"
                  maxLength={50}
                  value={draftUsername}
                  onChange={(e) => setDraftUsername(e.target.value)}
                  className="w-full rounded-lg border border-ink-dark/20 bg-xuan-paper px-3 py-2 text-sm text-ink-dark outline-none transition focus:border-warm-red"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-signature"
                  className="mb-1 block text-xs font-medium text-ink-dark/70"
                >
                  个性签名
                </label>
                <input
                  id="profile-signature"
                  type="text"
                  maxLength={200}
                  placeholder="书山有路勤为径"
                  value={draftSignature}
                  onChange={(e) => setDraftSignature(e.target.value)}
                  className="w-full rounded-lg border border-ink-dark/20 bg-xuan-paper px-3 py-2 text-sm text-ink-dark outline-none transition focus:border-warm-red"
                />
              </div>
            </div>

            {profileError && (
              <p
                role="alert"
                className="rounded-lg bg-warm-red/10 px-3 py-2 text-xs text-warm-red"
              >
                {profileError}
              </p>
            )}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={updateProfileMutation.isPending}
                className="rounded-lg bg-warm-red px-4 py-1.5 text-sm font-medium text-white transition hover:bg-warm-red/90 disabled:opacity-50"
              >
                {updateProfileMutation.isPending ? "保存中…" : "保存资料"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setProfileError(null);
                }}
                className="rounded-lg border border-ink-dark/15 px-4 py-1.5 text-sm text-ink-dark/70 transition hover:bg-ink-dark/5"
              >
                取消
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="个人中心栏目"
        className="flex gap-2 border-b border-ink-dark/10"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stats"}
          onClick={() => switchTab("stats")}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            activeTab === "stats"
              ? "border-warm-red text-warm-red"
              : "border-transparent text-ink-dark/60 hover:text-ink-dark"
          }`}
        >
          阅读统计
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ai"}
          onClick={() => switchTab("ai")}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            activeTab === "ai"
              ? "border-warm-red text-warm-red"
              : "border-transparent text-ink-dark/60 hover:text-ink-dark"
          }`}
        >
          AI 模型设置
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === "stats" ? (
        <div role="tabpanel" aria-label="阅读统计" className="space-y-6">
          {statsQuery.isLoading ? (
            <div className="rounded-2xl border border-ink-dark/10 bg-white/80 p-10 text-center text-sm text-ink-dark/50">
              正在加载阅读统计…
            </div>
          ) : statsQuery.isError ? (
            <div
              role="alert"
              className="rounded-2xl border border-warm-red/20 bg-warm-red/5 p-6 text-center"
            >
              <p className="text-sm text-warm-red">加载阅读统计失败，请重试</p>
              <button
                type="button"
                onClick={() => void statsQuery.refetch()}
                className="mt-3 rounded-lg bg-warm-red px-4 py-1.5 text-xs text-white"
              >
                重新加载
              </button>
            </div>
          ) : stats ? (
            <>
              {/* KPI Grid */}
              <section
                aria-label="阅读数据概览"
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
              >
                <div className="rounded-2xl border border-ink-dark/10 bg-white/95 p-4 shadow-sm">
                  <p className="text-xs text-ink-dark/55">藏书总量</p>
                  <p className="mt-1.5 text-2xl font-semibold text-ink-dark">
                    {stats.total_books}
                    <span className="ml-1 text-xs font-normal text-ink-dark/45">
                      本
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-dark/10 bg-white/95 p-4 shadow-sm">
                  <p className="text-xs text-ink-dark/55">在读</p>
                  <p className="mt-1.5 text-2xl font-semibold text-warm-red">
                    {stats.reading_books}
                    <span className="ml-1 text-xs font-normal text-ink-dark/45">
                      本
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-dark/10 bg-white/95 p-4 shadow-sm">
                  <p className="text-xs text-ink-dark/55">已读完</p>
                  <p className="mt-1.5 text-2xl font-semibold text-ink-dark">
                    {stats.finished_books}
                    <span className="ml-1 text-xs font-normal text-ink-dark/45">
                      本
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-dark/10 bg-white/95 p-4 shadow-sm">
                  <p className="text-xs text-ink-dark/55">累计阅读时长</p>
                  <p className="mt-1.5 text-lg font-semibold leading-8 text-ink-dark">
                    {formatReadingDuration(stats.total_reading_minutes * 60)}
                  </p>
                  <p className="text-[11px] text-ink-dark/45">
                    共翻阅 {stats.total_pages_read} 页
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-dark/10 bg-white/95 p-4 shadow-sm">
                  <p className="text-xs text-ink-dark/55">连续阅读天数</p>
                  <p className="mt-1.5 text-2xl font-semibold text-warm-red">
                    {stats.current_streak_days}
                    <span className="ml-1 text-xs font-normal text-ink-dark/45">
                      天
                    </span>
                  </p>
                  <p className="text-[11px] text-ink-dark/45">
                    最长 {stats.longest_streak_days} 天
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-dark/10 bg-white/95 p-4 shadow-sm">
                  <p className="text-xs text-ink-dark/55">划线笔记数</p>
                  <p className="mt-1.5 text-2xl font-semibold text-ink-dark">
                    {stats.total_highlights}
                    <span className="ml-1 text-xs font-normal text-ink-dark/45">
                      条
                    </span>
                  </p>
                  <p className="text-[11px] text-ink-dark/45">
                    {stats.total_chat_sessions} 次 AI 对话
                  </p>
                </div>
              </section>

              {/* Reading Calendar & Heatmap */}
              <ReadingCalendar
                calendar={stats.calendar}
                year={selectedYear}
                onYearChange={setSelectedYear}
                activeDays={stats.active_days}
                totalMinutes={stats.total_reading_minutes}
              />

              {/* Recent Books */}
              <section className="rounded-2xl border border-ink-dark/10 bg-white/95 p-5 shadow-sm md:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-ink-dark">
                    最近阅读
                  </h2>
                  <Link
                    to="/"
                    className="text-xs text-warm-red hover:underline"
                  >
                    查看全部书架 →
                  </Link>
                </div>

                {stats.recent_books.length === 0 ? (
                  <p className="rounded-xl bg-xuan-paper/60 p-6 text-center text-sm text-ink-dark/50">
                    还没有最近阅读记录，去书架翻开一本书吧。
                  </p>
                ) : (
                  <ul className="divide-y divide-ink-dark/10">
                    {stats.recent_books.map((book) => (
                      <li key={book.id}>
                        <Link
                          to={`/reader/${book.id}`}
                          className="flex items-center justify-between gap-4 py-3 transition hover:bg-xuan-paper/50 md:rounded-lg md:px-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink-dark">
                              {book.title}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-ink-dark/55">
                              {book.author || "未知作者"}
                              {book.last_read_at
                                ? ` · ${formatShortDate(book.last_read_at)}`
                                : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-3">
                            <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-ink-dark/10 sm:block">
                              <div
                                className="h-full rounded-full bg-warm-red"
                                style={{
                                  width: `${Math.min(100, Math.max(0, book.progress))}%`,
                                }}
                              />
                            </div>
                            <span className="w-10 text-right text-xs font-medium text-warm-red">
                              {book.progress}%
                            </span>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      ) : (
        <div role="tabpanel" aria-label="AI 模型设置">
          <LLMSettingsPanel />
        </div>
      )}
    </div>
  );
}

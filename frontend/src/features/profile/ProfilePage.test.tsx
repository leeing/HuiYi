import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUpdateProfile = vi.fn();

vi.mock("@/app/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    userId: "u-1",
    username: "知微",
    avatar: "default_avatar_1.svg",
    signature: "读书不觉已春深",
    isSingleUserMode: false,
    login: vi.fn(),
    logout: vi.fn(),
    updateProfile: mockUpdateProfile,
  }),
}));

import ProfilePage from "./ProfilePage";

function renderProfile(initialEntry = "/profile") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const currentYear = new Date().getFullYear();

beforeEach(() => {
  mockUpdateProfile.mockClear();
  server.use(
    http.get("/api/stats", ({ request }) => {
      const year = new URL(request.url).searchParams.get("year");
      const yearNum = year ? Number(year) : currentYear;
      return Response.json({
        total_books: 12,
        finished_books: 4,
        reading_books: 5,
        unread_books: 3,
        total_highlights: 27,
        total_chat_sessions: 8,
        total_reading_seconds: 5100,
        total_reading_minutes: 85,
        total_pages_read: 210,
        current_streak_days: 6,
        longest_streak_days: 14,
        active_days: 18,
        calendar: [
          {
            date: `${yearNum}-03-15`,
            duration_seconds: 2400,
            pages_read: 42,
            books: [{ book_id: "b-1", title: "道德经" }],
          },
          {
            date: `${yearNum}-03-16`,
            duration_seconds: 600,
            pages_read: 10,
            books: [{ book_id: "b-2", title: "庄子" }],
          },
        ],
        recent_books: [
          {
            id: "b-1",
            title: "道德经",
            author: "老子",
            progress: 68,
            last_read_at: `${yearNum}-03-15T12:00:00Z`,
          },
        ],
      });
    }),
  );
});

describe("ProfilePage", () => {
  it("renders profile info, KPI stats grid, calendar, and recent books", async () => {
    renderProfile();

    expect(screen.getByRole("heading", { name: "知微" })).toBeInTheDocument();
    expect(screen.getByText("读书不觉已春深")).toBeInTheDocument();

    const kpi = await screen.findByRole("region", { name: "阅读数据概览" });
    expect(within(kpi).getByText("藏书总量")).toBeInTheDocument();
    expect(within(kpi).getByText("12")).toBeInTheDocument();
    expect(within(kpi).getByText("在读")).toBeInTheDocument();
    expect(within(kpi).getByText("5")).toBeInTheDocument();
    expect(within(kpi).getByText("已读完")).toBeInTheDocument();
    expect(within(kpi).getByText("4")).toBeInTheDocument();
    expect(within(kpi).getByText("1 小时 25 分钟")).toBeInTheDocument();
    expect(within(kpi).getByText("6")).toBeInTheDocument();
    expect(within(kpi).getByText("最长 14 天")).toBeInTheDocument();
    expect(within(kpi).getByText("27")).toBeInTheDocument();

    const recentLink = screen.getByRole("link", { name: /道德经/ });
    expect(recentLink).toHaveAttribute("href", "/reader/b-1");

    const detail = screen.getByTestId("calendar-day-detail");
    expect(detail).toHaveTextContent(`${currentYear}-03-16`);
    expect(detail).toHaveTextContent("10 分钟");
    expect(detail).toHaveTextContent("10 页");
    expect(detail).toHaveTextContent("《庄子》");
  });

  it("allows selecting a day from heatmap and switching years", async () => {
    const user = userEvent.setup();
    renderProfile();
    await screen.findByRole("region", { name: "读书日历" });

    const march15 = screen.getByTitle(`${currentYear}-03-15 · 40 分钟 · 42 页`);
    await user.click(march15);

    const detail = screen.getByTestId("calendar-day-detail");
    expect(detail).toHaveTextContent(`${currentYear}-03-15`);
    expect(detail).toHaveTextContent("40 分钟");
    expect(detail).toHaveTextContent("42 页");
    expect(detail).toHaveTextContent("《道德经》");

    await user.click(screen.getByRole("button", { name: "上一年" }));
    expect(
      await screen.findByText(`${currentYear - 1} 年`),
    ).toBeInTheDocument();
  });

  it("edits profile avatar, username, and signature via PATCH /api/user_profile", async () => {
    let patchedBody: Record<string, unknown> | null = null;
    server.use(
      http.patch("/api/user_profile", async ({ request }) => {
        patchedBody = (await request.json()) as Record<string, unknown>;
        return Response.json({
          username: String(patchedBody.username ?? ""),
          avatar: String(patchedBody.avatar ?? ""),
          signature: String(patchedBody.signature ?? ""),
        });
      }),
    );

    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByRole("button", { name: "编辑资料" }));
    await user.click(screen.getByRole("button", { name: "头像 3" }));

    const nameInput = screen.getByLabelText("用户名");
    await user.clear(nameInput);
    await user.type(nameInput, "青衫客");

    const sigInput = screen.getByLabelText("个性签名");
    await user.clear(sigInput);
    await user.type(sigInput, "问渠那得清如许");

    await user.click(screen.getByRole("button", { name: "保存资料" }));

    await waitFor(() => {
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        username: "青衫客",
        avatar: "default_avatar_3.svg",
        signature: "问渠那得清如许",
      });
    });
    expect(patchedBody).toEqual({
      user_id: "u-1",
      username: "青衫客",
      avatar: "default_avatar_3.svg",
      signature: "问渠那得清如许",
    });
    expect(await screen.findByText("资料已保存")).toBeInTheDocument();
  });

  it("opens AI 模型设置 tab directly when ?tab=ai query param is set", async () => {
    renderProfile("/profile?tab=ai");

    expect(screen.getByRole("tab", { name: "AI 模型设置" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByText("模型服务商")).toBeInTheDocument();
    expect(screen.getByText("AI 伴读人设")).toBeInTheDocument();
  });
});

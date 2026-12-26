import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLogout = vi.fn();
const mockUseAuth = vi.fn();

vi.mock("@/app/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

import AppShell from "./AppShell";

beforeEach(() => {
  mockLogout.mockClear();
  mockUseAuth.mockReturnValue({
    status: "authenticated",
    userId: "u-1",
    username: "墨客",
    avatar: "default_avatar_1.svg",
    signature: "",
    isSingleUserMode: false,
    login: vi.fn(),
    logout: mockLogout,
    updateProfile: vi.fn(),
  });
});

describe("AppShell", () => {
  it("renders nav items and highlights active route in warm red", () => {
    render(
      <MemoryRouter initialEntries={["/notes"]}>
        <AppShell>
          <div>内容区域</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByText("内容区域")).toBeInTheDocument();

    const mainNav = screen.getByRole("navigation", { name: "主导航" });
    expect(within(mainNav).getByRole("link", { name: "书架" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(mainNav).getByRole("link", { name: "书库" })).toHaveAttribute(
      "href",
      "/library",
    );
    const notesLink = within(mainNav).getByRole("link", { name: "笔记" });
    expect(notesLink).toHaveAttribute("href", "/notes");
    expect(notesLink.className).toContain("text-[#A64D4D]");
    expect(within(mainNav).getByRole("link", { name: "会意" })).toHaveAttribute(
      "href",
      "/chat",
    );
    expect(within(mainNav).getByRole("link", { name: "我的" })).toHaveAttribute(
      "href",
      "/profile",
    );

    const mobileNav = screen.getByRole("navigation", { name: "底部导航" });
    expect(
      within(mobileNav).getByRole("link", { name: "笔记" }).className,
    ).toContain("text-[#A64D4D]");
  });

  it("renders Outlet content when used as a layout route", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<div>书架页内容</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("书架页内容")).toBeInTheDocument();
  });

  it("calls logout when 退出 is clicked in multi-user mode", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<div>home</div>} />
          </Route>
          <Route path="/login" element={<div>login-page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const logoutButtons = screen.getAllByRole("button", { name: "退出" });
    expect(logoutButtons.length).toBeGreaterThan(0);
    const firstLogout = logoutButtons[0];
    if (firstLogout) await user.click(firstLogout);
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(screen.getByText("login-page")).toBeInTheDocument();
  });

  it("hides 退出 button when isSingleUserMode is true", () => {
    mockUseAuth.mockReturnValue({
      status: "authenticated",
      userId: "u-single",
      username: "会意读者",
      avatar: "default_avatar_2.svg",
      signature: "",
      isSingleUserMode: true,
      login: vi.fn(),
      logout: mockLogout,
      updateProfile: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell>
          <div>single</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(
      screen.queryByRole("button", { name: "退出" }),
    ).not.toBeInTheDocument();
  });

  it("falls back to username initial when avatar image fails to load", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell>
          <div>fallback</div>
        </AppShell>
      </MemoryRouter>,
    );

    const imgs = screen.getAllByRole("img", { name: "墨客" });
    const firstImg = imgs[0];
    expect(firstImg).toHaveAttribute(
      "src",
      "/static/avatars/default_avatar_1.svg",
    );
    if (firstImg) fireEvent.error(firstImg);
    expect(screen.getByText("墨")).toBeInTheDocument();
  });
});

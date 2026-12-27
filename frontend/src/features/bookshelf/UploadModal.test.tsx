import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import UploadModal from "./UploadModal";

const mockMutateAsync = vi.fn();

vi.mock("@/api/hooks/useBooks", () => ({
  useUploadBook: () => ({
    mutateAsync: mockMutateAsync,
    isPending: false,
  }),
}));

function renderModal(onClose = vi.fn()) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <UploadModal
        userId="00000000-0000-0000-0000-000000000001"
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
}

describe("UploadModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMutateAsync.mockResolvedValue({ message: "ok", book_id: "1" });
  });

  it("renders the modal title and 50MB limit hint", () => {
    renderModal();
    expect(screen.getByText(/上传书籍/i)).toBeInTheDocument();
    expect(screen.getAllByText(/最大50MB/).length).toBeGreaterThan(0);
  });

  it("calls onClose when cancel is clicked", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderModal(onClose);
    await user.click(screen.getByRole("button", { name: /取消/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows validation error when no file selected and submit clicked", async () => {
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByRole("button", { name: /^上传$/i }));
    expect(await screen.findByText(/请选择文件/i)).toBeInTheDocument();
  });

  it("rejects unsupported file extensions and files larger than 50MB", () => {
    renderModal();
    const input = screen.getByLabelText(/点击选择文件/);

    const badFile = new File(["hello"], "note.docx", {
      type: "application/octet-stream",
    });
    fireEvent.drop(input.closest("label") as HTMLElement, {
      dataTransfer: { files: [badFile] },
    });
    expect(
      screen.getByText("仅支持 .txt、.pdf、.epub 或 .mobi 文件"),
    ).toBeInTheDocument();

    const oversized = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(oversized, "size", { value: 51 * 1024 * 1024 });
    fireEvent.drop(input.closest("label") as HTMLElement, {
      dataTransfer: { files: [oversized] },
    });
    expect(screen.getByText("文件不能超过 50MB")).toBeInTheDocument();
  });

  it("supports drag-and-drop upload with optional author", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderModal(onClose);

    const file = new File(["hello world"], "walden.txt", {
      type: "text/plain",
    });
    const dropzone = screen
      .getByText(/点击选择文件，或拖拽到此处/)
      .closest("label") as HTMLElement;
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [file] },
    });

    expect(screen.getByText("walden.txt")).toBeInTheDocument();
    await user.type(screen.getByLabelText("作者（选填）"), "梭罗");
    await user.click(screen.getByRole("button", { name: /^上传$/i }));

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: "walden.txt",
        author: "梭罗",
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });
});

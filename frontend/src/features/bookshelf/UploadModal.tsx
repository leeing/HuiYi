import { ApiError } from "@/api/client";
import { useUploadBook } from "@/api/hooks/useBooks";
import type { DragEvent, FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

interface UploadModalProps {
  userId: string;
  onClose: () => void;
}

const MAX_SIZE_MB = 50;
const ACCEPTED_EXTS = [".txt", ".pdf", ".epub", ".mobi"];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateFile(file: File): string | null {
  const parts = file.name.split(".");
  const ext = parts.length > 1 ? `.${parts.pop() ?? ""}`.toLowerCase() : "";
  if (!ACCEPTED_EXTS.includes(ext)) {
    return "仅支持 .txt、.pdf、.epub 或 .mobi 文件";
  }
  if (file.size > MAX_SIZE_MB * 1024 * 1024) {
    return `文件不能超过 ${MAX_SIZE_MB}MB`;
  }
  return null;
}

export default function UploadModal({ userId, onClose }: UploadModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [author, setAuthor] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploadMutation = useUploadBook(userId);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !uploadMutation.isPending) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, uploadMutation.isPending]);

  function applyFile(file: File | null) {
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const validationError = validateFile(file);
    if (validationError) {
      setSelectedFile(null);
      setError(validationError);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setError(null);
    setSelectedFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    applyFile(file);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const file = selectedFile ?? fileRef.current?.files?.[0] ?? null;
    if (!file) {
      setError("请选择文件");
      return;
    }
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
      const result = reader.result;
      if (typeof result !== "string") {
        setError("文件读取失败，请重试");
        return;
      }
      const base64 = result.split(",")[1] ?? "";
      const trimmedAuthor = author.trim();
      try {
        await uploadMutation.mutateAsync({
          filename: file.name,
          content: base64,
          ...(trimmedAuthor ? { author: trimmedAuthor } : {}),
        });
        onClose();
      } catch (err) {
        if (err instanceof ApiError) {
          setError(err.detail);
        } else {
          setError("上传失败，请重试");
        }
      }
    };
    reader.onerror = () => {
      setError("文件读取失败，请重试");
    };
  }

  return (
    <dialog
      open
      className="fixed inset-0 z-50 flex h-full w-full max-w-none items-center justify-center border-0 bg-ink-dark/40 p-4 backdrop-blur-[1px]"
      aria-labelledby="upload-modal-title"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploadMutation.isPending) {
          onClose();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !uploadMutation.isPending) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-ink-dark/10 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2
              id="upload-modal-title"
              className="text-lg font-semibold text-ink-dark"
            >
              上传书籍
            </h2>
            <p className="mt-0.5 text-xs text-ink-dark/50">
              支持 .txt、.pdf、.epub 或 .mobi，最大50MB
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploadMutation.isPending}
            aria-label="关闭弹窗"
            className="rounded-lg p-1 text-ink-dark/40 transition hover:bg-xuan-paper hover:text-ink-dark disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Drag and drop + click picker */}
          <div>
            <label
              htmlFor="book-file"
              onDragEnter={handleDragOver}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
                isDragging
                  ? "border-warm-red bg-warm-red/5"
                  : selectedFile
                    ? "border-warm-red/40 bg-xuan-paper/60"
                    : "border-ink-dark/15 bg-xuan-paper/40 hover:border-warm-red/40 hover:bg-xuan-paper/80"
              }`}
            >
              <span className="text-2xl" aria-hidden="true">
                {selectedFile ? "📖" : "📜"}
              </span>
              {selectedFile ? (
                <div className="mt-2 space-y-1">
                  <p className="max-w-xs truncate text-sm font-medium text-ink-dark">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-ink-dark/50">
                    {formatFileSize(selectedFile.size)} · 点击或拖拽更换文件
                  </p>
                </div>
              ) : (
                <div className="mt-2 space-y-1">
                  <p className="text-sm font-medium text-ink-dark/80">
                    点击选择文件，或拖拽到此处
                  </p>
                  <p className="text-xs text-ink-dark/45">
                    支持 TXT、PDF、EPUB、MOBI 格式，最大50MB
                  </p>
                </div>
              )}
              <input
                id="book-file"
                type="file"
                accept=".txt,.pdf,.epub,.mobi"
                ref={fileRef}
                onChange={(e) => applyFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
            {selectedFile && (
              <div className="mt-1.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                  className="text-xs text-ink-dark/45 hover:text-warm-red"
                >
                  移除已选文件
                </button>
              </div>
            )}
          </div>

          {/* Optional author */}
          <div>
            <label
              htmlFor="book-author"
              className="mb-1 block text-sm text-ink-dark/75"
            >
              作者（选填）
            </label>
            <input
              id="book-author"
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="留空将自动识别或标注为佚名"
              className="w-full rounded-lg border border-ink-dark/15 bg-xuan-paper/30 px-3 py-2 text-sm text-ink-dark placeholder:text-ink-dark/35 focus:border-warm-red/50 focus:outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-warm-red/10 px-3 py-2 text-sm text-warm-red"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={uploadMutation.isPending}
              className="rounded-lg border border-ink-dark/15 px-4 py-2 text-sm text-ink-dark/80 transition hover:bg-xuan-paper disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={uploadMutation.isPending}
              className="rounded-lg bg-warm-red px-5 py-2 text-sm font-medium text-white transition hover:bg-warm-red/90 disabled:opacity-50"
            >
              {uploadMutation.isPending ? "上传中…" : "上传"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

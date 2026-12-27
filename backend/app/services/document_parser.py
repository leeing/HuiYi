"""Document parser for extracting text, TOC, and metadata from book formats."""

from __future__ import annotations

import html
import importlib.util
import logging
import re
import shutil
import sys
import threading
from pathlib import Path
from typing import Any
from urllib.parse import unquote

from app.core.config import settings

logger = logging.getLogger("huiyi.document_parser")

_TXT_ENCODINGS = ("utf-8-sig", "utf-8", "gb18030", "big5", "latin-1")

_ITEM_DOCUMENT = 9

_ocr_lock = threading.Lock()
_ocr_engine: Any | None = None
_ocr_unavailable: bool = False


def reset_ocr_engine() -> None:
    """Reset the cached OCR engine state (primarily for tests)."""
    global _ocr_engine, _ocr_unavailable
    with _ocr_lock:
        _ocr_engine = None
        _ocr_unavailable = False


def _is_module_importable(module_name: str) -> bool:
    if module_name in sys.modules:
        return sys.modules[module_name] is not None
    try:
        return importlib.util.find_spec(module_name) is not None
    except (ImportError, ValueError):
        return False


def is_ocr_available() -> bool:
    """Return True if optional PDF OCR dependencies appear available."""
    if _ocr_unavailable:
        return False
    if _ocr_engine is not None:
        return _is_module_importable("pypdfium2")
    return _is_module_importable("rapidocr_onnxruntime") and _is_module_importable(
        "pypdfium2"
    )


def _get_ocr_engine() -> Any | None:
    """Lazily initialize and cache the optional RapidOCR engine."""
    global _ocr_engine, _ocr_unavailable
    if _ocr_engine is not None:
        return _ocr_engine
    if _ocr_unavailable:
        return None
    with _ocr_lock:
        if _ocr_engine is not None:
            return _ocr_engine
        if _ocr_unavailable:
            return None
        try:
            from rapidocr_onnxruntime import RapidOCR

            _ocr_engine = RapidOCR()
            return _ocr_engine
        except ImportError:
            logger.info(
                "Optional OCR dependency rapidocr-onnxruntime is unavailable; "
                "skipping PDF OCR fallback"
            )
            _ocr_unavailable = True
            return None
        except Exception as exc:
            logger.warning("Failed to initialize RapidOCR engine: %s", exc)
            _ocr_unavailable = True
            return None


def _count_non_whitespace(text: str) -> int:
    return len("".join(text.split()))


def _ocr_pdf_page(
    pdf_doc: Any,
    page_idx: int,
    ocr_engine: Any,
    render_scale: float,
) -> str:
    """Render a PDF page to an RGB array and run OCR on it."""
    import numpy as np

    page = pdf_doc[page_idx]
    try:
        bitmap = page.render(scale=render_scale)
        try:
            pil_img = bitmap.to_pil()
        finally:
            if hasattr(bitmap, "close"):
                bitmap.close()
    finally:
        if hasattr(page, "close"):
            page.close()

    if pil_img.mode != "RGB":
        pil_img = pil_img.convert("RGB")
    result, _elapse = ocr_engine(np.asarray(pil_img))
    if not result:
        return ""

    lines: list[str] = []
    for item in result:
        if isinstance(item, (list, tuple)) and len(item) >= 2:
            line_text = str(item[1]).strip()
            if line_text:
                lines.append(line_text)
    return "\n".join(lines)


# Compiled TOC heading patterns: (regex, default_level)
_TOC_PATTERNS: list[tuple[re.Pattern[str], int]] = [
    (
        re.compile(
            r"^第[一二三四五六七八九十百千万零〇两\d]+[卷部篇集](?:[\s:：、.．\-—].*)?$"
        ),
        1,
    ),
    (
        re.compile(
            r"^第[一二三四五六七八九十百千万零〇两\d]+[章节回](?:[\s:：、.．\-—].*)?$"
        ),
        2,
    ),
    (
        re.compile(
            r"^(序|序言|前言|引言|引子|楔子|自序|后记|尾声|番外|结语)(?:[\s:：].*)?$"
        ),
        1,
    ),
    (
        re.compile(
            r"^(Part|Book)\s+[\dIVXLCDM]+(?:[\s:：.\-—].*)?$",
            re.IGNORECASE,
        ),
        1,
    ),
    (
        re.compile(
            r"^(Chapter|Section)\s+[\dIVXLCDM]+(?:[\s:：.\-—].*)?$",
            re.IGNORECASE,
        ),
        2,
    ),
    (
        re.compile(
            r"^(Prologue|Epilogue|Introduction|Preface)(?:[\s:：.\-—].*)?$",
            re.IGNORECASE,
        ),
        1,
    ),
    (
        re.compile(r"^[一二三四五六七八九十百]+[、.．]\s*\S+"),
        2,
    ),
]

_NEAR_DUPLICATE_OFFSET_WINDOW = 30


def _normalize_title(title: str) -> str:
    return re.sub(r"[\s:：、.．\-—_]+", "", title).lower()


def _normalize_toc_levels(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not entries:
        return entries
    min_level = min(int(entry["level"]) for entry in entries)
    if min_level > 1:
        shift = min_level - 1
        for entry in entries:
            entry["level"] = max(1, int(entry["level"]) - shift)
    return entries


def _clean_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    cleaned = "\n".join(lines)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _flatten_epub_toc(toc: Any, level: int = 1) -> list[tuple[str, int, str | None]]:
    results: list[tuple[str, int, str | None]] = []
    if not toc:
        return results
    if isinstance(toc, (list, tuple)):
        if (
            isinstance(toc, tuple)
            and len(toc) == 2
            and isinstance(toc[1], (list, tuple))
        ):
            section, children = toc
            title = getattr(section, "title", None)
            href = getattr(section, "href", None)
            if title and str(title).strip():
                results.append((str(title).strip(), level, str(href) if href else None))
            results.extend(_flatten_epub_toc(children, level + 1))
        else:
            for item in toc:
                results.extend(_flatten_epub_toc(item, level))
        return results

    title = getattr(toc, "title", None)
    href = getattr(toc, "href", None)
    if title and str(title).strip():
        results.append((str(title).strip(), level, str(href) if href else None))
    return results


def _flatten_pdf_outline(outline: Any) -> list[str]:
    titles: list[str] = []
    if not outline:
        return titles
    if isinstance(outline, list):
        for item in outline:
            titles.extend(_flatten_pdf_outline(item))
        return titles
    title = getattr(outline, "title", None)
    if title and str(title).strip():
        titles.append(str(title).strip())
    return titles


def _href_keys(href: str | None) -> list[str]:
    if not href:
        return []
    base = unquote(href.split("#", 1)[0]).strip().lstrip("./")
    if not base:
        return []
    keys = [base, base.lower()]
    name = Path(base).name
    if name and name not in keys:
        keys.append(name)
        keys.append(name.lower())
    return keys


class DocumentParser:
    """Extract text, TOC, and metadata from PDF, EPUB, MOBI, and TXT files."""

    @staticmethod
    def extract_text(file_path: Path, file_type: str) -> str:
        """Extract plain text content from a document."""
        if file_type == "txt":
            return DocumentParser._extract_txt(file_path)
        elif file_type == "pdf":
            return DocumentParser._extract_pdf(file_path)
        elif file_type == "epub":
            return DocumentParser._extract_epub(file_path)
        elif file_type == "mobi":
            return DocumentParser._extract_mobi(file_path)
        else:
            logger.warning(
                "Unknown file type %s, falling back to text extraction", file_type
            )
            return DocumentParser._extract_txt(file_path)

    @staticmethod
    def extract_text_and_toc(
        file_path: Path, file_type: str
    ) -> tuple[str, list[dict[str, Any]]]:
        """Extract plain text content and structured table of contents."""
        if file_type == "epub":
            return DocumentParser.extract_epub_with_toc(file_path)
        if file_type == "pdf":
            return DocumentParser._extract_pdf_with_toc(file_path)
        if file_type == "mobi":
            return DocumentParser._extract_mobi_with_toc(file_path)
        text = DocumentParser.extract_text(file_path, file_type)
        return text, DocumentParser.extract_toc(text)

    @staticmethod
    def extract_metadata(file_path: Path, file_type: str) -> dict[str, Any]:
        """Extract metadata from a document."""
        if file_type == "txt":
            return DocumentParser._metadata_txt(file_path)
        elif file_type == "pdf":
            return DocumentParser._metadata_pdf(file_path)
        elif file_type == "epub":
            return DocumentParser._metadata_epub(file_path)
        elif file_type == "mobi":
            return DocumentParser._metadata_mobi(file_path)
        else:
            return {}

    @staticmethod
    def extract_toc(
        text: str, native_titles: list[str] | None = None
    ) -> list[dict[str, Any]]:
        """Extract structured TOC entries from text and optional native titles."""
        if not text:
            return []

        entries: list[dict[str, Any]] = []

        # 1. Regex-based line detection over text
        offset = 0
        for line in text.splitlines(keepends=True):
            stripped = line.strip()
            line_start = offset + (len(line) - len(line.lstrip()))
            offset += len(line)

            if not stripped or len(stripped) > 80:
                continue

            for pattern, level in _TOC_PATTERNS:
                if pattern.match(stripped):
                    # Skip numbered prose sentences ending with full stop
                    if pattern.pattern.startswith("^[一二三") and (
                        len(stripped) > 60 or stripped.endswith("。")
                    ):
                        continue
                    entries.append(
                        {
                            "title": stripped,
                            "char_offset": line_start,
                            "level": level,
                        }
                    )
                    break

        # 2. Integrate native titles (locate offsets in text)
        if native_titles:
            cursor = 0
            for raw_title in native_titles:
                title = raw_title.strip()
                if not title:
                    continue
                pos = text.find(title, cursor)
                if pos == -1:
                    pos = text.find(title)
                if pos == -1:
                    continue
                cursor = pos + len(title)
                entries.append(
                    {
                        "title": title,
                        "char_offset": pos,
                        "level": 1,
                    }
                )

        # 3. Sort and deduplicate near-identical entries
        entries.sort(key=lambda e: (int(e["char_offset"]), int(e["level"])))
        deduped = DocumentParser._dedupe_toc(entries)
        return _normalize_toc_levels(deduped)

    @staticmethod
    def _dedupe_toc(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
        result: list[dict[str, Any]] = []
        for entry in entries:
            norm = _normalize_title(str(entry["title"]))
            if not norm:
                continue
            off = int(entry["char_offset"])
            duplicate_idx: int | None = None
            for idx, existing in enumerate(result):
                ex_off = int(existing["char_offset"])
                ex_norm = _normalize_title(str(existing["title"]))
                if (
                    off == ex_off or abs(off - ex_off) < _NEAR_DUPLICATE_OFFSET_WINDOW
                ) and (norm == ex_norm or norm in ex_norm or ex_norm in norm):
                    duplicate_idx = idx
                    break
            if duplicate_idx is None:
                result.append(entry)
            else:
                # Prefer the more descriptive title at the same/near offset
                if len(str(entry["title"])) > len(str(result[duplicate_idx]["title"])):
                    result[duplicate_idx] = entry
        result.sort(key=lambda e: (int(e["char_offset"]), int(e["level"])))
        return result

    @staticmethod
    def _extract_txt(file_path: Path) -> str:
        """Extract text from plain text file trying common CJK and UTF encodings."""
        raw = file_path.read_bytes()
        for encoding in _TXT_ENCODINGS:
            try:
                return raw.decode(encoding)
            except UnicodeDecodeError:
                continue
        return raw.decode("latin-1", errors="replace")

    @staticmethod
    def _metadata_txt(file_path: Path) -> dict[str, Any]:
        """Get metadata from plain text file."""
        stat = file_path.stat()
        return {
            "file_size": stat.st_size,
            "pages": 1,
        }

    @staticmethod
    def _extract_pdf_with_toc(file_path: Path) -> tuple[str, list[dict[str, Any]]]:
        """Extract cleaned text and outline-assisted TOC from a PDF file."""
        pdf_doc: Any | None = None
        try:
            from pypdf import PdfReader

            reader = PdfReader(file_path)
            if reader.is_encrypted:
                try:
                    reader.decrypt("")
                except Exception:
                    logger.warning(
                        "Encrypted PDF could not be decrypted: %s", file_path
                    )
                    return "", []

            ocr_attempted_init = False
            ocr_engine: Any | None = None
            ocr_pages_done = 0
            ocr_pages_replaced = 0

            text_parts: list[str] = []
            for page_idx, page in enumerate(reader.pages):
                page_text = page.extract_text() or ""
                embedded_non_ws = _count_non_whitespace(page_text)

                if (
                    embedded_non_ws < settings.OCR_MIN_PAGE_TEXT_CHARS
                    and settings.OCR_ENABLED
                    and ocr_pages_done < settings.OCR_MAX_PAGES
                ):
                    if not ocr_attempted_init:
                        ocr_attempted_init = True
                        ocr_engine = _get_ocr_engine()
                        if ocr_engine is not None:
                            try:
                                import pypdfium2 as pdfium

                                pdf_doc = pdfium.PdfDocument(str(file_path))
                            except ImportError:
                                logger.info(
                                    "Optional OCR dependency pypdfium2 is unavailable; "
                                    "skipping PDF OCR fallback"
                                )
                                pdf_doc = None
                            except Exception as exc:
                                logger.warning(
                                    "Failed to open PDF for OCR rendering %s: %s",
                                    file_path,
                                    exc,
                                )
                                pdf_doc = None

                    if ocr_engine is not None and pdf_doc is not None:
                        ocr_pages_done += 1
                        try:
                            ocr_text = _ocr_pdf_page(
                                pdf_doc,
                                page_idx,
                                ocr_engine,
                                settings.OCR_RENDER_SCALE,
                            )
                            if (
                                ocr_text
                                and _count_non_whitespace(ocr_text) > embedded_non_ws
                            ):
                                page_text = ocr_text
                                ocr_pages_replaced += 1
                        except Exception as exc:
                            logger.warning(
                                "OCR failed on page %d of %s: %s",
                                page_idx + 1,
                                file_path,
                                exc,
                            )

                if page_text:
                    cleaned_page = _clean_text(page_text)
                    if cleaned_page:
                        text_parts.append(cleaned_page)

            if ocr_pages_done > 0:
                logger.info(
                    "PDF OCR processed %d page(s) (%d replaced) for %s",
                    ocr_pages_done,
                    ocr_pages_replaced,
                    file_path,
                )

            full_text = "\n\n".join(text_parts)

            native_titles: list[str] = []
            try:
                native_titles = _flatten_pdf_outline(reader.outline)
            except Exception as exc:
                logger.debug(
                    "PDF outline extraction skipped for %s: %s", file_path, exc
                )

            toc = DocumentParser.extract_toc(
                full_text, native_titles=native_titles or None
            )
            return full_text, toc
        except Exception as exc:  # pragma: no cover
            logger.error("PDF extraction failed for %s: %s", file_path, exc)
            return "", []
        finally:
            if pdf_doc is not None and hasattr(pdf_doc, "close"):
                pdf_doc.close()

    @staticmethod
    def _extract_pdf(file_path: Path) -> str:
        """Extract text from PDF file."""
        text, _ = DocumentParser._extract_pdf_with_toc(file_path)
        return text

    @staticmethod
    def _metadata_pdf(file_path: Path) -> dict[str, Any]:
        """Get metadata from PDF file."""
        ocr_available = is_ocr_available()
        try:
            from pypdf import PdfReader

            reader = PdfReader(file_path)
            if reader.is_encrypted:
                try:
                    reader.decrypt("")
                except Exception:
                    return {
                        "file_size": file_path.stat().st_size,
                        "pages": 0,
                        "encrypted": True,
                        "ocr_available": ocr_available,
                    }
            pdf_meta: dict[str, Any] = reader.metadata or {}
            return {
                "file_size": file_path.stat().st_size,
                "pages": len(reader.pages),
                "title": pdf_meta.get("/Title", ""),
                "author": pdf_meta.get("/Author", ""),
                "ocr_available": ocr_available,
            }
        except Exception as exc:  # pragma: no cover
            logger.error("PDF metadata extraction failed for %s: %s", file_path, exc)
            return {
                "file_size": file_path.stat().st_size,
                "pages": 0,
                "ocr_available": ocr_available,
            }

    @staticmethod
    def extract_epub_with_toc(file_path: Path) -> tuple[str, list[dict[str, Any]]]:
        """Extract EPUB text in spine order and map native TOC entries to offsets."""
        try:
            from ebooklib import epub

            book = epub.read_epub(str(file_path))

            doc_items: list[Any] = []
            seen_ids: set[str] = set()
            for spine_entry in getattr(book, "spine", []):
                item_id = (
                    spine_entry[0] if isinstance(spine_entry, tuple) else spine_entry
                )
                if not item_id or item_id in seen_ids:
                    continue
                item = book.get_item_with_id(item_id)
                if item is not None and item.get_type() == _ITEM_DOCUMENT:
                    doc_items.append(item)
                    seen_ids.add(str(item_id))

            if not doc_items:
                for item in book.get_items():
                    if item.get_type() == _ITEM_DOCUMENT:
                        doc_items.append(item)

            text_parts: list[str] = []
            href_offsets: dict[str, int] = {}
            current_offset = 0
            for item in doc_items:
                raw = item.get_content()
                content = (
                    raw.decode("utf-8", errors="ignore")
                    if isinstance(raw, bytes)
                    else str(raw)
                )
                stripped = DocumentParser._strip_html(content)
                if not stripped:
                    continue
                if text_parts:
                    current_offset += 2  # "\n\n" separator
                item_name = getattr(item, "file_name", None) or (
                    item.get_name() if hasattr(item, "get_name") else None
                )
                for key in _href_keys(item_name):
                    href_offsets.setdefault(key, current_offset)
                text_parts.append(stripped)
                current_offset += len(stripped)

            full_text = "\n\n".join(text_parts)

            flat_toc = _flatten_epub_toc(getattr(book, "toc", []))
            native_entries: list[dict[str, Any]] = []
            native_titles: list[str] = []
            for title, level, href in flat_toc:
                native_titles.append(title)
                doc_offset: int | None = None
                for key in _href_keys(href):
                    if key in href_offsets:
                        doc_offset = href_offsets[key]
                        break
                if doc_offset is not None:
                    found = full_text.find(title, doc_offset)
                    offset = (
                        found
                        if found != -1 and found < doc_offset + 2000
                        else doc_offset
                    )
                    native_entries.append(
                        {
                            "title": title,
                            "char_offset": offset,
                            "level": level,
                        }
                    )

            regex_toc = DocumentParser.extract_toc(
                full_text,
                native_titles=None if native_entries else (native_titles or None),
            )
            if native_entries:
                combined = DocumentParser._dedupe_toc(native_entries + regex_toc)
                return full_text, _normalize_toc_levels(combined)
            return full_text, regex_toc
        except Exception as exc:  # pragma: no cover
            logger.error("EPUB extraction failed for %s: %s", file_path, exc)
            return "", []

    @staticmethod
    def _extract_epub(file_path: Path) -> str:
        """Extract text from EPUB file."""
        text, _ = DocumentParser.extract_epub_with_toc(file_path)
        return text

    @staticmethod
    def _metadata_epub(file_path: Path) -> dict[str, Any]:
        """Get metadata from EPUB file."""
        try:
            from ebooklib import epub

            book = epub.read_epub(str(file_path))
            metadata: dict[str, Any] = {
                "file_size": file_path.stat().st_size,
            }
            title_data = book.get_metadata("DC", "title")
            if title_data:
                metadata["title"] = title_data[0][0] if title_data[0] else ""
            creator_data = book.get_metadata("DC", "creator")
            if creator_data:
                metadata["author"] = creator_data[0][0] if creator_data[0] else ""
            # Count document items (chapters/sections)
            chapters = [
                item for item in book.get_items() if item.get_type() == _ITEM_DOCUMENT
            ]
            metadata["chapters"] = len(chapters)
            return metadata
        except Exception as exc:  # pragma: no cover
            logger.error("EPUB metadata extraction failed for %s: %s", file_path, exc)
            return {"file_size": file_path.stat().st_size, "chapters": 0}

    @staticmethod
    def _extract_mobi_with_toc(file_path: Path) -> tuple[str, list[dict[str, Any]]]:
        """Extract text and TOC from MOBI/AZW3 file."""
        tempdir: str | None = None
        try:
            import mobi

            tempdir, extracted_path = mobi.extract(str(file_path))
            ext_path = Path(extracted_path) if extracted_path else None
            if ext_path is not None and ext_path.exists():
                suffix = ext_path.suffix.lower()
                if suffix == ".epub":
                    return DocumentParser.extract_epub_with_toc(ext_path)
                if suffix == ".pdf":
                    return DocumentParser._extract_pdf_with_toc(ext_path)
                if suffix in {".html", ".htm"}:
                    html_content = DocumentParser._extract_txt(ext_path)
                    text = DocumentParser._strip_html(html_content)
                    return text, DocumentParser.extract_toc(text)
                if suffix == ".txt":
                    text = DocumentParser._extract_txt(ext_path)
                    return text, DocumentParser.extract_toc(text)

            tmp_path = Path(tempdir)
            epub_files = sorted(tmp_path.rglob("*.epub"))
            if epub_files:
                return DocumentParser.extract_epub_with_toc(epub_files[0])

            html_files = sorted(
                list(tmp_path.rglob("*.html")) + list(tmp_path.rglob("*.htm"))
            )
            if html_files:
                content_parts = [
                    DocumentParser._strip_html(DocumentParser._extract_txt(hf))
                    for hf in html_files
                ]
                text = "\n\n".join(part for part in content_parts if part)
                return text, DocumentParser.extract_toc(text)

            text_files = sorted(tmp_path.rglob("*.txt"))
            if text_files:
                content_parts = [DocumentParser._extract_txt(tf) for tf in text_files]
                text = "\n\n".join(part for part in content_parts if part)
                return text, DocumentParser.extract_toc(text)

            return "", []
        except Exception as exc:  # pragma: no cover
            logger.error("MOBI extraction failed for %s: %s", file_path, exc)
            return "", []
        finally:
            if tempdir:
                shutil.rmtree(tempdir, ignore_errors=True)

    @staticmethod
    def _extract_mobi(file_path: Path) -> str:
        """Extract text from MOBI file."""
        text, _ = DocumentParser._extract_mobi_with_toc(file_path)
        return text

    @staticmethod
    def _metadata_mobi(file_path: Path) -> dict[str, Any]:
        """Get metadata from MOBI file."""
        tempdir: str | None = None
        try:
            import mobi

            tempdir, extracted_path = mobi.extract(str(file_path))
            metadata: dict[str, Any] = {"file_size": file_path.stat().st_size}
            ext_path = Path(extracted_path) if extracted_path else None
            if (
                ext_path is not None
                and ext_path.exists()
                and ext_path.suffix.lower() == ".epub"
            ):
                epub_meta = DocumentParser._metadata_epub(ext_path)
                epub_meta["file_size"] = file_path.stat().st_size
                return epub_meta

            tmp_path = Path(tempdir)
            opf_files = sorted(tmp_path.rglob("*.opf"))
            if opf_files:
                opf_content = opf_files[0].read_text(encoding="utf-8", errors="ignore")
                title_match = DocumentParser._extract_meta_from_opf(
                    opf_content, "title"
                )
                if title_match:
                    metadata["title"] = title_match
                author_match = DocumentParser._extract_meta_from_opf(
                    opf_content, "creator"
                )
                if author_match:
                    metadata["author"] = author_match
            return metadata
        except Exception as exc:  # pragma: no cover
            logger.error("MOBI metadata extraction failed for %s: %s", file_path, exc)
            return {"file_size": file_path.stat().st_size}
        finally:
            if tempdir:
                shutil.rmtree(tempdir, ignore_errors=True)

    @staticmethod
    def _extract_meta_from_opf(opf_content: str, meta_name: str) -> str | None:
        """Extract metadata from OPF file content."""
        if meta_name == "title":
            match = re.search(
                r"<dc:title[^>]*>([^<]+)</dc:title>", opf_content, re.IGNORECASE
            )
        elif meta_name == "creator":
            match = re.search(
                r"<dc:creator[^>]*>([^<]+)</dc:creator>", opf_content, re.IGNORECASE
            )
        else:
            return None
        return match.group(1).strip() if match else None

    @staticmethod
    def _strip_html(html_content: str) -> str:
        """Strip HTML tags while preserving heading and paragraph boundaries."""
        # Remove script and style elements
        html_content = re.sub(
            r"<script[^>]*>.*?</script>",
            "",
            html_content,
            flags=re.DOTALL | re.IGNORECASE,
        )
        html_content = re.sub(
            r"<style[^>]*>.*?</style>",
            "",
            html_content,
            flags=re.DOTALL | re.IGNORECASE,
        )
        # Preserve heading lines as standalone blocks
        html_content = re.sub(
            r"</?h[1-6][^>]*>", "\n\n", html_content, flags=re.IGNORECASE
        )
        # Replace line and block breaks
        html_content = re.sub(r"<br\s*/?>", "\n", html_content, flags=re.IGNORECASE)
        html_content = re.sub(
            r"</(?:p|li|tr|blockquote)>", "\n\n", html_content, flags=re.IGNORECASE
        )
        html_content = re.sub(r"</div>", "\n", html_content, flags=re.IGNORECASE)
        # Remove all remaining tags
        html_content = re.sub(r"<[^>]+>", "", html_content)
        # Decode all HTML entities (normalize non-breaking spaces)
        html_content = html.unescape(html_content).replace("\xa0", " ")
        # Clean up whitespace
        return _clean_text(html_content)

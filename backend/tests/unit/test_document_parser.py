from __future__ import annotations

import io
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

import pytest
from ebooklib import epub
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (
    DecodedStreamObject,
    DictionaryObject,
    NameObject,
)

from app.core.config import settings
from app.services import document_parser
from app.services.document_parser import DocumentParser, is_ocr_available


def _create_synthetic_pdf(
    path: Path,
    pages_text: list[str],
    *,
    title: str | None = None,
    author: str | None = None,
    outline_titles: list[tuple[str, int]] | None = None,
    password: str | None = None,
) -> None:
    writer = PdfWriter()
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    font_ref = writer._add_object(font)

    for text in pages_text:
        page = writer.add_blank_page(width=612, height=792)
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
        )
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1"))
        stream_ref = writer._add_object(stream)
        page[NameObject("/Contents")] = stream_ref

    meta: dict[str, str] = {}
    if title:
        meta["/Title"] = title
    if author:
        meta["/Author"] = author
    if meta:
        writer.add_metadata(meta)

    if outline_titles:
        for outline_title, page_index in outline_titles:
            writer.add_outline_item(title=outline_title, page_number=page_index)

    if password:
        writer.encrypt(password)

    with path.open("wb") as fh:
        writer.write(fh)


def _create_synthetic_epub(path: Path) -> None:
    book = epub.EpubBook()
    book.set_identifier("id-test-book")
    book.set_title("合成测试书")
    book.set_language("zh")
    book.add_author("测试作者")

    ch1 = epub.EpubHtml(title="第一章 相遇", file_name="chap_01.xhtml", lang="zh")
    ch1.content = (
        "<html><head><style>body{color:black}</style></head><body>"
        "<h1>第一章 相遇</h1>"
        "<p>这是第一章的内容。&amp; 还有&nbsp;空格。</p>"
        "</body></html>"
    )
    ch2 = epub.EpubHtml(title="第二章 重逢", file_name="chap_02.xhtml", lang="zh")
    ch2.content = (
        "<html><body>"
        "<h2>第二章 重逢</h2>"
        "<p>这是第二章的内容。</p>"
        "<script>alert('ignore')</script>"
        "</body></html>"
    )

    # Deliberately add ch2 before ch1, then enforce ch1 -> ch2 via spine.
    book.add_item(ch2)
    book.add_item(ch1)
    book.add_item(epub.EpubNcx())
    book.add_item(epub.EpubNav())

    book.spine = [ch1, ch2]
    book.toc = (
        (
            epub.Section("上卷 缘起", href="chap_01.xhtml"),
            (
                epub.Link("chap_01.xhtml", "第一章 相遇", "ch1"),
                epub.Link("chap_02.xhtml", "第二章 重逢", "ch2"),
            ),
        ),
    )

    epub.write_epub(str(path), book, {})


def test_extract_txt_utf8_and_bom(tmp_path: Path) -> None:
    text = "第一章 开始\n你好，会意！"
    utf8_path = tmp_path / "utf8.txt"
    utf8_path.write_bytes(text.encode("utf-8"))
    assert DocumentParser.extract_text(utf8_path, "txt") == text

    bom_path = tmp_path / "bom.txt"
    bom_path.write_bytes(text.encode("utf-8-sig"))
    assert DocumentParser.extract_text(bom_path, "txt") == text


def test_extract_txt_gb18030_and_latin1_fallback(tmp_path: Path) -> None:
    gb_text = "第一回 甄士隐梦幻识通灵\n贾雨村风尘怀闺秀"
    gb_path = tmp_path / "gb.txt"
    gb_path.write_bytes(gb_text.encode("gb18030"))
    assert DocumentParser.extract_text(gb_path, "txt") == gb_text

    # Single trailing high byte fails UTF-8, GB18030, and Big5 -> latin-1 fallback
    latin_path = tmp_path / "latin.txt"
    latin_path.write_bytes(b"caf\xe9")
    assert DocumentParser.extract_text(latin_path, "txt") == "café"


def test_strip_html_preserves_headings_and_removes_scripts() -> None:
    raw_html = (
        "<html><head><style>.a{display:none}</style></head>"
        "<body><h1>第一章 标题</h1>"
        "<p>第一段&nbsp;内容&amp;测试&#39;ok&#39;&mdash;结束</p>"
        "<script>console.log('x')</script>"
        "<div>第二行<br/>第三行</div></body></html>"
    )
    cleaned = DocumentParser._strip_html(raw_html)
    assert "console.log" not in cleaned
    assert "display:none" not in cleaned
    assert "第一章 标题\n\n第一段 内容&测试'ok'—结束" in cleaned
    assert "第二行\n第三行" in cleaned


def test_extract_epub_metadata_spine_and_toc(tmp_path: Path) -> None:
    epub_path = tmp_path / "sample.epub"
    _create_synthetic_epub(epub_path)

    meta = DocumentParser.extract_metadata(epub_path, "epub")
    assert meta["title"] == "合成测试书"
    assert meta["author"] == "测试作者"
    # ch1, ch2 (plus nav doc item if ebooklib marks it as ITEM_DOCUMENT)
    assert meta["chapters"] >= 2

    text, toc = DocumentParser.extract_epub_with_toc(epub_path)
    assert "第一章 相遇" in text
    assert "第二章 重逢" in text
    assert "alert(" not in text
    assert "color:black" not in text
    # Spine ordering respected: ch1 appears before ch2
    assert text.index("第一章 相遇") < text.index("第二章 重逢")

    titles = [entry["title"] for entry in toc]
    assert "第一章 相遇" in titles
    assert "第二章 重逢" in titles
    assert any("上卷 缘起" in t for t in titles)
    offsets = [entry["char_offset"] for entry in toc]
    assert offsets == sorted(offsets)


def test_extract_pdf_text_metadata_and_outline(tmp_path: Path) -> None:
    pdf_path = tmp_path / "sample.pdf"
    _create_synthetic_pdf(
        pdf_path,
        [
            "Chapter 1 Beginning",
            "Chapter 2 Journey",
        ],
        title="Sample PDF",
        author="Jane Doe",
        outline_titles=[("Chapter 1 Beginning", 0), ("Chapter 2 Journey", 1)],
    )

    meta = DocumentParser.extract_metadata(pdf_path, "pdf")
    assert meta["title"] == "Sample PDF"
    assert meta["author"] == "Jane Doe"
    assert meta["pages"] == 2

    text, toc = DocumentParser.extract_text_and_toc(pdf_path, "pdf")
    assert "Chapter 1 Beginning" in text
    assert "Chapter 2 Journey" in text
    assert [t["title"] for t in toc] == ["Chapter 1 Beginning", "Chapter 2 Journey"]
    assert toc[0]["char_offset"] < toc[1]["char_offset"]


def test_extract_pdf_empty_and_encrypted_graceful(tmp_path: Path) -> None:
    blank_path = tmp_path / "blank.pdf"
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    with blank_path.open("wb") as fh:
        writer.write(fh)

    text, toc = DocumentParser.extract_text_and_toc(blank_path, "pdf")
    assert text == ""
    assert toc == []

    encrypted_path = tmp_path / "secret.pdf"
    _create_synthetic_pdf(encrypted_path, ["Secret text"], password="topsecret")
    enc_text, enc_toc = DocumentParser.extract_text_and_toc(encrypted_path, "pdf")
    assert enc_text == ""
    assert enc_toc == []


def test_extract_mobi_html_and_epub_delegation_and_cleanup(tmp_path: Path) -> None:
    # Case 1: mobi7/book.html inside tempdir
    fake_temp_html = Path(tempfile.mkdtemp(prefix="test_mobi_html_"))
    mobi7_dir = fake_temp_html / "mobi7"
    mobi7_dir.mkdir(parents=True)
    html_file = mobi7_dir / "book.html"
    html_file.write_text("<h1>第一章 起点</h1><p>正文内容</p>", encoding="utf-8")
    dummy_mobi = tmp_path / "book1.mobi"
    dummy_mobi.write_bytes(b"placeholder")

    with patch("mobi.extract", return_value=(str(fake_temp_html), str(html_file))):
        text, toc = DocumentParser.extract_text_and_toc(dummy_mobi, "mobi")
    assert "第一章 起点" in text
    assert "正文内容" in text
    assert toc[0]["title"] == "第一章 起点"
    assert not fake_temp_html.exists()

    # Case 2: KF8 mobi8/book.epub delegation
    fake_temp_epub = Path(tempfile.mkdtemp(prefix="test_mobi_epub_"))
    mobi8_dir = fake_temp_epub / "mobi8"
    mobi8_dir.mkdir(parents=True)
    epub_file = mobi8_dir / "book.epub"
    _create_synthetic_epub(epub_file)
    dummy_azw = tmp_path / "book2.mobi"
    dummy_azw.write_bytes(b"placeholder")

    with patch("mobi.extract", return_value=(str(fake_temp_epub), str(epub_file))):
        text, toc = DocumentParser.extract_text_and_toc(dummy_azw, "mobi")
    assert "第一章 相遇" in text
    assert any(item["title"] == "第二章 重逢" for item in toc)
    assert not fake_temp_epub.exists()


def test_extract_toc_rich_cjk_and_english_patterns() -> None:
    text = "\n".join(
        [
            "序言 写在前面",
            "一些导语文字。",
            "第一卷 山海",
            "第一章 启程",
            "一、准备行囊",
            "一、这是一段很长的正文句子不应该被识别为目录章节标题因为它以句号结尾。",
            "Part I Awakening",
            "Chapter 1 The Gate",
            "Prologue",
            "二、踏上旅途",
            "后记 致谢",
            "Epilogue",
        ]
    )
    toc = DocumentParser.extract_toc(text)
    titles = [item["title"] for item in toc]
    assert titles == [
        "序言 写在前面",
        "第一卷 山海",
        "第一章 启程",
        "一、准备行囊",
        "Part I Awakening",
        "Chapter 1 The Gate",
        "Prologue",
        "二、踏上旅途",
        "后记 致谢",
        "Epilogue",
    ]
    offsets = [item["char_offset"] for item in toc]
    assert offsets == sorted(offsets)


def test_extract_toc_merges_and_dedupes_native_titles() -> None:
    text = (
        "楔子\n引子文字。\n\n"
        "第一回 甄士隐梦幻识通灵\n开篇内容。\n\n"
        "特别附录\n附录内容。"
    )
    toc = DocumentParser.extract_toc(
        text,
        native_titles=["第一回 甄士隐梦幻识通灵", "特别附录"],
    )
    titles = [item["title"] for item in toc]
    assert titles == ["楔子", "第一回 甄士隐梦幻识通灵", "特别附录"]


def _render_text_page_image(lines: list[str]) -> Image.Image:
    img = Image.new("RGB", (1200, 400), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 48)
    for idx, line in enumerate(lines):
        draw.text((60, 80 + idx * 100), line, fill="black", font=font)
    return img


def _create_scanned_pdf(path: Path, pages_lines: list[list[str]]) -> None:
    images = [_render_text_page_image(lines) for lines in pages_lines]
    images[0].save(
        path,
        "PDF",
        resolution=150.0,
        save_all=len(images) > 1,
        append_images=images[1:],
    )


def test_extract_scanned_pdf_with_real_ocr(tmp_path: Path) -> None:
    pdf_path = tmp_path / "scanned.pdf"
    _create_scanned_pdf(
        pdf_path,
        [["Chapter 1 Scanned Reading Test", "Hello HuiYi OCR 2026"]],
    )
    assert (PdfReader(pdf_path).pages[0].extract_text() or "") == ""

    meta = DocumentParser.extract_metadata(pdf_path, "pdf")
    assert meta["ocr_available"] is True

    text = DocumentParser.extract_text(pdf_path, "pdf")
    assert "Scanned" in text
    assert "HuiYi" in text
    assert "OCR" in text

    full_text, toc = DocumentParser.extract_text_and_toc(pdf_path, "pdf")
    assert "HuiYi" in full_text
    assert any("Chapter 1" in entry["title"] for entry in toc)


def test_extract_mixed_text_and_scanned_pdf_skips_text_page(tmp_path: Path) -> None:
    embedded_path = tmp_path / "embedded.pdf"
    embedded_text = (
        "Chapter 1 Embedded Digital Text Layer With Plenty Of Characters For Skipping"
    )
    _create_synthetic_pdf(embedded_path, [embedded_text])

    scanned_page_buf = io.BytesIO()
    _render_text_page_image(
        ["Chapter 2 Scanned Image Page", "SecondPage HuiYi OCR"]
    ).save(scanned_page_buf, "PDF", resolution=150.0)
    scanned_page_buf.seek(0)

    mixed_path = tmp_path / "mixed.pdf"
    writer = PdfWriter()
    writer.append(PdfReader(embedded_path))
    writer.append(PdfReader(scanned_page_buf))
    with mixed_path.open("wb") as fh:
        writer.write(fh)

    assert len(
        "".join((PdfReader(mixed_path).pages[0].extract_text() or "").split())
    ) >= (settings.OCR_MIN_PAGE_TEXT_CHARS)
    assert (PdfReader(mixed_path).pages[1].extract_text() or "") == ""

    ocr_pages_called: list[int] = []
    orig_ocr_page = document_parser._ocr_pdf_page

    def _spy_ocr_page(
        pdf_doc: object,
        page_idx: int,
        ocr_engine: object,
        render_scale: float,
    ) -> str:
        ocr_pages_called.append(page_idx)
        return orig_ocr_page(pdf_doc, page_idx, ocr_engine, render_scale)

    with patch.object(document_parser, "_ocr_pdf_page", side_effect=_spy_ocr_page):
        text = DocumentParser.extract_text(mixed_path, "pdf")

    assert ocr_pages_called == [1]
    assert "Embedded Digital Text Layer" in text
    assert "Scanned" in text
    assert "OCR" in text


def test_extract_scanned_pdf_skipped_when_ocr_disabled(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pdf_path = tmp_path / "disabled.pdf"
    _create_scanned_pdf(pdf_path, [["Chapter 1 Disabled OCR Test"]])
    monkeypatch.setattr(settings, "OCR_ENABLED", False)

    with patch.object(document_parser, "_get_ocr_engine") as mock_get_engine:
        text, toc = DocumentParser.extract_text_and_toc(pdf_path, "pdf")

    mock_get_engine.assert_not_called()
    assert text == ""
    assert toc == []


def test_extract_scanned_pdf_respects_ocr_max_pages(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pdf_path = tmp_path / "multipage_scan.pdf"
    _create_scanned_pdf(
        pdf_path,
        [
            ["PageOne Marker Alpha"],
            ["PageTwo Marker Beta"],
            ["PageThree Marker Gamma"],
        ],
    )
    monkeypatch.setattr(settings, "OCR_MAX_PAGES", 1)

    ocr_pages_called: list[int] = []
    orig_ocr_page = document_parser._ocr_pdf_page

    def _spy_ocr_page(
        pdf_doc: object,
        page_idx: int,
        ocr_engine: object,
        render_scale: float,
    ) -> str:
        ocr_pages_called.append(page_idx)
        return orig_ocr_page(pdf_doc, page_idx, ocr_engine, render_scale)

    with patch.object(document_parser, "_ocr_pdf_page", side_effect=_spy_ocr_page):
        text = DocumentParser.extract_text(pdf_path, "pdf")

    assert ocr_pages_called == [0]
    assert "Alpha" in text
    assert "Beta" not in text
    assert "Gamma" not in text


def test_extract_scanned_pdf_graceful_when_ocr_unavailable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pdf_path = tmp_path / "unavailable.pdf"
    _create_scanned_pdf(pdf_path, [["Chapter 1 Fallback Test"]])

    # Case 1: _get_ocr_engine returns None
    with patch.object(document_parser, "_get_ocr_engine", return_value=None):
        text, toc = DocumentParser.extract_text_and_toc(pdf_path, "pdf")
    assert text == ""
    assert toc == []

    # Case 2: optional dependency import raises ImportError
    document_parser.reset_ocr_engine()
    try:
        monkeypatch.setitem(sys.modules, "rapidocr_onnxruntime", None)
        assert is_ocr_available() is False
        assert (
            DocumentParser.extract_metadata(pdf_path, "pdf")["ocr_available"] is False
        )
        assert DocumentParser.extract_text(pdf_path, "pdf") == ""
        assert document_parser._get_ocr_engine() is None
    finally:
        monkeypatch.undo()
        document_parser.reset_ocr_engine()

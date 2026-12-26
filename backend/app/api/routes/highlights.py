from fastapi import APIRouter, HTTPException
from fastapi.responses import PlainTextResponse

from app.api.deps import SessionDep
from app.schemas.highlights import (
    BookmarkCreateRequest,
    BookmarkListResponse,
    BookmarkOut,
    HighlightCreateRequest,
    HighlightListResponse,
    HighlightOut,
    HighlightUpdateRequest,
)
from app.services import highlight_service

router = APIRouter()


@router.get("/highlights", response_model=HighlightListResponse)
def list_highlights(
    user_id: str,
    session: SessionDep,
    book_id: str | None = None,
    color: str | None = None,
    q: str | None = None,
) -> HighlightListResponse:
    return highlight_service.list_highlights(
        user_id=user_id,
        session=session,
        book_id=book_id,
        color=color,
        q=q,
    )


@router.get("/highlights/export", response_class=PlainTextResponse)
def export_highlights(
    user_id: str,
    session: SessionDep,
    book_id: str | None = None,
) -> PlainTextResponse:
    markdown = highlight_service.export_highlights_markdown(
        user_id=user_id,
        session=session,
        book_id=book_id,
    )
    return PlainTextResponse(
        content=markdown,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="huiyi-notes.md"'},
    )


@router.post("/highlights", response_model=HighlightOut)
def create_highlight(
    req: HighlightCreateRequest,
    session: SessionDep,
) -> HighlightOut:
    try:
        return highlight_service.create_highlight(req, session)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/highlights/{highlight_id}", response_model=HighlightOut)
def update_highlight(
    highlight_id: str,
    req: HighlightUpdateRequest,
    session: SessionDep,
) -> HighlightOut:
    try:
        return highlight_service.update_highlight(highlight_id, req, session)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/highlights/{highlight_id}")
def delete_highlight(highlight_id: str, session: SessionDep) -> dict[str, str]:
    try:
        return highlight_service.delete_highlight(highlight_id, session)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/bookmarks", response_model=BookmarkListResponse)
def list_bookmarks(
    user_id: str,
    book_id: str,
    session: SessionDep,
) -> BookmarkListResponse:
    return highlight_service.list_bookmarks(
        user_id=user_id,
        book_id=book_id,
        session=session,
    )


@router.post("/bookmarks", response_model=BookmarkOut)
def create_bookmark(
    req: BookmarkCreateRequest,
    session: SessionDep,
) -> BookmarkOut:
    try:
        return highlight_service.upsert_bookmark(req, session)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/bookmarks/{bookmark_id}")
def delete_bookmark(bookmark_id: str, session: SessionDep) -> dict[str, str]:
    try:
        return highlight_service.delete_bookmark(bookmark_id, session)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

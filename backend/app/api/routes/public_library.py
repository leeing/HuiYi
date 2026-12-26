from fastapi import APIRouter, HTTPException

from app.api.deps import SessionDep
from app.schemas.public_library import (
    AddPublicBookRequest,
    AddPublicBookResponse,
    PublicLibraryResponse,
)
from app.services import public_library_service

router = APIRouter()


@router.get("/public_library", response_model=PublicLibraryResponse)
def list_public_library(
    session: SessionDep,
    user_id: str | None = None,
    category: str | None = None,
    q: str | None = None,
) -> PublicLibraryResponse:
    return public_library_service.list_public_books(
        session=session,
        user_id=user_id,
        category=category,
        q=q,
    )


@router.post("/public_library/{slug}/add", response_model=AddPublicBookResponse)
def add_public_book_to_shelf(
    slug: str,
    req: AddPublicBookRequest,
    session: SessionDep,
) -> AddPublicBookResponse:
    try:
        return public_library_service.add_public_book(
            slug=slug,
            user_id=req.user_id,
            session=session,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

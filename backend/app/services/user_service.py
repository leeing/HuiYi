import logging
from datetime import UTC, datetime

from sqlmodel import Session, col, select

from app.models.models import Book, ReadingLog, User
from app.schemas.users import (
    CurrentBookResponse,
    UpdateCurrentBookRequest,
    UpdateUserProfileRequest,
    UserProfileResponse,
)

logger = logging.getLogger("huiyi.users")


class UsernameTakenError(ValueError):
    """Raised when attempting to rename a user to an existing username."""


def get_user_profile(user_id: str, session: Session) -> UserProfileResponse:
    user = session.get(User, user_id)
    if not user:
        raise LookupError(f"User not found: {user_id}")
    return UserProfileResponse(
        username=user.username,
        avatar=user.avatar,
        signature=user.signature,
    )


def update_user_profile(
    req: UpdateUserProfileRequest, session: Session
) -> UserProfileResponse:
    user = session.get(User, req.user_id)
    if not user:
        raise LookupError(f"User not found: {req.user_id}")

    if req.username is not None:
        new_username = req.username.strip()
        if not new_username:
            raise ValueError("Username cannot be empty")
        if new_username != user.username:
            existing = session.exec(
                select(User).where(User.username == new_username, User.id != user.id)
            ).first()
            if existing is not None:
                raise UsernameTakenError(f"Username already taken: {new_username}")
            user.username = new_username

    if req.avatar is not None:
        user.avatar = req.avatar
    if req.signature is not None:
        user.signature = req.signature

    session.add(user)
    session.commit()
    session.refresh(user)
    logger.info("Updated user profile user_id=%s username=%s", user.id, user.username)
    return UserProfileResponse(
        username=user.username,
        avatar=user.avatar,
        signature=user.signature,
    )


def get_current_book(user_id: str, session: Session) -> CurrentBookResponse:
    user = session.get(User, user_id)
    if not user:
        raise LookupError(f"User not found: {user_id}")

    book_id = user.current_book_id
    if not book_id:
        book = session.exec(
            select(Book)
            .where(Book.user_id == user_id)
            .order_by(col(Book.added_at).desc())
        ).first()
        if book:
            return CurrentBookResponse(
                book_id=book.id, title=book.title, author=book.author
            )
        return CurrentBookResponse(book_id=None)

    book = session.get(Book, book_id)
    if not book:
        return CurrentBookResponse(book_id=None)
    return CurrentBookResponse(book_id=book.id, title=book.title, author=book.author)


def update_current_book(
    req: UpdateCurrentBookRequest, session: Session
) -> dict[str, bool]:
    user = session.get(User, req.user_id)
    if not user:
        raise LookupError(f"User not found: {req.user_id}")
    user.current_book_id = req.book_id
    session.add(user)

    if req.progress is not None or req.current_page is not None:
        book = session.get(Book, req.book_id)
        if book and book.user_id == req.user_id:
            if req.progress is not None:
                book.progress = max(0, min(100, req.progress))
            if req.current_page is not None:
                new_page = max(0, req.current_page)
                page_changed = new_page != book.current_page
                book.current_page = new_page
                now = datetime.now(UTC)
                book.last_read_at = now

                today = now.strftime("%Y-%m-%d")
                log = session.exec(
                    select(ReadingLog).where(
                        ReadingLog.user_id == req.user_id,
                        ReadingLog.book_id == req.book_id,
                        ReadingLog.read_date == today,
                    )
                ).first()
                if log is None:
                    log = ReadingLog(
                        user_id=req.user_id,
                        book_id=req.book_id,
                        read_date=today,
                        duration_seconds=0,
                        pages_read=1 if page_changed else 0,
                        updated_at=now,
                    )
                else:
                    if page_changed:
                        log.pages_read += 1
                    log.updated_at = now
                session.add(log)
            session.add(book)
        elif book:
            logger.warning(
                "Progress/page update skipped: book_id=%s "
                "does not belong to user_id=%s",
                req.book_id,
                req.user_id,
            )

    session.commit()
    logger.info(
        "Updated current book user_id=%s book_id=%s progress=%s current_page=%s",
        req.user_id,
        req.book_id,
        req.progress,
        req.current_page,
    )
    return {"success": True}

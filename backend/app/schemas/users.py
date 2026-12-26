from pydantic import BaseModel


class UserProfileResponse(BaseModel):
    username: str
    avatar: str
    signature: str


class UpdateUserProfileRequest(BaseModel):
    user_id: str
    avatar: str | None = None
    signature: str | None = None
    username: str | None = None


class UpdateCurrentBookRequest(BaseModel):
    user_id: str
    book_id: str
    progress: int | None = None
    current_page: int | None = None


class CurrentBookResponse(BaseModel):
    book_id: str | None
    title: str | None = None
    author: str | None = None

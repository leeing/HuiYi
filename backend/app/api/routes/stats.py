from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.api.deps import SessionDep
from app.schemas.stats import (
    ReadingActivityRequest,
    ReadingActivityResponse,
    StatsResponse,
)
from app.services import stats_service

router = APIRouter()


@router.post("/reading_activity", response_model=ReadingActivityResponse)
def reading_activity(
    req: ReadingActivityRequest, session: SessionDep
) -> ReadingActivityResponse:
    try:
        return stats_service.record_reading_activity(req, session)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/stats", response_model=StatsResponse)
def stats(user_id: str, session: SessionDep, year: int | None = None) -> StatsResponse:
    try:
        return stats_service.get_stats(user_id, session, year=year)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

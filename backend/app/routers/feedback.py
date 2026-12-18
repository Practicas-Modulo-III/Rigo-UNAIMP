from datetime import datetime
import json
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_session
from app.models import RAGFeedback, User
from app.routers.auth import get_current_admin_user
from app.security import enforce_rate_limit

router = APIRouter(prefix="/api/feedback", tags=["feedback"])


class FeedbackRequest(BaseModel):
    message_id: str = Field(min_length=1, max_length=40)
    rating: int = Field(ge=-1, le=1)
    source_codes: list[Annotated[str, Field(min_length=1, max_length=40)]] = Field(default_factory=list, max_length=10)
    comment: str | None = Field(default=None, max_length=1000)


class FeedbackResponse(BaseModel):
    id: int
    message_id: str
    rating: int
    source_codes: list[str]
    comment: str | None
    created_at: datetime

    class Config:
        from_attributes = True


class FeedbackItem(BaseModel):
    id: int
    rating: int
    source_codes: list[str]
    comment: str | None
    created_at: datetime


class FeedbackSummary(BaseModel):
    total: int
    positive: int
    neutral: int
    negative: int
    recent: list[FeedbackItem]


@router.post("/", status_code=status.HTTP_201_CREATED)
def submit_feedback(
    request: Request,
    payload: FeedbackRequest,
    session: Session = Depends(get_session),
) -> FeedbackResponse:
    enforce_rate_limit(request, "feedback", 5, 60)
    if payload.rating not in (-1, 0, 1):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="rating must be -1 (dislike), 0 (neutral), or 1 (like)",
        )
    source_codes = list(dict.fromkeys(payload.source_codes))
    fb = RAGFeedback(
        message_id=payload.message_id,
        rating=payload.rating,
        source_codes=json.dumps(source_codes, ensure_ascii=False),
        comment=payload.comment,
    )
    session.add(fb)
    session.commit()
    session.refresh(fb)
    return FeedbackResponse(
        id=fb.id,
        message_id=fb.message_id,
        rating=fb.rating,
        source_codes=source_codes,
        comment=fb.comment,
        created_at=fb.created_at,
    )


@router.get("/summary", response_model=FeedbackSummary)
def feedback_summary(
    _: User = Depends(get_current_admin_user),
    session: Session = Depends(get_session),
) -> FeedbackSummary:
    counts = session.execute(
        select(RAGFeedback.rating, func.count(RAGFeedback.id)).group_by(RAGFeedback.rating)
    ).all()
    by_rating = {rating: count for rating, count in counts}
    recent_rows = session.scalars(
        select(RAGFeedback)
        .order_by(RAGFeedback.created_at.desc())
        .limit(50)
    ).all()
    return FeedbackSummary(
        total=sum(by_rating.values()),
        positive=by_rating.get(1, 0),
        neutral=by_rating.get(0, 0),
        negative=by_rating.get(-1, 0),
        recent=[
            FeedbackItem(
                id=item.id,
                rating=item.rating,
                source_codes=json.loads(item.source_codes or "[]"),
                comment=item.comment,
                created_at=item.created_at,
            )
            for item in recent_rows
        ],
    )

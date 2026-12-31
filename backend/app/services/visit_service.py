"""방문 기록 요약.

방문은 예전부터 있던 `VisitorEvent` 표에 쌓인다(`POST /analytics/event`). 이 파일은 그 표를
관리자 화면이 읽는 모양으로 줄인다. 남기는 것은 시각, 화면 종류, 익명 세션 id 뿐이고 IP 는 받지 않는다.

- `KINDS`: 이벤트 이름 → 화면 종류. 여기 없는 이벤트(건물 고르기, 빠른 이동 등)는 방문으로 세지 않는다.
- `NOTIFY`: 휴대폰을 울리는 종류. 이력서를 연 것과 PDF 를 받은 것뿐이다.
- `is_bot`: User-Agent 로 거른다. 스크립트를 돌리는 로봇만 여기까지 오므로 흔한 이름만 본다.
"""

from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.config import settings
from app.models import VisitorEvent
from app.schemas import VisitRow, VisitSummaryOut
from app.time_utils import today_local

KINDS: dict[str, str] = {
    "landing_view": "landing",
    "resume_view": "resume",
    "project_detail": "detail",
    "resume_pdf": "pdf",
    "page_view": "village",
    "npc_message": "chat",
    "atelier_enter": "atelier",
}

KIND_LABEL: dict[str, str] = {
    "landing": "첫 화면에 들어왔어요",
    "resume": "이력서를 열었어요",
    "detail": "프로젝트 상세를 봤어요",
    "pdf": "이력서 PDF 를 받았어요",
    "village": "마을에 들어왔어요",
    "chat": "NPC 와 대화했어요",
    "atelier": "의뢰 공방에 들어왔어요",
}

NOTIFY: frozenset[str] = frozenset({"resume", "pdf"})

_BOT = re.compile(
    r"bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|uptime|"
    r"python-requests|curl|wget|axios|node-fetch|go-http|scrapy|facebookexternalhit|kakaotalk-scrap",
    re.IGNORECASE,
)


def is_bot(user_agent: str | None) -> bool:
    """빈 User-Agent 도 로봇으로 본다. 브라우저는 비워 보내지 않는다."""
    if not user_agent or not user_agent.strip():
        return True
    return bool(_BOT.search(user_agent))


def kind_of(event_type: str) -> str | None:
    return KINDS.get(event_type)


def label_for(kind: str, target_label: str = "") -> str:
    """상세는 어느 프로젝트인지까지 적는다. 이름은 화면이 보낸 공개 제목이다."""
    if kind == "detail" and target_label:
        return f"{target_label} 상세를 봤어요"
    return KIND_LABEL.get(kind, kind)


def day_bounds_utc(day: date) -> tuple[datetime, datetime]:
    """그날(한국 시간)의 시작과 끝을 UTC 로. 표의 created_at 은 UTC 로 저장된다."""
    tz = ZoneInfo(settings.local_timezone)
    start = datetime.combine(day, time.min, tzinfo=tz).astimezone(timezone.utc)
    return start, start + timedelta(days=1)


def _naive(value: datetime) -> datetime:
    # SQLite 는 시간대 없이 저장한다. 비교도 시간대 없는 UTC 로 한다(Postgres 는 알아서 맞춘다).
    return value.replace(tzinfo=None)


def _between(db: Session, start: datetime, end: datetime):
    dialect = db.get_bind().dialect.name
    lo, hi = (_naive(start), _naive(end)) if dialect == "sqlite" else (start, end)
    return db.query(VisitorEvent).filter(
        VisitorEvent.created_at >= lo,
        VisitorEvent.created_at < hi,
        VisitorEvent.event_type.in_(list(KINDS)),
    )


def summarize(db: Session, day: date | None = None, limit: int = 40) -> VisitSummaryOut:
    day = day or today_local()
    start, end = day_bounds_utc(day)
    base = _between(db, start, end)

    visitors = (
        base.filter(VisitorEvent.session_id != "")
        .with_entities(func.count(func.distinct(VisitorEvent.session_id)))
        .scalar()
        or 0
    )
    counts = {kind: 0 for kind in KIND_LABEL}
    for event_type, n in base.with_entities(VisitorEvent.event_type, func.count(VisitorEvent.id)).group_by(
        VisitorEvent.event_type
    ):
        counts[KINDS[event_type]] += n

    rows = base.order_by(desc(VisitorEvent.created_at), desc(VisitorEvent.id)).limit(limit).all()
    recent = []
    for row in rows:
        kind = KINDS[row.event_type]
        at = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=timezone.utc)
        recent.append(
            VisitRow(at=at, kind=kind, label=label_for(kind, row.label), target=row.target_id)
        )
    return VisitSummaryOut(date=day, visitors=visitors, counts=counts, recent=recent)


def seen_recently(db: Session, event_type: str, session_id: str, minutes: int = 30, exclude_id: int | None = None) -> bool:
    """같은 사람이 같은 일을 방금도 했나. 새로고침이나 연달아 누르기에 다시 울리지 않게 한다."""
    if not session_id:
        return False
    since = datetime.now(timezone.utc) - timedelta(minutes=minutes)
    if db.get_bind().dialect.name == "sqlite":
        since = _naive(since)
    query = db.query(VisitorEvent.id).filter(
        VisitorEvent.event_type == event_type,
        VisitorEvent.session_id == session_id,
        VisitorEvent.created_at >= since,
    )
    if exclude_id is not None:
        query = query.filter(VisitorEvent.id != exclude_id)
    return query.first() is not None

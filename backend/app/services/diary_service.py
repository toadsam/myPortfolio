"""관리자의 그날 일기 — 읽기와 덮어쓰기.

일기는 마을로 나가지 않는다. 건물 불빛, NPC 프롬프트, 공개 라우트 어디에서도 읽지
않고 `/admin/diary` 만 이 파일을 부른다. 빈 글로 저장하면 그날 행을 지운다(빈 행을
남기면 "일기 쓴 날"을 셀 때 틀어진다).
"""

from datetime import date as dt_date

from sqlalchemy.orm import Session

from app.models import DiaryEntry
from app.time_utils import today_local


def get_diary(db: Session, day: dt_date | None = None) -> DiaryEntry | None:
    day = day or today_local()
    return db.query(DiaryEntry).filter(DiaryEntry.date == day).first()


def save_diary(db: Session, day: dt_date | None, text: str) -> DiaryEntry | None:
    day = day or today_local()
    entry = get_diary(db, day)
    body = text.strip()
    if not body:
        if entry:
            db.delete(entry)
            db.commit()
        return None
    if entry:
        entry.text = body
    else:
        entry = DiaryEntry(date=day, text=body)
        db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry

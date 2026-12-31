"""작업 지시서 — 관리자의 하루 계획과, 완료했을 때 그날 기록에 분량을 더하는 일.

## 완료는 그날 DailyActivity 의 한 칸만 건드린다

**`activity_service.upsert_activity` 를 쓰면 안 된다.** 그건 관리자 폼이 보낸 전체
값으로 하루를 통째로 덮어쓰므로, 지시서 하나를 끝낼 때마다 그날의 메모·커밋이 같이
날아간다. `quest_service` 의 섬 기록과 같은 방식으로 해당 칸만 더하고 뺀다.

- 운동은 `workout_done` 도 켠다. 마을 점수는 `workout_done` 이 꺼져 있으면 분을 안 센다.
- 프로젝트는 `project_minutes` 에 **새 dict 를 대입**한다. JSON 칸을 제자리에서 고치면
  SQLAlchemy 가 바뀐 줄 모르고 저장하지 않는다.
- 완료 → 취소면 더했던 만큼 뺀다(0 아래로는 안 내려간다). 같은 상태로 다시 보내면
  아무것도 안 한다 — 휴대폰에서 두 번 눌려도 두 번 더해지지 않는다.

## 완료된 지시서는 날짜·회로·분량을 못 바꾼다

이미 더한 분량을 어느 칸에서 빼야 할지 헷갈리게 만드는 길을 아예 막는다. 바꾸려면
먼저 완료를 취소한다(그때 뺀다). 제목·마감 꼬리표는 언제든 고칠 수 있다.
"""

from datetime import date as dt_date
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import DailyActivity, PlanItem, VillageEvent
from app.schemas import PlanItemIn, PlanItemUpdate
from app.time_utils import today_local


class PlanItemLocked(ValueError):
    """완료된 지시서의 날짜·회로·분량을 바꾸려 했다."""


def list_plan_items(db: Session, day: dt_date | None = None) -> list[PlanItem]:
    day = day or today_local()
    return (
        db.query(PlanItem)
        .filter(PlanItem.date == day)
        .order_by(PlanItem.done, PlanItem.created_at.desc(), PlanItem.id.desc())
        .all()
    )


def create_plan_item(db: Session, payload: PlanItemIn) -> PlanItem:
    item = PlanItem(
        date=payload.date or today_local(),
        title=payload.title.strip(),
        circuit=payload.circuit,
        minutes=0 if payload.circuit == "none" else payload.minutes,
        due_label=(payload.due_label or "").strip() or None,
        done=False,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def update_plan_item(db: Session, item_id: int, payload: PlanItemUpdate) -> PlanItem | None:
    item = db.get(PlanItem, item_id)
    if not item:
        return None

    fields = payload.model_fields_set
    if item.done and payload.done is not False:
        changing = (
            ("date" in fields and payload.date is not None and payload.date != item.date)
            or ("circuit" in fields and payload.circuit is not None and payload.circuit != item.circuit)
            or ("minutes" in fields and payload.minutes is not None and payload.minutes != item.minutes)
        )
        if changing:
            raise PlanItemLocked("완료된 지시서는 먼저 완료를 취소해야 날짜·회로·분량을 바꿀 수 있습니다")

    if payload.title is not None:
        item.title = payload.title.strip()
    if "due_label" in fields:
        item.due_label = (payload.due_label or "").strip() or None

    # 완료 취소는 **옛 날짜·회로·분량으로** 먼저 빼고, 그다음에 다른 칸을 바꾼다
    if payload.done is False and item.done:
        _apply(db, item.date, item.circuit, -item.minutes)
        item.done = False
        item.done_at = None
        _retract(db, item.date, item.circuit)

    if not item.done:
        if payload.date is not None:
            item.date = payload.date
        if payload.circuit is not None:
            item.circuit = payload.circuit
        if payload.minutes is not None:
            item.minutes = payload.minutes
        if item.circuit == "none":
            item.minutes = 0

    if payload.done is True and not item.done:
        _apply(db, item.date, item.circuit, item.minutes)
        item.done = True
        item.done_at = datetime.now(timezone.utc)
        _announce(db, item.date, item.circuit)

    db.commit()
    db.refresh(item)
    return item


def delete_plan_item(db: Session, item_id: int) -> bool:
    """지운다. 완료된 지시서의 분량은 그날 기록에 **남긴다** — 일은 이미 한 것이다."""
    item = db.get(PlanItem, item_id)
    if not item:
        return False
    db.delete(item)
    db.commit()
    return True


# ─────────────────────────── 그날 기록에 더하기 ───────────────────────────


def _day_row(db: Session, day: dt_date) -> DailyActivity:
    activity = db.query(DailyActivity).filter(DailyActivity.date == day).first()
    if not activity:
        activity = DailyActivity(date=day)
        db.add(activity)
        db.flush()
    return activity


def _apply(db: Session, day: dt_date, circuit: str, delta: int) -> None:
    """그날 기록의 회로 칸에 delta 분을 더한다(음수면 뺀다). 커밋은 부르는 쪽이 한다."""
    if circuit == "none" or delta == 0:
        return
    activity = _day_row(db, day)
    if circuit == "workout":
        current = (activity.workout_minutes or 0) if activity.workout_done else 0
        minutes = max(0, current + delta)
        activity.workout_minutes = minutes
        activity.workout_done = minutes > 0
        if not activity.workout_done:
            activity.workout_type = ""
    elif circuit == "study":
        activity.study_minutes = max(0, (activity.study_minutes or 0) + delta)
    elif circuit == "coding":
        activity.coding_minutes = max(0, (activity.coding_minutes or 0) + delta)
    elif circuit.startswith("project:"):
        project_id = circuit[len("project:"):]
        table = dict(activity.project_minutes or {})
        minutes = max(0, int(table.get(project_id, 0) or 0) + delta)
        if minutes:
            table[project_id] = minutes
        else:
            table.pop(project_id, None)
        activity.project_minutes = table


# ─────────────────────────── 마을 소식에 한 줄 ───────────────────────────
#
# 오늘 지시서를 끝내면 마을 소식(`GET /npc/news`, 마을 HUD 의 피드)에 한 줄이 올라간다.
# **종류만 적는다.** 할 일 문장은 관리자 주소 밖으로 나가지 않는다(무엇을 준비하는지는
# 개인 정보다). 프로젝트도 어느 프로젝트인지는 적지 않는다.

NEWS: dict[str, tuple[str, str]] = {
    "workout": ("💪", "정재훈이 방금 운동을 마쳤어요. 루미가 광장에서 기뻐하고 있어요"),
    "study": ("📚", "정재훈이 방금 공부를 마쳤어요. 테오가 기술 건물에 불을 켰어요"),
    "coding": ("⌨️", "정재훈이 방금 코딩을 마쳤어요. 알고가 손뼉을 쳤어요"),
    "project": ("🛠️", "정재훈이 방금 프로젝트 작업을 마쳤어요. 픽셀이 전시실을 정리하고 있어요"),
}


def _news_key(circuit: str) -> str | None:
    key = "project" if circuit.startswith("project:") else circuit
    return key if key in NEWS else None


def _todays_news(db: Session, text: str) -> list[VillageEvent]:
    """오늘(한국 시간) 올라간 같은 문장. 최근 것만 보면 되므로 끝의 50줄에서 찾는다."""
    from app.services.visit_service import day_bounds_utc

    start, end = day_bounds_utc(today_local())
    rows = db.query(VillageEvent).order_by(VillageEvent.id.desc()).limit(50).all()
    out = []
    for row in rows:
        if row.text != text or row.created_at is None:
            continue
        at = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=timezone.utc)
        if start <= at < end:
            out.append(row)
    return out


def _announce(db: Session, day: dt_date, circuit: str) -> None:
    """오늘 것만, 종류마다 하루 한 줄. 같은 종류를 여러 개 끝내도 피드를 채우지 않는다."""
    key = _news_key(circuit)
    if key is None or day != today_local():
        return
    emoji, text = NEWS[key]
    if _todays_news(db, text):
        return
    db.add(VillageEvent(emoji=emoji, text=text, npc_a="", npc_b="", delta=0))


def _minutes_left(db: Session, day: dt_date, key: str) -> int:
    activity = db.query(DailyActivity).filter(DailyActivity.date == day).first()
    if not activity:
        return 0
    if key == "workout":
        return (activity.workout_minutes or 0) if activity.workout_done else 0
    if key == "study":
        return activity.study_minutes or 0
    if key == "coding":
        return activity.coding_minutes or 0
    return sum(int(v or 0) for v in (activity.project_minutes or {}).values())


def _retract(db: Session, day: dt_date, circuit: str) -> None:
    """완료를 취소해서 그 종류의 오늘 분량이 0 이 됐으면 소식도 지운다. 잘못 누른 것이 남지 않게."""
    key = _news_key(circuit)
    if key is None or day != today_local():
        return
    db.flush()
    if _minutes_left(db, day, key) > 0:
        return
    for row in _todays_news(db, NEWS[key][1]):
        db.delete(row)

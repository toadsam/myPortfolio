"""방문 알림(웹 푸시).

관리자 앱(`/admin`, 홈 화면에 설치한 것)이 닫혀 있어도 휴대폰이 울리게 한다. 서버가 푸시 서비스
(구글·애플)에 암호화한 본문을 보내면 그 기기의 서비스 워커(`public/admin-sw.js`)가 알림을 띄운다.

- 키가 없으면(`VAPID_*` 미설정) 아무것도 보내지 않고 조용히 끝난다. 방문 기록은 그대로 남는다.
- 본문에는 화면 종류만 들어간다("누군가 이력서를 열었어요"). 방문자를 가리키는 값은 없다.
- 상한은 둘이다: 알림 사이 최소 간격과 하루 총량. 로봇이 걸러지지 않고 몰려와도 휴대폰이 계속 울리지 않는다.
- 푸시 서비스가 404·410 을 주면 그 기기는 구독을 끊은 것이라 행을 지운다.

키 쌍 만들기: `python -m app.services.push_service` (backend 폴더에서). 출력된 두 줄을 서버 환경 변수에 넣는다.
"""

from __future__ import annotations

import json
import logging
import time

from sqlalchemy.orm import Session

from app.config import settings
from app.models import PushSubscription
from app.schemas import PushStatusOut, PushSubscriptionIn

logger = logging.getLogger(__name__)

_state = {"last_sent": 0.0, "day": "", "count": 0}


def enabled() -> bool:
    return bool(settings.vapid_public_key and settings.vapid_private_key and settings.vapid_subject)


def status(db: Session) -> PushStatusOut:
    return PushStatusOut(
        enabled=enabled(),
        public_key=settings.vapid_public_key if enabled() else "",
        devices=db.query(PushSubscription).count(),
    )


def subscribe(db: Session, payload: PushSubscriptionIn) -> PushSubscription:
    row = db.query(PushSubscription).filter(PushSubscription.endpoint == payload.endpoint).first()
    if row is None:
        row = PushSubscription(endpoint=payload.endpoint)
        db.add(row)
    row.p256dh = payload.p256dh
    row.auth = payload.auth
    row.label = payload.label.strip()
    db.commit()
    db.refresh(row)
    return row


def unsubscribe(db: Session, endpoint: str) -> bool:
    row = db.query(PushSubscription).filter(PushSubscription.endpoint == endpoint).first()
    if row is None:
        return False
    db.delete(row)
    db.commit()
    return True


def allow_now(now: float | None = None) -> bool:
    """지금 알림을 보내도 되나. 보내도 되면 보낸 것으로 센다."""
    now = time.time() if now is None else now
    day = time.strftime("%Y-%m-%d", time.localtime(now))
    if _state["day"] != day:
        _state["day"] = day
        _state["count"] = 0
    if now - _state["last_sent"] < settings.push_min_interval_seconds:
        return False
    if _state["count"] >= settings.push_daily_limit:
        return False
    _state["last_sent"] = now
    _state["count"] += 1
    return True


def reset_limits() -> None:
    """테스트용."""
    _state.update(last_sent=0.0, day="", count=0)


def _send_one(sub: PushSubscription, body: str) -> int:
    """한 기기에 보낸다. 돌려주는 값은 HTTP 상태(예외면 0)."""
    from pywebpush import WebPushException, webpush  # 키가 없는 서버는 이 모듈을 부르지 않는다

    try:
        webpush(
            subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
            data=body,
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
            ttl=3600,
            timeout=8,
        )
        return 201
    except WebPushException as exc:
        code = exc.response.status_code if exc.response is not None else 0
        logger.warning("웹 푸시 실패 status=%s", code)
        return code
    except Exception:  # 푸시 서비스 연결 실패 등. 방문 기록에는 영향이 없어야 한다.
        logger.exception("웹 푸시 전송 중 오류")
        return 0


def send_all(db: Session, title: str, body: str, url: str = "/admin?visits=1", tag: str = "visit") -> tuple[int, int]:
    """등록된 모든 기기에 보낸다. (성공, 실패) 를 돌려준다."""
    if not enabled():
        return (0, 0)
    payload = json.dumps({"title": title, "body": body, "url": url, "tag": tag}, ensure_ascii=False)
    sent = failed = 0
    for sub in db.query(PushSubscription).all():
        code = _send_one(sub, payload)
        if 200 <= code < 300:
            sent += 1
            continue
        failed += 1
        if code in (404, 410):
            db.delete(sub)
    db.commit()
    return (sent, failed)


def notify_visit(kind: str, label: str) -> None:
    """방문 알림 한 번. 요청이 끝난 뒤 백그라운드에서 돈다(자기 세션을 연다)."""
    if not enabled():
        return
    from app.database import SessionLocal

    db = SessionLocal()
    try:
        if db.query(PushSubscription).count() == 0:
            return
        if not allow_now():
            return
        send_all(db, "마을 배전반", f"누군가 {label}", tag=f"visit-{kind}")
    finally:
        db.close()


def generate_keys() -> tuple[str, str]:
    """VAPID 키 쌍(공개키, 비밀키)을 base64url 로 만든다."""
    import base64

    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    private = key.private_numbers().private_value.to_bytes(32, "big")
    public = key.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    enc = lambda raw: base64.urlsafe_b64encode(raw).rstrip(b"=").decode()  # noqa: E731
    return enc(public), enc(private)


if __name__ == "__main__":
    public_key, private_key = generate_keys()
    print(f"VAPID_PUBLIC_KEY={public_key}")
    print(f"VAPID_PRIVATE_KEY={private_key}")

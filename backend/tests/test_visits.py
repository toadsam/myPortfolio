"""방문 기록과 방문 알림.

- 로봇은 저장하지 않는다.
- 알림은 이력서 열기와 PDF 받기에서만, 같은 사람이 연달아 하면 한 번만 나간다.
- 알림 상한(간격, 하루 총량)과 끊긴 구독 정리.
- 할 일 문장은 공개 응답에 실리지 않는다(마을은 종류와 분량만 안다).
"""

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import get_db
from app.main import app
from app.models import PushSubscription, VisitorEvent
from app.schemas import PushSubscriptionIn
from app.security import require_admin
from app.services import push_service, visit_service

BROWSER = {"user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1"}


@pytest.fixture()
def calls(monkeypatch):
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(push_service, "notify_visit", lambda kind, label: sent.append((kind, label)))
    return sent


@pytest.fixture()
def client(db_session, calls):
    def _override():
        yield db_session

    app.dependency_overrides[get_db] = _override
    app.dependency_overrides[require_admin] = lambda: None
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(require_admin, None)


def _event(client, event_type, session="s1", headers=BROWSER, label=""):
    return client.post(
        "/analytics/event",
        json={"event_type": event_type, "session_id": session, "label": label, "target_id": ""},
        headers=headers,
    )


@pytest.mark.parametrize(
    "ua,expected",
    [
        ("", True),
        (None, True),
        ("Mozilla/5.0 (compatible; Googlebot/2.1)", True),
        ("Mozilla/5.0 HeadlessChrome/130.0", True),
        ("python-requests/2.32", True),
        (BROWSER["user-agent"], False),
        ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36", False),
    ],
)
def test_bot_filter(ua, expected):
    assert visit_service.is_bot(ua) is expected


def test_bot_event_is_not_stored(client, db_session, calls):
    res = _event(client, "resume_view", headers={"user-agent": "Googlebot/2.1"})
    assert res.status_code == 200 and res.json()["id"] == 0
    assert db_session.query(VisitorEvent).count() == 0
    assert calls == []


def test_only_resume_and_pdf_notify(client, calls):
    _event(client, "landing_view")
    _event(client, "page_view")
    _event(client, "project_detail", label="득근득근")
    assert calls == []
    _event(client, "resume_view")
    _event(client, "resume_pdf")
    assert [kind for kind, _ in calls] == ["resume", "pdf"]
    assert calls[0][1] == "이력서를 열었어요"


def test_same_visitor_notifies_once(client, calls):
    _event(client, "resume_view", session="a")
    _event(client, "resume_view", session="a")  # 새로고침
    _event(client, "resume_view", session="b")  # 다른 사람
    assert len(calls) == 2


def test_summary_counts_today(client):
    _event(client, "landing_view", session="a")
    _event(client, "resume_view", session="a")
    _event(client, "resume_view", session="b")
    _event(client, "project_detail", session="b", label="득근득근")
    _event(client, "building_pick", session="c")  # 방문으로 세지 않는 이벤트
    body = client.get("/admin/visits").json()
    assert body["visitors"] == 2
    assert body["counts"]["resume"] == 2 and body["counts"]["landing"] == 1 and body["counts"]["detail"] == 1
    assert body["recent"][0]["label"] == "득근득근 상세를 봤어요"
    assert len(body["recent"]) == 4
    # 방문자를 가리키는 값은 요약에 없다
    assert "session_id" not in body["recent"][0]


def test_summary_other_day_is_empty(client):
    _event(client, "resume_view")
    assert client.get("/admin/visits?date=2020-01-01").json()["visitors"] == 0


def test_push_limits(monkeypatch):
    push_service.reset_limits()
    monkeypatch.setattr(settings, "push_min_interval_seconds", 20)
    monkeypatch.setattr(settings, "push_daily_limit", 3)
    t = 1_800_000_000.0
    assert push_service.allow_now(t) is True
    assert push_service.allow_now(t + 5) is False  # 간격 안
    assert push_service.allow_now(t + 30) is True
    assert push_service.allow_now(t + 60) is True
    assert push_service.allow_now(t + 90) is False  # 하루 상한
    assert push_service.allow_now(t + 86400 * 2) is True  # 날이 바뀌면 다시
    push_service.reset_limits()


def test_push_disabled_without_keys(client, monkeypatch):
    monkeypatch.setattr(settings, "vapid_public_key", "")
    monkeypatch.setattr(settings, "vapid_private_key", "")
    body = client.get("/admin/push").json()
    assert body == {"enabled": False, "public_key": "", "devices": 0}
    assert client.post("/admin/push/test").status_code == 503


def test_subscribe_is_idempotent_and_dead_devices_are_removed(client, db_session, monkeypatch):
    monkeypatch.setattr(settings, "vapid_public_key", "pub")
    monkeypatch.setattr(settings, "vapid_private_key", "priv")
    sub = {"endpoint": "https://push.example/one", "p256dh": "k", "auth": "a"}
    assert client.post("/admin/push/subscribe", json=sub).json()["devices"] == 1
    assert client.post("/admin/push/subscribe", json=sub).json()["devices"] == 1
    push_service.subscribe(db_session, PushSubscriptionIn(endpoint="https://push.example/two", p256dh="k", auth="a"))

    codes = {"https://push.example/one": 201, "https://push.example/two": 410}
    monkeypatch.setattr(push_service, "_send_one", lambda row, body: codes[row.endpoint])
    assert client.post("/admin/push/test").json() == {"sent": 1, "failed": 1}
    assert [row.endpoint for row in db_session.query(PushSubscription).all()] == ["https://push.example/one"]

    assert client.post("/admin/push/unsubscribe", json={"endpoint": sub["endpoint"]}).json()["devices"] == 0


def test_push_payload_has_no_visitor_identity(db_session, monkeypatch):
    monkeypatch.setattr(settings, "vapid_public_key", "pub")
    monkeypatch.setattr(settings, "vapid_private_key", "priv")
    push_service.subscribe(db_session, PushSubscriptionIn(endpoint="https://push.example/one", p256dh="k", auth="a"))
    bodies: list[str] = []
    monkeypatch.setattr(push_service, "_send_one", lambda row, body: bodies.append(body) or 201)
    push_service.send_all(db_session, "마을 배전반", "누군가 이력서를 열었어요")
    assert "이력서" in bodies[0] and "session" not in bodies[0]


def test_admin_routes_need_token():
    if not settings.admin_password:
        pytest.skip("로컬은 인증이 꺼져 있다")
    c = TestClient(app)
    assert c.get("/admin/visits").status_code == 401
    assert c.get("/admin/push").status_code == 401


def test_plan_titles_never_reach_public_responses(client):
    """마을은 「공부했다 · 운동했다」만 안다. 할 일 문장은 관리자 주소에만 있다."""
    secret = "어느회사 2차 면접 준비"
    item = client.post(
        "/admin/plan-items", json={"date": "2026-12-31", "title": secret, "circuit": "study", "minutes": 60}
    ).json()
    assert client.put(f"/admin/plan-items/{item['id']}", json={"done": True}).status_code == 200
    for path in ("/activity/today", "/village-state", "/npc/news", "/activity/history?days=7"):
        res = client.get(path)
        assert res.status_code == 200, path
        assert secret not in res.text, path


def _today():
    from app.time_utils import today_local

    return today_local().isoformat()


def test_checking_a_plan_posts_one_category_line_to_village_news(client):
    make = lambda title, circuit: client.post(  # noqa: E731
        "/admin/plan-items", json={"date": _today(), "title": title, "circuit": circuit, "minutes": 30}
    ).json()
    a, b = make("비밀 1", "study"), make("비밀 2", "study")
    client.put(f"/admin/plan-items/{a['id']}", json={"done": True})
    client.put(f"/admin/plan-items/{b['id']}", json={"done": True})  # 같은 종류는 하루 한 줄
    news = [row["text"] for row in client.get("/npc/news?limit=50").json()]
    assert sum("공부를 마쳤어요" in text for text in news) == 1
    assert not any("비밀" in text for text in news)

    # 하나만 취소하면 공부 분량이 남아 있으니 소식도 남는다
    client.put(f"/admin/plan-items/{a['id']}", json={"done": False})
    assert any("공부를 마쳤어요" in row["text"] for row in client.get("/npc/news?limit=50").json())
    # 둘 다 취소하면 지워진다
    client.put(f"/admin/plan-items/{b['id']}", json={"done": False})
    assert not any("공부를 마쳤어요" in row["text"] for row in client.get("/npc/news?limit=50").json())


def test_unlinked_or_past_plans_post_nothing(client):
    past = client.post(
        "/admin/plan-items", json={"date": "2020-01-01", "title": "옛일", "circuit": "workout", "minutes": 30}
    ).json()
    none = client.post(
        "/admin/plan-items", json={"date": _today(), "title": "장보기", "circuit": "none", "minutes": 0}
    ).json()
    client.put(f"/admin/plan-items/{past['id']}", json={"done": True})
    client.put(f"/admin/plan-items/{none['id']}", json={"done": True})
    assert not any("마쳤어요" in row["text"] for row in client.get("/npc/news?limit=50").json())

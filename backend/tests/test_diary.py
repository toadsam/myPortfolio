"""관리자 일기 — 날짜별로 저장되고, 공개 응답 어디에도 실리지 않는가."""

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.schemas import ActivityOut
from app.security import require_admin

DAY = "2026-12-28"
SECRET = "아무에게도 안 보여 줄 문장"


@pytest.fixture()
def client(db_session):
    def _override():
        yield db_session

    app.dependency_overrides[get_db] = _override
    app.dependency_overrides[require_admin] = lambda: None
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(require_admin, None)


def test_empty_day_reads_blank(client):
    body = client.get(f"/admin/diary?date={DAY}").json()
    assert body["date"] == DAY and body["text"] == "" and body["updated_at"] is None


def test_save_overwrites_per_day(client):
    assert client.put("/admin/diary", json={"date": DAY, "text": "  첫 글  "}).json()["text"] == "첫 글"
    assert client.put("/admin/diary", json={"date": DAY, "text": "고친 글"}).json()["text"] == "고친 글"
    assert client.get(f"/admin/diary?date={DAY}").json()["text"] == "고친 글"
    assert client.get("/admin/diary?date=2026-12-27").json()["text"] == ""


def test_blank_text_removes_the_row(client, db_session):
    from app.models import DiaryEntry

    client.put("/admin/diary", json={"date": DAY, "text": "지울 글"})
    client.put("/admin/diary", json={"date": DAY, "text": "   "})
    assert db_session.query(DiaryEntry).count() == 0


def test_diary_stays_out_of_public_surfaces(client):
    """일기는 공개 스키마에 칸이 없고, 손님이 부르는 라우트 응답에도 안 나온다."""
    client.put("/admin/diary", json={"date": DAY, "text": SECRET})
    assert "diary" not in ActivityOut.model_fields
    for path in ("/activity/today", "/village-state"):
        res = client.get(path)
        assert res.status_code == 200, path
        assert SECRET not in res.text, path


def test_diary_needs_admin(db_session):
    def _override():
        yield db_session

    app.dependency_overrides[get_db] = _override
    try:
        from app.config import settings

        if not settings.admin_password:
            pytest.skip("로컬은 ADMIN_PASSWORD 가 비어 인증이 꺼져 있다")
        assert TestClient(app).get(f"/admin/diary?date={DAY}").status_code == 401
    finally:
        app.dependency_overrides.pop(get_db, None)

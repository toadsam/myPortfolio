from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    database_url: str = "sqlite:///./portfolio_village.db"
    frontend_origin: str = "http://localhost:3000"
    openai_api_key: str | None = None
    openai_model: str = "gpt-5-mini"
    openai_npc_model: str = "gpt-5-nano"
    github_token: str | None = None
    github_username: str = "toadsam"
    local_timezone: str = "Asia/Seoul"

    # 갓생 섬(/island) — 백준 자동 조회용 solved.ac 핸들.
    # 비어 있으면 자동 조회를 조용히 건너뛴다(수동 입력은 그대로 된다).
    boj_handle: str = ""

    # 보안 — 관리자 인증. admin_password 가 비어 있으면 인증이 비활성(로컬 개발 편의).
    # 배포 전에는 반드시 ADMIN_PASSWORD 를 설정할 것.
    admin_password: str = ""
    admin_secret: str = "change-me-in-prod"  # 토큰 서명용 (ADMIN_SECRET)
    admin_token_ttl_hours: int = 168  # 로그인 토큰 유효기간 (7일)

    # AI 호출 레이트리밋 (비용/남용 방지)
    ai_rate_per_min: int = 30  # IP당 분당 AI 호출 상한
    ai_daily_limit: int = 800  # 전체 하루 AI 호출 상한

    # 의뢰 공방 — 실제 외부인이 쓰는 유일한 공개 쓰기 경로라 별도 상한을 둔다.
    discord_webhook_url: str = ""          # 비어 있으면 접수 알림을 조용히 건너뛴다
    commission_rate_per_hour: int = 3      # IP당 시간당 '성공한' 접수 상한
    commission_attempts_per_hour: int = 20 # IP당 시간당 시도 상한(오타 재시도 허용, 봇 홍수 차단)
    commission_daily_limit: int = 40       # 전체 하루 접수 상한

    # 방문 알림(웹 푸시). 세 값이 다 있어야 켜진다. 비어 있으면 방문은 기록만 하고 알림은 조용히 건너뛴다.
    # 키 쌍은 `python -m app.services.push_service` 로 만든다. subject 는 푸시 서비스가 요구하는 연락처 칸이다.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "https://jaehun.co.kr"
    push_min_interval_seconds: int = 20    # 알림 사이 최소 간격(로봇이 몰려와도 휴대폰이 연달아 울리지 않게)
    push_daily_limit: int = 60             # 하루 알림 상한

    # 의뢰 공방 3단계 — 직군별 에이전트.
    #
    # agent_worker_enabled 는 **기본 꺼짐**이다. 켜면 관리자 페이지 버튼이
    # 이 프로세스 안에서 파일을 쓰는 에이전트를 띄운다. 공개 배포된 웹 서버에서
    # 그게 돌면 안 되므로, 로컬에서만 .env 로 켜고 배포본은 CLI 경로를 쓴다.
    agent_worker_enabled: bool = False
    agent_max_turns: int = 40              # 에이전트 한 번 실행의 도구 왕복 상한(비용 상한이기도 하다)
    agent_timeout_seconds: int = 900       # 한 번 실행이 이보다 길면 끊는다(15분)
    agent_workspace_dir: str = ""          # 비면 리포 루트의 workspace/
    agent_model: str = ""                  # 비면 Claude Code CLI 기본 모델
    anthropic_api_key: str | None = None   # 없으면 Claude Code CLI 로그인을 그대로 쓴다

    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    @field_validator("vapid_public_key", "vapid_private_key", "vapid_subject")
    @classmethod
    def _strip_pasted_key(cls, value: str) -> str:
        # 설정 화면에 붙여 넣다 보면 끝에 공백이나 줄바꿈이 따라온다. 그대로 두면 브라우저가 키를 거부한다.
        return value.strip()

    @field_validator("database_url")
    @classmethod
    def _use_psycopg3_scheme(cls, value: str) -> str:
        # Railway·Heroku 류 호스트는 Postgres 주소를 postgres:// 또는 postgresql:// 로 준다.
        # SQLAlchemy 는 그 스킴을 psycopg2 드라이버로 해석하는데 여기 설치된 건 psycopg 3 이라,
        # 그대로 두면 서버가 시작하자마자 "No module named psycopg2" 로 죽는다.
        # sqlite:// 등 다른 스킴은 건드리지 않는다.
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix):]
        return value


settings = Settings()

/**
 * 방문 신호 — 착륙장과 이력서가 쓰는 아주 작은 보내기 함수.
 *
 * `liveApi.ts` 를 import 하지 않는다. 착륙장은 첫 화면 무게를 지키는 화면이라
 * (`src/app/page.tsx` 머리 주석) 60줄짜리 이 파일만 받는다. 저장되는 것은 화면 종류와
 * 익명 세션 id 뿐이고, 서버는 IP 를 읽지 않는다. 받는 쪽은 `POST /analytics/event`.
 *
 * 본인 기기는 보내지 않는다. 관리자에 한 번이라도 로그인한 브라우저에는 표시
 * (`OWNER_KEY`)가 남고, 토큰이 만료돼도 지워지지 않는다. 안 그러면 본인이 이력서를
 * 열 때마다 본인 휴대폰이 울린다.
 */

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export const OWNER_KEY = "portfolio-owner-device";
const TOKEN_KEY = "portfolio-admin-token";
const SESSION_KEY = "portfolio-village-session-id";

export function isOwnerDevice(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(OWNER_KEY) === "1" ||
      Boolean(window.localStorage.getItem(TOKEN_KEY))
    );
  } catch {
    return false;
  }
}

function sessionId(): string {
  try {
    const existing = window.localStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const next =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    window.localStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return "";
  }
}

let last = {key: "", at: 0};

/** 방문 한 건을 보낸다. 실패해도 화면에는 아무 일도 없다. */
export function sendVisit(eventType: string, targetId = "", label = ""): void {
  if (typeof window === "undefined" || isOwnerDevice()) return;
  // 개발 모드의 이중 effect 와 같은 화면 연달아 그리기를 한 번으로 친다.
  const key = `${eventType}:${targetId}`;
  const now = Date.now();
  if (last.key === key && now - last.at < 2000) return;
  last = {key, at: now};
  void fetch(`${API_BASE_URL}/analytics/event`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    // PDF 를 누르면 곧바로 내려받기로 넘어간다. keepalive 가 있어야 그 뒤에도 요청이 나간다.
    keepalive: true,
    body: JSON.stringify({
      event_type: eventType,
      target_id: targetId,
      label,
      session_id: sessionId(),
      metadata: {}
    })
  }).catch(() => undefined);
}

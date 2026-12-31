import type {
  ActivityInput,
  AiQuestion,
  AdminOverview,
  AnalyticsSummary,
  ArtifactContent,
  CodingTestInput,
  CodingTestLog,
  Commission,
  CommissionAck,
  CommissionBoard,
  CommissionConsultResponse,
  CommissionDepthResponse,
  CommissionDetail,
  CommissionDraft,
  CommissionInput,
  CommissionPricing,
  CommissionSpeaker,
  CommissionStatusInput,
  CommissionTrack,
  PlannerQuestionsResponse,
  CsNote,
  CsNoteInput,
  DailyActivity,
  GateInput,
  GithubSyncResponse,
  ManagedProject,
  ManagedProjectInput,
  NpcChatResponse,
  NpcConversationLog,
  NpcEncounterParticipant,
  NpcEncounterResponse,
  NpcGroupChatResponse,
  NpcPreset,
  NpcFavor,
  NpcMemoryItem,
  NpcRelationshipRow,
  VillageEvent,
  NpcPresetInput,
  NpcTickRequest,
  NpcTickResponse,
  DiaryEntry,
  PushStatus,
  VisitSummary,
  PlanItem,
  PlanItemInput,
  PlanItemUpdate,
  VillageBuildingOverride,
  VillageBuildingOverrideInput,
  VillageState,
  VisitorEvent,
  VisitorEventInput
} from "@/types/live";

import {isOwnerDevice, OWNER_KEY} from "./visitBeacon";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

const ADMIN_TOKEN_KEY = "portfolio-admin-token";
let adminToken: string | null =
  typeof window !== "undefined"
    ? window.localStorage.getItem(ADMIN_TOKEN_KEY)
    : null;

export function setAdminToken(token: string | null): void {
  adminToken = token && token.length > 0 ? token : null;
  if (typeof window === "undefined") return;
  if (adminToken) {
    window.localStorage.setItem(ADMIN_TOKEN_KEY, adminToken);
    // 본인 기기 표시. 토큰이 만료돼도 남는다(방문 기록에서 본인을 빼는 데 쓴다).
    window.localStorage.setItem(OWNER_KEY, "1");
  } else window.localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function hasAdminToken(): boolean {
  return !!adminToken;
}

/** 갓생 섬(islandApi)이 같은 토큰을 쓰기 위한 접근자 — 저장은 여기 한 곳에서만 한다. */
export function getAdminToken(): string | null {
  return adminToken;
}

export class ApiError extends Error {
  status: number;
  detail?: string;

  constructor(status: number, detail?: string) {
    super(
      detail ? `API request failed: ${detail}` : `API request failed: ${status}`
    );
    this.status = status;
    this.detail = detail;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(adminToken ? {"X-Admin-Token": adminToken} : {}),
      ...(init?.headers ?? {})
    }
  });

  if (!response.ok) {
    let detail: string | undefined;
    try {
      const body = (await response.json()) as {detail?: unknown};
      detail = typeof body.detail === "string" ? body.detail : undefined;
    } catch {
      detail = response.statusText;
    }
    throw new ApiError(response.status, detail);
  }

  return response.json() as Promise<T>;
}

export function fetchVillageState(): Promise<VillageState> {
  return requestJson<VillageState>("/village-state", {cache: "no-store"});
}

export function fetchTodayActivity(): Promise<DailyActivity> {
  return requestJson<DailyActivity>("/activity/today", {cache: "no-store"});
}

export function saveActivity(payload: ActivityInput): Promise<DailyActivity> {
  return requestJson<DailyActivity>("/activity", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function fetchAdminAuthStatus(): Promise<{auth_enabled: boolean}> {
  return requestJson<{auth_enabled: boolean}>("/admin/auth-status", {
    cache: "no-store"
  });
}

export async function loginAdmin(
  password: string
): Promise<{token: string; auth_enabled: boolean}> {
  const res = await requestJson<{token: string; auth_enabled: boolean}>(
    "/admin/login",
    {
      method: "POST",
      body: JSON.stringify({password})
    }
  );
  setAdminToken(res.token || null);
  return res;
}

export function fetchActivityHistory(days = 120): Promise<DailyActivity[]> {
  return requestJson<DailyActivity[]>(`/activity/history?days=${days}`, {
    cache: "no-store"
  });
}

export function syncGithubActivity(): Promise<GithubSyncResponse> {
  return requestJson<GithubSyncResponse>("/github/sync", {
    method: "POST"
  });
}

/**
 * 익명 방문자 식별자 — 브라우저에 한 번 만들어 두는 무작위 uuid. 이름·이메일 같은 건 없다.
 * NPC 가 "지난번에 오셨던 분이죠?" 할 수 있게만 쓴다. 저장 불가 환경이면 빈 문자열(첫 방문 취급).
 */
export function visitorId(): string {
  if (typeof window === "undefined") return "";
  try {
    const key = "wow-visitor";
    let id = window.localStorage.getItem(key);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random()
              .toString(36)
              .slice(2, 10)}`;
      window.localStorage.setItem(key, id);
    }
    return id.slice(0, 64);
  } catch {
    return "";
  }
}

export function sendNpcMessage(
  npcId: string,
  message: string,
  recentMessages: string[] = []
): Promise<NpcChatResponse> {
  return requestJson<NpcChatResponse>("/npc/chat", {
    method: "POST",
    body: JSON.stringify({
      npc_id: npcId,
      message,
      recent_messages: recentMessages.slice(-8),
      visitor_id: visitorId()
    })
  });
}

export function requestNpcTick(
  payload: NpcTickRequest
): Promise<NpcTickResponse> {
  return requestJson<NpcTickResponse>("/npc/tick", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function requestNpcEncounter(
  npcA: NpcEncounterParticipant,
  npcB: NpcEncounterParticipant,
  recentMemory: string[]
): Promise<NpcEncounterResponse> {
  return requestJson<NpcEncounterResponse>("/npc/encounter", {
    method: "POST",
    body: JSON.stringify({
      npc_a: npcA,
      npc_b: npcB,
      recent_memory: recentMemory
    })
  });
}

export function fetchRelationships(): Promise<NpcRelationshipRow[]> {
  return requestJson<NpcRelationshipRow[]>("/npc/relationships", {
    cache: "no-store"
  });
}

export function fetchNpcMemory(npcId: string): Promise<NpcMemoryItem[]> {
  return requestJson<NpcMemoryItem[]>(
    `/npc/memory/${encodeURIComponent(npcId)}`,
    {cache: "no-store"}
  );
}

export function adminResetSociety(): Promise<{
  removed: number;
  seeded: number;
}> {
  return requestJson<{removed: number; seeded: number}>(
    "/admin/npc/society/reset",
    {method: "POST"}
  );
}

export function adminSetAffinity(
  npcA: string,
  npcB: string,
  affinity: number
): Promise<NpcRelationshipRow> {
  return requestJson<NpcRelationshipRow>("/admin/npc/relationships", {
    method: "PUT",
    body: JSON.stringify({npc_a: npcA, npc_b: npcB, affinity})
  });
}

export function fetchNpcFavors(): Promise<NpcFavor[]> {
  return requestJson<NpcFavor[]>("/npc/favors", {cache: "no-store"});
}

export function fetchVillageNews(limit = 12): Promise<VillageEvent[]> {
  return requestJson<VillageEvent[]>(`/npc/news?limit=${limit}`, {
    cache: "no-store"
  });
}

export function requestGroupChat(
  npcIds: string[],
  recentMemory: string[] = []
): Promise<NpcGroupChatResponse> {
  return requestJson<NpcGroupChatResponse>("/npc/group-chat", {
    method: "POST",
    body: JSON.stringify({
      npc_ids: npcIds,
      recent_memory: recentMemory.slice(-6)
    })
  });
}

export function logVisitorEvent(
  payload: VisitorEventInput
): Promise<VisitorEvent> {
  return requestJson<VisitorEvent>("/analytics/event", {
    method: "POST",
    body: JSON.stringify({
      event_type: payload.event_type,
      target_id: payload.target_id ?? "",
      label: payload.label ?? "",
      session_id: payload.session_id ?? getVisitorSessionId(),
      metadata: payload.metadata ?? {}
    })
  });
}

export function trackVisitorEvent(payload: VisitorEventInput): void {
  // 본인 기기의 움직임은 방문으로 세지 않는다(`visitBeacon.ts`).
  if (isOwnerDevice()) return;
  void logVisitorEvent(payload).catch(() => undefined);
}

export function fetchAdminOverview(): Promise<AdminOverview> {
  return requestJson<AdminOverview>("/admin/overview", {cache: "no-store"});
}

export function fetchAdminAnalytics(): Promise<AnalyticsSummary> {
  return requestJson<AnalyticsSummary>("/admin/analytics", {cache: "no-store"});
}

export function fetchManagedProjects(): Promise<ManagedProject[]> {
  return requestJson<ManagedProject[]>("/admin/projects", {cache: "no-store"});
}

export function updateManagedProject(
  projectId: string,
  payload: ManagedProjectInput
): Promise<ManagedProject> {
  return requestJson<ManagedProject>(
    `/admin/projects/${encodeURIComponent(projectId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload)
    }
  );
}

export function fetchNpcLogs(): Promise<NpcConversationLog[]> {
  return requestJson<NpcConversationLog[]>("/admin/npc/logs", {
    cache: "no-store"
  });
}

export function fetchNpcPresets(): Promise<NpcPreset[]> {
  return requestJson<NpcPreset[]>("/npc/presets", {cache: "no-store"});
}

export function updateNpcPreset(
  npcId: string,
  payload: NpcPresetInput
): Promise<NpcPreset> {
  return requestJson<NpcPreset>(
    `/admin/npc/presets/${encodeURIComponent(npcId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload)
    }
  );
}

export function fetchVillageOverrides(): Promise<VillageBuildingOverride[]> {
  return requestJson<VillageBuildingOverride[]>("/admin/village/overrides", {
    cache: "no-store"
  });
}

export function updateVillageOverride(
  buildingId: string,
  payload: VillageBuildingOverrideInput
): Promise<VillageBuildingOverride> {
  return requestJson<VillageBuildingOverride>(
    `/admin/village/overrides/${encodeURIComponent(buildingId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload)
    }
  );
}

export function fetchCodingTests(): Promise<CodingTestLog[]> {
  return requestJson<CodingTestLog[]>("/coding-tests", {cache: "no-store"});
}

export function createCodingTest(
  payload: CodingTestInput
): Promise<CodingTestLog> {
  return requestJson<CodingTestLog>("/admin/coding-tests", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function updateCodingTest(
  logId: number,
  payload: CodingTestInput
): Promise<CodingTestLog> {
  return requestJson<CodingTestLog>(`/admin/coding-tests/${logId}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export function deleteCodingTest(logId: number): Promise<{ok: boolean}> {
  return requestJson<{ok: boolean}>(`/admin/coding-tests/${logId}`, {
    method: "DELETE"
  });
}

export function fetchCsNotes(): Promise<CsNote[]> {
  return requestJson<CsNote[]>("/cs-notes", {cache: "no-store"});
}

export function createCsNote(payload: CsNoteInput): Promise<CsNote> {
  return requestJson<CsNote>("/admin/cs-notes", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function updateCsNote(
  noteId: number,
  payload: CsNoteInput
): Promise<CsNote> {
  return requestJson<CsNote>(`/admin/cs-notes/${noteId}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export function deleteCsNote(noteId: number): Promise<{ok: boolean}> {
  return requestJson<{ok: boolean}>(`/admin/cs-notes/${noteId}`, {
    method: "DELETE"
  });
}

/* ── 작업 지시서 ── 개인 계획이라 조회까지 관리자 전용이다. */

export function fetchPlanItems(date: string): Promise<PlanItem[]> {
  return requestJson<PlanItem[]>(
    `/admin/plan-items?date=${encodeURIComponent(date)}`,
    {cache: "no-store"}
  );
}

export function createPlanItem(payload: PlanItemInput): Promise<PlanItem> {
  return requestJson<PlanItem>("/admin/plan-items", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

/** 완료(`done`)와 내일로 미루기(`date`)가 모두 이 한 경로다. */
export function updatePlanItem(
  itemId: number,
  payload: PlanItemUpdate
): Promise<PlanItem> {
  return requestJson<PlanItem>(`/admin/plan-items/${itemId}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export function deletePlanItem(itemId: number): Promise<{ok: boolean}> {
  return requestJson<{ok: boolean}>(`/admin/plan-items/${itemId}`, {
    method: "DELETE"
  });
}

export function fetchDiary(date: string): Promise<DiaryEntry> {
  return requestJson<DiaryEntry>(
    `/admin/diary?date=${encodeURIComponent(date)}`,
    {cache: "no-store"}
  );
}

export function saveDiary(date: string, text: string): Promise<DiaryEntry> {
  return requestJson<DiaryEntry>("/admin/diary", {
    method: "PUT",
    body: JSON.stringify({date, text})
  });
}

/* ── 의뢰 공방 ──
   consult/submit 은 공개 경로다. 세션 id는 방문자 분석과 같은 값을 쓴다 —
   상담 로그를 접수 건에 귀속시키는 열쇠이기도 하다. */

export function consultCommission(
  message: string,
  draft: CommissionDraft | null,
  recentMessages: string[] = [],
  speaker: CommissionSpeaker = "intake"
): Promise<CommissionConsultResponse> {
  return requestJson<CommissionConsultResponse>("/commission/consult", {
    method: "POST",
    body: JSON.stringify({
      session_id: getVisitorSessionId(),
      message,
      recent_messages: recentMessages.slice(-10),
      draft,
      speaker
    })
  });
}

/* ── 릴레이 설문 ──
   둘 다 LLM 없는 순수 계산이라 리밋이 없다. 선택지를 고를 때마다 불러도 된다. */

export function fetchCommissionPricing(): Promise<CommissionPricing> {
  return requestJson<CommissionPricing>("/commission/pricing");
}

/** draft 의 견적만 서버 규칙으로 다시 받는다. 화면이 굴린 숫자는 참고, 이 값이 이긴다. */
export function estimateCommission(
  draft: CommissionDraft
): Promise<CommissionConsultResponse> {
  return requestJson<CommissionConsultResponse>("/commission/estimate", {
    method: "POST",
    body: JSON.stringify(draft)
  });
}

export function submitCommission(
  payload: CommissionInput
): Promise<CommissionAck> {
  return requestJson<CommissionAck>("/commission", {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      session_id: payload.session_id ?? getVisitorSessionId(),
      website: payload.website ?? ""
    })
  });
}

/* ── 심화 문답 (접수 뒤 2차) ──
   접수는 견적을 낼 만큼만 받고, 실제 제작에 필요한 것들은 여기서 받는다.
   열쇠는 접수번호가 아니라 access_token 이다 — 접수번호는 8 hex 라 열거를
   시도할 수 있어서 조회 키로 쓰지 않는다. */

export function fetchCommissionTrack(token: string): Promise<CommissionTrack> {
  return requestJson<CommissionTrack>(
    `/commission/track/${encodeURIComponent(token)}`,
    {cache: "no-store"}
  );
}

export function consultCommissionDepth(
  token: string,
  message: string,
  recentMessages: string[] = []
): Promise<CommissionDepthResponse> {
  return requestJson<CommissionDepthResponse>(
    `/commission/track/${encodeURIComponent(token)}/consult`,
    {
      method: "POST",
      body: JSON.stringify({
        message,
        recent_messages: recentMessages.slice(-10)
      })
    }
  );
}

/* ── 2층 릴레이 설문 ──
   answers 는 LLM 없는 순수 저장(리밋 없음) — 답 하나마다 불러 창을 닫아도 남긴다.
   questions 는 의뢰당 1회만 실제 생성되는 멱등 호출이다. */

export function saveCommissionDepthAnswers(
  token: string,
  payload: {
    slots?: Record<string, string>;
    branch?: Record<string, string>;
    ai_answers?: Record<string, string>;
    pages?: string[];
    features?: string[];
  }
): Promise<CommissionDepthResponse> {
  return requestJson<CommissionDepthResponse>(
    `/commission/track/${encodeURIComponent(token)}/answers`,
    {method: "POST", body: JSON.stringify(payload)}
  );
}

export function generateCommissionQuestions(
  token: string,
  asked: {question: string; answer: string}[]
): Promise<{questions: AiQuestion[]; generated: boolean}> {
  return requestJson<{questions: AiQuestion[]; generated: boolean}>(
    `/commission/track/${encodeURIComponent(token)}/questions`,
    {method: "POST", body: JSON.stringify({asked: asked.slice(0, 40)})}
  );
}

/** 체리의 질문지를 도안의 대본으로 옮긴다. **진행이 아니라 질문 발행이다** — 게이트와 무관. */
export function publishPlannerQuestions(
  commissionId: number
): Promise<PlannerQuestionsResponse> {
  return requestJson<PlannerQuestionsResponse>(
    `/admin/commissions/${commissionId}/questions`,
    {method: "POST"}
  );
}

/** 산출물 하나를 손님에게 공개/비공개. 한 번에 하나만 공개된다. */
export function shareCommissionArtifact(
  commissionId: number,
  artifactId: number,
  shared: boolean
): Promise<CommissionBoard> {
  return requestJson<CommissionBoard>(
    `/admin/commissions/${commissionId}/artifacts/${artifactId}/share`,
    {method: "PATCH", body: JSON.stringify({shared})}
  );
}

export function fetchCommissions(): Promise<Commission[]> {
  return requestJson<Commission[]>("/admin/commissions", {cache: "no-store"});
}

export function fetchCommissionDetail(
  commissionId: number
): Promise<CommissionDetail> {
  return requestJson<CommissionDetail>(`/admin/commissions/${commissionId}`, {
    cache: "no-store"
  });
}

export function updateCommissionStatus(
  commissionId: number,
  payload: CommissionStatusInput
): Promise<Commission> {
  return requestJson<Commission>(`/admin/commissions/${commissionId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export function deleteCommission(commissionId: number): Promise<{ok: boolean}> {
  return requestJson<{ok: boolean}>(`/admin/commissions/${commissionId}`, {
    method: "DELETE"
  });
}

/* ── 3단계: 직군별 에이전트 작업 ─────────────────────────────────── */

export function fetchCommissionBoard(
  commissionId: number
): Promise<CommissionBoard> {
  return requestJson<CommissionBoard>(
    `/admin/commissions/${commissionId}/tasks`,
    {cache: "no-store"}
  );
}

/**
 * 게이트 통과 — 작업이 앞으로 나아가는 유일한 입구.
 * 백엔드가 상태를 검사하므로 순서를 건너뛰면 409가 돌아온다.
 */
export function postCommissionGate(
  commissionId: number,
  payload: GateInput
): Promise<CommissionBoard> {
  return requestJson<CommissionBoard>(
    `/admin/commissions/${commissionId}/gate`,
    {method: "POST", body: JSON.stringify(payload)}
  );
}

export function runCommissionTask(
  commissionId: number,
  taskId: number
): Promise<CommissionBoard> {
  return requestJson<CommissionBoard>(
    `/admin/commissions/${commissionId}/tasks/${taskId}/run`,
    {method: "POST"}
  );
}

export function rejectCommissionTask(
  commissionId: number,
  taskId: number,
  feedback: string
): Promise<CommissionBoard> {
  return requestJson<CommissionBoard>(
    `/admin/commissions/${commissionId}/tasks/${taskId}/reject`,
    {method: "POST", body: JSON.stringify({feedback})}
  );
}

/**
 * 산출물 본문. HTML 시안도 **텍스트로** 받는다 —
 * 렌더는 srcdoc + sandbox="" iframe 이 맡는다(관리자 오리진에서 스크립트를 돌리지 않으려고).
 */
export function fetchCommissionArtifact(
  commissionId: number,
  artifactId: number
): Promise<ArtifactContent> {
  return requestJson<ArtifactContent>(
    `/admin/commissions/${commissionId}/artifacts/${artifactId}`,
    {cache: "no-store"}
  );
}

export function getVisitorSessionId(): string {
  if (typeof window === "undefined") return "";

  const key = "portfolio-village-session-id";
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;

  const next =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  window.localStorage.setItem(key, next);
  return next;
}

// ── 경력 안내 (두꺼비) ────────────────────────────────────────────────────────
// /resume 의 안내 캐릭터가 부른다. 서버가 이력서·프로젝트 글에서 근거를 찾아 답한다.

export interface CareerSource {
  title: string;
  section: string;
  href: string;
  snippet: string;
}

export interface CareerAnswer {
  /** answer = 근거로 만든 답 · snippets = 찾은 부분만 · none = 기록에 없음 */
  mode: "answer" | "snippets" | "none";
  answer: string;
  note: string;
  sources: CareerSource[];
}

export function askCareer(
  question: string,
  previous?: string
): Promise<CareerAnswer> {
  return requestJson<CareerAnswer>("/career/ask", {
    method: "POST",
    body: JSON.stringify({question, previous})
  });
}

/* ── 방문 기록과 방문 알림 (관리자) ── */

export function fetchVisits(date?: string): Promise<VisitSummary> {
  return requestJson<VisitSummary>(
    `/admin/visits${date ? `?date=${date}` : ""}`,
    {cache: "no-store"}
  );
}

export function fetchPushStatus(): Promise<PushStatus> {
  return requestJson<PushStatus>("/admin/push", {cache: "no-store"});
}

export function subscribePush(sub: {
  endpoint: string;
  p256dh: string;
  auth: string;
  label?: string;
}): Promise<PushStatus> {
  return requestJson<PushStatus>("/admin/push/subscribe", {
    method: "POST",
    body: JSON.stringify(sub)
  });
}

export function unsubscribePush(endpoint: string): Promise<PushStatus> {
  return requestJson<PushStatus>("/admin/push/unsubscribe", {
    method: "POST",
    body: JSON.stringify({endpoint})
  });
}

export function sendTestPush(): Promise<{sent: number; failed: number}> {
  return requestJson<{sent: number; failed: number}>("/admin/push/test", {
    method: "POST"
  });
}

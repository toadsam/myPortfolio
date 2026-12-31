/**
 * 오늘 한 일이 닿은 건물 — 마을이 「오늘은 저기가 바쁘구나」를 보여 줄 때 읽는다.
 *
 * 마을이 아는 것은 종류뿐이다(운동 · 공부 · 코딩 · 프로젝트 작업). 무엇을 했는지 적은
 * 할 일 문장은 서버의 관리자 주소 밖으로 나오지 않는다. 짝은 관리자 배전반의 회로와 같다:
 * 운동과 코딩은 광장, 공부는 기술 건물 다섯 채, 프로젝트는 그 프로젝트 건물.
 */

import type {VillageState} from "@/types/live";

const SKILL_BUILDINGS = [
  "skill-frontend",
  "skill-3d",
  "skill-backend",
  "skill-game",
  "skill-workflow"
];

/** 건물 id → 칩에 붙는 말("오늘 공부") */
export function activeBuildingsToday(
  state: VillageState | null
): Map<string, string> {
  const out = new Map<string, string>();
  const a = state?.activity;
  if (!a) return out;
  if (a.workout_done && a.coding_minutes > 0)
    out.set("central-plaza", "오늘 운동 · 코딩");
  else if (a.workout_done) out.set("central-plaza", "오늘 운동");
  else if (a.coding_minutes > 0) out.set("central-plaza", "오늘 코딩");
  if (a.study_minutes > 0)
    for (const id of SKILL_BUILDINGS) out.set(id, "오늘 공부");
  for (const [id, minutes] of Object.entries(a.project_minutes ?? {}))
    if (Number(minutes) > 0) out.set(`project-${id}`, "오늘 작업");
  return out;
}

/** 바뀌었는지 비교할 때 쓰는 열쇠. 마을 상태는 30초마다 새 객체로 오지만 내용은 대개 같다. */
export function activeKey(active: Map<string, string>): string {
  return [...active.keys()].sort().join(",");
}

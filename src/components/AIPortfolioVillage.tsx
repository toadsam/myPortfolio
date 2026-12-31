"use client";

import dynamic from "next/dynamic";
import {AnimatePresence} from "framer-motion";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useGLTF} from "@react-three/drei";
import {
  ConciergePanel,
  type ConciergeIntent
} from "@/components/ui/ConciergePanel";
import {CommissionDesk, type DeskPrefill} from "@/components/ui/CommissionDesk";
import {IntakeHud} from "@/components/ui/commission/IntakeHud";
import {DialogueBox} from "@/components/ui/DialogueBox";
import {Header} from "@/components/ui/Header";
import {Crest} from "@/components/ui/Crest";
import {VoyageOverlay} from "@/components/ui/VoyageOverlay";
import {InfoPanel} from "@/components/ui/InfoPanel";
import {TourCard} from "@/components/ui/TourCard";
import {SceneTransition} from "@/components/ui/SceneTransition";
import {npcBehaviorProfiles} from "@/data/npcBehaviors";
import {autonomousNpcs} from "@/data/npcRoster";
import {
  NPC_EMOTES,
  NPC_SMALL_TALK,
  OVERSEER_GREETINGS,
  pairGag,
  pickRandom
} from "@/data/npcChatter";
import type {NpcCommand} from "@/components/village/NPC";
import {
  CommandDock,
  DistrictStrip,
  CORE_NPC_IDS,
  ControlsHint,
  EavesdropButton,
  EavesdropPanel,
  EncounterNotice,
  GroupChatPanel,
  KonamiBurst,
  LiveStatusPanel,
  MilestoneBanner,
  MobileHud,
  Minimap,
  NpcQuickDock,
  QuickTravelDock,
  TRAVEL_POINTS,
  DISTRICT_TO_TRAVEL_KEY,
  RelationshipViewer,
  type TravelPoint
} from "@/components/village/VillageHud";
import {sound as projectSound} from "@/components/ui/project-viewers/sound";
import {
  cameraTargets,
  districtHubWorld,
  villageBuildings
} from "@/lib/constants";
import {resumePdf} from "@/data/hero";
import {activeBuildingsToday} from "@/lib/todayActive";
import {
  COARSE_PORTRAIT_QUERY,
  useMediaFlag,
  usePhoneLayout,
  useTouchLandscape
} from "@/hooks/useMediaFlag";
import {LandscapeGate} from "@/components/ui/LandscapeGate";
import {requestTeleport} from "@/lib/touchWalk";
import {
  useVillageEntered,
  VillageLoadingVeil
} from "@/components/village/VillageLoadingVeil";
import {
  fetchRelationships,
  fetchNpcFavors,
  fetchVillageNews,
  fetchVillageState,
  hasAdminToken,
  requestGroupChat,
  requestNpcEncounter,
  requestNpcTick,
  trackVisitorEvent
} from "@/lib/liveApi";
import {getNpcState} from "@/lib/liveState";
import {sfx} from "@/lib/sfx";
import {
  isWalkableDry,
  viewClearFraction,
  walkHeightAt,
  isWalkablePlayer,
  SPAWN
} from "@/lib/villageWalk";
import {onPlazaDais, terrainHeightAt} from "@/lib/villageTerrain";
import propsLayout from "@/data/propsLayout.json";
import type {
  DailyActivity,
  NpcRelationshipRow,
  NpcActionDefinition,
  NpcActionState,
  NpcMood,
  NpcRuntimeState,
  NpcState,
  NpcSuggestedAction,
  NpcFavor,
  NpcRelationshipChange,
  NpcRelay,
  VillageEvent,
  VillageState
} from "@/types/live";

const OVERSEER_ID = "overseer-npc";

// 소셜 디렉터가 움직이는 캐스트 — 분신(별도 순찰)만 뺀 전원.
// 관계가 NPC 개인 단위(2026-08-22)가 되면서 종류 대표(KIND_REP) 매핑이 필요 없어졌다.
const SOCIAL_CAST = autonomousNpcs
  .map(npc => npc.id)
  .filter(id => id !== OVERSEER_ID);
// 이 아래면 "서먹/앙숙" — 디렉터가 피하게 하거나 화해하러 보낸다. 백엔드 SOUR_AFFINITY 와 같은 값.
const SOUR_AFFINITY = -8;
// 이 위면 "꽤 가까운 사이" — 찾아가서 같이 논다.
const CLOSE_AFFINITY = 16;

const OVERSEER_PATROL = [
  "guide-npc",
  "project-npc",
  "developer-npc",
  "archivist-npc",
  "contact-npc",
  "npc-study-codingtest",
  "npc-study-cs"
];

function announceDelta(
  prev: DailyActivity,
  cur: DailyActivity,
  unlocked: string[],
  prevUnlocked: string[]
): string | null {
  if (cur.workout_done && !prev.workout_done)
    return "얘들아, 재훈이 오늘 운동 완료했대! 💪";
  const dc = cur.github_commits - prev.github_commits;
  if (dc > 0) return `얘들아, 재훈이 방금 커밋 ${dc}개 올렸대! 🎉`;
  const ds = cur.study_minutes - prev.study_minutes;
  if (ds >= 20) return `재훈이 공부 ${ds}분 더 했대, 대단하지? 📚`;
  const dco = cur.coding_minutes - prev.coding_minutes;
  if (dco >= 20) return `재훈이 코딩 ${dco}분 더 했더라! ⌨️`;
  const newUnlocked = unlocked.filter(
    u => !prevUnlocked.includes(u) && !u.startsWith("active-")
  );
  if (newUnlocked.length > 0) return "마을에 새 장식이 생겼어! 다들 봤어? ✨";
  return null;
}
import type {
  ExplorationMode,
  NPCData,
  SectionId,
  Vector3Tuple
} from "@/types/portfolio";

// 마을 장면은 three 를 끌고 오므로 dynamic — 그 청크가 오는 동안 보여 줄 화면이
// 필요하다. 예전엔 여기가 **사이안 사이버펑크 화면**이었고, 청크가 도착하면
// VillageScene 안의 로딩 베일로 바뀐다 — 생김새가 전혀 다른 화면 둘이 1초 간격으로
// 갈리니 "깜빡거리며 안 된다"로 보였다(실측: 495ms 사이안 → 1497ms 도면 → 2513ms 사라짐).
//
// 이제 둘 다 VillageLoadingVeil 을 쓴다. 경계를 넘어도 화면이 그대로 이어지고,
// 진행률만 0 에서 실제 값으로 바뀐다. VillageLoadingVeil 은 three 를 import 하지
// 않으므로 이 자리에 써도 dynamic 분리가 깨지지 않는다.
//
// 바깥 div 는 높이를 위해 남긴다 — 이 섹션은 자기 높이가 없어서 비우면 페이지가
// 접힌다(CLAUDE.md 에 같은 사고가 기록돼 있다).
const VillageScene = dynamic(
  () => import("@/components/village/VillageScene").then(m => m.VillageScene),
  {
    loading: () => (
      <div className="relative h-dvh overflow-hidden bg-[#050d1a] md:h-screen">
        <VillageLoadingVeil progress={0} />
      </div>
    ),
    ssr: false
  }
);

const InteriorScene = dynamic(
  () =>
    import("@/components/interior/InteriorScene").then(m => m.InteriorScene),
  {ssr: false}
);

// 공방은 마을 '구역'이 아니라 지하 공간이라 InteriorScene(sectionId 라우터)을 거치지 않는다.
const AtelierInterior = dynamic(
  () =>
    import("@/components/interior/AtelierInterior").then(
      m => m.AtelierInterior
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#12141d]">
        <span className="v-serif text-[13px] tracking-[0.2em] text-[#c3c0f7]/60">
          지하로 내려가는 중...
        </span>
      </div>
    )
  }
);

const ProjectInterior = dynamic(
  () =>
    import("@/components/interior/ProjectInterior").then(
      m => m.ProjectInterior
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020d1a]">
        <span className="font-mono text-xs font-black uppercase tracking-[0.25em] text-[#00d4ff]/50">
          {">"} 프로젝트 전시실을 불러오는 중...
        </span>
      </div>
    )
  }
);

const ResumeMode = dynamic(
  () => import("@/components/ui/ResumeMode").then(m => m.ResumeMode),
  {ssr: false}
);

const FADE_DURATION = 480;
const GUIDE_ID = "guide-npc";

// NPC 단체 명령 — 집결 지점(중앙 광장 앞)과 NPC별 목표 배치 (한 번만 계산)
const RALLY_POINT: Vector3Tuple = [0, 0, 2];

// 모으기/파티: 해바라기(피보나치) 배치로 원반처럼 골고루 채움
const COMMAND_DISK_TARGETS: Record<string, Vector3Tuple> = (() => {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const total = Math.max(1, autonomousNpcs.length - 1);
  const out: Record<string, Vector3Tuple> = {};
  autonomousNpcs.forEach((npc, i) => {
    const r = 0.6 + 2.2 * Math.sqrt(i / total);
    const a = i * golden;
    out[npc.id] = [
      RALLY_POINT[0] + Math.cos(a) * r,
      0,
      RALLY_POINT[2] + Math.sin(a) * r
    ];
  });
  return out;
})();

// 단체사진: 카메라 쪽(+z)을 보고 여러 줄로 정렬
const COMMAND_PHOTO_TARGETS: Record<string, Vector3Tuple> = (() => {
  const cols = 8;
  const total = autonomousNpcs.length;
  const out: Record<string, Vector3Tuple> = {};
  autonomousNpcs.forEach((npc, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inThisRow = Math.min(cols, total - row * cols);
    const x = (col - (inThisRow - 1) / 2) * 1.05;
    const z = RALLY_POINT[2] + 1.3 - row * 1.15;
    out[npc.id] = [x, 0, z];
  });
  return out;
})();
/**
 * 루미가 달려와 서는 환영 지점.
 *
 * 옛 고정값 [-4, 0, 10] 은 마을이 고리 배치로 바뀐 뒤 **회랑 울타리 줄 위**가
 * 됐다 — 도착하면 난간이 몸을 관통하고 클로즈업 카메라도 난간에 가렸다
 * (2026-08-28 사용자 보고 "벽에 끼이고 화면 안 보이고"). 좌표를 다시 굽는 대신
 * 그 자리에서 광장 안쪽으로 당기면서 ① 본인 주변 0.6, ② 클로즈업 카메라가 설
 * 자리(z+3) 주변 0.4 가 전부 뚫린 첫 지점에 선다 — 배치가 바뀌어도 따라온다.
 */
const WELCOME_SPOT: Vector3Tuple = ((): Vector3Tuple => {
  const clearDisc = (x: number, z: number, r: number) => {
    if (!isWalkableDry(x, z)) return false;
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      if (!isWalkableDry(x + Math.cos(a) * r, z + Math.sin(a) * r))
        return false;
    }
    return true;
  };
  // 걷기 판정은 가로등·벤치·깃대 같은 "통과 프롭"을 일부러 안 막는다 — 그래서
  // isWalkableDry 만으로 고르면 루미가 가로등 기둥 뒤에 서거나(1차 스냅), 카메라가
  // 광장 성문 문짝 속에 들어간다(2차 스냅). "처음 통과하는 자리"가 아니라 광장
  // 단상 남쪽을 전부 훑어서, **본인 주변과 카메라 시선(+z, 5.6 유닛)이 어떤
  // 프롭에서도 가장 멀리 떨어진 자리**를 고른다. 바닥 무늬(포장·타일)와 머리 위
  // 현수막만 빼고 전부 장애물로 세고, 성문은 문짝까지 넓게 잡는다.
  const obstacles: Array<readonly [number, number, number]> = [];
  for (const p of (
    propsLayout as {
      props: {glb: string; position: number[]}[];
    }
  ).props) {
    const px = p.position[0];
    const pz = p.position[2];
    if (Math.hypot(px, pz) > 16) continue;
    const n = p.glb.split("/").pop()?.replace(".glb", "") ?? "";
    // grass-patch 는 "바닥 무늬"가 아니었다 — 무릎 높이 풀더미라 그 위에 서면
    // 루미가 화단에 들어가 선 그림이 된다(3차 스냅에서 실제로 일어난 일).
    if (
      /^(paving|path-|plaza-tile|verge|bunting|stepping-stones|lily-pads|reed-clump|waterfall|arch-)/.test(
        n
      )
    )
      continue;
    if (n === "gate-arch") {
      obstacles.push([px, pz, 1.3]); // 기둥+문짝 전체
      continue;
    }
    // 화단·풀더미는 모델 원반이 넓다 — 0.6 으로 쟀더니 루미가 화단 테두리에
    // 발을 딛고 섰다(4차 스냅). 간판도 팻말 판이 옆으로 뻗는다.
    if (/^(flowerbed|grass-patch|sign-)/.test(n)) {
      obstacles.push([px, pz, 1.0]);
      continue;
    }
    obstacles.push([px, pz, 0.6]);
  }
  let bx = -1.5;
  let bz = 4.2;
  let bestScore = -Infinity;
  for (let x = -7; x <= 7; x += 0.25) {
    for (let z = 0.8; z <= 7.5; z += 0.25) {
      if (!onPlazaDais(x, z) || !onPlazaDais(x, z + 3.2)) continue;
      if (!clearDisc(x, z, 0.6)) continue;
      let score = Infinity;
      for (const [ox, oz, orad] of obstacles) {
        // 장애물 → (스팟에서 클로즈업 카메라 쪽 +z 3.2 선분)까지의 거리.
        // 5.6(시네마틱 카메라까지)으로 재면 남쪽 어디에도 자리가 없다 —
        // 시네마틱 카메라는 대신 y 를 높여 프롭 위로 넘겨 본다.
        const t = Math.max(0, Math.min(1, (oz - z) / 3.2));
        score = Math.min(score, Math.hypot(ox - x, oz - (z + 3.2 * t)) - orad);
      }
      if (score > bestScore) {
        bestScore = score;
        bx = x;
        bz = z;
      }
    }
  }
  return [bx, 0, bz];
})();
// 컨시어지 시네마틱 — 환영 지점을 정면 저시점에서 바라봄 (멀리서 달려옴).
// 환영 지점이 런타임에 정해지므로 카메라도 상대 오프셋으로 따라간다.
// y 3.4: 광장 남쪽은 프롭이 빽빽해서 저시점으로는 어디서 봐도 뭔가에 가린다 —
// 살짝 부감으로 프롭 머리 위를 넘겨 본다.
const CONCIERGE_CAM: {position: Vector3Tuple; lookAt: Vector3Tuple} = {
  position: [WELCOME_SPOT[0] + 0.5, 3.4, WELCOME_SPOT[2] + 5.6],
  lookAt: [WELCOME_SPOT[0], 1.5, WELCOME_SPOT[2]]
};

// NPC 위치 기준 상반신 클로즈업 카메라.
//
// 방향을 +z 로 고정했더니 NPC 남쪽에 건물이 있으면 카메라가 지붕 속에 박혀
// 화면이 통째로 갈색이 됐다 (2026-08-28 점검 — 독에서 테오를 열었을 때).
// 8방위를 훑어 **걷기 판정이 트인 쪽**에서 찍는다 — 건물·가구·가로등이 전부
// 걷기 블로커라 "걸을 수 있는 방향"이 곧 시야가 빈 방향이다. 동률이면 광장
// (원점) 쪽 — 마을은 안쪽이 대체로 트여 있다.
//
// **카메라 자리까지 트였는지도 본다 (2026-10-19).** 걷기 표본은 2.7 까지인데
// 카메라는 3.6 에 선다. 루미가 광장 남쪽(z≈5~6)에 서면 "광장 쪽" 가산점 때문에
// 북쪽이 뽑히고, 카메라가 z≈2 — 중앙 기념비(central-plaza.glb, 반지름 ≈3·높이
// ≈8) **안**에 들어가 분수 내부만 보였다. 걷기 상자(4.75)는 모델보다 0.6 좁아
// 걷기 표본만으로는 못 잡는다. 그래서 NPC→카메라 선분(+0.8 여유)이 건물
// 시야 상자(`viewClearFraction`)를 뚫지 않는 방향만 후보로 두고, 전부 막히면
// 트인 비율만큼만 물러선다.
//
// `portrait` — 휴대폰 세로 화면. 대화창이 아래 절반을 덮으므로 한 발 더 물러나
// 시선을 낮춰 NPC 가 화면 **위쪽 절반**에 서게 한다. 데스크톱 구도는 그대로.
function closeUp(
  pos: Vector3Tuple,
  portrait = false
): {
  position: Vector3Tuple;
  lookAt: Vector3Tuple;
} {
  // NPC 위치는 y 0 으로 보고된다(NPC.tsx onPositionChange). 광장 단(+1.1)·다리
  // 위에 선 NPC 를 땅 높이 기준으로 찍으면 시선이 발밑 단을 향해 머리가 잘리거나
  // (휴대폰 실측) 다리 옆면만 보인다. 바닥 높이를 더해 **발 기준**으로 잡는다.
  // 광장 바닥은 0.57 이라 옛 절대값(y 2.5·시선 1.2)은 발 기준 1.93·0.63 이었다 —
  // 그 구도를 그대로 발 기준으로 옮긴다(시선 0.63 = 허리, 머리는 약 1.3).
  const base = Math.max(0, walkHeightAt(pos[0], pos[2]));
  const dist = portrait ? 4.6 : 3.6;
  const camY = base + (portrait ? 2.2 : 1.93);
  const lookY = base + (portrait ? 0.7 : 0.63);
  // 카메라 자리 너머 0.8 까지 비어 있어야 "벽에 등을 대고" 찍지 않는다
  const reach = dist + 0.8;
  const toCenterLen = Math.hypot(pos[0], pos[2]) || 1;
  let bestDx = 0;
  let bestDz = 1;
  let bestScore = -Infinity;
  let bestD = dist;
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2;
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    let open = 0;
    for (const d of [0.9, 1.8, 2.7]) {
      if (!isWalkableDry(pos[0] + dx * d, pos[2] + dz * d)) break; // 이어진 공터만
      open += 1;
    }
    const clear = viewClearFraction(
      pos[0],
      base + 0.8,
      pos[2],
      pos[0] + dx * reach,
      camY,
      pos[2] + dz * reach
    );
    // 이 방향에서 실제로 물러설 수 있는 거리. 막히면 맞기 0.4 전까지만.
    const usable = clear >= 1 ? dist : Math.min(dist, reach * clear - 0.4);
    const centerBias = -(pos[0] * dx + pos[2] * dz) / toCenterLen;
    // **카메라가 온전히 물러설 수 있는 비율**(0~3)이 으뜸, 공터 표본(0~1.8)과
    // 광장 쪽 가산은 그다음 — 반쯤 막힌 방향은 공터가 아무리 넓어도 트인 방향에
    // 진다(반 거리에서 찍으면 머리가 잘린다). 코앞(1.2 미만)은 후보에서 뺀다.
    const score =
      usable < 1.2
        ? -Infinity
        : (usable / dist) * 3 + open * 0.6 + centerBias * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestDx = dx;
      bestDz = dz;
      bestD = usable;
    }
  }
  // 여덟 방향이 다 코앞이면 광장 쪽(초기값) 1.6 — 벽 속보다는 낫다
  const d = bestScore === -Infinity ? 1.6 : bestD;
  // y 1.4·거리 3 이던 저시점은 가슴 높이에서 올려다봐 머리가 잘렸다
  // ("카메라 시점이 너무 아래", 2026-08-28). 살짝 부감 + 한 발 뒤로 —
  // 전신과 주변 바닥이 같이 들어온다.
  return {
    position: [pos[0] + bestDx * d, camY, pos[2] + bestDz * d],
    lookAt: [pos[0], lookY, pos[2]]
  };
}

// 구역 띠에서 고른 건물을 비추는 카메라.
//
// **섬 중심(hub) 쪽에서 본다.** 건물은 hub 를 두른 고리로 서 있어 hub(미니광장)
// 가 트여 있다 — 광장 쪽에서 보면 앞줄 건물이 뒷줄을 가린다. hub 와 건물이
// 붙어 있으면(연락 우체국처럼 한 채짜리 구역) 방향이 흔들리므로 광장(원점) 쪽.
// 이 계산이 constants.ts 에 없는 이유: 거기서 villageTerrain 을 부르면
// constants → villageTerrain → villageRelief → constants 순환이 생긴다.
//
// `portrait`(휴대폰 세로): 화면이 좁고 길어 같은 거리면 건물이 폭을 꽉 채우고
// 2D 이름표(건물 위)가 화면 위로 나간다(2026-10-19 실측 top −10px). 한 발 더
// 물러나고 시선을 건물 위쪽으로 올려 건물이 화면 가운데 아래에 서게 한다.
function buildingShot(
  building: {
    position: Vector3Tuple;
    size: Vector3Tuple;
    district: string;
  },
  portrait = false
): {position: Vector3Tuple; lookAt: Vector3Tuple} {
  const [bx, , bz] = building.position;
  const hub = districtHubWorld(building.district);
  let dx = (hub ? hub[0] : 0) - bx;
  let dz = (hub ? hub[1] : 0) - bz;
  let room = Math.hypot(dx, dz);
  if (room < 2.5) {
    dx = -bx;
    dz = -bz;
    room = Infinity; // 광장 쪽은 물·데크라 트여 있다
  }
  const len = Math.hypot(dx, dz);
  if (len < 0.001) {
    dx = 0;
    dz = 1;
  } else {
    dx /= len;
    dz /= len;
  }
  const [sx, sy, sz] = building.size;
  const lift = terrainHeightAt(bx, bz);
  // **수평으로는 hub 를 넘지 않는다.** 넘으면 섬 반대편 건물들 사이에 서서
  // 코앞의 남의 지붕만 보인다(첫 시험에서 MyStock 을 고르자 그렇게 됐다).
  // 모자란 거리는 높이로 벌어 내려다본다.
  const want = (Math.max(sx, sy, sz) * 1.6 + 4) * (portrait ? 1.35 : 1);
  const dist = Math.max(4, Math.min(want, room));
  const rise = sy + 2 + (want - dist) * 0.8;
  return {
    position: [bx + dx * dist, lift + rise, bz + dz * dist],
    lookAt: [bx, lift + sy * (portrait ? 0.9 : 0.4), bz]
  };
}

// 빠른 이동 key → 구역(걷기 모드 순간이동용). DISTRICT_TO_TRAVEL_KEY 의 역.
const TRAVEL_KEY_TO_DISTRICT: Record<string, string> = Object.fromEntries(
  Object.entries(DISTRICT_TO_TRAVEL_KEY).map(([d, k]) => [k, d])
);

const CONVO_STEP = 2600; // NPC 간 대화 한 턴 길이(ms)

// 두 NPC를 옆에서 함께 담는 투샷 카메라 (엿듣기 장면)
function twoShot(
  a: Vector3Tuple,
  b: Vector3Tuple
): {position: Vector3Tuple; lookAt: Vector3Tuple} {
  const mx = (a[0] + b[0]) / 2;
  const mz = (a[2] + b[2]) / 2;
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dz) || 1;
  let px = -dz / len;
  let pz = dx / len;
  if (pz < 0) {
    px = -px;
    pz = -pz;
  }
  return {position: [mx + px * 4.5, 2.3, mz + pz * 4.5], lookAt: [mx, 1.2, mz]};
}

useGLTF.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.6/"
);

// 매 렌더 재생성되는 핸들러를 항상 최신 클로저는 유지하면서 참조는 고정해서 넘겨준다 —
// React.memo(VillageScene/NPC/Building)가 무관한 부모 리렌더를 실제로 스킵하려면
// 콜백 props의 참조가 안정적이어야 하는데, 이 컴포넌트의 핸들러들은 서로 얽혀 있어
// useCallback 의존성 배열을 손으로 맞추면 오래된 클로저 버그가 생기기 쉽다.
function useStableCallback<Args extends unknown[], R>(
  fn: (...args: Args) => R
): (...args: Args) => R {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: Args) => ref.current(...args), []);
}

export function AIPortfolioVillage() {
  // 관람객이 「들어가기」를 누르기 전엔 마을을 재워 둔다(VillageLoadingVeil 주석 참고).
  const villageEntered = useVillageEntered();
  const [activeSection, setActiveSection] = useState<SectionId>("intro");
  const [activeContentId, setActiveContentId] = useState<string | undefined>(
    undefined
  );
  const [selectedNpc, setSelectedNpc] = useState<NPCData | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  // 갓생 섬 선착장을 보일지. 섬은 내 기록만 있는 비공개 공간이라 손님에겐
  // 부두 자체를 안 보여준다 — 눌러봤자 로그인 벽이면 재미가 아니라 막다른 길이다.
  //
  // **렌더 중에 hasAdminToken() 을 바로 부르면 안 된다** — 서버 렌더에서는
  // localStorage 가 없어 false, 브라우저에서는 true 가 되어 하이드레이션
  // 불일치가 난다. 마운트 뒤에 한 번만 읽는다.
  const [isOwner, setIsOwner] = useState(false);
  // 항해 중이면 화면을 덮고, 그 사이 VoyageOverlay 가 /island 로 넘긴다.
  const [voyaging, setVoyaging] = useState(false);

  useEffect(() => {
    setIsOwner(hasAdminToken());
  }, []);
  const [explorationMode, setExplorationMode] =
    useState<ExplorationMode>("click");
  // 기본 무음. 랜딩에서 이미 켰다면(클라이언트 내비게이션) 그 상태를 이어받는다.
  const [soundOn, setSoundOn] = useState(() => !sfx.isMuted());
  const [konami, setKonami] = useState(false);
  const [conciergeStage, setConciergeStage] = useState<
    "idle" | "running" | "panel" | "closed"
  >("idle");
  const [talkCam, setTalkCam] = useState<{
    position: Vector3Tuple;
    lookAt: Vector3Tuple;
  } | null>(null);
  const [travelCam, setTravelCam] = useState<{
    position: Vector3Tuple;
    lookAt: Vector3Tuple;
  } | null>(null);
  // 구역 띠(DistrictStrip)에서 올려 둔 건물 — 그 한 채만 강조된다.
  const [focusBuildingId, setFocusBuildingId] = useState<string | null>(null);
  // 구역 띠에서 한 번 눌러 카메라가 가 있는 건물. 같은 칩을 또 누르면 입장한다.
  // 호버가 없을 때는 이 건물이 강조된다.
  const [pickedBuildingId, setPickedBuildingId] = useState<string | null>(null);
  /**
   * HUD 두 단계. **처음엔 최소**(헤더·환영 카드·이동·지도·걷기·제작 의뢰)만 두고,
   * 방문자가 첫 행동(건물 입장·NPC 대화·이동·바닥 클릭·안내인 선택)을 하면
   * 마을 소식·지휘·NPC 독·엿듣기가 따라 나온다. 첫 3초에 진입점이
   * 스무 개면 어느 것도 눌리지 않는다 — 두 번째 겹의 재미는 두 번째에 준다.
   * 걷기는 2026-09-20 에 1단계로 내렸다(버튼 옆 주석).
   */
  const [hudUnlocked, setHudUnlocked] = useState(false);
  // 휴대폰 레이아웃(md 미만). 클로즈업 구도·HUD 배치가 갈린다. 첫 렌더는 null →
  // 데스크톱 구도로 두고, 실제로 카메라가 잡히는 시점(입장 뒤)엔 정해져 있다.
  const phone = usePhoneLayout() === true;
  // 가로로 든 휴대폰. 폭이 md 를 넘어 `md:` 클래스가 데스크톱 배치를 켜므로,
  // 데스크톱 전용 HUD 는 아래 `phoneAny` 로 따로 끈다(2026-10-19).
  const touchLandscape = useTouchLandscape() === true;
  const phoneAny = phone || touchLandscape;
  // 세로로 든 손가락 기기 — 가로로 돌리라는 안내 문
  const coarsePortrait = useMediaFlag(COARSE_PORTRAIT_QUERY) === true;
  // 휴대폰 걷기 모드 — 데스크톱 전용 HUD 를 끄는 스위치(아래 렌더 주석 참고)
  const phoneWalk = phoneAny && explorationMode === "walk";
  // 채용 담당자 3분 코스 — 현재 정류장 index, null 이면 투어 아님
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const tourTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (tourTimerRef.current) clearTimeout(tourTimerRef.current);
    },
    []
  );
  // 안내인 카드 선택 → 카메라 도착 뒤 목록 패널을 여는 타이머
  const arriveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (arriveTimerRef.current) clearTimeout(arriveTimerRef.current);
    },
    []
  );
  // 바닥 클릭 이동 목적지. nonce 로 같은 자리 재클릭도 구분한다.
  const [groundTarget, setGroundTarget] = useState<{
    point: Vector3Tuple;
    nonce: number;
  } | null>(null);
  const [npcCommand, setNpcCommand] = useState<NpcCommand | null>(null);
  const [overseerTarget, setOverseerTarget] = useState<Vector3Tuple | null>(
    null
  );
  const [npcSocialTargets, setNpcSocialTargets] = useState<
    Record<string, Vector3Tuple>
  >({});
  const [groupChatBusy, setGroupChatBusy] = useState(false);
  const [groupChat, setGroupChat] = useState<{
    lines: {name: string; text: string}[];
  } | null>(null);
  const [groupChatOpen, setGroupChatOpen] = useState(false);
  const [conciergeCam, setConciergeCam] = useState<{
    position: Vector3Tuple;
    lookAt: Vector3Tuple;
  } | null>(null);
  const [eavesdrop, setEavesdrop] = useState<{
    aName: string;
    bName: string;
    lines: {name: string; text: string}[];
  } | null>(null);
  const [eavesOpen, setEavesOpen] = useState(false);
  const [convoCam, setConvoCam] = useState<{
    position: Vector3Tuple;
    lookAt: Vector3Tuple;
  } | null>(null);

  const [viewMode, setViewMode] = useState<
    "village" | "interior" | "project-interior" | "resume" | "atelier"
  >("village");

  // 접수 데스크(2D)는 어느 화면 위에도 뜬다 — 공방 안에서 도안에게 말을 걸어도,
  // 마을에서 상시 버튼을 눌러도 결국 같은 이 패널이 열린다.
  const [isCommissionOpen, setIsCommissionOpen] = useState(false);
  // 3D 공방 안에서는 접수가 두 단계다(설문 HUD → 결과를 든 데스크). /atelier 와 같은 규칙.
  const [atelierHudOpen, setAtelierHudOpen] = useState(false);
  const [commissionPrefill, setCommissionPrefill] =
    useState<DeskPrefill | null>(null);
  const [atelierFocusNpcId, setAtelierFocusNpcId] = useState<string | null>(
    null
  );

  const openCommission = useCallback((from: string) => {
    setIsCommissionOpen(true);
    trackVisitorEvent({
      event_type: "commission_open",
      target_id: "atelier-desk",
      label: `의뢰 접수대 (${from})`
    });
  }, []);

  const [interiorSectionId, setInteriorSectionId] = useState<SectionId | null>(
    null
  );
  const [interiorProjectId, setInteriorProjectId] = useState<string | null>(
    null
  );
  const [showTransitionOverlay, setShowTransitionOverlay] = useState(false);
  const [villageState, setVillageState] = useState<VillageState | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [npcRuntimeStates, setNpcRuntimeStates] = useState<
    Record<string, NpcRuntimeState>
  >({});
  const [encounterNotice, setEncounterNotice] = useState<string | null>(null);
  const [milestoneEvent, setMilestoneEvent] = useState<string | null>(null);
  const [relOpen, setRelOpen] = useState(false);
  const [villageNews, setVillageNews] = useState<VillageEvent[]>([]);
  // NPC 의 미완료 부탁 — HUD 한 줄. 새로고침 뒤에도 남게 백엔드에서 읽는다.
  const [npcFavors, setNpcFavors] = useState<NpcFavor[]>([]);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const npcCommandRef = useRef<NpcCommand | null>(null);
  const greetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beforeGreetRef = useRef<NpcCommand | null>(null);
  const npcRuntimeStatesRef = useRef<Record<string, NpcRuntimeState>>({});
  const npcPositionsRef = useRef<Record<string, Vector3Tuple>>({});
  const npcMemoryRef = useRef<string[]>([]);
  const npcTickCursorRef = useRef(0);
  const npcTickBusyRef = useRef(false);
  const encounterBusyRef = useRef(false);
  const encounterCooldownRef = useRef<Record<string, number>>({});
  const convoTimersRef = useRef<number[]>([]);
  const patrolTimersRef = useRef<number[]>([]);
  const patrolBusyRef = useRef(false);
  const patrolIdxRef = useRef(0);
  const patrolTargetIdRef = useRef("");
  const emoteCooldownRef = useRef<Record<string, number>>({});
  const prevActivityRef = useRef<DailyActivity | null>(null);
  const prevUnlockedRef = useRef<string[]>([]);
  const editingRef = useRef(false);
  const relationshipsRef = useRef<NpcRelationshipRow[]>([]);
  /** 오늘 한 일이 닿은 건물. 건물 띠의 꼬리표가 읽는다(3D 쪽은 VillageScene 이 따로 센다) */
  const todayActive = useMemo(
    () => activeBuildingsToday(villageState),
    [villageState]
  );
  const villageStateRef = useRef<VillageState | null>(null);

  useEffect(() => {
    npcRuntimeStatesRef.current = npcRuntimeStates;
  }, [npcRuntimeStates]);

  useEffect(() => {
    villageStateRef.current = villageState;
  }, [villageState]);

  useEffect(() => {
    npcCommandRef.current = npcCommand;
  }, [npcCommand]);

  useEffect(
    () => () => {
      if (greetTimerRef.current) clearTimeout(greetTimerRef.current);
    },
    []
  );

  useEffect(() => {
    trackVisitorEvent({
      event_type: "page_view",
      target_id: "home",
      label: "Portfolio Village"
    });
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      if (editingRef.current) return;
      const now = Date.now();
      setNpcRuntimeStates(states => {
        let changed = false;
        const next = {...states};

        for (const [npcId, state] of Object.entries(states)) {
          if (state.bubbleExpiresAt && state.bubbleExpiresAt <= now) {
            next[npcId] = {
              ...(next[npcId] ?? state),
              bubbleText: undefined,
              bubbleExpiresAt: undefined
            };
            changed = true;
          }

          if (state.emoteExpiresAt && state.emoteExpiresAt <= now) {
            next[npcId] = {
              ...(next[npcId] ?? state),
              emote: undefined,
              emoteExpiresAt: undefined
            };
            changed = true;
          }

          const actionExpiresAt = state.currentAction
            ? state.currentAction.startedAt + state.currentAction.durationMs
            : 0;
          if (actionExpiresAt && actionExpiresAt <= now) {
            next[npcId] = {...(next[npcId] ?? state), currentAction: undefined};
            changed = true;
          }
        }

        return changed ? next : states;
      });
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadVillageState() {
      if (editingRef.current) return;
      try {
        const nextState = await fetchVillageState();
        if (ignore) return;
        setVillageState(nextState);
        setLiveError(null);

        // 내 기록 변화 감지 → 분신(총괄 NPC)이 마을에 소문내기 (무료)
        const prev = prevActivityRef.current;
        if (prev) {
          const msg = announceDelta(
            prev,
            nextState.activity,
            nextState.unlocked_items,
            prevUnlockedRef.current
          );
          if (msg && !npcCommandRef.current) {
            const now = Date.now();
            setNpcRuntimeStates(states => ({
              ...states,
              [OVERSEER_ID]: {
                ...(states[OVERSEER_ID] ?? {
                  mood: "excited" as NpcMood,
                  energy: 78
                }),
                mood: "excited",
                bubbleText: msg,
                bubbleExpiresAt: now + 8000
              }
            }));
          }
        }
        prevActivityRef.current = nextState.activity;
        prevUnlockedRef.current = nextState.unlocked_items;
      } catch {
        if (!ignore) {
          setLiveError("FastAPI 백엔드가 꺼져 있습니다");
        }
      }
    }

    loadVillageState();
    const intervalId = setInterval(loadVillageState, 30000);

    return () => {
      ignore = true;
      clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!villageEntered) return; // 입장 전엔 재워 둔다
    function nearbyNpcIds(npcId: string) {
      const position = npcPositionsRef.current[npcId];
      if (!position) return [];

      return Object.entries(npcPositionsRef.current)
        .filter(
          ([otherId, otherPosition]) =>
            otherId !== npcId && distance(position, otherPosition) < 3.2
        )
        .map(([otherId]) => otherId);
    }

    async function runTickBatch() {
      if (typeof document !== "undefined" && document.hidden) return; // 탭 숨김 → AI 호출 중단(비용 절감)
      if (editingRef.current) return; // 배치 편집 중엔 씬 갱신 중단
      if (npcTickBusyRef.current) return;
      npcTickBusyRef.current = true;

      const batch = Array.from(
        {length: Math.min(2, autonomousNpcs.length)},
        (_, index) => {
          const npc =
            autonomousNpcs[
              (npcTickCursorRef.current + index) % autonomousNpcs.length
            ]!;
          return npc;
        }
      );
      npcTickCursorRef.current =
        (npcTickCursorRef.current + batch.length) % autonomousNpcs.length;

      await Promise.all(
        batch.map(async npc => {
          const current = npcRuntimeStatesRef.current[npc.id];
          const profile = npcBehaviorProfiles[npc.id];
          const baseMood =
            getNpcState(villageStateRef.current, npc.id)?.mood ?? "calm";

          try {
            const response = await requestNpcTick({
              npc_id: npc.id,
              mood: current?.mood ?? baseMood,
              energy: current?.energy ?? 50,
              assigned_building_id: profile?.assignedBuildingId,
              nearby_npc_ids: nearbyNpcIds(npc.id),
              recent_memory: npcMemoryRef.current.slice(-6)
            });

            remember(response.memory);
            setNpcRuntimeStates(states => ({
              ...states,
              [npc.id]: applySuggestedActionToRuntime(
                {
                  ...(states[npc.id] ?? {}),
                  mood: response.mood,
                  energy: response.energy,
                  bubbleText: response.bubble_text,
                  bubbleExpiresAt: Date.now() + 8500,
                  memory: response.memory,
                  nextGoal: response.next_goal
                },
                response.suggested_action
              )
            }));
          } catch {
            setNpcRuntimeStates(states => ({
              ...states,
              [npc.id]: {
                ...(states[npc.id] ?? current ?? {}),
                mood: current?.mood ?? baseMood,
                energy: current?.energy ?? 45,
                bubbleText: "잠깐 생각을 정리하는 중이에요.",
                bubbleExpiresAt: Date.now() + 4500,
                memory: "NPC tick request failed."
              }
            }));
          }
        })
      );

      npcTickBusyRef.current = false;
    }

    const firstTick = setTimeout(runTickBatch, 10000);
    const tickInterval = setInterval(runTickBatch, 60000);

    return () => {
      clearTimeout(firstTick);
      clearInterval(tickInterval);
    };
  }, [villageEntered]);

  useEffect(() => {
    if (!villageEntered) return; // 입장 전엔 재워 둔다
    async function checkEncounter() {
      if (typeof document !== "undefined" && document.hidden) return; // 탭 숨김 → AI 호출 중단(비용 절감)
      if (editingRef.current) return; // 배치 편집 중엔 씬 갱신 중단
      if (npcCommandRef.current) return; // 단체 명령 중에는 자동 NPC 대화 중단
      if (encounterBusyRef.current) return;

      const entries = Object.entries(npcPositionsRef.current);
      const now = Date.now();

      for (let i = 0; i < entries.length; i += 1) {
        for (let j = i + 1; j < entries.length; j += 1) {
          const [npcAId, npcAPosition] = entries[i]!;
          const [npcBId, npcBPosition] = entries[j]!;
          if (npcAId === OVERSEER_ID || npcBId === OVERSEER_ID) continue; // 분신은 순찰 시스템이 따로 담당
          const pairKey = [npcAId, npcBId].sort().join(":");

          if (now < (encounterCooldownRef.current[pairKey] ?? 0)) continue;
          if (distance(npcAPosition, npcBPosition) > 1.7) continue;

          encounterBusyRef.current = true;
          encounterCooldownRef.current[pairKey] = now + 120000;

          const stateA = npcRuntimeStatesRef.current[npcAId];
          const stateB = npcRuntimeStatesRef.current[npcBId];
          const profileA = npcBehaviorProfiles[npcAId];
          const profileB = npcBehaviorProfiles[npcBId];

          try {
            const response = await requestNpcEncounter(
              {
                npc_id: npcAId,
                mood:
                  stateA?.mood ??
                  getNpcState(villageStateRef.current, npcAId)?.mood ??
                  "calm",
                energy: stateA?.energy ?? 50,
                assigned_building_id: profileA?.assignedBuildingId,
                recent_memory: stateA?.memory ? [stateA.memory] : []
              },
              {
                npc_id: npcBId,
                mood:
                  stateB?.mood ??
                  getNpcState(villageStateRef.current, npcBId)?.mood ??
                  "calm",
                energy: stateB?.energy ?? 50,
                assigned_building_id: profileB?.assignedBuildingId,
                recent_memory: stateB?.memory ? [stateB.memory] : []
              },
              npcMemoryRef.current.slice(-6)
            );

            remember(response.memory);
            notifyRelationship(npcAId, npcBId, response.relationship);
            if (response.news) pushNews(response.news);
            // 앙숙은 다음 마주침까지 두 배 — 피하는 것처럼 보이게
            const sour =
              (response.relationship?.affinity ?? 0) <= SOUR_AFFINITY;
            encounterCooldownRef.current[pairKey] =
              now + response.cooldown_seconds * 1000 * (sour ? 2 : 1);
            const convoMs = response.dialogue.length * CONVO_STEP + 1500;
            setNpcRuntimeStates(states => {
              const next = {...states};

              for (const change of response.state_changes) {
                next[change.npc_id] = {
                  ...(next[change.npc_id] ?? {}),
                  mood: change.mood,
                  energy: change.energy,
                  memory: response.memory
                };
              }

              for (const action of response.suggested_actions) {
                next[action.npc_id] = applySuggestedActionToRuntime(
                  next[action.npc_id] ?? {
                    mood:
                      getNpcState(villageStateRef.current, action.npc_id)
                        ?.mood ?? "curious",
                    energy: 55
                  },
                  action
                );
              }

              // 서로 멈춰서 마주보게 (NPC 간 대화 연출) — 대화 전체 길이만큼 유지
              const holdUntil = now + convoMs;
              next[npcAId] = {
                ...(next[npcAId] ?? {mood: "curious" as NpcMood, energy: 55}),
                facePoint: [npcBPosition[0], 0, npcBPosition[2]],
                holdUntil
              };
              next[npcBId] = {
                ...(next[npcBId] ?? {mood: "curious" as NpcMood, energy: 55}),
                facePoint: [npcAPosition[0], 0, npcAPosition[2]],
                holdUntil
              };

              return next;
            });

            // 말풍선을 한 줄씩 순차로 띄워 주고받는 대화처럼 + 엿듣기 기록
            setConvoCam(twoShot(npcAPosition, npcBPosition));
            playConversation(npcAId, npcBId, response.dialogue);
            // 대화가 끝난 뒤 결과가 몸짓으로 드러난다 — 💢 하고 등 돌려 걷거나, 💕 하고 잠시 더 머문다
            stageEncounterAftermath(
              npcAId,
              npcBId,
              npcAPosition,
              npcBPosition,
              response.relationship,
              now + convoMs
            );
          } catch {
            encounterCooldownRef.current[pairKey] = now + 180000;
          } finally {
            encounterBusyRef.current = false;
          }

          return;
        }
      }
    }

    const interval = setInterval(checkEncounter, 6000);
    return () => clearInterval(interval);
  }, [villageEntered]);

  // 분신(총괄 NPC) 순찰 — 친구들 집을 순회하며 도착하면 안부 대화
  useEffect(() => {
    if (!villageEntered) return; // 입장 전엔 재워 둔다
    async function patrolTick() {
      if (typeof document !== "undefined" && document.hidden) return;
      if (editingRef.current) return; // 배치 편집 중엔 순찰 중단
      if (npcCommandRef.current) {
        setOverseerTarget(null);
        patrolTargetIdRef.current = "";
        return;
      }
      if (patrolBusyRef.current) return;

      const targetId =
        OVERSEER_PATROL[patrolIdxRef.current % OVERSEER_PATROL.length]!;
      const home = npcBehaviorProfiles[targetId]?.home;
      if (!home) {
        patrolIdxRef.current += 1;
        return;
      }

      if (patrolTargetIdRef.current !== targetId) {
        patrolTargetIdRef.current = targetId;
        setOverseerTarget([home[0], 0, home[2]]);
      }

      const opos = npcPositionsRef.current[OVERSEER_ID];
      if (!opos) return;
      if (distance(opos, home) > 2.2) return; // 아직 이동 중

      if (encounterBusyRef.current) return;
      patrolBusyRef.current = true;
      encounterBusyRef.current = true;
      setOverseerTarget(null); // 멈춰서 마주보고 안부

      const tpos = npcPositionsRef.current[targetId] ?? [home[0], 0, home[2]];
      const stateO = npcRuntimeStatesRef.current[OVERSEER_ID];
      const stateT = npcRuntimeStatesRef.current[targetId];

      const advance = (delay: number) => {
        const t = window.setTimeout(() => {
          patrolBusyRef.current = false;
          encounterBusyRef.current = false;
          patrolIdxRef.current += 1;
        }, delay);
        // 대화 말풍선 타이머(convoTimersRef)와 분리 — playConversation/playGroupChat이
        // 그 배열을 통째로 clear할 때 이 busy-flag 리셋 타이머까지 같이 증발해
        // 순찰이 영구 정지되는 걸 방지한다.
        patrolTimersRef.current.push(t);
      };

      try {
        const res = await requestNpcEncounter(
          {
            npc_id: OVERSEER_ID,
            mood: stateO?.mood ?? "excited",
            energy: stateO?.energy ?? 72,
            assigned_building_id: "central-plaza",
            recent_memory: stateO?.memory ? [stateO.memory] : []
          },
          {
            npc_id: targetId,
            mood: stateT?.mood ?? "calm",
            energy: stateT?.energy ?? 52,
            assigned_building_id:
              npcBehaviorProfiles[targetId]?.assignedBuildingId,
            recent_memory: stateT?.memory ? [stateT.memory] : []
          },
          npcMemoryRef.current.slice(-6)
        );
        remember(res.memory);
        notifyRelationship(OVERSEER_ID, targetId, res.relationship);
        if (res.news) pushNews(res.news);
        const now = Date.now();
        const convoMs = res.dialogue.length * CONVO_STEP + 1500;
        setNpcRuntimeStates(states => {
          const next = {...states};
          for (const change of res.state_changes) {
            next[change.npc_id] = {
              ...(next[change.npc_id] ?? {}),
              mood: change.mood,
              energy: change.energy,
              memory: res.memory
            };
          }
          const holdUntil = now + convoMs;
          next[OVERSEER_ID] = {
            ...(next[OVERSEER_ID] ?? {mood: "excited" as NpcMood, energy: 72}),
            facePoint: [tpos[0], 0, tpos[2]],
            holdUntil
          };
          next[targetId] = {
            ...(next[targetId] ?? {mood: "calm" as NpcMood, energy: 55}),
            facePoint: [opos[0], 0, opos[2]],
            holdUntil
          };
          return next;
        });
        setConvoCam(twoShot(opos, tpos));
        playConversation(OVERSEER_ID, targetId, res.dialogue);
        // 순찰 안부도 마주침 — 이모트는 뜨되, 분신은 순찰 경로가 있으니 등 돌려 걷기는 상대만
        stageEncounterAftermath(
          OVERSEER_ID,
          targetId,
          opos,
          tpos,
          res.relationship,
          now + convoMs
        );
        advance(convoMs + 800);
      } catch {
        // AI 실패 → 무료 안부 한 줄
        setNpcRuntimeStates(states => ({
          ...states,
          [OVERSEER_ID]: {
            ...(states[OVERSEER_ID] ?? {
              mood: "excited" as NpcMood,
              energy: 72
            }),
            bubbleText: pickRandom(OVERSEER_GREETINGS),
            bubbleExpiresAt: Date.now() + 4000
          }
        }));
        advance(4200);
      }
    }

    const id = setInterval(patrolTick, 2500);
    return () => clearInterval(id);
  }, [villageEntered]);

  // 무료 상호작용 — 근접 시 이모트/짧은 잡담 (AI 없음, 상시 활기)
  useEffect(() => {
    if (!villageEntered) return; // 입장 전엔 재워 둔다
    function socialTick() {
      if (typeof document !== "undefined" && document.hidden) return;
      if (editingRef.current) return; // 배치 편집 중엔 잡담 중단
      if (npcCommandRef.current) return;
      const entries = Object.entries(npcPositionsRef.current);
      const now = Date.now();
      for (let i = 0; i < entries.length; i += 1) {
        for (let j = i + 1; j < entries.length; j += 1) {
          const [aId, aPos] = entries[i]!;
          const [bId, bPos] = entries[j]!;
          const pair = [aId, bId].sort().join("::");
          if (now < (emoteCooldownRef.current[pair] ?? 0)) continue;
          const d = distance(aPos, bPos);
          if (d > 2.6 || d < 0.3) continue;
          const ra = npcRuntimeStatesRef.current[aId];
          const rb = npcRuntimeStatesRef.current[bId];
          if ((ra?.holdUntil ?? 0) > now || (rb?.holdUntil ?? 0) > now)
            continue;
          emoteCooldownRef.current[pair] = now + 16000;
          const talk = Math.random() < 0.4;
          setNpcRuntimeStates(states => {
            const next = {...states};
            const baseA = next[aId] ?? {mood: "calm" as NpcMood, energy: 50};
            const baseB = next[bId] ?? {mood: "calm" as NpcMood, energy: 50};
            if (talk) {
              next[aId] = {
                ...baseA,
                bubbleText: pairGag(aId, bId) ?? pickRandom(NPC_SMALL_TALK),
                bubbleExpiresAt: now + 3200
              };
              next[bId] = {
                ...baseB,
                emote: pickRandom(NPC_EMOTES),
                emoteExpiresAt: now + 2600
              };
            } else {
              next[aId] = {
                ...baseA,
                emote: pickRandom(NPC_EMOTES),
                emoteExpiresAt: now + 2600
              };
              next[bId] = {
                ...baseB,
                emote: pickRandom(NPC_EMOTES),
                emoteExpiresAt: now + 2600
              };
            }
            return next;
          });
          return;
        }
      }
    }
    const id = setInterval(socialTick, 2600);
    return () => clearInterval(id);
  }, [villageEntered]);

  // 마을 소식(NPC 사이의 사건) + 미완료 부탁 — 60초마다. 백엔드 없으면 조용히 빈 채로.
  useEffect(() => {
    let ignore = false;
    async function loadNews() {
      try {
        const [items, favors] = await Promise.all([
          fetchVillageNews(8),
          fetchNpcFavors()
        ]);
        if (!ignore) {
          setVillageNews(items);
          setNpcFavors(favors);
        }
      } catch {
        /* 백엔드 오프라인 */
      }
    }
    loadNews();
    const id = setInterval(loadNews, 60000);
    return () => {
      ignore = true;
      clearInterval(id);
    };
  }, []);

  // 관계 그래프 주기적 로드 (창발 사회의 현재 지형)
  useEffect(() => {
    let ignore = false;
    async function loadRelationships() {
      try {
        const rels = await fetchRelationships();
        if (!ignore) relationshipsRef.current = rels;
      } catch {
        /* 백엔드 오프라인 — 관계 기반 행동만 쉼 */
      }
    }
    loadRelationships();
    const id = setInterval(loadRelationships, 60000);
    return () => {
      ignore = true;
      clearInterval(id);
    };
  }, []);

  // 소셜 디렉터 — 관계에 따라 NPC가 친한 친구를 찾아가거나 화해하러 가게 만든다(창발 루프의 엔진)
  useEffect(() => {
    if (!villageEntered) return; // 입장 전엔 재워 둔다
    function directorTick() {
      if (typeof document !== "undefined" && document.hidden) return;
      if (editingRef.current || npcCommandRef.current) return;
      const rels = relationshipsRef.current;
      if (!rels.length) return;

      const actor =
        SOCIAL_CAST[Math.floor(Math.random() * SOCIAL_CAST.length)]!;
      if ((npcRuntimeStatesRef.current[actor]?.holdUntil ?? 0) > Date.now())
        return; // 대화 중이면 스킵

      // 관계 행은 실제 npc_id 쌍 — 내가 낀 것만 고른다
      const mine = rels
        .filter(r => r.npc_a === actor || r.npc_b === actor)
        .map(r => ({
          other: r.npc_a === actor ? r.npc_b : r.npc_a,
          affinity: r.affinity
        }));
      if (!mine.length) return;

      mine.sort((x, y) => y.affinity - x.affinity);
      const best = mine[0]!;
      const worst = mine[mine.length - 1]!;
      const myPos = npcPositionsRef.current[actor];

      let target: Vector3Tuple | null = null;
      if (worst.affinity <= SOUR_AFFINITY && Math.random() < 0.5) {
        // 앙금 있는 상대: 반은 화해하러 가고, 반은 **피한다** — 상대 반대쪽으로 6유닛
        const pos = npcPositionsRef.current[worst.other];
        if (pos && myPos) {
          if (Math.random() < 0.5) {
            target = [pos[0], 0, pos[2]];
          } else {
            const dx = myPos[0] - pos[0];
            const dz = myPos[2] - pos[2];
            const len = Math.hypot(dx, dz) || 1;
            target = [myPos[0] + (dx / len) * 6, 0, myPos[2] + (dz / len) * 6];
          }
        }
      } else if (best.affinity >= CLOSE_AFFINITY) {
        // 꽤 가까운 친구: 찾아가서 같이 논다
        const pos = npcPositionsRef.current[best.other];
        if (pos) target = [pos[0], 0, pos[2]];
      } else if (best.affinity >= 3 && Math.random() < 0.5) {
        const pos = npcPositionsRef.current[best.other];
        if (pos) target = [pos[0], 0, pos[2]];
      }
      if (!target) return; // 딱히 친하지도 서먹하지도 않으면 각자 배회

      setNpcSocialTargets(state => ({
        ...state,
        [actor]: target as Vector3Tuple
      }));
      window.setTimeout(() => {
        setNpcSocialTargets(state => {
          const next = {...state};
          delete next[actor];
          return next;
        });
      }, 14000);
    }

    const id = setInterval(directorTick, 9000);
    return () => clearInterval(id);
  }, [villageEntered]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;

      if (selectedNpc) {
        setSelectedNpc(null);
        return;
      }
      if (conciergeStage === "panel") {
        // 환영 카드도 ESC 로 닫힌다 — 예전엔 건너뛰기 버튼만 통했다
        markConciergeSeen();
        setConciergeStage("closed");
        return;
      }
      if (isPanelOpen) {
        setIsPanelOpen(false);
        return;
      }
      if (viewMode !== "village") {
        handleExitInterior();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isPanelOpen, selectedNpc, viewMode, conciergeStage]);

  // 코나미 코드 이스터에그 (↑↑↓↓←→←→ B A)
  useEffect(() => {
    const seq = [
      "arrowup",
      "arrowup",
      "arrowdown",
      "arrowdown",
      "arrowleft",
      "arrowright",
      "arrowleft",
      "arrowright",
      "b",
      "a"
    ];
    let idx = 0;
    function onKey(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      if (key === seq[idx]) {
        idx += 1;
        if (idx === seq.length) {
          idx = 0;
          setKonami(true);
          sfx.enter();
          window.setTimeout(() => setKonami(false), 6000);
        }
      } else {
        idx = key === seq[0] ? 1 : 0;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 오디오 지휘 — 마을이면 마을 BGM, 프로젝트면 프로젝트 음악, 그 외엔 무음.
  // 사운드가 켜져 있을 때만(soundOn) 재생. 화면 전환 시 자동으로 교체된다.
  useEffect(() => {
    if (viewMode === "village") {
      projectSound?.setEnabled(false);
      if (soundOn) sfx.startAmbient();
      else sfx.stopAmbient();
    } else if (viewMode === "project-interior") {
      sfx.stopAmbient();
      projectSound?.setEnabled(soundOn);
    } else {
      sfx.stopAmbient();
      projectSound?.setEnabled(false);
    }
  }, [viewMode, soundOn]);

  // 걷기 모드면 가벼운 타악이 붙는다 — 서 있는 화면에 박자가 깔리면 재촉당하는
  // 느낌이 들어서, 실제로 돌아다닐 때만 넣는다.
  useEffect(() => {
    sfx.setScene({walking: explorationMode === "walk"});
  }, [explorationMode]);

  // 컨시어지: 마을 진입 시 루미가 달려오게 트리거 (접속할 때마다 1회)
  //
  // **막이 걷힌 뒤에 시작해야 한다.** 예전엔 마운트 즉시 달렸는데, 로딩 막이
  // 10~20초 떠 있으니 관람객이 들어오면 루미는 이미 도착해 있었다 —
  // 달려오는 장면을 아무도 못 봤다.
  useEffect(() => {
    if (!villageEntered) return;
    if (conciergeStage !== "idle") return;
    // 휴대폰은 걷기 모드로 시작한다(2026-10-19). 걷기 모드엔 카메라 연출이 없어
    // 루미가 달려오는 장면·환영 카드를 건너뛰고, 조이스틱 안내(TouchWalkHint)가
    // 대신 뜬다. 루미와는 광장에서 탭하면 이야기한다.
    if (phoneAny) {
      markConciergeSeen();
      setConciergeStage("closed");
      setHudUnlocked(true);
      setExplorationMode("walk");
      return;
    }
    setConciergeStage("running");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [villageEntered, conciergeStage, phoneAny]);

  // 루미가 안 도착해도 패널이 뜨도록 안전망
  useEffect(() => {
    if (conciergeStage !== "running") return;
    const t = setTimeout(
      () => setConciergeStage(s => (s === "running" ? "panel" : s)),
      6500
    );
    return () => clearTimeout(t);
  }, [conciergeStage]);

  // 대화 닫히면 클로즈업 카메라 해제
  useEffect(() => {
    if (!selectedNpc) setTalkCam(null);
  }, [selectedNpc]);

  function markConciergeSeen() {
    try {
      window.localStorage.setItem("concierge-seen-v1", "1");
    } catch {
      /* noop */
    }
  }

  /** 환영 카드(컨시어지)를 다른 행동이 시작될 때 닫는다 — 대화창과 환영 카드가
   *  동시에 떠 있으면 카메라도 환영 클로즈업에 묶인다 (2026-08-28 점검 #6·#7). */
  function dismissConcierge() {
    if (conciergeStage === "running" || conciergeStage === "panel") {
      markConciergeSeen();
      setConciergeStage("closed");
    }
  }

  /**
   * 안내인 카드의 선택 = **도착 + 목록**.
   *
   * 예전엔 활성 구역 값만 바꿨다(`focusDistrict`). 카메라는 거의 그 자리,
   * 패널도 안 열려서 "프로젝트 보러"를 누른 사람이 광장 분수만 보고 있었다 —
   * 질문은 했는데 답을 안 준 셈. 이제 빠른 이동과 같은 카메라로 섬 위로 날아가고,
   * 도착할 즈음 오른쪽 액자에 그 구역의 목록을 연다.
   *
   * `openSection` 을 쓰지 않는 이유: 그 함수는 travelCam 을 지운다. 여기서
   * 지우면 카메라가 섬으로 가다 멈추고 섹션 기본 시점으로 되돌아간다.
   */
  function arriveAndOpen(sectionId: SectionId) {
    const point = TRAVEL_POINTS.find(p => p.sectionId === sectionId);
    if (!point) return;
    unlockHud();
    travelTo(point);
    if (arriveTimerRef.current) clearTimeout(arriveTimerRef.current);
    // 카메라 lerp(0.062/frame) 가 눈에 띄게 멈추는 데 1초 남짓 — 그 뒤에 연다.
    arriveTimerRef.current = setTimeout(() => {
      setActiveContentId(undefined);
      setIsPanelOpen(true);
    }, 1100);
  }

  function unlockHud() {
    setHudUnlocked(true);
  }

  // ── 채용 담당자 3분 코스 ──
  // 프로젝트 → 기술 → 경험 → 연락. 정류장마다 카메라가 섬 위로 가고 TourCard 가
  // 구역 설명 한 줄을 띄운다. 자동 진행은 TOUR_STOP_MS, 마지막 정류장은 자동으로
  // 넘어가지 않는다 — 이력서로 갈지는 방문자가 정한다.
  const TOUR_STOPS: SectionId[] = [
    "projects",
    "github",
    "experience",
    "contact"
  ];
  const TOUR_STOP_MS = 8000;

  function goTourStop(index: number) {
    const point = TRAVEL_POINTS.find(p => p.sectionId === TOUR_STOPS[index]);
    if (!point) return;
    setSelectedNpc(null);
    setIsPanelOpen(false);
    travelTo(point);
    setTourIndex(index);
    if (tourTimerRef.current) clearTimeout(tourTimerRef.current);
    tourTimerRef.current =
      index + 1 < TOUR_STOPS.length
        ? setTimeout(() => goTourStop(index + 1), TOUR_STOP_MS)
        : null;
  }

  function startTour() {
    trackVisitorEvent({
      event_type: "tour_start",
      target_id: "recruiter",
      label: "채용 담당자 3분 코스"
    });
    goTourStop(0);
  }

  /** 투어 종료. 방문자가 다른 행동(입장·대화·이동·바닥 클릭)을 해도 끝난다 —
   *  카메라를 두 주인이 끌면 화면이 튄다. 투어를 봤으면 HUD 도 풀어 준다. */
  function endTour() {
    if (tourTimerRef.current) clearTimeout(tourTimerRef.current);
    tourTimerRef.current = null;
    if (tourIndex !== null) unlockHud();
    setTourIndex(null);
  }

  /** 이동 독·지도·모바일 메뉴에서 온 이동 — 투어의 travelTo 와 구분한다. */
  function userTravel(point: TravelPoint) {
    endTour();
    unlockHud();
    // 걷기 모드엔 CameraController 가 없어 travelCam 이 안 먹는다 — 캐릭터를
    // 그 구역 섬 가운데(hub)로 옮긴다. 광장은 출발 지점.
    if (explorationMode === "walk") {
      const district = TRAVEL_KEY_TO_DISTRICT[point.key] ?? "plaza";
      const hub = district === "plaza" ? null : districtHubWorld(district);
      const [hx, hz] = hub ?? [SPAWN[0], SPAWN[1]];
      // hub 자체가 막혀 있으면(가구·소품) 주변 8방위에서 설 자리를 찾는다
      let at: [number, number] = [hx, hz];
      if (!isWalkablePlayer(hx, hz)) {
        for (let r = 1; r <= 3 && !isWalkablePlayer(at[0], at[1]); r += 1)
          for (let k = 0; k < 8; k += 1) {
            const a = (k / 8) * Math.PI * 2;
            const x = hx + Math.cos(a) * r;
            const z = hz + Math.sin(a) * r;
            if (isWalkablePlayer(x, z)) {
              at = [x, z];
              break;
            }
          }
      }
      requestTeleport(at[0], at[1]);
      setSelectedNpc(null);
      setIsPanelOpen(false);
      if (point.sectionId) setActiveSection(point.sectionId);
      trackVisitorEvent({
        event_type: "quick_travel",
        target_id: point.key,
        label: point.label,
        metadata: {mode: "walk"}
      });
      return;
    }
    travelTo(point);
  }

  function handleConciergePick(intent: ConciergeIntent) {
    markConciergeSeen();
    setConciergeStage("closed");
    if (intent === "recruit") {
      startTour();
    } else if (intent === "projects") {
      arriveAndOpen("projects");
    } else if (intent === "skills") {
      arriveAndOpen("github");
    } else if (intent === "experience") {
      arriveAndOpen("experience");
    }
    // browse → 그냥 닫고 자유 탐험
  }

  /** 프로젝트 목록 카드의 "3D 전시실 들어가기" — 건물 클릭과 같은 길. */
  function enterProjectRoom(projectId: string) {
    const building = villageBuildings.find(
      b => b.district === "projects" && b.contentId === projectId
    );
    if (building) handleRequestEnter(building.id);
  }

  function handleConciergeAsk() {
    markConciergeSeen();
    setConciergeStage("closed");
    const guide = autonomousNpcs.find(n => n.id === GUIDE_ID);
    if (guide) openNpcDialogue(guide);
  }

  function remember(memory: string) {
    if (!memory) return;
    npcMemoryRef.current = npcMemoryRef.current.concat(memory).slice(-20);
  }

  // 방금 생긴 소식을 폴링(60초) 전에 피드 맨 앞에 꽂는다. 같은 id 는 한 번만.
  function pushNews(item: VillageEvent) {
    setVillageNews(prev =>
      prev.some(n => n.id === item.id) ? prev : [item, ...prev].slice(0, 8)
    );
  }

  /** other 에서 멀어지는 쪽으로 dist 만큼 떨어진 점 — 물·섬 밖이면 마른
   * 땅이 나올 때까지 당겨 잡는다(물가에 목표가 찍히면 거기서 서성인다). */
  function awayFrom(
    me: Vector3Tuple,
    other: Vector3Tuple,
    dist: number
  ): Vector3Tuple {
    const dx = me[0] - other[0];
    const dz = me[2] - other[2];
    const len = Math.hypot(dx, dz) || 1;
    for (let d = dist; d >= 1; d -= 1) {
      const x = me[0] + (dx / len) * d;
      const z = me[2] + (dz / len) * d;
      if (isWalkableDry(x, z)) return [x, 0, z];
    }
    return me;
  }

  // 마주침의 결과를 몸짓으로: 대화 재생이 끝나는 시각(endAt)에 이모트를 띄우고,
  // 싸웠으면 서로 반대 방향으로 5유닛 걸어가고, 가까워졌으면 1초 더 마주 본다.
  // 말풍선이 떠 있는 동안엔 이모트가 가려지므로(NPC.tsx) 반드시 대화 뒤에 건다.
  function stageEncounterAftermath(
    aId: string,
    bId: string,
    aPos: Vector3Tuple,
    bPos: Vector3Tuple,
    rel: NpcRelationshipChange | null | undefined,
    endAt: number
  ) {
    if (!rel) return;
    const milestone = rel.milestone ?? "";
    const fought =
      rel.delta <= -2 ||
      milestone.includes("틀어졌") ||
      milestone.includes("앙숙");
    const warmed =
      rel.delta >= 2 ||
      milestone.includes("화해") ||
      milestone.includes("절친");
    if (!fought && !warmed) return;
    // 정점 마일스톤(절친/앙숙)은 한 단계 큰 연출 (5단계 E-7)
    const isBff = milestone.includes("절친");
    const isFeud = milestone.includes("앙숙");
    const isMakeup = milestone.includes("화해");
    const emote = isBff
      ? "💞"
      : isMakeup
      ? "🤝"
      : isFeud
      ? "💔"
      : fought
      ? "💢"
      : "💕";
    const emoteMs = isBff || isFeud || isMakeup ? 2500 : 1400;
    const delay = Math.max(0, endAt - Date.now());
    const t = window.setTimeout(() => {
      const shown = Date.now();
      setNpcRuntimeStates(states => {
        const next = {...states};
        for (const id of [aId, bId]) {
          next[id] = {
            ...(next[id] ?? {mood: "curious" as NpcMood, energy: 55}),
            emote,
            emoteExpiresAt: shown + emoteMs,
            // 가까워졌으면 잠시 더 마주 본다 (절친은 더 길게)
            ...(warmed ? {holdUntil: shown + (isBff ? 3000 : 1200)} : {}),
            ...(isFeud ? {mood: "worried" as NpcMood} : {})
          };
        }
        if (isBff) {
          // 가장 가까운 다른 NPC 둘이 🎉 하며 구경 온다 — 마을이 같이 기뻐하는 그림
          const mid: Vector3Tuple = [
            (aPos[0] + bPos[0]) / 2,
            0,
            (aPos[2] + bPos[2]) / 2
          ];
          const near = Object.entries(npcPositionsRef.current)
            .filter(([id]) => id !== aId && id !== bId && id !== OVERSEER_ID)
            .sort((x, y) => distance(x[1], mid) - distance(y[1], mid))
            .slice(0, 2);
          for (const [id] of near) {
            next[id] = {
              ...(next[id] ?? {mood: "excited" as NpcMood, energy: 60}),
              emote: "🎉",
              emoteExpiresAt: shown + 2500
            };
          }
          setNpcSocialTargets(state => ({
            ...state,
            ...Object.fromEntries(
              near.map(([id]) => [id, [mid[0] + 1.5, 0, mid[2] + 1.5]])
            )
          }));
          window.setTimeout(() => {
            setNpcSocialTargets(state => {
              const nextT = {...state};
              for (const [id] of near) delete nextT[id];
              return nextT;
            });
          }, 10000);
        }
        return next;
      });
      if (fought) {
        // 등 돌리고 각자 반대쪽으로 — 디렉터의 "피하기"와 같은 이동 경로. 앙숙은 더 멀리.
        // 분신(총괄)은 순찰 경로가 따로 있으니 상대만 걸어 나간다
        const dist = isFeud ? 8 : 5;
        setNpcSocialTargets(state => ({
          ...state,
          ...(aId !== OVERSEER_ID ? {[aId]: awayFrom(aPos, bPos, dist)} : {}),
          ...(bId !== OVERSEER_ID ? {[bId]: awayFrom(bPos, aPos, dist)} : {})
        }));
        window.setTimeout(() => {
          setNpcSocialTargets(state => {
            const next = {...state};
            delete next[aId];
            delete next[bId];
            return next;
          });
        }, 8000);
      }
    }, delay);
    convoTimersRef.current.push(t);
  }

  // 대화로 사이가 바뀌면 알림. 큰 사건(절친/앙숙/화해)은 크게, 작은 변화는 슬쩍.
  function notifyRelationship(
    aId: string,
    bId: string,
    rel?: {
      vibe: string;
      delta: number;
      affinity: number;
      milestone?: string;
    } | null
  ) {
    if (!rel) return;
    const nameOf = (id: string) =>
      autonomousNpcs.find(n => n.id === id)?.name ?? id;
    if (rel.milestone) {
      const emoji = rel.milestone.includes("절친")
        ? "💞"
        : rel.milestone.includes("화해")
        ? "🤝"
        : rel.milestone.includes("앙숙")
        ? "💔"
        : "😤";
      setMilestoneEvent(
        `${emoji} ${nameOf(aId)} ↔ ${nameOf(bId)} · ${rel.milestone}!`
      );
      window.setTimeout(() => setMilestoneEvent(null), 5200);
      return;
    }
    if (Math.abs(rel.delta) < 2) return;
    const emoji = rel.delta > 0 ? "💚" : "💢";
    setEncounterNotice(
      `${nameOf(aId)} ↔ ${nameOf(bId)} · ${rel.vibe} ${emoji}`
    );
    window.setTimeout(() => setEncounterNotice(null), 3400);
  }

  // NPC 간 대화를 한 줄씩 순차로 말풍선 재생(주고받기) + 엿듣기 기록
  function playConversation(
    aId: string,
    bId: string,
    dialogue: {npc_id: string; text: string}[]
  ) {
    convoTimersRef.current.forEach(t => window.clearTimeout(t));
    convoTimersRef.current = [];
    const nameOf = (id: string) =>
      autonomousNpcs.find(n => n.id === id)?.name ?? id;

    setEavesdrop({
      aName: nameOf(aId),
      bName: nameOf(bId),
      lines: dialogue.map(l => ({name: nameOf(l.npc_id), text: l.text}))
    });
    setEavesOpen(false);

    dialogue.forEach((line, i) => {
      const t = window.setTimeout(() => {
        const other = line.npc_id === aId ? bId : aId;
        setNpcRuntimeStates(states => {
          const next = {...states};
          next[line.npc_id] = {
            ...(next[line.npc_id] ?? {mood: "curious" as NpcMood, energy: 55}),
            bubbleText: line.text,
            bubbleExpiresAt: Date.now() + CONVO_STEP + 800
          };
          if (next[other])
            next[other] = {
              ...next[other],
              bubbleText: undefined,
              bubbleExpiresAt: undefined
            };
          return next;
        });
      }, i * CONVO_STEP);
      convoTimersRef.current.push(t);
    });

    const clearT = window.setTimeout(() => {
      setEavesdrop(null);
      setEavesOpen(false);
      setConvoCam(null);
    }, dialogue.length * CONVO_STEP + 9000);
    convoTimersRef.current.push(clearT);
  }

  useEffect(
    () => () => convoTimersRef.current.forEach(t => window.clearTimeout(t)),
    []
  );
  useEffect(
    () => () => patrolTimersRef.current.forEach(t => window.clearTimeout(t)),
    []
  );

  function handleNpcPositionChange(npcId: string, position: Vector3Tuple) {
    npcPositionsRef.current[npcId] = position;
  }

  // 방문자 말이 관계를 움직여 마일스톤까지 넘겼으면 마주침 때와 같은 배너
  function handleFavor(favor: NpcFavor) {
    setNpcFavors(prev =>
      prev.some(f => f.id === favor.id) ? prev : [favor, ...prev].slice(0, 5)
    );
  }

  // 부탁 칩/HUD 줄에서 그 NPC 에게 가기 — 대화창을 바꿔 연다
  function goToNpc(npcId: string) {
    const npc = autonomousNpcs.find(n => n.id === npcId);
    if (!npc) return;
    setSelectedNpc(null);
    window.setTimeout(() => openNpc(npc), 60);
  }

  function handleRelay(relay: NpcRelay) {
    if (relay.news) pushNews(relay.news);
    if (relay.favor_done)
      setNpcFavors(prev =>
        prev.filter(
          f =>
            !(
              f.npc_id === relay.about_npc_id &&
              f.about_npc_id === selectedNpc?.id
            )
        )
      );
    if (!relay.milestone || !selectedNpc) return;
    notifyRelationship(selectedNpc.id, relay.about_npc_id, {
      vibe: "",
      delta: relay.delta,
      affinity: 0,
      milestone: relay.milestone
    });
  }

  function handleNpcSuggestedAction(
    action: NpcSuggestedAction | null | undefined
  ) {
    if (!action) return;

    const actionState = suggestedActionToState(action);
    setNpcRuntimeStates(states => ({
      ...states,
      [actionState.npcId]: applyActionStateToRuntime(
        states[actionState.npcId],
        actionState
      )
    }));
    remember(actionState.statusText);
  }

  function runManualNpcAction(npc: NPCData, action: NpcActionDefinition) {
    const actionState = actionDefinitionToState(npc, action);
    setNpcRuntimeStates(states => ({
      ...states,
      [npc.id]: applyActionStateToRuntime(states[npc.id], actionState)
    }));
    remember(actionState.statusText);
  }

  function getDisplayedNpcState(npcId: string): NpcState | undefined {
    const runtime = npcRuntimeStates[npcId];
    const base = getNpcState(villageState, npcId);

    if (!runtime && !base) return undefined;

    return {
      npc_id: npcId,
      mood: runtime?.mood ?? base?.mood ?? "calm",
      status_text: runtime?.memory ?? base?.status_text ?? ""
    };
  }

  function openSection(sectionId: SectionId, contentId?: string) {
    trackVisitorEvent({
      event_type: "section_open",
      target_id: contentId ?? sectionId,
      label: sectionId,
      metadata: {sectionId, contentId: contentId ?? ""}
    });
    dismissConcierge();
    unlockHud();
    endTour();
    setTravelCam(null);
    setPickedBuildingId(null);
    setActiveSection(sectionId);
    setActiveContentId(contentId);
    setSelectedNpc(null);
    setIsPanelOpen(true);
  }

  // 바닥 클릭 — 카메라만 그 자리로. 열려 있던 대화·패널은 닫는다(빈 땅을 누른 건
  // "이제 다른 데 볼래"라는 뜻이니까). 컨시어지 연출 중엔 무시.
  // WASD 로 날기 시작한 것도 첫 행동이다. 바닥 클릭과 달리 travelCam 은 건드리지
  // 않는다 — 시네마틱 목적지가 바뀌면 키를 떼는 순간 카메라가 그리로 끌려간다.
  const handleFreeFlyStart = useCallback(() => {
    if (conciergeStage === "panel") setConciergeStage("closed");
    setHudUnlocked(true);
    if (tourTimerRef.current) clearTimeout(tourTimerRef.current);
    tourTimerRef.current = null;
    setTourIndex(null);
    setPickedBuildingId(null);
  }, [conciergeStage]);

  const handleGroundClick = useCallback(
    (point: Vector3Tuple) => {
      if (conciergeStage === "running") return;
      if (conciergeStage === "panel") setConciergeStage("closed");
      // 바닥을 찍은 것도 첫 행동이다 — HUD 를 풀고, 투어 중이면 끝낸다
      setHudUnlocked(true);
      if (tourTimerRef.current) clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
      setTourIndex(null);
      setSelectedNpc(null);
      setIsPanelOpen(false);
      setTravelCam(null);
      setPickedBuildingId(null);
      setGroundTarget({point, nonce: Date.now()});
    },
    [conciergeStage]
  );

  // 빠른 이동 / 미니맵 — 카메라만 그 구역으로 이동 (패널·대화는 열지 않음)
  function travelTo(point: TravelPoint) {
    const target = cameraTargets[point.key];
    if (!target) return;
    trackVisitorEvent({
      event_type: "quick_travel",
      target_id: point.key,
      label: point.label
    });
    setSelectedNpc(null);
    setIsPanelOpen(false);
    setPickedBuildingId(null);
    dismissConcierge();
    if (point.sectionId) setActiveSection(point.sectionId);
    // 매번 새 객체로 만들어 카메라 전환을 다시 트리거
    setTravelCam({
      position: [...target.position] as Vector3Tuple,
      lookAt: [...target.lookAt] as Vector3Tuple
    });
  }

  /**
   * 구역 띠의 건물 칩 첫 클릭 — 그 건물 앞으로 날아가 강조만 한다. 입장은 같은
   * 칩을 한 번 더 눌렀을 때(`handleRequestEnter`).
   *
   * `travelTo` 를 거치지 않는다 — 거기선 선택을 지운다. 걷기 모드면 클릭 모드로
   * 돌린다: 걷기 모드엔 CameraController 가 없어서 travelCam 이 먹지 않는다.
   */
  function pickBuilding(buildingId: string) {
    const building = villageBuildings.find(b => b.id === buildingId);
    if (!building) return;
    trackVisitorEvent({
      event_type: "building_pick",
      target_id: building.id,
      label: building.name,
      metadata: {district: building.district}
    });
    endTour();
    unlockHud();
    dismissConcierge();
    setSelectedNpc(null);
    setTalkCam(null);
    setIsPanelOpen(false);
    setExplorationMode("click");
    setActiveSection(building.sectionId);
    setTravelCam(buildingShot(building, phone));
    setPickedBuildingId(building.id);
  }

  // ── NPC 단체 명령 ──
  function clearGreetTimer() {
    if (greetTimerRef.current) {
      clearTimeout(greetTimerRef.current);
      greetTimerRef.current = null;
    }
    beforeGreetRef.current = null;
  }

  // gather/photo/party/follow — 같은 버튼 다시 누르면 해제(토글)
  function issueCommand(mode: NpcCommand) {
    clearGreetTimer();
    setOverseerTarget(null);
    patrolTargetIdRef.current = "";
    setSelectedNpc(null);
    const willActivate = npcCommand !== mode;
    trackVisitorEvent({
      event_type: "npc_command",
      target_id: mode,
      label: willActivate ? "on" : "off"
    });

    if (willActivate && mode === "follow") setExplorationMode("walk");

    // 모으기·단체사진·파티는 광장이 보이게 카메라도 같이 이동
    if (
      willActivate &&
      (mode === "gather" || mode === "photo" || mode === "party")
    ) {
      const t = cameraTargets.intro;
      setActiveSection("intro");
      setIsPanelOpen(false);
      setTravelCam({
        position: [...t.position] as Vector3Tuple,
        lookAt: [...t.lookAt] as Vector3Tuple
      });
    }

    setNpcCommand(willActivate ? mode : null);
  }

  // 인사 — 잠깐 모두 인사하고 이전 상태로 복귀(일회성)
  function commandGreet() {
    trackVisitorEvent({
      event_type: "npc_command",
      target_id: "greet",
      label: "on"
    });
    setOverseerTarget(null);
    patrolTargetIdRef.current = "";
    if (npcCommand !== "greet") beforeGreetRef.current = npcCommand;
    setNpcCommand("greet");
    if (greetTimerRef.current) clearTimeout(greetTimerRef.current);
    greetTimerRef.current = setTimeout(() => {
      setNpcCommand(beforeGreetRef.current);
      beforeGreetRef.current = null;
      greetTimerRef.current = null;
    }, 3800);
  }

  // 다시 일하기 — 모든 명령 해제, 각자 배회로 복귀
  function backToWork() {
    clearGreetTimer();
    trackVisitorEvent({
      event_type: "npc_command",
      target_id: "disperse",
      label: "off"
    });
    setNpcCommand(null);
  }

  const npcCommandTargets =
    npcCommand === "photo"
      ? COMMAND_PHOTO_TARGETS
      : npcCommand === "gather" || npcCommand === "party"
      ? COMMAND_DISK_TARGETS
      : undefined;

  // 다 같이 수다 — 핵심 NPC들을 광장에 모으고 단체 대화를 말풍선으로 재생 (AI 1회 호출)
  function commandGroupTalk() {
    if (groupChatBusy) return;
    clearGreetTimer();
    setOverseerTarget(null);
    patrolTargetIdRef.current = "";
    setSelectedNpc(null);
    const t = cameraTargets.intro;
    setActiveSection("intro");
    setIsPanelOpen(false);
    setTravelCam({
      position: [...t.position] as Vector3Tuple,
      lookAt: [...t.lookAt] as Vector3Tuple
    });
    setNpcCommand("gather");
    setGroupChatBusy(true);
    trackVisitorEvent({
      event_type: "npc_command",
      target_id: "group-talk",
      label: "on"
    });

    const ids = autonomousNpcs
      .filter(npc => CORE_NPC_IDS.has(npc.id))
      .map(npc => npc.id);
    requestGroupChat(ids, npcMemoryRef.current.slice(-6))
      .then(res => playGroupChat(res.dialogue))
      .catch(() => {
        setGroupChatBusy(false);
        setEncounterNotice("수다 생성에 실패했어요 (백엔드 확인) 🚧");
        window.setTimeout(() => setEncounterNotice(null), 2600);
      });
  }

  function playGroupChat(dialogue: {npc_id: string; text: string}[]) {
    convoTimersRef.current.forEach(timer => window.clearTimeout(timer));
    convoTimersRef.current = [];
    const nameOf = (id: string) =>
      autonomousNpcs.find(npc => npc.id === id)?.name ?? id;

    if (!dialogue.length) {
      setGroupChatBusy(false);
      return;
    }

    remember("마을 NPC들이 다 같이 수다를 떨었다.");
    setGroupChat({
      lines: dialogue.map(line => ({
        name: nameOf(line.npc_id),
        text: line.text
      }))
    });
    setGroupChatOpen(true);

    dialogue.forEach((line, index) => {
      const timer = window.setTimeout(() => {
        setNpcRuntimeStates(states => {
          const next = {...states};
          for (const key of Object.keys(next)) {
            if (next[key]?.bubbleText)
              next[key] = {
                ...next[key],
                bubbleText: undefined,
                bubbleExpiresAt: undefined
              };
          }
          next[line.npc_id] = {
            ...(next[line.npc_id] ?? {mood: "curious" as NpcMood, energy: 55}),
            bubbleText: line.text,
            bubbleExpiresAt: Date.now() + CONVO_STEP + 900
          };
          return next;
        });
      }, index * CONVO_STEP);
      convoTimersRef.current.push(timer);
    });

    const endTimer = window.setTimeout(
      () => setGroupChatBusy(false),
      dialogue.length * CONVO_STEP + 600
    );
    const closeTimer = window.setTimeout(() => {
      setGroupChatOpen(false);
      setGroupChat(null);
    }, dialogue.length * CONVO_STEP + 12000);
    convoTimersRef.current.push(endTimer, closeTimer);
  }

  function openNpcDialogue(npc: NPCData) {
    trackVisitorEvent({
      event_type: "npc_open",
      target_id: npc.id,
      label: npc.name,
      metadata: {sectionId: npc.sectionId, type: npc.type}
    });
    // 환영 카드가 열려 있으면 먼저 닫는다 — 안 닫으면 카드와 대화창이 같이 뜨고,
    // 카메라도 컨시어지 클로즈업이 우선이라 이 NPC 에게 날아가지 않는다.
    dismissConcierge();
    unlockHud();
    endTour();
    // 대화 시작 시점의 NPC 위치를 스냅샷 → 상반신 클로즈업 카메라
    const pos = npcPositionsRef.current[npc.id] ?? npc.position;
    setTravelCam(null);
    setPickedBuildingId(null);
    setTalkCam(closeUp(pos, phone));
    setSelectedNpc(npc);
    setActiveSection(npc.sectionId);
    setIsPanelOpen(false);
  }

  // 루미가 도착하면 멈춘 자리로 카메라 클로즈업 + 패널
  function handleGuideArrive() {
    const pos = npcPositionsRef.current[GUIDE_ID] ?? WELCOME_SPOT;
    setConciergeCam(closeUp(pos, phone));
    setConciergeStage(s => (s === "running" ? "panel" : s));
  }

  // 루미(가이드)는 컨시어지 패널로, 나머지는 일반 대화로
  function openNpc(npc: NPCData) {
    if (npc.id === GUIDE_ID) {
      setSelectedNpc(null);
      const pos = npcPositionsRef.current[GUIDE_ID] ?? WELCOME_SPOT;
      setConciergeCam(closeUp(pos, phone));
      setConciergeStage("panel");
      return;
    }
    openNpcDialogue(npc);
  }

  // ─── 지하 의뢰 공방 ────────────────────────────────────────────────────
  //
  // 실사용 경로(우하단 상시 버튼)는 2D 접수 데스크로 바로 간다. 이쪽은
  // '발견 경로' 전용 — 마을 해치나 포스트의 귀띔으로만 내려온다.

  function openAtelier(from: string) {
    trackVisitorEvent({
      event_type: "atelier_enter",
      target_id: "atelier",
      label: `지하 공방 입장 (${from})`
    });
    setIsPanelOpen(false);
    setSelectedNpc(null);
    setShowTransitionOverlay(true);

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setViewMode("atelier");
      setShowTransitionOverlay(false);
    }, FADE_DURATION);
  }

  function exitAtelier() {
    setSelectedNpc(null);
    setShowTransitionOverlay(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setViewMode("village");
      setShowTransitionOverlay(false);
    }, FADE_DURATION);
  }

  /** 공방 안에서 인형을 클릭했을 때. 도안은 접수대를 열고, 팀원은 대화창을 연다. */
  function selectAtelierNpc(npc: NPCData) {
    if (npc.id === "atelier-intake-npc") {
      trackVisitorEvent({
        event_type: "commission_open",
        target_id: "commission",
        label: "공방 접수대 (설문)",
        metadata: {via: "atelier-hud"}
      });
      setSelectedNpc(null);
      setAtelierHudOpen(true);
      return;
    }
    trackVisitorEvent({
      event_type: "npc_open",
      target_id: npc.id,
      label: npc.name,
      metadata: {place: "atelier", type: npc.type}
    });
    setSelectedNpc(npc);
  }

  function openResume() {
    trackVisitorEvent({
      event_type: "resume_open",
      target_id: "resume",
      label: "Resume Mode"
    });
    setViewMode("resume");
  }

  function enterVillageFromResume() {
    setViewMode("village");
    setExplorationMode("click");
    setActiveSection("intro");
    // 패널을 닫은 채 들어간다 — 마을로 들어오는 길이 둘(착륙장·이력서)인데
    // 한쪽만 패널을 열면 같은 화면이 경로에 따라 달라 보인다.
    setIsPanelOpen(false);
  }

  // 클릭하면 확인창 없이 바로 입장
  function handleRequestEnter(buildingId: string) {
    const building = villageBuildings.find(b => b.id === buildingId);
    if (!building) return;

    unlockHud();
    endTour();
    setPickedBuildingId(null);
    trackVisitorEvent({
      event_type:
        building.district === "projects" ? "project_open" : "building_enter",
      target_id: building.id,
      label: building.name,
      metadata: {
        district: building.district,
        contentId: building.contentId ?? ""
      }
    });

    if (building.district === "plaza") {
      openSection("intro");
      return;
    }

    const {district, sectionId, contentId} = building;

    if (district === "projects" && contentId) {
      setShowTransitionOverlay(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setInteriorProjectId(contentId);
        setViewMode("project-interior");
        setShowTransitionOverlay(false);
      }, FADE_DURATION);
      return;
    }
    if (district === "skills") {
      openSection("github", contentId);
      return;
    }
    if (district === "study") {
      openSection("study", contentId);
      return;
    }
    if (district === "experience") {
      openSection("experience", contentId);
      return;
    }
    if (district === "contact") {
      openSection("contact");
      return;
    }
    if (district === "life") {
      openSection("life", contentId);
      return;
    }

    setIsPanelOpen(false);
    setSelectedNpc(null);
    setShowTransitionOverlay(true);

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setInteriorSectionId(sectionId);
      setViewMode("interior");
      setShowTransitionOverlay(false);
    }, FADE_DURATION);
  }

  function handleExitInterior() {
    setShowTransitionOverlay(true);

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setInteriorSectionId(null);
      setInteriorProjectId(null);
      setViewMode("village");
      setShowTransitionOverlay(false);
    }, FADE_DURATION);
  }

  // VillageScene/Building/NPC를 React.memo로 감쌌을 때 무관한 상태 변화(대화창, 사운드 토글 등)로 인한
  // 리렌더에서도 함수 prop 참조가 매번 바뀌어 memo가 무력화되지 않도록 안정된 참조로 넘긴다.
  const stableHandleRequestEnter = useStableCallback(handleRequestEnter);
  const stableOpenNpc = useStableCallback(openNpc);
  const stableOpenSection = useStableCallback(openSection);
  const stableHandleNpcPositionChange = useStableCallback(
    handleNpcPositionChange
  );
  const stableHandleGuideArrive = useStableCallback(handleGuideArrive);
  const stableDepartIsland = useCallback(() => setVoyaging(true), []);

  const stableEnterAtelier = useStableCallback(() => openAtelier("마을 해치"));
  const stableSetEditing = useStableCallback((e: boolean) => {
    editingRef.current = e;
  });

  return (
    <main className="min-h-screen bg-[#050d1a] text-white">
      {viewMode === "village" ? (
        <>
          <Header
            activeSection={activeSection}
            onSelectSection={stableOpenSection}
          />
          {/* 세로로 든 휴대폰: 들어온 뒤부터 "가로로 돌려 주세요". 걷기 모드는
              가로 전제다(LandscapeGate 주석). 로딩 베일은 그 전이라 그대로. */}
          {coarsePortrait && villageEntered ? <LandscapeGate /> : null}
          {/* 휴대폰은 섹션이 화면 전체(h-dvh)다 — 헤더는 떠 있는 명패라 그 밑으로
              마을이 이어진다. 예전엔 pt-[65px] + 48vh 라 812px 화면에서 캔버스가
              y 66~454 만 차지하고 아래 350px 가 빈 검정이었다(2026-10-19 실측).
              데스크톱은 그대로 헤더 띠 아래 h-screen. */}
          <section
            className={
              phoneAny
                ? // 가로 휴대폰은 폭이 md 라 md: 를 쓰면 65px 띠 + h-screen 으로 스크롤이 생긴다
                  "relative h-dvh"
                : isPanelOpen
                ? "relative h-dvh transition-[padding] duration-300 md:h-auto md:pt-[65px] md:pr-[460px]"
                : "relative h-dvh transition-[padding] duration-300 md:h-auto md:pt-[65px]"
            }
          >
            {/* 데스크톱에서 이 섹션은 자기 높이가 없다 — VillageScene 루트
                (h-dvh md:h-screen)가 높이를 만든다. 그래서 여기서 씬을 조건부로
                떼면 섹션이 pt-[65px]만 남아 접힌다(실제로 한 번 그렇게 깨졌다).
                무게는 이제 라우트로 가른다(`/` 착륙장 / `/village` 마을) —
                이 자리에서 다시 조건을 걸 이유가 없다. */}
            <VillageScene
              activeNpcId={selectedNpc?.id}
              activeSection={activeSection}
              explorationMode={explorationMode}
              onRequestEnter={stableHandleRequestEnter}
              onSelectNpc={stableOpenNpc}
              onSelectSection={stableOpenSection}
              npcRuntimeStates={npcRuntimeStates}
              onNpcPositionChange={stableHandleNpcPositionChange}
              villageState={villageState}
              guideScriptedTarget={
                conciergeStage === "running" ? WELCOME_SPOT : null
              }
              onGuideArrive={stableHandleGuideArrive}
              guideForceHold={conciergeStage === "panel"}
              npcCommand={npcCommand}
              npcCommandTargets={npcCommandTargets}
              overseerTarget={overseerTarget}
              npcSocialTargets={npcSocialTargets}
              focusBuildingId={focusBuildingId ?? pickedBuildingId}
              onEnterAtelier={stableEnterAtelier}
              onDepartIsland={isOwner ? stableDepartIsland : undefined}
              onEditingChange={stableSetEditing}
              groundTarget={groundTarget}
              onGroundClick={handleGroundClick}
              // 방향키는 패널 스크롤에, 글자는 대화 입력에 쓰여야 한다. 환영 연출이
              // 달려오는 동안도 카메라 주인은 연출이다.
              flyEnabled={
                villageEntered &&
                conciergeStage !== "running" &&
                !selectedNpc &&
                !isPanelOpen &&
                !eavesOpen
              }
              onFreeFlyStart={handleFreeFlyStart}
              hideOverlays={
                // 환영 연출·NPC 대화 클로즈업 동안만 — 엿듣기는 말풍선이
                // 주인공이라 숨기지 않는다
                conciergeStage === "running" ||
                conciergeStage === "panel" ||
                !!selectedNpc
              }
              cinematic={
                eavesOpen && convoCam
                  ? convoCam
                  : conciergeStage === "running"
                  ? CONCIERGE_CAM
                  : conciergeStage === "panel"
                  ? conciergeCam
                  : talkCam ?? travelCam
              }
            />
          </section>
          {/* 걷기만 1단계에 남는다 (2026-09-20). 원래는 2단계 묶음이었는데,
              탭만 만지다 나가면 마을을 직접 걸을 수 있다는 걸 끝내 모른다 —
              만든 사람조차 "버튼이 사라졌나" 했다. 진입점을 줄이자는 두 단계의
              취지는 소식·지휘·독·엿듣기로 지키고, 이 마을의 본 재미인 걷기는
              첫 화면에 둔다. 누르는 것 자체가 첫 행동이라 HUD 도 같이 푼다. */}
          <button
            type="button"
            onClick={() => {
              unlockHud();
              setExplorationMode(m => (m === "walk" ? "click" : "walk"));
              setIsPanelOpen(false);
              setSelectedNpc(null);
            }}
            // 키보드가 없는 기기(pointer:coarse)에선 숨긴다 — "WASD" 버튼이 휴대폰에
            // 떠 있으면 눌러도 걸을 수 없는 모드로 들어가 마을이 멈춘 것처럼 보인다.
            // 좁은 창에서는 정보 패널이 바닥 시트라 이 버튼이 그 위에 떴다. 시트가 열리면 숨긴다.
            className={`fixed bottom-28 left-4 z-30 items-center gap-2 rounded-full border border-[#3a3f4d]/60 bg-[#12141d]/90 px-4 py-2.5 text-[12.5px] font-extrabold text-white shadow-2xl backdrop-blur-md transition hover:bg-[#1b1e2b] active:scale-95 pointer-coarse:hidden md:bottom-6 md:flex ${
              isPanelOpen ? "hidden" : "flex"
            }`}
          >
            {explorationMode === "walk" ? (
              <>
                <span>🖱️</span> 클릭 모드로
              </>
            ) : (
              <>
                <span>🚶</span> 직접 이동 (WASD)
              </>
            )}
          </button>
          <button
            type="button"
            aria-label={soundOn ? "사운드 끄기" : "사운드 켜기"}
            onClick={() => {
              setSoundOn(on => {
                const next = !on;
                sfx.setMuted(!next);
                if (next) sfx.startAmbient();
                return next;
              });
            }}
            // 휴대폰은 오른쪽 위(명패 옆) — 아래쪽은 건물 띠·메뉴가 쓴다.
            // 데스크톱은 그대로 왼쪽 아래 걷기 버튼 위.
            className={`fixed z-30 flex items-center justify-center rounded-xl border border-[#5b8fd6]/40 bg-[#050d1a]/85 text-base shadow-2xl backdrop-blur-md transition hover:border-[#86b0e6] hover:bg-[#5b8fd6]/12 active:scale-90 ${
              phoneAny
                ? "right-3 top-3 h-9 w-9"
                : "right-3 top-3 h-9 w-9 md:bottom-[8.75rem] md:left-4 md:right-auto md:top-auto md:h-10 md:w-10"
            }`}
          >
            {soundOn ? "🔊" : "🔇"}
          </button>
          {/* 가로 휴대폰은 폭이 md 라 데스크톱 전용 패널(md:block)이 전부 켜진다 —
              375px 높이엔 들어갈 자리가 없어 걷기 모드 HUD(조이스틱·들어가기·
              메뉴 단추)만 남긴다. `phoneWalk` 가 그 스위치다. */}
          {hudUnlocked && !phoneWalk ? (
            <LiveStatusPanel
              error={liveError}
              villageState={villageState}
              news={villageNews}
              favors={npcFavors}
              onGoToNpc={goToNpc}
            />
          ) : null}
          <ControlsHint
            active={
              conciergeStage === "closed" && tourIndex === null && !phoneWalk
            }
          />
          {/* 휴대폰은 정보 시트(78%)가 독을 덮으므로 그동안 숨긴다 — 안 숨기면
              독(z-30)이 시트(z-20) 위에 떠서 글을 가린다(2026-10-19 실측). */}
          {hudUnlocked && !(phone && isPanelOpen) && !phoneWalk ? (
            <NpcQuickDock activeNpcId={selectedNpc?.id} onSelect={openNpc} />
          ) : null}
          {!isPanelOpen && !phoneWalk ? (
            <QuickTravelDock activeKey={activeSection} onTravel={userTravel} />
          ) : null}
          {!isPanelOpen &&
          !selectedNpc &&
          conciergeStage === "closed" &&
          tourIndex === null &&
          !phoneWalk ? (
            <DistrictStrip
              todayActive={todayActive}
              sectionId={activeSection}
              pickedBuildingId={pickedBuildingId}
              onPick={pickBuilding}
              onEnter={handleRequestEnter}
              onFocus={setFocusBuildingId}
              onCommission={() => openCommission("건물 띠")}
            />
          ) : null}
          {!isPanelOpen && !phoneWalk ? (
            <Minimap activeKey={activeSection} onTravel={userTravel} />
          ) : null}
          {hudUnlocked && !phoneWalk ? (
            <CommandDock
              command={npcCommand}
              onCommand={issueCommand}
              onGreet={commandGreet}
              onGroupTalk={commandGroupTalk}
              groupTalkBusy={groupChatBusy}
              onBackToWork={backToWork}
              onOpenRelations={() => setRelOpen(true)}
            />
          ) : null}
          {/* 메뉴 단추는 건물 띠 바로 위에 산다 — 띠가 숨는 상황(대화·환영 카드·
              투어)에선 그 자리를 대화창·카드가 덮으므로 같이 숨긴다. */}
          {!isPanelOpen &&
          !selectedNpc &&
          conciergeStage === "closed" &&
          tourIndex === null ? (
            <MobileHud
              landscape={touchLandscape}
              activeKey={activeSection}
              onTravel={userTravel}
              command={npcCommand}
              onCommand={issueCommand}
              onGreet={commandGreet}
              onGroupTalk={commandGroupTalk}
              groupTalkBusy={groupChatBusy}
              onBackToWork={backToWork}
              onOpenRelations={() => setRelOpen(true)}
              onCommission={() => openCommission("모바일 메뉴")}
              walkMode={explorationMode === "walk"}
              onToggleWalk={() => {
                unlockHud();
                setExplorationMode(m => (m === "walk" ? "click" : "walk"));
                setIsPanelOpen(false);
                setSelectedNpc(null);
              }}
            />
          ) : null}
          {relOpen ? (
            <RelationshipViewer onClose={() => setRelOpen(false)} />
          ) : null}
          {groupChat && groupChatOpen ? (
            <GroupChatPanel
              lines={groupChat.lines}
              onClose={() => setGroupChatOpen(false)}
            />
          ) : null}
          {encounterNotice ? <EncounterNotice text={encounterNotice} /> : null}
          {milestoneEvent ? <MilestoneBanner text={milestoneEvent} /> : null}
          {conciergeStage === "panel" ? (
            <ConciergePanel
              onPick={handleConciergePick}
              onAskAI={handleConciergeAsk}
              onResume={() => {
                markConciergeSeen();
                setConciergeStage("closed");
                openResume();
              }}
              onClose={() => {
                markConciergeSeen();
                setConciergeStage("closed");
              }}
            />
          ) : null}
          {tourIndex !== null && !isPanelOpen && !selectedNpc ? (
            <TourCard
              index={tourIndex}
              total={TOUR_STOPS.length}
              sectionId={TOUR_STOPS[tourIndex] ?? "projects"}
              stopMs={TOUR_STOP_MS}
              resumeHref={resumePdf}
              onNext={() => goTourStop(tourIndex + 1)}
              onDetail={() => {
                // 카메라는 이미 그 섬 위 — travelCam 을 지우지 않고 패널만 연다
                endTour();
                setActiveContentId(undefined);
                setIsPanelOpen(true);
              }}
              onResume={() => {
                endTour();
                openResume();
              }}
              onEnd={endTour}
            />
          ) : null}
          {hudUnlocked && eavesdrop && !eavesOpen ? (
            <EavesdropButton
              aName={eavesdrop.aName}
              bName={eavesdrop.bName}
              onOpen={() => setEavesOpen(true)}
            />
          ) : null}
          {eavesdrop && eavesOpen ? (
            <EavesdropPanel
              aName={eavesdrop.aName}
              bName={eavesdrop.bName}
              lines={eavesdrop.lines}
              onClose={() => setEavesOpen(false)}
            />
          ) : null}
          <InfoPanel
            activeSection={activeSection}
            activeContentId={activeContentId}
            isOpen={isPanelOpen}
            onClose={() => setIsPanelOpen(false)}
            onEnterProject={enterProjectRoom}
          />
          <DialogueBox
            npc={selectedNpc}
            npcState={
              selectedNpc ? getDisplayedNpcState(selectedNpc.id) : undefined
            }
            npcRuntimeState={
              selectedNpc ? npcRuntimeStates[selectedNpc.id] : undefined
            }
            onClose={() => setSelectedNpc(null)}
            onOpenSection={openSection}
            onOpenCommission={() => openAtelier("포스트 귀띔")}
            onRunAction={runManualNpcAction}
            onSuggestedAction={handleNpcSuggestedAction}
            onRelay={handleRelay}
            onFavor={handleFavor}
            onGoToNpc={goToNpc}
            aiOffline={!!liveError}
          />
          {/* 의뢰 공방 상시 진입 — 실사용 창구라 '숨겨진 입구'만 두면 아무도 못 찾는다.
              발견의 재미는 포스트 대화 쪽 두 번째 입구가 맡는다.
              휴대폰에선 이 떠 있는 단추를 안 쓴다 — 건물 띠의 「인생·일상」 칩과
              겹쳤다(2026-10-19). 대신 건물 띠 끝 칸과 메뉴 시트 안에 있다. */}
          {!isPanelOpen && !selectedNpc && !phoneAny ? (
            <button
              type="button"
              onClick={() => openCommission("상시 버튼")}
              className="v-panel fixed bottom-6 right-4 z-[52] hidden items-center gap-2 px-3.5 py-2.5 text-[12px] font-black text-[#f5f6f8] transition hover:brightness-125 active:scale-95 md:flex"
              title="홈페이지 제작 의뢰"
            >
              <span className="v-lantern-glow flex">
                <Crest name="hammer" size={16} />
              </span>
              제작 의뢰
            </button>
          ) : null}
        </>
      ) : null}

      {viewMode === "interior" && interiorSectionId ? (
        <InteriorScene
          sectionId={interiorSectionId}
          onBack={handleExitInterior}
        />
      ) : null}

      {viewMode === "project-interior" && interiorProjectId ? (
        <ProjectInterior
          projectId={interiorProjectId}
          onBack={handleExitInterior}
        />
      ) : null}

      {viewMode === "resume" ? (
        <ResumeMode onEnterVillage={enterVillageFromResume} />
      ) : null}

      {viewMode === "atelier" ? (
        <>
          <AtelierInterior
            onBack={exitAtelier}
            onSelectNpc={selectAtelierNpc}
            focusNpcId={atelierHudOpen ? atelierFocusNpcId : null}
            hideHints={atelierHudOpen}
            activeNpcId={selectedNpc?.id ?? null}
          />
          {atelierHudOpen ? (
            <IntakeHud
              onSpeakerNpc={setAtelierFocusNpcId}
              onClose={() => setAtelierHudOpen(false)}
              onFinish={result => {
                setAtelierHudOpen(false);
                setCommissionPrefill(result);
                setIsCommissionOpen(true);
              }}
            />
          ) : null}
          {/* 공방 팀원과의 대화. 마을과 같은 대화창을 그대로 쓴다.
              DialogueBox 자체는 z-30 이고 공방 화면은 z-40 이라 그냥 두면
              캔버스 밑에 깔려 안 보인다 — 스태킹 컨텍스트를 위로 올려준다. */}
          <div className="relative z-50">
            <DialogueBox
              npc={selectedNpc}
              onClose={() => setSelectedNpc(null)}
              onOpenSection={openSection}
              onRunAction={runManualNpcAction}
              onSuggestedAction={handleNpcSuggestedAction}
              onRelay={handleRelay}
              onFavor={handleFavor}
              onGoToNpc={goToNpc}
              aiOffline={!!liveError}
            />
          </div>
        </>
      ) : null}

      {konami ? <KonamiBurst /> : null}

      {/* 의뢰 공방은 어느 viewMode에서든 열릴 수 있다 (이력서 모드 포함) */}
      <AnimatePresence>
        {isCommissionOpen ? (
          <CommissionDesk
            onClose={() => {
              setIsCommissionOpen(false);
              setCommissionPrefill(null);
            }}
            prefill={commissionPrefill ?? undefined}
          />
        ) : null}
      </AnimatePresence>

      <SceneTransition active={showTransitionOverlay} />

      {/* 항해 — 이 오버레이가 스스로 /island 로 넘어간다(진짜 페이지 이동).
          그래야 마을이 쥔 Three.js 와 30 MB GLB 가 통째로 해제된다. */}
      {voyaging ? <VoyageOverlay href="/island" /> : null}
    </main>
  );
}

function distance(a: Vector3Tuple, b: Vector3Tuple) {
  const dx = a[0] - b[0];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dz * dz);
}

function suggestedActionToState(action: NpcSuggestedAction): NpcActionState {
  return {
    npcId: action.npc_id,
    actionId: action.action_id,
    label: action.label,
    description: action.description,
    statusText: action.status_text,
    animationKey: action.animation_key,
    startedAt: Date.now(),
    durationMs: action.duration_ms,
    targetId: action.target_id ?? undefined,
    source: action.source
  };
}

function actionDefinitionToState(
  npc: NPCData,
  action: NpcActionDefinition
): NpcActionState {
  return {
    npcId: npc.id,
    actionId: action.id,
    label: action.label,
    description: action.description,
    statusText: `${npc.name}가 ${action.label} 행동을 실행합니다.`,
    animationKey: action.animationKey,
    startedAt: Date.now(),
    durationMs: action.durationMs,
    targetId: action.targetId,
    source: "manual"
  };
}

function applySuggestedActionToRuntime(
  state: NpcRuntimeState,
  action?: NpcSuggestedAction | null
): NpcRuntimeState {
  if (!action) return state;
  return applyActionStateToRuntime(state, suggestedActionToState(action));
}

function applyActionStateToRuntime(
  state: NpcRuntimeState | undefined,
  action: NpcActionState
): NpcRuntimeState {
  const base = state ?? {mood: "curious" as NpcMood, energy: 55};
  return {
    ...base,
    currentAction: action,
    recentActions: [action, ...(base.recentActions ?? [])].slice(0, 5)
  };
}

// 당근 숏폼팀 백엔드 인턴(2026-11-29 마감) 지원용 원고.
//
// 공고(careers.daangn.com/jobs/role/8206277003/)가 앞세운 것: 실사용자 서비스 운영, 느림 · 에러의
// 원인을 끝까지 찾아 고친 경험, 응답 시간 · 에러율을 "얼마에서 얼마로" 말하는 것, DB · 캐시 ·
// 검색 인덱스를 직접 다루는 것, 남이 짠 코드를 읽고 고치는 것, 해결한 문제를 글로 남기는 것.
// LLM 요구는 없다. 그래서 운영개발용(daangn.mjs)과 달리 챗봇 · 에이전트를 앞에 두지 않고
// 실사용자 운영(AjouFesta → 득근득근 → MyWave → 총학생회)을 앞에 둔다. AI 사이트는 맨 뒤 한 항목.
//
// 문장은 기본 원고(build-career-statement-pdf.mjs)의 항목을 그대로 쓴다. 새로 쓴 것은 SUMMARY 뿐이고,
// 그 숫자는 모두 기본 원고 안에 있는 값이다.

export default function daangnShortform(base) {
  const byTitle = t => base.PROJECTS.find(p => p.title.startsWith(t));
  const muscle = byTitle("득근득근");
  const mywave = byTitle("MyWave");
  const festa = byTitle("AjouFesta");
  const chong = byTitle("아주대 총학생회");

  const SUMMARY = [
    "**Spring Boot 서비스 3개**(AjouFesta · 득근득근 · MyWave)를 혼자 만들어 실제 이용자에게 운영. 축제 앱은 두 번 운영해 10월 이틀간 **서버 장애 0건**, 축제 주간 방문자 7,078명",
    "느림과 에러는 원인까지 추적. 로그인 풀림의 원인 셋을 찾아 토큰 회전을 다시 설계(테스트 7개), 목록 조회 **60.2ms → 0.084ms**(20만 행), 공개일 API 152건 검사로 통과 **137 → 146**",
    "총학생회 웹은 팀이 만든 코드를 이어받아 2026.04부터 단독 담당. 관리자 경로 권한 규칙을 고치고 학생회가 직접 운영하는 대여 · 링크 기능 추가",
    "측정 과정과 결과는 저장소 문서(BENCHMARKS.md, 축제 결산)로 남김. 코드는 Claude Code로 쓰고 무엇을 고칠지 정하고 결과를 확인하는 일은 직접"
  ];

  // 토큰 항목 두 줄을 저장소에 맞춘다(2026-11-29 PDF 검토).
  // - 화면 쪽 삭제는 모든 401 이 아니라 앱을 열 때 재발급이 401·403 일 때뿐이었다(installFetchAuth.ts bootstrapAuthSession).
  // - 「개선 이후 같은 로그아웃 제보 없음」은 근거 기록을 찾지 못해 뺀다.
  const fixRow = ([k, v]) => {
    if (k === "원인") return [k, v.replace("화면이 401 응답에 사용자 기록 삭제", "앱을 열 때 재발급이 실패하면 저장된 로그인 정보 삭제")];
    if (k === "결과") return [k, v.replace(/\. 개선 이후 같은 로그아웃 제보 없음$/, "")];
    return [k, v];
  };
  const muscleFixed = {
    ...muscle,
    items: muscle.items.map(([h, rows, code], i) => (i === 0 ? [h, rows.map(fixRow), code] : [h, rows, code]))
  };

  return {
    SUBTITLE: "이력서 · Backend",
    OUT_BASE: "정재훈_이력서",
    SUMMARY,
    PROJECTS: [
      festa,
      muscleFixed,
      mywave,
      {
        ...chong,
        // 기본 원고의 PR #69 링크는 본문이 빈 PR 이라 저장소 홈으로 바꾼다(daangn.mjs 와 같다).
        links: [["https://ajouchong.com"], ["https://github.com/ajouchong-dev/ajouchong"]]
      }
    ],
    // AI 사이트는 에이전트 샌드박스 한 항목만 남긴다.
    AI: {...base.AI, items: base.AI.items.slice(0, 1)},
    TAIL_TOP: true,
    TAIL_EXTRA: [
      "<b>활동</b> 아주대학교 총학생회 소통개발국장(45대) · 헬스 동아리 ‘득근득근’ 회장"
    ]
  };
}

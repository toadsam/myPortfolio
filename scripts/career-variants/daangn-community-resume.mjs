// 당근 커뮤니티 홈팀 백엔드 채용전환형 인턴(2026-12-06 마감) 이력서 원고.
//
// 숏폼팀용(daangn-shortform.mjs)과 프로젝트 본문은 같다. 포트폴리오(daangn-community.mjs)가 사용자와
// 바꾼 것을 말하므로 이력서는 서버 쪽 근거를 맡는다. 바꾼 것은 둘이다:
// 요약 네 줄을 이 공고의 자격 · 우대(운영한 서비스, 직접 쓰며 고친 경험, 서버 밖까지, 코딩 에이전트)에 맞췄고,
// 득근득근 맨 앞에 1.0 피드백 항목(daangn.mjs 와 같은 문장)을 넣었다.

import shortform from "./daangn-shortform.mjs";
import ops from "./daangn.mjs";

export default function daangnCommunityResume(base) {
  const doc = shortform(base);
  const feedback = ops(base).PROJECTS.find(p => p.title.startsWith("득근득근")).items[0];

  const SUMMARY = [
    "**Spring Boot 서비스 3개**(AjouFesta · 득근득근 · MyWave)를 혼자 만들어 실제 이용자에게 운영. 축제 앱은 두 번 운영해 10월 이틀간 **서버 장애 0건**, 축제 주간 방문자 7,078명",
    "운영에서 나온 문제를 다음 버전에서 수정. 5월 축제의 문자 244통 실패는 10월에 신청 상한과 문자 예외 처리 수정으로, 득근득근은 회장으로 직접 쓰며 회원 피드백 4건 중 3건을 2.0에 반영",
    "서버와 함께 화면 · 관리 화면까지 개발. 총학생회 웹은 팀이 만든 코드를 이어받아 2026.04부터 단독 담당, 학생회가 직접 운영하는 대여 · 링크 기능 추가",
    "코드는 Claude Code로 쓰고 무엇을 고칠지 정하고 결과를 확인하는 일은 직접. 측정 과정과 결과는 저장소 문서(BENCHMARKS.md, 축제 결산)로 남김"
  ];

  return {
    ...doc,
    SUMMARY,
    PROJECTS: doc.PROJECTS.map(p =>
      p.title.startsWith("득근득근")
        ? // 3쪽에 맞추려고 코드 조각과 인덱스 항목의 「과제」 줄은 뺀다.
          {
            ...p,
            items: [
              feedback,
              ...p.items.map(([h, rows]) => [h, rows.filter(([k]) => k !== "과제")])
            ]
          }
        : p
    )
  };
}

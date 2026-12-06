// 당근 운영개발팀 백엔드 인턴(2026-11-29 마감) 지원용 원고.
//
// 공고가 앞세운 것: LLM 앱의 품질을 측정·개선하며 운영, 에이전트 · 도구 호출 · 권한 설계,
// 평가셋을 만든 반복 개선, 직접 만들고 사용자 반응으로 고친 제품. 그래서 순서를 바꿨다:
// 경력 질의응답 챗봇과 에이전트가 있는 포트폴리오 사이트를 맨 앞에, 그다음 실사용자 운영
// (AjouFesta → 득근득근 → MyWave → 총학생회). 공고가 "프로젝트별 기여도 표시"를 요구해서
// 프로젝트마다 기여도 줄을 넣는다(본인이 퍼센트로 정함).
//
// 숫자 출처: docs/CAREER_QA_REPORT.md(평가 문항 · 답 읽기), CLAUDE.md 「경력 안내」 절,
// 나머지는 기본 원고(build-career-statement-pdf.mjs)와 같다.

export default function daangn(base) {
  const byTitle = t => base.PROJECTS.find(p => p.title.startsWith(t));
  const muscle = byTitle("득근득근");
  const mywave = byTitle("MyWave");
  const festa = byTitle("AjouFesta");
  const chong = byTitle("아주대 총학생회");

  const SUMMARY = [
    "LLM 기능을 실서비스에 붙이고 **평가 문항으로 품질을 측정**해 고침. 경력 질의응답 챗봇의 답 68개를 직접 읽어 문자열 채점이 놓친 오답 3개를 찾고, 모델이 문장을 쓰던 부분을 근거 문장 선택으로 바꿈",
    "모델 출력은 규칙으로 제한. 근거에 없는 숫자가 든 답은 버리고, 에이전트의 도구 호출은 경로 검사 콜백에서, 단계 진행은 관리자 승인 함수에서만 처리",
    "**Spring Boot 서비스 3개**(AjouFesta · 득근득근 · MyWave)를 혼자 만들어 실제 이용자에게 운영. 축제 운영 중 나온 문제를 다음 축제 버전에서 수정",
    "4인 팀(수어링고)에서 세 모델이 같은 분할표와 계약 문서를 쓰도록 정리하고, 따로 진행되던 **작업 7갈래를 하나로 통합**. 총학생회 소통개발국장 · 헬스 동아리 회장으로 담당자와 회원의 요청을 기능으로 옮김"
  ];

  // 협업 사례로 넣는다(2026-11-29 본인 요청: "협업 능력이 없어 보인다").
  // 사실은 richContent/signStory.ts(저장소 git blame 대조, 2026-11-15)와 같다.
  // 퀴즈 채점 · 사전 · 생성 · 인식 · 뷰어는 팀원 작업이라 본인 일로 쓰지 않는다.
  const sign = {
    title: "수어링고 (구 수어지교)",
    lead: "수어를 모르는 사람이 퀴즈와 통역으로 수어를 배우는 앱. 파란학기제 과제",
    meta: "2026.02 ~ 진행 중 · 4인 팀 (FE 1 · BE 2 · 3D 아바타 1) · 2026.05 웹 배포",
    contrib:
      "기여도 약 30% · 1학기 백엔드, 2학기 데이터 정리 · 분할표 · 계약 문서, 11월 디자인 개편과 브랜치 통합",
    stack: "Spring Boot, Firebase (Firestore · Storage), Cloud Run, Expo (React Native), PyTorch",
    links: [
      ["https://toadsam.github.io/Sign-Language/home", "toadsam.github.io/Sign-Language"],
      ["https://github.com/toadsam/Sign-Language"]
    ],
    items: [
      [
        "네 명이 나눠 만드는 모델의 기준 맞추기",
        [
          [
            "문제",
            "자모표 · 동작 생성 · 인식 세 모델을 넷이 나눠 만들기로 함. 각자 데이터를 나누면 결과를 나란히 비교할 수 없음"
          ],
          [
            "해결",
            "표현자 17명을 학습 13 · 검증 2 · 평가 2로 한 번 나눠 **분할표를 저장소에 고정**, 세 모델이 같은 파일을 읽음. 모델 사이에 주고받는 형식은 계약 문서로 작성하고 생성 · 인식의 출발점 코드를 만들어 팀원에게 넘김"
          ],
          [
            "데이터",
            "mm 단위 클립은 변환 때 m로 바꾸고 표시를 남김. 10fps 클립과 순간 이상치 **58클립**은 학습에서 빼고 비교 뷰어로 공유"
          ]
        ]
      ],
      [
        "작업 7갈래 통합",
        [
          [
            "문제",
            "자모표, 동작 생성 4개, 디자인, 앱과 뷰어가 각자 따로 진행됨"
          ],
          [
            "해결",
            "차례로 합치고 프론트에서 겹친 곳은 새 디자인 기준으로 맞춤. **95커밋 · 파일 280개** (Claude Code와 진행, 생성 · 인식 · 뷰어 코드는 팀원 작업)"
          ]
        ]
      ],
      [
        "1학기 백엔드",
        [
          [
            "해결",
            "문장 분할 방법 셋(규칙 · ETRI · OpenAI)을 모두 돌려 사전 적중이 가장 많은 결과를 선택. 영상 조회 경로를 Storage → Firestore 순으로 하나로 모으고 못 찾은 단어도 캐시. 변환 왕복 중앙값 **101ms** (운영 서버, 규칙 경로)"
          ]
        ]
      ]
    ]
  };

  const SKILLS = [
    [
      "AI · LLM",
      "OpenAI API (구조화 출력 · 임베딩), BM25 + 임베딩 검색, 평가 스크립트, Claude Agent SDK, Claude Code"
    ],
    ["Backend", "Python FastAPI, pytest, Java Spring Boot 3, Spring Security, JPA, JWT, SSE"],
    ["Data · Infra", "PostgreSQL, MySQL, SQLite, AWS S3, Docker, GitHub Actions, Railway, Vercel"],
    ["Frontend", "React, TypeScript, Next.js"]
  ];

  const site = {
    title: "AI 포트폴리오 사이트 (jaehun.co.kr)",
    lead: "이력서 · 3D 마을 · 웹사이트 제작 의뢰를 담은 개인 사이트. 경력 질의응답 챗봇, AI NPC, 직군 에이전트 4개가 모두 FastAPI 서버를 거침",
    meta: "2026.06 ~ 진행 중 · 개인 개발 · 공개 · 관리자 API 70개 · pytest 375개",
    contrib: "기여도 100% · 기획 · 백엔드 · 프론트 · 배포 전부 (코드 작성에 Claude Code 사용, 설계 · 측정 · 검증은 직접)",
    stack: "FastAPI, SQLAlchemy, PostgreSQL, OpenAI API, Claude Agent SDK, Next.js, React Three Fiber",
    links: [["https://jaehun.co.kr"], ["https://github.com/toadsam/myPortfolio"]],
    diagram: "agent",
    items: [
      [
        "경력 질의응답 챗봇",
        [
          [
            "설계",
            "이력서 · 프로젝트 글 520조각을 BM25와 임베딩으로 찾아 순위를 합침. 근거가 약하면 모델을 부르지 않고 「기록에 없음」. 답의 숫자를 근거 조각과 대조해 없는 숫자가 있으면 **답을 버리고 근거 조각만 표시**"
          ],
          [
            "평가",
            "팀원이 한 일을 본인 일로 답하는지 보는 함정을 넣은 문항 36개로 검색 · 프롬프트를 고쳐 33 → 36 통과. 수정이 끝난 뒤 새로 쓴 문항 13개는 한 번만 실행해 **12/13**"
          ],
          [
            "발견",
            "문자열 채점은 정답 낱말만 있으면 통과라 답 68개를 직접 읽어 기록과 대조. 답한 55개 중 **3개가 기록과 다름**(남은 시간을 개선으로, 취득일을 유효기간으로). 모두 모델이 여러 조각을 엮어 쓴 문장"
          ],
          [
            "해결",
            "넓은 질문은 모델이 근거 문장 번호만 고르고 코드가 원문으로 바꿔 답을 조립. 한 프로젝트 두 문장 상한도 코드로 처리. 모델에게 답을 검사시키는 단계는 맞는 문장을 빼고 틀린 문장을 통과시켜 제거"
          ],
          [
            "운영",
            "배포 직후 모든 답이 폴백으로 떨어짐. 배포 서버의 기본 모델이 max_tokens · temperature 인자를 받지 않아 400. 모델 계열별로 인자를 고르고 400 응답 본문을 로그로 남김"
          ]
        ]
      ],
      // 「공개 쓰기 경로와 모델 출력」은 3쪽에 맞추려고 뺐다(득근득근 피드백 항목을 넣은 2026-11-29).
      base.AI.items[0]
    ]
  };

  return {
    SUBTITLE: "이력서 · Backend",
    OUT_BASE: "정재훈_이력서",
    SUMMARY,
    SKILLS,
    PROJECTS: [
      site,
      {
        ...festa,
        contrib: "기여도 100% · 기획 · 개발 · 배포 · 축제 현장 운영 1인",
        // 득근득근 피드백 항목을 넣으며 3쪽에 맞추려고 축제 뒤에 한 「사후」 줄은 뺐다.
        items: festa.items.map(([h, rows, code]) => [h, rows.filter(([k]) => k !== "사후"), code])
      },
      sign,
      {
        ...muscle,
        contrib: "기여도 100% · 1.0 → 3.0 기획 · 백엔드 · 프론트 · 운영 1인 (동아리 회장)",
        // 3쪽에 맞추려고 코드 조각은 뺐다(수어링고를 넣은 2026-11-29).
        // 공고 자격요건 첫 줄("사용자 반응으로 반복 개선")의 근거라 맨 앞에 둔다(2026-11-29 본인 요청).
        // 피드백 원문과 반영 내용은 muscleupDetail.data.ts 의 feedbackMap · remade 와 같다.
        items: [
          [
            "1.0 사용자 피드백 4건으로 2.0 다시 만들기",
            [
              [
                "피드백",
                "1.0을 써 본 회원 피드백 4건: 「처음에 어디서 뭘 해야 할지 몰랐어요」 「다른 사람들과 더 소통하고 싶어요」 「내 운동 데이터를 더 자세히 보고 싶어요」 「AI 답변을 기다리는 게 길어요」"
              ],
              [
                "반영",
                "**4건 중 3건을 2.0 기능으로**(2026.03 공개). 홈을 로비로 바꾸고 첫 버튼을 「오늘 출석 시작」 하나로, 캐릭터가 실시간으로 움직이는 라운지(Socket.IO 별도 서버)와 크루 챌린지, 출석이 쌓이는 캐릭터 레벨 · 티어와 공개 랭킹 · 인바디 분석"
              ],
              [
                "남음",
                "AI 응답 지연은 응답 전체를 기다리는 동기 호출이라 스트리밍 전환이 필요. 아직 미해결"
              ]
            ]
          ],
          [
            muscle.items[0][0],
            muscle.items[0][1].filter(([k]) => k !== "원인")
          ]
        ]
      },
      {
        ...mywave,
        contrib: "기여도 100% · 도메인 설계 · API · 화면 · 공개 운영 1인",
        items: mywave.items.filter(([h]) => h !== "인증과 운영 설정")
      },
      {
        ...chong,
        // 기본 원고의 PR #69 링크는 본문이 빈 PR 이라 저장소 홈으로 바꾼다.
        links: [["https://ajouchong.com"], ["https://github.com/ajouchong-dev/ajouchong"]],
        contrib: "기여도 2026.04 이후 100% (단독 담당) · 2025년 약 30% (프론트 3인 중 1명)",
        items: chong.items.filter(([h]) => h !== "대여 · 링크 API")
      }
    ],
    AI: null,
    TAIL_TOP: true,
    TAIL_EXTRA: [
      "<b>활동</b> 아주대학교 총학생회 소통개발국장(45대) · 헬스 동아리 ‘득근득근’ 회장"
    ]
  };
}

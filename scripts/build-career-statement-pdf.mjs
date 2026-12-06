// 개발 경력기술서 PDF — 지원처가 "3쪽 이내 경력기술서"를 필수 서류로 요구할 때 쓴다.
//
// 이력서 PDF(`build-public-resume-pdf.mjs`)는 `resume.ts` 를 그대로 찍는 5쪽짜리
// 전체본이고, 이 문서는 **백엔드 직무에 맞춰 다시 고른 3쪽**이다. 프로젝트 넷 +
// AI 활용 개발 한 절. 틀(흑백 · Pretendard · A4)과 출력 방식은 이력서와 같다.
//
// 문장은 새로 지은 게 아니다 — `resume/jeong-jaehun-resume.md`, `resume.ts` 의
// highlights·metrics, `richContent/data.ts` 의 challenges·diagrams 에 있는 사실을
// 백엔드 심사자 순서로 다시 배열했다. 숫자를 고칠 때는 그쪽을 먼저 고치고 여기를 맞춘다.
//
// 심사자는 3쪽을 1~2분에 훑는다. 그래서 항목마다 「문제 / 해결 / 결과」 라벨 행으로
// 끊고, 문장은 개조식으로 쓰고, 눈이 먼저 닿아야 하는 숫자만 굵게 한다(`**…**`).
//
// 전화번호가 들어가므로 출력은 `resume/` 이다(`public/` 은 배포된다).
//
// 실행:  npm run career:pdf            → resume/정재훈_개발경력기술서.pdf
//        npm run career:pdf -- --html  → .tmp/resume-print/career.html 만 만든다

import {mkdir, readFile, writeFile} from "node:fs/promises";
import {dirname, join} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const HTML_ONLY = process.argv.includes("--html");
// `--name 안랩` 이면 resume/정재훈_개발경력기술서_안랩.pdf 로 쓴다(지원처별 사본).
const nameIdx = process.argv.indexOf("--name");
const SUFFIX = nameIdx > 0 ? `_${process.argv[nameIdx + 1]}` : "";
// `--variant daangn` 이면 scripts/career-variants/daangn.mjs 의 원고로 바꿔 찍는다
// (지원처마다 순서와 강조가 달라서). 변형은 기본 원고를 받아 고친 사본을 돌려준다.
const variantIdx = process.argv.indexOf("--variant");
const VARIANT = variantIdx > 0 ? process.argv[variantIdx + 1] : null;
const SRC_MD = join(root, "resume/jeong-jaehun-resume.md");
const TMP_DIR = join(root, ".tmp/resume-print");
const MAX_PAGES = 3;

const {hero, contact, certifications} = await import("../src/data/resume.ts");

const esc = s =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
/** 원고의 `**굵게**` 만 `<b>` 로 바꾼다. 그 밖의 HTML 은 받지 않는다. */
const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const bare = href => href.replace(/^https?:\/\//, "").replace(/\/$/, "");
const link = (href, text) =>
  `<a href="${esc(href)}">${esc(text ?? bare(href))}</a>`;

// ── 원고 ─────────────────────────────────────────────────────────────────────
// 순서가 곧 주장이다: Java/Spring 백엔드 깊이(득근득근) → 실제 운영(FestFlow) →
// 운영자가 직접 굴리는 API(총학생회) → 팀 협업(수어지교) → AI 도구를 통제하며 쓰는 법.
//
// items: [제목, [[라벨, 문장], …]]. 라벨은 문제·해결·결과가 기본이고, 측정이 본론인
// 항목은 측정·원인·판단을 쓴다.

// ── 문체 (2026-09-19) ────────────────────────────────────────────────────────
// 경력기술서는 **개조식**(명사형·"~함" 종결)으로 쓴다. 처음엔 이력서처럼 존댓말 서술문
// 이었는데 본인이 "AI 말투 같다"고 짚었다. 티가 난 곳은 문장 하나하나가 아니라 틀이었다 —
// 매끈한 인과 서술, 단락 끝을 닫는 짧은 단언("복구할 시간이 없습니다"), 의인화("승인이
// 쥐고 있습니다"), "X가 아니라 Y". 개발자가 직접 쓴 경력기술서는 대부분 개조식이고,
// 개조식에서는 저 틀들이 설 자리가 없다. 굵게는 숫자와 핵심 조치에만.

// ── 원고 (2026-11-28 안랩 Web 개발 지원 때 다시 씀) ─────────────────────────
// 9월판에서 틀린 것 셋을 고쳤다: 득근득근 토큰은 10월에 회전과 재사용 감지를 다시 넣었고,
// 총학생회의 Nginx try_files 404 는 팀원 작업이라 빼고 본인 PR 의 관리자 경로 권한 수정을 넣었고,
// 링크는 11개가 아니라 9개다. FestFlow 는 AjouFesta 로 이름이 바뀌었고 10월 2차 운영이 더해졌다.
// MyWave(2026.11.10 공개)가 새로 들어갔다. 수어지교는 3쪽 안에 들지 않아 뺐다(이력서 PDF 에 있다).
// 독자에게 보이는 글에는 커밋 해시를 쓰지 않는다.

const SUMMARY = [
  "**Java · Spring Boot 서비스 3개**(득근득근 · MyWave · AjouFesta)를 혼자 개발해 실제 이용자에게 운영. 총학생회 웹은 2026.04부터 단독 담당. 모두 서비스 주소 공개",
  "토큰 회전과 재사용 감지, 관리자 경로 권한, 공개 API 전수 검사처럼 **인증 · 권한 문제를 운영 중에 직접 수정**",
  "Claude Code · Claude Agent SDK 사용. AI가 낸 결과는 테스트와 실제 기기로 확인하고, 에이전트의 도구 호출과 단계 진행은 코드로 제한"
];

const SKILLS = [
  ["Backend", "Java, Spring Boot 3, Spring Security, JPA, JWT, OAuth2, SSE"],
  [
    "Data · Infra",
    "PostgreSQL, MySQL, AWS S3, Docker, GitHub Actions, Railway, Vercel"
  ],
  [
    "AI",
    "Claude Code, Claude Agent SDK, OpenAI API (구조화 출력 · 규칙 기반 폴백)"
  ],
  ["그 밖", "React, TypeScript, Next.js, FastAPI (Python), pytest"]
];

const PROJECTS = [
  {
    title: "득근득근 (MuscleUp)",
    lead: "헬스 동아리 회원의 운동 기록 · 커뮤니티 · AI 코칭 웹서비스. 동아리 회장으로서 직접 만들어 운영",
    meta: "2025.09 ~ 진행 중 · 개인 개발 (1.0 → 2.0 → 3.0) · 가입 회원 55명 (2026.10 운영 API 기준)",
    stack:
      "Spring Boot 3.5, Spring Security, JPA, PostgreSQL, JWT (HttpOnly 쿠키), AWS S3, React 19, TypeScript",
    links: [
      ["https://musclehub.co.kr"],
      ["https://github.com/toadsam/Ajou_MuscleUp"]
    ],
    items: [
      [
        "리프레시 토큰 회전과 재사용 감지",
        [
          [
            "문제",
            "Access/Refresh 토큰을 HttpOnly 쿠키 2개로 분리하고 재발급마다 옛 토큰을 폐기하는 회전 적용. 이후 사용 중인 회원이 **로그아웃**되는 문제 발생"
          ],
          [
            "원인",
            "세 곳. 사용자당 토큰 1개라 다른 기기 로그인 시 기존 기기 끊김, 동시 요청이 각자 재발급하며 서로의 토큰 폐기, 화면이 401 응답에 사용자 기록 삭제. 2026.04 세 곳을 고치며 회전을 멈췄으나 그동안 폐기 토큰의 재사용 감지 불가"
          ],
          [
            "해결",
            "2026.10 회전 재도입. 폐기 후 **30초 유예** 안의 옛 토큰에는 메모리에 둔 같은 새 토큰을 반환, 유예가 지난 옛 토큰이 다시 오면 **그 사용자의 리프레시 토큰 전부 폐기**. 토큰은 256비트 난수, DB에는 SHA-256 해시만 저장, 폐기 기록 7일 보관"
          ],
          [
            "결과",
            "자동화 테스트 **5개**(해시 저장 · 회전, 유예 후 재사용 시 전부 폐기, 만료 거부, 모르는 토큰 거부, 잘못된 토큰으로 로그아웃 시 예외 없음). 개선 이후 같은 로그아웃 제보 없음"
          ]
        ],
        // 저장소 원문(backend/…/service/RefreshTokenService.java, 2026-10-11). 주석만 한국어로 줄였다.
        {
          filename: "RefreshTokenService.java · 유예가 지난 폐기 토큰",
          lines: [
            "// 유예 시간이 지난 폐기 토큰이 다시 왔다 = 누군가 예전 토큰을 들고 있다. 전부 끊는다.",
            'log.warn("Refresh token reuse detected for user id={}", user.getId());',
            "refreshTokenRepository.deleteByUser_Id(user.getId());",
            'throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "보안을 위해 다시 로그인해 주세요.");'
          ]
        }
      ],
      [
        "목록 조회 인덱스",
        [
          [
            "측정",
            "정렬 · 필터 컬럼에 인덱스가 없던 목록 4곳을 20만 행 기준 EXPLAIN (ANALYZE) 7회 중앙값으로 측정. 자랑방 목록 **60.2ms → 0.084ms**"
          ],
          [
            "과제",
            "같은 페이지의 count 쿼리는 57.2ms → 57.4ms로 변화 없음. 커서 페이지네이션, 근사 카운트가 후보 (docs/BENCHMARKS.md)"
          ]
        ]
      ]
    ]
  },
  {
    title: "MyWave (mywave.day)",
    lead: "대학생이 매일 여는 개인 재무 웹앱. 오늘 더 써도 되는 돈, 저축 목표, 직접 입력한 투자 기록",
    meta: "2026.05 ~ 진행 중 · 개인 개발 (풀스택) · 2026.11.10 공개 · 파란학기제 과제",
    stack:
      "Java, Spring Boot, Spring Security, JPA, React, Docker, GitHub Actions, Railway",
    links: [
      ["https://mywave.day"],
      ["https://github.com/toadsam/MyStock-Desk"]
    ],
    items: [
      [
        "공개일 API 전수 검사",
        [
          [
            "방법",
            "조회 주소 56개를 전부 부르고, 막혀야 하는 요청(음수 금액, 미래 날짜, 남의 기록 수정, 로그아웃한 토큰)을 섞어 **152건** 검사. 쓰기 요청은 로컬에서만, 운영에는 읽기와 거절돼야 하는 요청만 전송"
          ],
          [
            "문제",
            "137건 통과, 15건 실패. 로그아웃 · 비밀번호 변경 뒤에도 **예전 토큰이 24시간 유효**, 데모 계정 비밀번호를 누구나 변경 가능"
          ],
          [
            "해결",
            "로그아웃한 토큰 즉시 무효화, 데모 계정의 프로필 · 비밀번호 수정은 403. 응답 코드 관례 차이 6건을 뺀 9건을 당일 수정해 **146건 통과**"
          ]
        ]
      ],
      [
        "인증과 운영 설정",
        [
          [
            "설계",
            "구글 로그인 ID 토큰은 서버가 구글 공개키로 직접 검증. 운영 설정이 위험하면 서버가 뜨지 않는 부팅 검사. 백엔드 테스트 **106개**, CI 3개 작업"
          ]
        ]
      ],
      [
        "AI 코치 답 검사",
        [
          [
            "설계",
            "모델은 문장만 작성. 답에 서버가 준 자료에 없는 숫자나 투자 조언이 있으면 코드가 답을 버리고 규칙 답으로 대체 (테스트 15개)"
          ]
        ]
      ]
    ]
  },
  {
    title: "AjouFesta (구 FestFlow)",
    lead: "아주대 총학생회가 축제에서 실제로 쓴 축제 앱. 타임테이블, 주점 QR 주문, 소개팅, 스태프 화면",
    meta: "2026.04 ~ 2026.10 · 기획 · 개발 · 현장 운영 1인 · 2026.05 대동제(1일), 2026.10 가을축제(2일) 운영",
    stack:
      "Spring Boot 3, Spring Security, JPA, JWT, SSE, MySQL, React (Vite) PWA, S3",
    links: [
      ["https://www.ajoufesta.com"],
      ["https://github.com/toadsam/AjouFesta", "github.com/toadsam/AjouFesta (공개 사본)"]
    ],
    items: [
      [
        "5월 문제를 10월에",
        [
          [
            "문제",
            "5월 소개팅 운영 때 신청 상한이 없고 신청마다 문자 발송. 오후에 문자 잔액이 떨어져 **435통 중 244통 실패**"
          ],
          [
            "해결",
            "10월 버전에 1인당 신청 3건 제한, 문자가 실패해도 저장된 신청이 화면에 실패로 뜨지 않게 수정. 주점 QR 주문 · 요리사 화면 · 스태프 화면 · 앱 안의 만남 시간 확정을 **3주**에 추가 (Claude Code로 구현, 요구사항과 순서는 직접 결정)"
          ]
        ]
      ],
      [
        "축제 전 점검과 검증",
        [
          [
            "진행",
            "점검 3회(보안 · 부하, 소개팅 당일 흐름, 총점검). 총점검은 주점 · 소개팅 · 스태프 · 배포 설정을 나눠 AI 4개가 코드를 읽게 하고, 나온 문제 수십 개 중 운영에 바로 지장을 주는 **4개**만 선택"
          ],
          [
            "검증",
            "고친 것마다 재현 테스트 추가, 서버 테스트 파일 **3개 → 23개**. 다른 폰에서 건 품절을 저장 버튼이 되돌리던 문제는 주문 화면 2개로 직접 확인. 로컬 부하 시험 SSE 6,000개 · 가상 방문자 600명에서 초당 1,104건, p95 443ms, 오류 0"
          ],
          [
            "사후",
            "공개 사본에 동시 주문 테스트 추가. 주문 100건 동시 요청에서 행 잠금이 있으면 주문 번호 100개, 없으면 17개"
          ]
        ]
      ],
      [
        "결과",
        [
          [
            "10월",
            "이틀간 **서버 장애 0건**. 축제 주간 방문자 **7,078명**, 주점 첫날 주문 142건, 소개팅 매칭 성사 97쌍"
          ],
          ["5월", "당일 등록 169명 · 매칭 신청 424건 · 성사 36건"]
        ]
      ]
    ]
  },
  {
    title: "아주대 총학생회 웹 (ajouchong.com)",
    lead: "총학생회가 개발자 없이 직접 수정하는 학생회 정보 서비스",
    meta: "2025.03 ~ 진행 중 · 2025 프론트 3인 중 1명 → 2026.04부터 단독 담당 (프론트 · API)",
    stack: "Spring Boot 3, Spring Security, JPA, PostgreSQL, JWT, React",
    links: [
      ["https://ajouchong.com"],
      [
        "https://github.com/ajouchong-dev/ajouchong/pull/69",
        "ajouchong-dev/ajouchong#69 · #70"
      ]
    ],
    items: [
      [
        "대여 · 링크 API",
        [
          [
            "문제",
            "물품 잔여 수량을 볼 곳이 없어 학생이 **총학생회실에 와서야** 재고가 없다는 걸 알게 됨. 수량 하나를 바꾸는 데도 개발자 배포 필요"
          ],
          [
            "해결",
            "대여 품목 · 대여 기록 · 링크 엔티티와 사용자/관리자 API 개발. 수량 변경은 서버에서 **0 미만 · 총량 초과 거부**"
          ]
        ]
      ],
      [
        "관리자 경로 권한",
        [
          [
            "문제",
            "ADMIN 규칙이 /api/admin 한 경로에만 걸려, 그 아래 새로 만드는 관리자 API에는 권한 검사가 적용되지 않음"
          ],
          [
            "해결",
            "규칙을 /api/admin/** 로 넓힘. 수량 조정용 PATCH를 CORS에 추가하고 JWT 필터가 OPTIONS와 로그인 경로를 건너뛰게 정리"
          ],
          [
            "결과",
            "2026.11 기준 대여 품목 10종 · 링크 9개를 학생회가 직접 운영. 2026.09 프론트 전체 재디자인"
          ]
        ]
      ]
    ]
  }
];

const AI = {
  title: "AI 포트폴리오 사이트 (jaehun.co.kr)",
  lead: "관리자 입력이 3D 마을과 AI NPC 대화에 반영되고, 방문자가 웹사이트 제작을 의뢰하는 사이트 · 백엔드 FastAPI (Python)",
  meta: "2026.06 ~ 진행 중 · 개인 개발 · 공개·관리자 API 70개 · 순수 로직 pytest 375개",
  links: [
    ["https://jaehun.co.kr"],
    ["https://github.com/toadsam/myPortfolio"]
  ],
  diagram: "agent",
  items: [
    [
      "에이전트 샌드박스",
      [
        [
          "설계",
          "Claude Agent SDK로 직군 에이전트 4개가 산출물 작성. 도구 호출마다 콜백에서 경로를 검사해 **의뢰 폴더 밖 읽기 · 쓰기 거부**. 에이전트는 작업을 검토 대기까지만 바꾸고, 다음 단계는 관리자 승인 함수에서만 진행"
        ],
        [
          "발견",
          "권한 모드를 바꾸면 콜백이 **오류 없이 건너뛰어지고**, 허용 도구 목록에 넣은 도구는 콜백 전에 승인됨. 권한 모드 · 허용 도구 · 설정 파일 세 설정을 한 묶음으로 고정하고 테스트로 확인"
        ],
        [
          "문제",
          "프롬프트를 한 번만 넘기는 방식으로 쓰자 SDK가 입력 채널을 닫음. 권한 승인 응답이 그 채널로 돌아가야 해서 에이전트가 4분 가까이 일하고도 파일 0개. 채널을 끝까지 여는 클라이언트로 바꾼 뒤 **산출물 6개** 생성 확인"
        ]
      ]
    ],
    [
      "공개 쓰기 경로와 모델 출력",
      [
        [
          "설계",
          "외부 사용자가 쓰는 경로는 제작 의뢰 1개. 허니팟과 **AI 호출과 분리한 전용 요청 제한**. 진행 조회는 접근 토큰으로만, 응답에 연락처 미포함. 모델이 낸 견적은 규칙 기반 기준의 **0.6~1.8배**로 제한하고 호출 실패 시 규칙 응답"
        ]
      ]
    ]
  ]
};

const V = VARIANT
  ? (await import(`./career-variants/${VARIANT}.mjs`)).default({
      SUMMARY,
      SKILLS,
      PROJECTS,
      AI
    })
  : {};
const DOC = {
  SUBTITLE: V.SUBTITLE ?? "개발 경력기술서 · Backend",
  SUMMARY: V.SUMMARY ?? SUMMARY,
  SKILLS: V.SKILLS ?? SKILLS,
  PROJECTS: V.PROJECTS ?? PROJECTS,
  AI: V.AI === undefined ? AI : V.AI,
  TAIL_EXTRA: V.TAIL_EXTRA ?? []
};
const OUT_NAME = `${V.OUT_BASE ?? "정재훈_개발경력기술서"}${SUFFIX}.pdf`;
const OUT = join(root, "resume", OUT_NAME);

// ── 그림 ─────────────────────────────────────────────────────────────────────
// 득근득근 구성도. 노드·숫자·라벨은 richContent/data.ts 의 "System Architecture"
// (Controller 28 · Service 25)를 따르고, 엔티티 수는 저장소에서 다시 센 값(@Entity 32)이다.
// 종이가 흑백이라 강조는 굵은 테두리 하나(Spring Boot)뿐이다.

function box(x, y, w, h, title, note, {bold = false, dashed = false} = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#fff" stroke="#111" stroke-width="${
    bold ? 1.8 : 0.9
  }"${dashed ? ' stroke-dasharray="3 2"' : ""} />
  <text x="${x + w / 2}" y="${
    y + (note ? h / 2 - 2 : h / 2 + 3.5)
  }" text-anchor="middle" font-size="9.5" font-weight="700">${esc(
    title
  )}</text>${
    note
      ? `\n  <text x="${x + w / 2}" y="${
          y + h / 2 + 10
        }" text-anchor="middle" font-size="7.6" fill="#555">${esc(note)}</text>`
      : ""
  }`;
}

const arrow = (x1, y1, x2, y2, label, lx, ly) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111" stroke-width="0.9" marker-end="url(#ah)" />
  <text x="${lx}" y="${ly}" text-anchor="middle" font-size="7.4" fill="#555">${esc(
    label
  )}</text>`;

const DIAGRAMS = {
  muscleup: `<figure class="diagram">
<svg viewBox="0 0 640 118" xmlns="http://www.w3.org/2000/svg" font-family="Pretendard, 'Malgun Gothic', sans-serif">
  <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#111" /></marker></defs>
  ${box(4, 34, 118, 50, "React SPA", "401 → refresh → 재요청")}
  ${box(214, 6, 190, 46, "Spring Boot (REST)", "Controller 28 · Service 25", {
    bold: true
  })}
  ${box(214, 68, 190, 44, "Socket.IO 서버", "위치 · 채팅만 분리")}
  ${box(496, 2, 140, 34, "PostgreSQL", "JPA 엔티티 32")}
  ${box(496, 42, 140, 32, "AWS S3", "이미지", {dashed: true})}
  ${box(496, 80, 140, 32, "OpenAI", "인바디 분석 · 상담", {dashed: true})}
  ${arrow(122, 50, 212, 30, "HTTP / REST", 166, 32)}
  ${arrow(122, 70, 212, 90, "WebSocket", 166, 94)}
  ${arrow(404, 22, 494, 19, "JPA", 449, 14)}
  ${arrow(404, 34, 494, 56, "", 0, 0)}
  ${arrow(404, 44, 494, 94, "", 0, 0)}
</svg>
<figcaption>위치 · 채팅처럼 자주 바뀌는 상태만 Socket.IO로 분리, 나머지는 REST. 점선은 외부 서비스</figcaption>
</figure>`,
  // 근거: backend/app/agents/ — 에이전트 실행은 작업을 review 까지만 올리고,
  // 단계를 넘기는 건 관리자 라우트가 부르는 gate.apply_gate() 하나다.
  agent: `<figure class="diagram">
<svg viewBox="0 0 640 96" xmlns="http://www.w3.org/2000/svg" font-family="Pretendard, 'Malgun Gothic', sans-serif">
  <defs><marker id="ah2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#111" /></marker></defs>
  ${box(4, 4, 150, 40, "에이전트 실행", "Claude Agent SDK")}
  ${box(244, 4, 170, 40, "can_use_tool 콜백", "도구 호출마다 경로 검사", {
    bold: true
  })}
  ${box(496, 4, 140, 40, "의뢰별 작업 폴더", "그 밖의 경로는 거부")}
  ${box(4, 54, 150, 38, "작업 상태: 검토 대기", "에이전트 권한 범위")}
  ${box(244, 54, 170, 38, "관리자 게이트 API", "관리자 승인", {bold: true})}
  ${box(496, 54, 140, 38, "gate.apply_gate()", "순수 함수 · 테스트 있음")}
  ${arrow(154, 24, 242, 24, "도구 호출", 198, 18).replaceAll("#ah", "#ah2")}
  ${arrow(414, 24, 494, 24, "허용", 454, 18).replaceAll("#ah", "#ah2")}
  ${arrow(154, 73, 242, 73, "결과 제출", 198, 67).replaceAll("#ah", "#ah2")}
  ${arrow(414, 73, 494, 73, "다음 단계", 454, 67).replaceAll("#ah", "#ah2")}
</svg>
<figcaption>도구 호출은 콜백에서 검사, 단계 진행은 관리자 승인 후에만 가능</figcaption>
</figure>`
};

// ── 조각 ─────────────────────────────────────────────────────────────────────

function renderLinks(links) {
  return links.map(([href, text]) => link(href, text)).join(" · ");
}

function renderCode(code) {
  if (!code) return "";
  const lines = code.lines.map(esc).join("\n");
  return `    <pre class="code"><span>${esc(
    code.filename
  )}</span>${lines}</pre>`;
}

function renderItem([head, rows, code]) {
  const body = rows
    .map(([k, v]) => `    <div><dt>${esc(k)}</dt><dd>${fmt(v)}</dd></div>`)
    .join("\n");
  return `  <section class="item">
    <h4>${esc(head)}</h4>
    <dl>
${body}
    </dl>
${renderCode(code)}
  </section>`;
}

function renderProject(p) {
  return `<article class="proj${p.newPage ? " newpage" : ""}">
  <div class="proj-head">
    <h3>${esc(p.title)}</h3>
    <p class="lead">${esc(p.lead)}</p>
    <p class="meta">${esc(p.meta)}</p>
    ${p.contrib ? `<p class="meta contrib">${esc(p.contrib)}</p>` : ""}
    ${p.stack ? `<p class="meta"><span>기술</span> ${esc(p.stack)}</p>` : ""}
    <p class="meta"><span>링크</span> ${renderLinks(p.links)}</p>
  </div>
${p.diagram ? DIAGRAMS[p.diagram] : ""}
${p.items.map(renderItem).join("\n")}
</article>`;
}

const CSS = `
:root { --ink: #111; --body: #333; --muted: #6b6b6b; --rule: #111; --hair: #cfcfcf; }
@page { size: A4; margin: 15mm 16mm 15mm; }
* { box-sizing: border-box; }
html { font-size: 9.6pt; }
body {
  margin: 0; color: var(--ink);
  font-family: "Pretendard", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif;
  line-height: 1.6; word-break: keep-all; overflow-wrap: anywhere;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
a { color: inherit; text-decoration: none; }
b { font-weight: 700; color: var(--ink); }
p { margin: 0; }

.title { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 7px; border-bottom: 2px solid var(--rule); }
h1 { margin: 0; font-size: 20pt; font-weight: 800; line-height: 1.2; letter-spacing: -0.01em; }
h1 small { margin-left: 8px; font-size: 10.5pt; font-weight: 700; color: var(--body); }
.contact { text-align: right; color: var(--body); font-size: 8.6pt; line-height: 1.5; }

/* 변형이 BANNER 를 주면 머리말 바로 아래에 주소를 크게 싣는다(포트폴리오 제출본용). */
.banner { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 9px; padding: 9px 14px; border: 1.6px solid var(--rule); border-radius: 6px; break-inside: avoid; }
.banner .b-label { font-size: 8.4pt; font-weight: 700; color: var(--muted); }
.banner .b-url { font-size: 17pt; font-weight: 800; line-height: 1.25; letter-spacing: -0.01em; color: var(--ink); }
.banner .b-note { max-width: 46%; color: var(--body); font-size: 8.6pt; line-height: 1.5; text-align: right; }

.summary { margin-top: 8px; color: var(--body); }
.summary p { padding-left: 10px; text-indent: -10px; }
.summary p::before { content: "· "; }

.skills { margin: 8px 0 0; padding: 6px 0; border-top: 1px solid var(--hair); border-bottom: 1px solid var(--hair); }
.skills div { display: grid; grid-template-columns: 92px minmax(0, 1fr); }
.skills dt { font-weight: 700; }
.skills dd { margin: 0; color: var(--body); }

/* 쪽 나눔은 newPage 한 곳만 못박고 나머지는 흐름에 맡긴다. 제목 묶음과 항목 하나는
   쪽 경계에서 갈라지지 않는다. */
.proj { margin-top: 15px; }
.proj.newpage { break-before: page; margin-top: 0; }
.proj-head { break-inside: avoid; break-after: avoid; padding-top: 7px; border-top: 2px solid var(--rule); margin-bottom: 4px; }
.proj h3 { margin: 0; font-size: 12.5pt; font-weight: 800; line-height: 1.4; }
.lead { color: var(--ink); }
.meta { color: var(--muted); font-size: 8.5pt; }
.meta span { display: inline-block; min-width: 26px; color: var(--ink); font-weight: 700; }
.meta a { color: var(--body); }
.meta.contrib { color: var(--ink); font-weight: 700; }

.diagram { margin: 8px 0 2px; break-inside: avoid; }
.diagram svg { display: block; width: 88%; margin: 0 auto; height: auto; }
.diagram figcaption { margin-top: 3px; color: var(--muted); font-size: 8.2pt; text-align: center; }

/* 항목 — 제목 한 줄 + 라벨 행. 라벨 열이 좁아 본문 폭을 거의 안 먹는다. */
.item { margin-top: 7px; break-inside: avoid; }
.item h4 { margin: 0 0 1px; font-size: 10.2pt; font-weight: 800; }
.item dl { margin: 0; }
.item dl div { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 0 8px; }
.item dt { color: var(--muted); font-size: 8.4pt; padding-top: 1.5px; }
.item dd { margin: 0; color: var(--body); }

/* 코드 조각 — 저장소 원문. 흑백이라 옅은 회색 판 하나로만 구분한다. */
.code { margin: 3px 0 0 38px; padding: 5px 9px; background: #f3f3f3; border-left: 2px solid var(--rule); font-family: "JetBrains Mono", "D2Coding", Consolas, monospace; font-size: 8pt; line-height: 1.5; color: var(--ink); white-space: pre-wrap; }
.code span { display: block; color: var(--muted); font-family: "Pretendard", "Malgun Gothic", sans-serif; font-size: 7.8pt; }

.tail { margin-top: 13px; padding-top: 7px; border-top: 2px solid var(--rule); color: var(--body); break-inside: avoid; }
.tail.top { margin-top: 0; padding: 5px 0 6px; border-top: 0; border-bottom: 1px solid var(--hair); }

@media screen {
  html { background: #e9edf2; }
  body { max-width: 210mm; margin: 24px auto; padding: 15mm 16mm; background: #fff; box-shadow: 0 12px 40px rgba(0,0,0,.12); }
}
`;

function renderDocument(phone) {
  const contactLines = [
    `${link(`mailto:${contact.email}`, contact.email)} · ${link(
      `tel:${phone}`,
      phone
    )}`,
    `${link(contact.github)} · ${link("https://jaehun.co.kr/", "jaehun.co.kr")}`
  ];
  const tail = [
    ...certifications.map(
      c =>
        `<b>${esc(c.name)}</b> ${esc(c.date)} · ${esc(c.org)} · ${esc(c.grade)}`
    ),
    "<b>아주대학교</b> 디지털미디어학과 · 인공지능융합전공 복수전공 · 2027.02 졸업 예정",
    ...DOC.TAIL_EXTRA
  ];
  // 변형이 TAIL_TOP 이면 학력 · 자격을 기술 표 바로 아래에 둔다(인턴 심사자는 졸업 시점부터 본다).
  const tailHtml = top => `<section class="tail${top ? " top" : ""}">
${tail.map(t => `  <p>${t}</p>`).join("\n")}
</section>`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<title>${esc(hero.name)} ${esc(DOC.SUBTITLE.split(" · ")[0])}</title>
<style>${CSS}</style>
</head>
<body>
<header class="title">
  <h1>${esc(hero.name)}<small>${esc(DOC.SUBTITLE)}</small></h1>
  <div class="contact">${contactLines
    .map(l => `<div>${l}</div>`)
    .join("")}</div>
</header>
${
  V.BANNER
    ? `<a class="banner" href="${esc(V.BANNER.url)}"><div><div class="b-label">${esc(V.BANNER.label)}</div><div class="b-url">${esc(V.BANNER.text)}</div></div><div class="b-note">${esc(V.BANNER.note)}</div></a>`
    : ""
}
<section class="summary">
${DOC.SUMMARY.map(s => `  <p>${fmt(s)}</p>`).join("\n")}
</section>
<dl class="skills">
${DOC.SKILLS.map(
  ([k, v]) => `  <div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`
).join("\n")}
</dl>
${V.TAIL_TOP ? tailHtml(true) : ""}
${DOC.PROJECTS.map(renderProject).join("\n")}
${DOC.AI ? renderProject(DOC.AI) : ""}
${V.TAIL_TOP ? "" : tailHtml(false)}
</body>
</html>
`;
}

// ── 실행 ─────────────────────────────────────────────────────────────────────

const md = await readFile(SRC_MD, "utf8");
// 2026-10-09: 번호는 원고 md 에서 빠지고 gitignore 된 resume/phone.local.txt 로 옮겼다.
const localPhone = await readFile(join(root, "resume/phone.local.txt"), "utf8").catch(() => "");
const phone =
  localPhone.match(/([0-9][0-9-]{8,})/)?.[1] ?? md.match(/^Phone:\s*([0-9-]+)/m)?.[1];
if (!phone) {
  console.error("원본 md 에서 Phone: 줄을 찾지 못했습니다.");
  process.exit(1);
}

await mkdir(TMP_DIR, {recursive: true});
const html = renderDocument(phone);
const htmlPath = join(TMP_DIR, "career.html");
await writeFile(htmlPath, html, "utf8");
console.log(`HTML: ${htmlPath}`);
if (HTML_ONLY) {
  console.log(`미리보기: ${pathToFileURL(htmlPath).href}`);
  process.exit(0);
}

const {launchChromium} = await import("./e2e/lib.mjs");
const browser = await launchChromium();
try {
  const page = await browser.newPage();
  await page.setContent(html, {waitUntil: "networkidle"});
  await page.emulateMedia({media: "print"});
  const pdf = await page.pdf({
    path: OUT,
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: `<div style="width:100%;padding:0 16mm;display:flex;justify-content:space-between;font-family:'Pretendard','Noto Sans KR','Malgun Gothic',sans-serif;font-size:7.5pt;color:#9aa3b2;">
      <span>${esc(hero.name)} · ${esc(DOC.SUBTITLE.split(" · ")[0])}</span>
      <span><span class="pageNumber"></span> / <span class="totalPages"></span></span>
    </div>`
  });
  // 쪽수는 지원처가 정한 상한이다. 넘으면 조용히 내보내지 않는다.
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? [])
    .length;
  console.log(`생성: resume/${OUT_NAME} (${pages}쪽)`);
  if (pages > MAX_PAGES) {
    console.error(`${MAX_PAGES}쪽을 넘었습니다. 원고를 줄이세요.`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}

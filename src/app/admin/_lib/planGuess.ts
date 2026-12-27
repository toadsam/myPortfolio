/**
 * 계획 한 줄에서 "체크하면 켜질 회로"와 분량을 읽는다.
 *
 * 줄을 쓰는 사람은 회로를 고르지 않는다. 낱말로 추측해 줄 끝 칩에 보여 주고, 틀리면
 * 칩을 눌러 고친다. 추측은 **줄을 만들 때 한 번만** 한다. 나중에 제목을 고쳐도 칩은
 * 그대로다(손으로 고친 값을 글자 하나 고쳤다고 덮으면 안 된다).
 *
 * 규칙은 위에서부터 먼저 맞는 것을 쓴다. 프로젝트 이름이 「배우기」 같은 공부 낱말보다
 * 앞이라, 「득근득근으로 협업 배우기」는 득근득근 건물로 간다.
 */

import {projects} from "@/data/projects";

const SHORT: Record<string, string> = {
  mystock: "MyWave",
  festflow: "AjouFesta",
  "sign-language": "수어링고",
  "village-portfolio": "포트폴리오 마을"
};

export interface CircuitOption {
  id: string;
  label: string;
  /** 켜지는 곳 */
  where: string;
}

export const CIRCUIT_OPTIONS: CircuitOption[] = [
  {id: "none", label: "연결 없음", where: ""},
  {id: "workout", label: "운동", where: "광장"},
  {id: "study", label: "공부", where: "기술 건물"},
  {id: "coding", label: "코딩", where: "광장"},
  ...projects.map(p => ({
    id: `project:${p.id}`,
    label: SHORT[p.id] ?? p.title.split(" (")[0],
    where: "프로젝트 건물"
  }))
];

const LABEL = Object.fromEntries(CIRCUIT_OPTIONS.map(o => [o.id, o.label]));

export function circuitLabel(circuit: string): string {
  return LABEL[circuit] ?? circuit;
}

const RULES: Array<[string, RegExp]> = [
  ["project:muscleup", /득근|muscleup/i],
  ["project:festflow", /ajoufesta|festflow|축제/i],
  ["project:mystock", /mywave|mystock|마이웨이브/i],
  ["project:sign-language", /수어/],
  ["project:ajouchong", /총학/],
  ["project:aclub", /aclub|에이클럽/i],
  ["project:village-portfolio", /포트폴리오|마을/],
  ["coding", /코테|코딩|알고리즘|백준|프로그래머스|문제|구현|리팩/],
  ["workout", /운동|헬스|러닝|식단|스트레칭|산책|등산/],
  ["study", /cs|공부|오답|데이터\s*베이스|db|네트워크|운영체제|강의|정리|배우/i]
];

export function guessCircuit(text: string): string {
  return RULES.find(([, re]) => re.test(text))?.[0] ?? "none";
}

/** 「2시간」「40분」「3문제」(문제당 30분)를 읽고, 없으면 30분. */
export function guessMinutes(text: string): number {
  let m: RegExpMatchArray | null;
  if ((m = text.match(/(\d+)\s*시간/))) return Math.min(+m[1] * 60, 480);
  if ((m = text.match(/(\d+)\s*분/))) return Math.min(Math.max(+m[1], 5), 480);
  if ((m = text.match(/(\d+)\s*문제/))) return Math.min(+m[1] * 30, 480);
  return 30;
}

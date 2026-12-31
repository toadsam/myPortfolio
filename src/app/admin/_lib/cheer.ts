/**
 * 체크했을 때 마을 식구가 하는 한마디.
 *
 * 회로마다 반응하는 식구가 정해져 있다(운동 = 광장의 루미, 공부 = 기술 멘토 테오,
 * 코딩 = 도장 코치 알고, 프로젝트 = 큐레이터 픽셀). 코딩 분량이 실제로 켜는 곳은 광장이다. 이름은 `npcRoster.ts` 의 것과 같다.
 * 문장은 여기 적어 둔 것에서 고른다. 모델을 부르지 않으므로 체크한 순간 바로 뜬다.
 * 그날 첫 체크와 마지막 체크(다 끝냄)는 문장이 다르다.
 */

export type Cheer = {name: string; line: string};

const WHO: Record<string, {name: string; place: string}> = {
  workout: {name: "루미", place: "광장"},
  study: {name: "테오", place: "기술 건물"},
  coding: {name: "알고", place: "광장"},
  project: {name: "픽셀", place: "프로젝트 건물"},
  none: {name: "루미", place: "광장"}
};

/** 이름 뒤 조사. 받침이 있으면 「이」, 없으면 「가」. */
function subject(name: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  const hasFinal = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${name}${hasFinal ? "이" : "가"}`;
}

const LINES: ((who: string, place: string, minutes: number) => string)[] = [
  who => `${who} 기뻐하고 있어요`,
  (who, place) => `${who} ${place}에 불을 하나 더 켰어요`,
  who => `${who} 손뼉을 치고 있어요`,
  (who, place, m) =>
    m ? `${who} ${m}분을 ${place}에 적어 뒀어요` : `${who} 고개를 끄덕여요`,
  who => `${who} 마을 사람들에게 자랑하러 갔어요`
];

export function cheerFor(
  circuit: string,
  minutes: number,
  doneCount: number,
  total: number
): Cheer {
  const key = circuit.startsWith("project:") ? "project" : circuit;
  const {name, place} = WHO[key] ?? WHO.none;
  const who = subject(name);
  if (total > 0 && doneCount >= total)
    return {
      name,
      line: `오늘 할 일을 다 끝냈어요. ${who} 마을에 종을 울렸어요`
    };
  if (doneCount === 1)
    return {name, line: `오늘 첫 체크예요. ${who} 반가워하고 있어요`};
  // 마을에 연결되지 않은 줄은 분량이 없다. 그래도 한마디는 한다.
  if (circuit === "none") return {name, line: `${who} 고개를 끄덕여요`};
  const pick = LINES[(doneCount + minutes) % LINES.length];
  return {name, line: pick(who, place, minutes)};
}

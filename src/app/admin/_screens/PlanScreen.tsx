"use client";

/**
 * 계획 페이지 — 날짜 한 장에 할 일을 줄로 적고, 아래에 그날 일기를 쓴다 (2026-12-28).
 *
 * 본인이 노션에 쓰던 방식(날짜 제목 · 체크리스트)을 그대로 옮긴 화면이다. 회로를 먼저
 * 고르고 지시서를 넣던 배전반과 순서가 반대다: 글을 먼저 쓰고, 회로는 낱말로 추측해
 * 줄 끝 칩에 붙인다(`_lib/planGuess.ts`). 저장 구조는 그대로 `PlanItem` 이라 체크하면
 * 서버가 그날 기록의 한 칸에 분량을 더하고(`plan_service._apply`), 같은 분량을 부모가
 * 폼에 더해 머리의 지도가 바로 밝아진다.
 *
 * - 맨 아래 빈 줄은 서버에 없는 초안이다(제목이 빈 지시서는 서버가 받지 않는다).
 *   Enter 나 포커스를 떼는 순간 지시서가 된다.
 * - 줄 순서는 만든 순서(id)다. 서버는 완료된 줄을 뒤로 보내지만, 체크할 때마다 줄이
 *   자리를 옮기면 적어 둔 순서가 흐트러진다.
 * - 일기는 `/admin/diary` 로만 오간다. 「오늘 한 줄」(`memo`)은 NPC 가 손님에게 말하는
 *   공개 칸이라 일기를 거기에 넣으면 안 된다. 쓰다 멈추면 0.8초 뒤 저장한다.
 * - 기분은 그날 기록 폼의 칸이라 아래 「보내기」를 눌러야 저장된다.
 */

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {fetchDiary, fetchPlanItems, saveDiary} from "@/lib/liveApi";
import type {ActivityInput, PlanItem} from "@/types/live";
import {addDays} from "../_lib/activity";
import {cheerFor, type Cheer} from "../_lib/cheer";
import {floatText, sparksAt} from "../_lib/fx";
import {moodOptions} from "../_lib/options";
import {
  CIRCUIT_OPTIONS,
  circuitLabel,
  guessCircuit,
  guessMinutes
} from "../_lib/planGuess";
import {buzz, sfx} from "../_lib/sfx";
import type {PlanItemsApi} from "../_lib/usePlanItems";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const MINUTES = [15, 30, 45, 60, 90, 120];

function fit(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

function chipText(circuit: string, minutes: number) {
  return circuit === "none"
    ? "마을 연결 없음"
    : `${circuitLabel(circuit)} · ${minutes}분`;
}

export function PlanScreen({
  date,
  isToday,
  enabled,
  plan,
  form,
  updateForm,
  onOrderApplied
}: {
  date: string;
  isToday: boolean;
  enabled: boolean;
  plan: PlanItemsApi;
  form: ActivityInput;
  updateForm: (patch: Partial<ActivityInput>) => void;
  onOrderApplied: (item: PlanItem, delta: number) => void;
}) {
  const items = useMemo(
    () => [...plan.items].sort((a, b) => a.id - b.id),
    [plan.items]
  );
  const [titles, setTitles] = useState<Record<number, string>>({});
  const [draft, setDraft] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [left, setLeft] = useState<PlanItem[]>([]);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const creating = useRef(false);

  /** 체크하면 마을 식구가 하는 한마디. 체크한 그 줄 아래에 뜨고 6초 뒤에 사라진다. */
  const [cheer, setCheer] = useState<(Cheer & {itemId: number}) | null>(null);
  const cheerTimer = useRef(0);
  function showCheer(next: (Cheer & {itemId: number}) | null) {
    window.clearTimeout(cheerTimer.current);
    setCheer(next);
    if (next)
      cheerTimer.current = window.setTimeout(() => setCheer(null), 6000);
  }
  useEffect(() => () => window.clearTimeout(cheerTimer.current), []);

  const done = items.filter(i => i.done).length;
  const status =
    !items.length || !done
      ? {cls: "", text: "시작 전"}
      : done === items.length
      ? {cls: " is-done", text: "완료"}
      : {cls: " is-doing", text: "진행 중"};
  const [y, m, d] = date.split("-").map(Number);
  const weekday = WEEKDAY[new Date(y, m - 1, d).getDay()];

  useEffect(() => {
    setTitles({});
    setDraft("");
    setOpenId(null);
    setCheer(null);
  }, [date]);

  /* ── 전날 못 끝낸 일 ── */
  useEffect(() => {
    setLeft([]);
    if (!enabled) return;
    let alive = true;
    fetchPlanItems(addDays(date, -1))
      .then(list => {
        if (alive) setLeft(list.filter(i => !i.done));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [date, enabled]);

  async function pullLeft() {
    const moving = left;
    setLeft([]);
    sfx.fuse();
    for (const item of moving) await plan.pull(item);
  }

  /* ── 줄 ── */
  async function addDraft(keepFocus: boolean) {
    const title = draft.trim();
    if (!title || creating.current) return;
    creating.current = true;
    setDraft("");
    const circuit = guessCircuit(title);
    await plan.create({
      title: title.slice(0, 200),
      circuit,
      minutes: circuit === "none" ? 0 : guessMinutes(title),
      due_label: null
    });
    creating.current = false;
    sfx.tick(0.4);
    if (keepFocus) draftRef.current?.focus();
  }

  function commitTitle(item: PlanItem) {
    const next = titles[item.id];
    if (next === undefined) return;
    const title = next.trim();
    setTitles(t => {
      const rest = {...t};
      delete rest[item.id];
      return rest;
    });
    if (title && title !== item.title)
      void plan.patch(item, {title: title.slice(0, 200)});
  }

  function focusRow(index: number) {
    const rows =
      listRef.current?.querySelectorAll<HTMLTextAreaElement>(
        "textarea[data-row]"
      );
    const el = rows?.[index];
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    } else draftRef.current?.focus();
  }

  function toggle(item: PlanItem, el: HTMLElement) {
    if (!item.done) {
      sparksAt(el, 10, "#4f46e5");
      sfx.fuse();
      buzz([10, 30, 10]);
    } else sfx.tick(0.2);
    setOpenId(null);
    void plan.toggle(item).then(saved => {
      if (!saved) return;
      const minutes = saved.circuit === "none" ? 0 : saved.minutes;
      onOrderApplied(saved, saved.done ? minutes : -minutes);
      if (saved.done) {
        // 이 줄까지 센 완료 수. plan.items 는 아직 갱신 전일 수 있어 직접 센다.
        const doneNow =
          items.filter(i => i.done && i.id !== saved.id).length + 1;
        showCheer({
          ...cheerFor(saved.circuit, minutes, doneNow, items.length),
          itemId: saved.id
        });
      } else showCheer(null);
      if (minutes)
        floatText(
          el,
          `${circuitLabel(saved.circuit)} ${saved.done ? "+" : "−"}${minutes}분`
        );
    });
  }

  /* ── 일기 ── */
  const [diary, setDiary] = useState("");
  const [diaryState, setDiaryState] = useState<
    "idle" | "saving" | "saved" | "fail"
  >("idle");
  const diaryRef = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<{date: string; text: string; timer: number} | null>(
    null
  );

  const flushDiary = useCallback(() => {
    const job = pending.current;
    if (!job) return;
    window.clearTimeout(job.timer);
    pending.current = null;
    setDiaryState("saving");
    saveDiary(job.date, job.text)
      .then(() => setDiaryState("saved"))
      .catch(() => setDiaryState("fail"));
  }, []);

  useEffect(() => {
    setDiary("");
    setDiaryState("idle");
    if (!enabled) return;
    let alive = true;
    fetchDiary(date)
      .then(entry => {
        if (alive && !pending.current) setDiary(entry.text);
      })
      .catch(() => undefined);
    // 날짜를 넘기거나 화면을 떠날 때, 아직 안 보낸 글을 그 날짜로 마저 저장한다
    return () => {
      alive = false;
      flushDiary();
    };
  }, [date, enabled, flushDiary]);

  useEffect(() => fit(diaryRef.current), [diary]);

  function writeDiary(text: string) {
    setDiary(text);
    setDiaryState("idle");
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = {
      date,
      text,
      timer: window.setTimeout(flushDiary, 800)
    };
  }

  const draftCircuit = guessCircuit(draft);

  return (
    <section className="pl-page">
      <header className="pl-head">
        <h1 className="pl-title">
          {`${y}.${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")}`}
          <small>
            {weekday}요일{isToday ? " · 오늘" : ""}
          </small>
        </h1>
        <div className="pl-props">
          <span className={`pl-pill${status.cls}`}>{status.text}</span>
          <span className="pl-meter" aria-hidden="true">
            <i
              style={{
                width: `${items.length ? (done / items.length) * 100 : 0}%`
              }}
            />
          </span>
          <span className="pl-count">
            {done} / {items.length}
          </span>
        </div>
      </header>

      <h2 className="pl-h">할 일</h2>
      <ul className="pl-list" ref={listRef}>
        {items.map((item, index) => {
          const open = openId === item.id;
          return (
            <li
              className={`pl-row${item.done ? " is-done" : ""}`}
              key={item.id}
            >
              <button
                aria-checked={item.done}
                aria-label={`${item.title} 완료`}
                className="pl-cb"
                onClick={e => toggle(item, e.currentTarget)}
                role="checkbox"
                type="button"
              >
                <svg aria-hidden="true" viewBox="0 0 16 16">
                  <path d="M3 8.5l3.2 3.2L13 4.8" />
                </svg>
              </button>
              <textarea
                aria-label="할 일"
                className="pl-tx"
                data-row
                id={`plan-row-${item.id}`}
                onBlur={() => commitTitle(item)}
                onChange={e => {
                  setTitles(t => ({...t, [item.id]: e.target.value}));
                  fit(e.currentTarget);
                }}
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitTitle(item);
                    draftRef.current?.focus();
                  } else if (e.key === "Backspace" && !e.currentTarget.value) {
                    e.preventDefault();
                    void plan.remove(item);
                    focusRow(index - 1);
                  }
                }}
                ref={fit}
                rows={1}
                value={titles[item.id] ?? item.title}
              />
              <button
                aria-expanded={open}
                className={`pl-chip${
                  item.circuit === "none" ? " is-none" : ""
                }`}
                onClick={() => {
                  sfx.tick(0.3);
                  setOpenId(open ? null : item.id);
                }}
                type="button"
              >
                {chipText(item.circuit, item.minutes)}
              </button>
              {cheer && cheer.itemId === item.id ? (
                <p className="pl-cheer" role="status">
                  <b>{cheer.name}</b>
                  {cheer.line}
                </p>
              ) : null}
              {open ? (
                <div className="pl-pick">
                  {item.done ? (
                    <p className="pl-note">
                      끝낸 일은 체크를 풀어야 건물과 분량을 바꿀 수 있어요.
                    </p>
                  ) : (
                    <>
                      <p className="pl-pick-h">체크하면 켜질 곳</p>
                      <div className="pl-opts">
                        {CIRCUIT_OPTIONS.map(option => (
                          <button
                            aria-pressed={option.id === item.circuit}
                            className="pl-opt"
                            key={option.id}
                            onClick={() => {
                              sfx.tick(0.4);
                              void plan.patch(item, {
                                circuit: option.id,
                                minutes:
                                  option.id === "none"
                                    ? 0
                                    : item.minutes || guessMinutes(item.title)
                              });
                            }}
                            title={option.where}
                            type="button"
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                      {item.circuit === "none" ? null : (
                        <>
                          <p className="pl-pick-h">분량</p>
                          <div className="pl-opts">
                            {MINUTES.map(min => (
                              <button
                                aria-pressed={min === item.minutes}
                                className="pl-opt is-num"
                                key={min}
                                onClick={() => {
                                  sfx.tick(0.4);
                                  void plan.patch(item, {minutes: min});
                                }}
                                type="button"
                              >
                                {min}분
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  )}
                  <div className="pl-pick-foot">
                    {item.done ? null : (
                      <button
                        className="pl-link"
                        onClick={() => {
                          setOpenId(null);
                          void plan.defer(item);
                        }}
                        type="button"
                      >
                        내일로 넘기기
                      </button>
                    )}
                    <button
                      className="pl-link is-danger"
                      onClick={() => {
                        setOpenId(null);
                        void plan.remove(item);
                      }}
                      type="button"
                    >
                      지우기
                    </button>
                    <button
                      className="pl-link"
                      onClick={() => setOpenId(null)}
                      type="button"
                    >
                      닫기
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
        <li className="pl-row is-draft">
          <span aria-hidden="true" className="pl-cb is-ghost" />
          <textarea
            aria-label="새 할 일"
            className="pl-tx"
            id="plan-draft"
            onBlur={() => void addDraft(false)}
            onChange={e => {
              setDraft(e.target.value);
              fit(e.currentTarget);
            }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                void addDraft(true);
              } else if (e.key === "Backspace" && !draft && items.length) {
                e.preventDefault();
                focusRow(items.length - 1);
              }
            }}
            placeholder={items.length ? "할 일" : "오늘 할 일을 적어 보세요"}
            ref={draftRef}
            rows={1}
            value={draft}
          />
          {draft.trim() ? (
            <span
              className={`pl-chip is-preview${
                draftCircuit === "none" ? " is-none" : ""
              }`}
            >
              {chipText(draftCircuit, guessMinutes(draft))}
            </span>
          ) : null}
        </li>
      </ul>
      <p className="pl-note">
        Enter 로 다음 줄, 빈 줄에서 Backspace 로 지우기. 줄 끝의 칩을 누르면
        켜질 건물과 분량을 고칩니다.
      </p>
      {left.length ? (
        <button
          className="pl-carry"
          onClick={() => void pullLeft()}
          type="button"
        >
          전날 못 끝낸 일 {left.length}개 가져오기
        </button>
      ) : null}
      {plan.later.length ? (
        <p className="pl-note">내일로 넘긴 일 {plan.later.length}개</p>
      ) : null}
      {plan.error ? <p className="ab-err">{plan.error}</p> : null}

      <h2 className="pl-h is-gap">일기</h2>
      <div className="pl-moods" role="group" aria-label="오늘 기분">
        {moodOptions.map(option => (
          <button
            aria-pressed={form.mood === option.value}
            className="pl-opt"
            key={option.value}
            onClick={() => {
              sfx.tick(0.4);
              updateForm({mood: option.value});
            }}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
      <textarea
        aria-label="일기"
        className="pl-diary"
        id="plan-diary"
        onBlur={flushDiary}
        onChange={e => writeDiary(e.target.value)}
        placeholder="오늘 하루를 적어 보세요."
        ref={diaryRef}
        value={diary}
      />
      <div className="pl-foot">
        <span>
          일기는 쓰는 대로 저장되고 이 화면에서만 보입니다. 기분은 아래 버튼으로
          보낼 때 저장됩니다.
        </span>
        <span aria-live="polite">
          {diaryState === "saving"
            ? "저장 중"
            : diaryState === "saved"
            ? "저장됨"
            : diaryState === "fail"
            ? "저장 못 함"
            : `${diary.length}자`}
        </span>
      </div>
    </section>
  );
}

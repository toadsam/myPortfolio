"use client";

/**
 * 방문 띠 — 지도 바로 아래 한 줄. 오늘 누가 다녀갔는지와 휴대폰 알림을 맡는다.
 *
 * 접힌 모습은 한 줄 요약이고, 누르면 최근 방문과 알림 켜기가 펴진다.
 * 요약은 화면이 보이는 동안 1분마다 다시 받는다. 새 방문이 생기면 부모의 `onNews` 로 한 줄 알린다.
 * 휴대폰 알림(앱을 닫아 둔 동안)은 서버가 보내고, 여기서는 이 기기를 등록하거나 끊기만 한다
 * (`_lib/push.ts`). 알림을 눌러 들어오면(`?visits=1` 또는 워커의 메시지) 펴진 채로 시작한다.
 */

import {useCallback, useEffect, useRef, useState} from "react";
import {fetchVisits, sendTestPush} from "@/lib/liveApi";
import type {VisitSummary} from "@/types/live";
import {
  currentState,
  isIos,
  isStandalone,
  turnOff,
  turnOn,
  type PushState
} from "../_lib/push";

const POLL_MS = 60000;

function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

function summaryLine(v: VisitSummary | null): string {
  if (!v) return "방문 기록을 불러오는 중";
  if (!v.recent.length) return "오늘은 아직 방문이 없어요";
  const parts = [`오늘 방문 ${v.visitors}명`];
  if (v.counts.resume) parts.push(`이력서 ${v.counts.resume}`);
  if (v.counts.pdf) parts.push(`PDF ${v.counts.pdf}`);
  if (v.counts.detail) parts.push(`상세 ${v.counts.detail}`);
  if (v.counts.village) parts.push(`마을 ${v.counts.village}`);
  return parts.join(" · ");
}

export function VisitStrip({
  enabled,
  onNews
}: {
  enabled: boolean;
  onNews: (text: string) => void;
}) {
  const [visits, setVisits] = useState<VisitSummary | null>(null);
  const [open, setOpen] = useState(false);
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** 마지막으로 본 가장 새 방문의 시각. 처음 받을 때는 알리지 않는다. */
  const newest = useRef<string | null>(null);

  const load = useCallback(() => {
    fetchVisits()
      .then(next => {
        const top = next.recent[0];
        if (newest.current !== null && top && top.at > newest.current)
          onNews(`방금 누가 ${top.label}`);
        newest.current = top?.at ?? "";
        setVisits(next);
      })
      .catch(() => undefined);
  }, [onNews]);

  useEffect(() => {
    if (!enabled) return;
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled) return;
    currentState()
      .then(setPush)
      .catch(() => setPush(null));
    if (new URLSearchParams(window.location.search).get("visits"))
      setOpen(true);
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "open-visits") {
        setOpen(true);
        load();
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () =>
      navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, [enabled, load]);

  async function run(job: () => Promise<PushState>, done: string) {
    setBusy(true);
    setNote(null);
    try {
      const next = await job();
      setPush(next);
      if (next === "on" || next === "off") setNote(done);
    } catch {
      setNote("잘 안 됐어요. 잠시 뒤에 다시 눌러 주세요");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const result = await sendTestPush();
      setNote(
        result.sent
          ? "시험 알림을 보냈어요. 곧 울려요"
          : "보낼 기기가 없어요. 알림을 다시 켜 주세요"
      );
      if (!result.sent) setPush(await currentState());
    } catch {
      setNote("시험 알림을 보내지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  const pushHelp: Record<PushState, string> = {
    unsupported:
      isIos() && !isStandalone()
        ? "아이폰은 홈 화면에 추가한 앱에서만 알림을 켤 수 있어요. 사파리의 공유 버튼에서 「홈 화면에 추가」를 누른 뒤 그 앱으로 열어 주세요."
        : "이 브라우저는 알림을 받을 수 없어요.",
    "no-server": "서버에 알림 키가 아직 없어요. 키를 넣은 뒤에 켤 수 있어요.",
    blocked:
      "알림이 막혀 있어요. 휴대폰 설정에서 이 앱의 알림을 허용해 주세요.",
    off: "이력서를 열거나 PDF 를 받으면 앱을 닫아 둔 동안에도 휴대폰이 울려요.",
    on: "이 기기로 알림이 와요. 이력서 열기와 PDF 받기만 울립니다."
  };

  return (
    <section className={`vs${open ? " is-open" : ""}`}>
      <button
        aria-expanded={open}
        className="vs-bar"
        onClick={() => setOpen(o => !o)}
        type="button"
      >
        <span
          aria-hidden="true"
          className={`vs-dot${visits?.recent.length ? " is-live" : ""}`}
        />
        <span className="vs-line">{summaryLine(visits)}</span>
        <span className={`vs-bell${push === "on" ? " is-on" : ""}`}>
          {push === "on" ? "알림 켜짐" : "알림 꺼짐"}
        </span>
      </button>

      {open ? (
        <div className="vs-body">
          {visits?.recent.length ? (
            <ul className="vs-list">
              {visits.recent.slice(0, 12).map((row, i) => (
                <li key={`${row.at}-${i}`}>
                  <time>{clock(row.at)}</time>
                  <span className={`vs-kind is-${row.kind}`}>{row.label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="vs-empty">
              이력서, 프로젝트 상세, 마을에 누가 들어오면 여기에 시각과 함께
              쌓여요.
            </p>
          )}

          <div className="vs-push">
            <p>{push ? pushHelp[push] : "알림 상태를 확인하는 중"}</p>
            <div className="vs-acts">
              {push === "off" ? (
                <button
                  className="is-main"
                  disabled={busy}
                  onClick={() => void run(turnOn, "알림을 켰어요")}
                  type="button"
                >
                  알림 켜기
                </button>
              ) : null}
              {push === "on" ? (
                <>
                  <button
                    disabled={busy}
                    onClick={() => void test()}
                    type="button"
                  >
                    시험 알림 보내기
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void run(turnOff, "알림을 껐어요")}
                    type="button"
                  >
                    끄기
                  </button>
                </>
              ) : null}
            </div>
            {note ? (
              <p className="vs-note" role="status">
                {note}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

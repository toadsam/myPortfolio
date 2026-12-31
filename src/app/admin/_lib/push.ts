/**
 * 방문 알림 켜고 끄기 — 브라우저 쪽.
 *
 * 순서: 서비스 워커(`/admin-sw.js`, 범위 `/admin`) 등록 → 알림 허용 받기 → 푸시 구독 → 서버에 등록.
 * 아이폰은 홈 화면에 설치한 앱에서만 `PushManager` 가 있다. 사파리 탭에서는 `supported()` 가 false 다.
 */

import {fetchPushStatus, subscribePush, unsubscribePush} from "@/lib/liveApi";

const SW_URL = "/admin-sw.js";
const SW_SCOPE = "/admin";

export type PushState =
  | "unsupported" // 이 브라우저는 못 한다(아이폰 사파리 탭 포함)
  | "no-server" // 서버에 키가 없다
  | "blocked" // 사용자가 알림을 막아 뒀다
  | "off"
  | "on";

export function supported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** 홈 화면에 설치한 앱으로 열려 있나 */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & {standalone?: boolean}).standalone === true
  );
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function b64(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  let s = "";
  for (const byte of new Uint8Array(buffer)) s += String.fromCharCode(byte);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register(SW_URL, {
    scope: SW_SCOPE
  });
  if (reg.active) return reg;
  // 막 설치한 워커가 켜질 때까지 기다린다. 켜지기 전에 구독하면 실패한다.
  await new Promise<void>(resolve => {
    const worker = reg.installing ?? reg.waiting;
    if (!worker) return resolve();
    const timer = window.setTimeout(resolve, 5000);
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") {
        window.clearTimeout(timer);
        resolve();
      }
    });
  });
  return reg;
}

export async function currentState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  const server = await fetchPushStatus();
  if (!server.enabled) return "no-server";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

export async function turnOn(): Promise<PushState> {
  if (!supported()) return "unsupported";
  const server = await fetchPushStatus();
  if (!server.enabled) return "no-server";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "blocked";
  const reg = await registration();
  const existing = await reg.pushManager.getSubscription();
  // 서버 키가 바뀌었으면 옛 구독으로는 받지 못한다. 지우고 새로 만든다.
  if (existing) await existing.unsubscribe().catch(() => undefined);
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(server.public_key)
  });
  await subscribePush({
    endpoint: sub.endpoint,
    p256dh: b64(sub.getKey("p256dh")),
    auth: b64(sub.getKey("auth")),
    label: navigator.userAgent.slice(0, 100)
  });
  return "on";
}

export async function turnOff(): Promise<PushState> {
  if (!supported()) return "unsupported";
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await unsubscribePush(sub.endpoint).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
  }
  return "off";
}

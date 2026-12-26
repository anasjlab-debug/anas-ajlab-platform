"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { detectPlatform, dismissedRecently, type Platform } from "@/lib/pwa";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const KEY = "install-dismissed";
let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// Registered when the script loads: the browser may fire this before React has hydrated.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallPromptEvent; emit(); });
  window.addEventListener("appinstalled", () => { deferred = null; installed = true; emit(); });
  window.addEventListener("online", emit);
  window.addEventListener("offline", emit);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function stored() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

type Snapshot = `${Platform | "server"}|${"installed" | "browser"}|${"prompt" | "manual"}|${"quiet" | "offer"}|${"online" | "offline"}`;

function snapshot(): Snapshot {
  const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints);
  return `${platform}|${installed || standalone() ? "installed" : "browser"}|${deferred ? "prompt" : "manual"}|${dismissedRecently(stored()) ? "quiet" : "offer"}|${navigator.onLine ? "online" : "offline"}`;
}

function useInstall() {
  const [platform, mode, how, offer, network] = useSyncExternalStore(subscribe, snapshot, (): Snapshot => "server|browser|manual|quiet|online").split("|");
  const install = async () => {
    const event = deferred;
    if (!event) return;
    deferred = null; // the browser allows each event to be used once
    await event.prompt();
    await event.userChoice.catch(() => null);
    emit();
  };
  return { platform, installed: mode === "installed", canPrompt: how === "prompt", offer: offer === "offer", offline: network === "offline", ready: platform !== "server", install };
}

/** Site-wide: the offline notice, and a dismissible install invitation where installing is possible. */
export function PwaStatus() {
  const { platform, installed: isInstalled, canPrompt, offer, offline, install } = useInstall();
  const path = usePathname();
  const [closed, setClosed] = useState(false);
  if (offline) return <p className="offline-strip no-print" role="status">لا يوجد اتصال. ما تراه قد لا يكون محدَّثًا.</p>;
  // Never over a chapter being read, sign-in forms or the Studio.
  const busy = /^\/(install|auth|studio)(\/|$)/.test(path) || /\/chapters?\//.test(path);
  if (isInstalled || closed || !offer || busy || !(canPrompt || platform === "ios")) return null;

  const dismiss = () => {
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* private mode: hidden until reload */ }
    setClosed(true);
  };

  return (
    <aside className="install-banner no-print" aria-label="تثبيت التطبيق">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny brand mark */}
      <img src="/icons/icon-192.png" alt="" width={48} height={48} />
      <p className="flex-1 text-sm">اقرأ من شاشتك الرئيسية كتطبيق.</p>
      {canPrompt
        ? <button type="button" className="btn btn-solid btn-sm" onClick={install}>ثبّت</button>
        : <Link href="/install" className="btn btn-solid btn-sm">كيف؟</Link>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss} aria-label="إغلاق"><X size={16} aria-hidden /></button>
    </aside>
  );
}

const STEPS: Record<"ios" | "android", { title: string; steps: string[] }> = {
  ios: { title: "آيفون وآيباد", steps: ["افتح الموقع في Safari.", "اضغط زر المشاركة (المربع ذو السهم إلى الأعلى).", "اختر «إضافة إلى الشاشة الرئيسية».", "اضغط «إضافة»، ثم افتح المنصة من أيقونتها."] },
  android: { title: "أندرويد", steps: ["افتح الموقع في Chrome.", "اضغط قائمة النقاط الثلاث.", "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».", "أكّد التثبيت."] },
};

export function InstallGuide() {
  const { platform, installed: isInstalled, canPrompt, ready, install } = useInstall();
  const order = platform === "ios" ? (["ios", "android"] as const) : (["android", "ios"] as const);
  return (
    <div className="space-y-6">
      {ready && isInstalled && <p className="panel text-ok">التطبيق مثبّت على هذا الجهاز.</p>}
      {canPrompt && !isInstalled && <button type="button" className="btn btn-solid" onClick={install}>ثبّت التطبيق الآن</button>}
      {order.map((key) => (
        <section key={key} className="panel">
          <h2 className="font-title text-2xl text-gold mb-2">{STEPS[key].title}</h2>
          <ol className="list-decimal ps-5 space-y-1">{STEPS[key].steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
      ))}
      <p className="text-muted text-sm">قد تحتاج إلى تسجيل الدخول مرة أخرى داخل التطبيق المثبّت. القراءة تتطلب اتصالًا بالإنترنت.</p>
    </div>
  );
}

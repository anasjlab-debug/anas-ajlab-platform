"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { detectPlatform, dismissedRecently, guideFor, type Guide } from "@/lib/pwa";

type InstallPromptEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
/** "accepted" only means the reader agreed; "installed" is set when the browser itself confirms. */
type Status = "idle" | "asking" | "accepted" | "dismissed" | "failed" | "installed";

const KEY = "install-dismissed";
let deferred: InstallPromptEvent | null = null;
let status: Status = "idle";
const listeners = new Set<() => void>();
const set = (next: Status) => { status = next; listeners.forEach((l) => l()); };

// Registered when the script loads: the browser may fire this before React has hydrated.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallPromptEvent; set("idle"); });
  window.addEventListener("appinstalled", () => { deferred = null; set("installed"); });
  window.addEventListener("online", () => listeners.forEach((l) => l()));
  window.addEventListener("offline", () => listeners.forEach((l) => l()));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", listener);
  return () => { listeners.delete(listener); media.removeEventListener("change", listener); };
}

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

async function install() {
  const event = deferred;
  if (!event) return;
  deferred = null; // the browser allows each event to be used once
  set("asking");
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if ((status as Status) !== "installed") set(outcome);
  } catch {
    set("failed");
  }
}

function useInstall() {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const current = useSyncExternalStore(subscribe, () => status, (): Status => "idle");
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const inApp = useSyncExternalStore(subscribe, standalone, () => false);
  const guide = useSyncExternalStore(subscribe, () => guideFor(navigator.userAgent, navigator.maxTouchPoints), (): Guide => "desktop");
  const ios = useSyncExternalStore(subscribe, () => detectPlatform(navigator.userAgent, navigator.maxTouchPoints) === "ios", () => false);
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
  return { ready, status: current, canPrompt, standalone: inApp, guide, ios, offline };
}

function recentlyDismissed() {
  try { return dismissedRecently(localStorage.getItem(KEY)); } catch { return false; }
}

/** Site-wide: the offline notice, and the single install invitation (never on /install, sign-in, Studio or chapters). */
export function PwaStatus() {
  const { ready, status: current, canPrompt, standalone: inApp, ios, guide, offline } = useInstall();
  const path = usePathname();
  const [closed, setClosed] = useState(false);
  const busy = /^\/(install|auth|studio)(\/|$)/.test(path) || /\/chapters?\//.test(path);
  const offerable = canPrompt || (ios && guide !== "inapp");
  if (offline) return <p className="offline-strip no-print" role="status">لا يوجد اتصال. ما تراه قد لا يكون محدَّثًا.</p>;
  if (!ready || inApp || closed || busy || current !== "idle" || !offerable || recentlyDismissed()) return null;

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

const GUIDES: Record<Guide, { title: string; steps: string[] }> = {
  "ios-safari": { title: "آيفون وآيباد (Safari)", steps: ["اضغط زر المشاركة (المربع ذو السهم إلى الأعلى). قد تجده داخل قائمة «⋯».", "اختر «إضافة إلى الشاشة الرئيسية».", "اضغط «إضافة»، ثم افتح المنصة من أيقونتها."] },
  "ios-other": { title: "آيفون وآيباد (متصفح غير Safari)", steps: ["افتح قائمة المشاركة في متصفحك وابحث عن «إضافة إلى الشاشة الرئيسية».", "إن لم تجده، انسخ رابط الصفحة وافتحه في Safari.", "في Safari: المشاركة، ثم «إضافة إلى الشاشة الرئيسية»، ثم «إضافة»."] },
  android: { title: "أندرويد", steps: ["افتح قائمة المتصفح (⋮ أو ☰).", "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».", "أكّد التثبيت."] },
  desktop: { title: "الحاسوب", steps: ["Chrome أو Edge: اضغط أيقونة التثبيت في شريط العنوان، أو ابحث في القائمة عن «تثبيت».", "Safari على Mac: قائمة «ملف»، ثم «إضافة إلى Dock».", "Firefox قد لا يدعم التثبيت: استخدم Chrome أو Edge."] },
  inapp: { title: "أنت داخل متصفح تطبيق آخر", steps: ["التثبيت غير متاح من هنا في الغالب.", "من قائمة «⋯» اختر «فتح في المتصفح»، أو انسخ الرابط.", "افتحه في Safari (آيفون) أو Chrome (أندرويد)، ثم عد إلى هذه الصفحة."] },
};

const MESSAGES: Partial<Record<Status, string>> = {
  asking: "أكمل الاختيار في نافذة المتصفح.",
  accepted: "وافقت على التثبيت. ننتظر تأكيد المتصفح؛ تحقّق من ظهور الأيقونة على جهازك.",
  dismissed: "أُلغي التثبيت، ولم يُثبَّت شيء. يمكنك اتباع الخطوات أدناه متى شئت.",
  failed: "تعذّر فتح نافذة التثبيت. اتبع الخطوات أدناه.",
  installed: "أكّد المتصفح اكتمال التثبيت. افتح المنصة من أيقونتها.",
};

export function InstallGuide() {
  const { ready, status: current, canPrompt, standalone: inApp, guide } = useInstall();
  const message = MESSAGES[current];
  const others = (Object.keys(GUIDES) as Guide[]).filter((key) => key !== guide && key !== "inapp");

  if (ready && inApp) return <p className="panel" role="status">أنت تستخدم المنصة الآن في نافذة التطبيق المثبّت. لا حاجة إلى خطوات أخرى.</p>;

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite">{message && <p className="panel">{message}</p>}</div>
      {canPrompt && <button type="button" className="btn btn-solid w-full sm:w-auto" onClick={install}>ثبّت التطبيق الآن</button>}
      {ready && current !== "installed" && (
        <section className="panel">
          <h2 className="font-title text-2xl text-gold mb-2">{GUIDES[guide].title}</h2>
          <ol className="list-decimal ps-5 space-y-1">{GUIDES[guide].steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
      )}
      <details className="panel">
        <summary className="cursor-pointer text-gold">خطوات الأجهزة الأخرى</summary>
        {others.map((key) => (
          <section key={key} className="mt-4">
            <h2 className="font-title text-xl mb-1">{GUIDES[key].title}</h2>
            <ol className="list-decimal ps-5 space-y-1">{GUIDES[key].steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </section>
        ))}
      </details>
      <p className="text-muted text-sm">إن كنت قد ثبّتت المنصة من قبل فافتحها من أيقونتها. قد تحتاج إلى تسجيل الدخول مرة أخرى داخل التطبيق، والقراءة تتطلب اتصالًا بالإنترنت.</p>
    </div>
  );
}

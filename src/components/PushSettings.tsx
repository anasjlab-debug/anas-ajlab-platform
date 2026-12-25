"use client";
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { TOPICS, type Topic } from "@/lib/notifications";
import { currentSubscription, keyBytes, pushSupported, removeSubscription, saveSubscription } from "@/lib/push/client";

type State = "loading" | "unconfigured" | "unsupported" | "ios" | "denied" | "off" | "unregistered" | "on";

/** Reads where this browser stands. Never asks for permission. */
async function inspect(publicKey: string | null): Promise<{ state: State; topics?: string[] }> {
  if (!publicKey) return { state: "unconfigured" };
  if (!pushSupported()) return { state: /iphone|ipad|ipod/i.test(navigator.userAgent) ? "ios" : "unsupported" };
  if (Notification.permission === "denied") return { state: "denied" };
  const subscription = Notification.permission === "granted" ? await currentSubscription() : null;
  if (!subscription) return { state: "off" };
  try { return { state: "on", topics: await saveSubscription(subscription) }; } catch { return { state: "unregistered" }; }
}

export function PushSettings({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [topics, setTopics] = useState<string[]>(Object.keys(TOPICS));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    inspect(publicKey)
      .then((found) => { if (!live) return; if (found.topics) setTopics(found.topics); setState(found.state); })
      .catch(() => { if (live) setState("off"); });
    return () => { live = false; };
  }, [publicKey]);

  async function run(work: () => Promise<void>, message: string) {
    setBusy(true); setError("");
    try { await work(); } catch { setError(message); } finally { setBusy(false); }
  }

  // Only ever called from a click: this is the one place the browser permission dialog can appear.
  const enable = () => run(async () => {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { setState(permission === "denied" ? "denied" : "off"); return; }
    await navigator.serviceWorker.register("/sw.js");
    const registration = await navigator.serviceWorker.ready;
    const key = keyBytes(publicKey!);
    let subscription = await registration.pushManager.getSubscription();
    const existing = subscription?.options.applicationServerKey;
    if (subscription && existing && new Uint8Array(existing).join() !== key.join()) { await subscription.unsubscribe(); subscription = null; }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    try { setTopics(await saveSubscription(subscription)); setState("on"); }
    catch (e) { setState("unregistered"); throw e; }
  }, "تعذّر إتمام الاشتراك. حاول مرة أخرى.");

  const disable = () => run(async () => {
    const subscription = await currentSubscription();
    if (subscription) await removeSubscription(subscription);
    setState("off");
  }, "تعذّر إلغاء الاشتراك. حاول مرة أخرى.");

  const toggle = (topic: Topic) => run(async () => {
    const subscription = await currentSubscription();
    if (!subscription) { setState("off"); return; }
    const next = topics.includes(topic) ? topics.filter((t) => t !== topic) : [...topics, topic];
    setTopics(await saveSubscription(subscription, next));
  }, "تعذّر حفظ اختيارك.");

  return (
    <div className="panel space-y-3" aria-live="polite">
      <p className="flex items-center gap-2 font-title text-2xl text-gold"><BellRing size={20} aria-hidden /> تنبيهات هذا الجهاز</p>
      {state === "loading" && <p className="text-muted text-sm">جارٍ التحقق…</p>}
      {state === "unconfigured" && <p className="text-muted text-sm">تنبيهات المتصفح غير مفعّلة في المنصة بعد.</p>}
      {state === "unsupported" && <p className="text-muted text-sm">هذا المتصفح لا يدعم التنبيهات.</p>}
      {state === "ios" && <p className="text-muted text-sm">على الآيفون والآيباد: أضف الموقع إلى الشاشة الرئيسية من زر المشاركة، ثم افتحه من أيقونته وفعّل التنبيهات.</p>}
      {state === "denied" && <p className="text-muted text-sm">التنبيهات محظورة في إعدادات متصفحك لهذا الموقع. اسمح بها من هناك إن رغبت.</p>}
      {state === "off" && (<>
        <p className="text-muted text-sm">يصلك تنبيه عند صدور فصل أو عمل جديد، حتى دون حساب. نحفظ عنوان الاشتراك الذي يمنحه متصفحك فقط، ويمكنك إلغاؤه متى شئت.</p>
        <button type="button" className="btn btn-solid" onClick={enable} disabled={busy}>{busy ? "جارٍ التفعيل…" : "فعّل التنبيهات"}</button>
      </>)}
      {state === "unregistered" && (<>
        <p className="text-sm text-danger">سمحت للمتصفح بالتنبيهات، لكن تسجيل هذا الجهاز لم يكتمل، فلن يصلك شيء بعد.</p>
        <button type="button" className="btn" onClick={enable} disabled={busy}>أعد المحاولة</button>
      </>)}
      {state === "on" && (<>
        <p className="text-sm text-ok">هذا الجهاز مشترك.</p>
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="label">أرغب في تنبيهات:</legend>
          {(Object.entries(TOPICS) as [Topic, string][]).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={topics.includes(key)} onChange={() => toggle(key)} /> {label}</label>
          ))}
        </fieldset>
        <button type="button" className="btn btn-ghost btn-sm" onClick={disable} disabled={busy}>إلغاء الاشتراك</button>
      </>)}
      {error && <p role="alert" className="text-danger text-sm">{error}</p>}
    </div>
  );
}

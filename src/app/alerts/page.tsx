import type { Metadata } from "next";
import Link from "next/link";
import { PushSettings } from "@/components/PushSettings";
import { vapidConfig } from "@/lib/push/send";

export const metadata: Metadata = { title: "تنبيهات الإصدارات", alternates: { canonical: "/alerts" } };

export default function AlertsPage() {
  return (
    <div className="narrow-x py-14 space-y-5">
      <h1 className="font-title text-5xl text-gold">تنبيهات الإصدارات</h1>
      <p className="text-muted">كن أول من يعلم بالفصل الجديد. الاشتراك اختياري وخاص بهذا الجهاز.</p>
      <PushSettings publicKey={vapidConfig()?.publicKey ?? null} />
      <p className="text-sm text-muted"><Link href="/privacy" className="underline hover:text-gold">ما الذي نحفظه؟</Link></p>
    </div>
  );
}

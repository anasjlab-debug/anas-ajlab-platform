import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/WorkCard";
import { formatDate } from "@/lib/text";
import { MarkAllReadForm } from "./mark-read";

export const metadata: Metadata = { title: "الإشعارات", robots: { index: false } };

export default async function NotificationsPage() {
  const viewer = await requireUser("/notifications");
  const supabase = await createClient();
  const { data, error } = await supabase.from("notifications").select("id, title, body, link, read_at, created_at")
    .eq("user_id", viewer.id).order("created_at", { ascending: false }).limit(50);
  if (error) {
    console.error("Notifications query failed: list", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    throw new Error("تعذّر تحميل الإشعارات. حاول مرة أخرى.", { cause: error });
  }
  const unread = (data ?? []).filter((n) => !n.read_at).length;
  return (
    <div className="narrow-x notifications-page py-12">
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-title text-4xl text-gold">الإشعارات</h1>
        {unread > 0 && <MarkAllReadForm />}
      </div>
      <p className="text-sm text-muted mb-4"><Link href="/alerts" className="underline hover:text-gold">تنبيهات هذا الجهاز</Link> · <Link href="/account" className="underline hover:text-gold">تفضيلاتي</Link></p>
      {!data?.length ? <EmptyState title="لا إشعارات">ستصلك هنا الفصول الجديدة وردود القرّاء والكاتب.</EmptyState> : (
        <ul className="space-y-2">{data.map((n) => (
          <li key={n.id} className={`panel ${n.read_at ? "opacity-70" : "border-gold"}`}>
            {n.link ? <a href={`/notifications/open/${n.id}`} className="font-title text-xl hover:text-gold">{n.title}</a> : <p className="font-title text-xl">{n.title}</p>}
            {n.body && <p className="text-muted text-sm">{n.body}</p>}
            <p className="text-xs text-muted mt-1">{formatDate(n.created_at, true)}</p>
          </li>))}</ul>)}
    </div>
  );
}

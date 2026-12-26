import Link from "next/link";
import { Bell, BookOpen, Home, Library, Search, UserRound, UsersRound } from "lucide-react";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SITE } from "@/lib/site";
import { isSupabaseConfigured } from "@/lib/env";
import { logoutAction } from "@/app/actions/auth";
import { loadOptionalReaderData } from "@/lib/reader-optional";

const NAV = [
  { href: "/", label: "الرئيسية" },
  { href: "/library", label: "المكتبة" },
  { href: "/circle", label: "حلقة القرّاء" },
  { href: "/author", label: "عن الكاتب" },
];

export async function Header() {
  const viewer = await getViewer();
  let unread = 0;
  if (viewer && isSupabaseConfigured()) {
    const supabase = await createClient();
    const result = await loadOptionalReaderData("notification unread count", async () => {
      const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true })
        .eq("user_id", viewer.id).is("read_at", null);
      if (error) throw error;
      return count ?? 0;
    }, 0);
    unread = result.data;
  }
  return (
    <>
    <header className="site-header sticky top-0 z-40 border-b border-line no-print">
      <div className="container-x flex items-center justify-between gap-4 py-3">
        <Link href="/" className="site-brand flex items-center gap-3 font-title text-2xl text-gold" aria-label={SITE.name}>
          <span className="site-brand-mark" aria-hidden><BookOpen size={20} /></span>
          <span>أنس أجلاب</span>
        </Link>
        <nav aria-label="التنقل الرئيسي" className="site-nav hidden md:flex items-center gap-6 text-[0.95rem]">
          {NAV.map((n) => (<Link key={n.href} href={n.href} className="hover:text-gold transition-colors">{n.label}</Link>))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/library" className="btn btn-ghost btn-sm header-in-bottom-nav" aria-label="بحث في المكتبة"><Search size={16} aria-hidden /></Link>
          {viewer ? (
            <>
              <Link href="/notifications" className="btn btn-ghost btn-sm relative" aria-label={`الإشعارات${unread ? ` (${unread} غير مقروء)` : ""}`}>
                <Bell size={16} aria-hidden />
                {unread > 0 && <span className="absolute -top-1 -start-1 bg-gold text-black text-[10px] rounded-full min-w-4 h-4 grid place-items-center px-1">{unread > 9 ? "9+" : unread}</span>}
              </Link>
              {viewer.isAdmin && <Link href="/studio" className="btn btn-sm">الاستوديو</Link>}
              <Link href="/account" className="btn btn-ghost btn-sm header-in-bottom-nav">{viewer.profile?.display_name ?? "حسابي"}</Link>
              <form action={logoutAction}><button className="btn btn-ghost btn-sm" type="submit">خروج</button></form>
            </>
          ) : (
            <>
              <Link href="/auth/login" className="btn btn-ghost btn-sm">دخول</Link>
              <Link href="/auth/register" className="btn btn-solid btn-sm">إنشاء حساب</Link>
            </>
          )}
        </div>
      </div>
    </header>
    <nav aria-label="التنقل الرئيسي للجوال" className="mobile-bottom-nav md:hidden no-print">
      <Link href="/" aria-label="الرئيسية"><Home size={20} /><span>الرئيسية</span></Link>
      <Link href="/library" aria-label="المكتبة"><Library size={20} /><span>المكتبة</span></Link>
      <Link href="/circle" aria-label="الحلقة"><UsersRound size={20} /><span>الحلقة</span></Link>
      <Link href={viewer ? "/account" : "/auth/login"} aria-label={viewer ? "حسابي" : "تسجيل الدخول"}><UserRound size={20} /><span>{viewer ? "حسابي" : "دخول"}</span></Link>
    </nav>
    </>
  );
}

import { PushSettings } from "@/components/PushSettings";
import { vapidConfig } from "@/lib/push/send";
import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DeleteAccountForm, PrefsForm, ProfileForm, RemoveBookmarkForm } from "./forms";
import { EmptyState } from "@/components/WorkCard";
import { formatDate, toArabicDigits } from "@/lib/text";

export const metadata: Metadata = { title: "حسابي", robots: { index: false } };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const viewer = await requireUser("/account");
  const { notice } = await searchParams;
  const supabase = await createClient();
  const [profileResult, privateResult, badgesResult, favoritesResult, progressResult, bookmarksResult, authResult] = await Promise.all([
    supabase.from("profiles").select("username, display_name, bio, favorite_genres, reading_interests, favorite_books").eq("id", viewer.id).single(),
    supabase.from("profile_private").select("real_name, notification_prefs").eq("user_id", viewer.id).single(),
    supabase.from("user_badges").select("awarded_at, badges(name_ar, description_ar)").eq("user_id", viewer.id).order("awarded_at"),
    supabase.from("favorites").select("works(slug, title)").eq("user_id", viewer.id),
    supabase.from("reading_progress").select("progress, completed, updated_at, chapters(number, title), works(slug, title)").eq("user_id", viewer.id).order("updated_at", { ascending: false }).limit(8),
    supabase.from("bookmarks").select("id, position, created_at, chapters(number, title, works(slug, title))").eq("user_id", viewer.id).order("created_at", { ascending: false }).limit(20),
    supabase.auth.getUser(),
  ]);
  if ([profileResult, privateResult, badgesResult, favoritesResult, progressResult, bookmarksResult].some((result) => result.error) || authResult.error) {
    throw new Error("تعذّر تحميل بيانات الحساب. حاول مرة أخرى.");
  }
  const profile = profileResult.data, priv = privateResult.data, badges = badgesResult.data;
  const favs = favoritesResult.data, progress = progressResult.data, marks = bookmarksResult.data;
  const email = authResult.data.user?.email ?? null;
  const prefs = (priv?.notification_prefs ?? {}) as Record<string, boolean>;
  type Rel<T> = T | null;
  return (
    <div className="container-x account-page grid gap-10 lg:grid-cols-2">
      <div className="lg:col-span-2"><h1 className="font-title text-5xl text-gold">حسابي</h1>
        {notice === "password-changed" && <p role="status" className="panel mt-4 text-ok">تم تغيير كلمة المرور.</p>}
        <p className="text-muted text-sm mt-2">بريدك: <span dir="ltr">{email}</span> — خاص بك ولا يظهر لأي زائر.</p></div>

      <section><h2 className="font-title text-2xl mb-3">الملف الشخصي</h2>
        <ProfileForm
          displayName={profile?.display_name ?? ""}
          username={profile?.username ?? ""}
          realName={priv?.real_name ?? ""}
          bio={profile?.bio ?? ""}
          favoriteGenres={(profile as { favorite_genres?: string[] } | null)?.favorite_genres ?? []}
          readingInterests={(profile as { reading_interests?: string[] } | null)?.reading_interests ?? []}
          favoriteBooks={(profile as { favorite_books?: string[] } | null)?.favorite_books ?? []}
        /></section>

      <section><h2 className="font-title text-2xl mb-3">الإشعارات</h2>
        <PrefsForm prefs={prefs} />
        <p className="text-xs text-muted my-3">تسري هذه التفضيلات على الإشعارات الداخلية وعلى تنبيهات أجهزتك المشتركة.</p>
        <PushSettings publicKey={vapidConfig()?.publicKey ?? null} /></section>

      <section><h2 className="font-title text-2xl mb-3">أوسمتي</h2>
        {!badges?.length ? <EmptyState title="لا أوسمة بعد">تُمنح الأوسمة بهدوء وأنت تقرأ وتشارك.</EmptyState> : (
          <ul className="grid gap-2 sm:grid-cols-2">{badges.map((b, i) => { const bd = b.badges as unknown as Rel<{ name_ar: string; description_ar: string }>; return (<li key={i} className="panel"><b className="text-gold font-title text-lg">{bd?.name_ar}</b><p className="text-sm text-muted">{bd?.description_ar}</p></li>); })}</ul>)}</section>

      <section><h2 className="font-title text-2xl mb-3">مكتبتي</h2>
        {!favs?.length ? <p className="text-muted text-sm">لم تضف شيئًا إلى المفضلة بعد.</p> : (<ul className="space-y-1">{favs.map((f, i) => { const w = f.works as unknown as Rel<{ slug: string; title: string }>; return w && <li key={i}><Link className="hover:text-gold font-title text-lg" href={`/works/${w.slug}`}>{w.title}</Link></li>; })}</ul>)}
        <h3 className="eyebrow mt-6 mb-2">قرأتُ مؤخرًا</h3>
        {!progress?.length ? <p className="text-muted text-sm">لا سجل قراءة بعد.</p> : (<ul className="space-y-1 text-sm">{progress.map((p, i) => { const c = p.chapters as unknown as Rel<{ number: number; title: string }>; const w = p.works as unknown as Rel<{ slug: string; title: string }>; return c && w && (
          <li key={i}><Link className="hover:text-gold" href={`/works/${w.slug}/chapters/${c.number}`}>{w.title} — {c.title}</Link> <span className="text-muted">({p.completed ? "أتممته" : `${toArabicDigits(Math.round(Number(p.progress) * 100))}٪`} · {formatDate(p.updated_at)})</span></li>); })}</ul>)}</section>

      <section><h2 className="font-title text-2xl mb-3">علاماتي</h2>
        {!marks?.length ? <p className="text-muted text-sm">لا علامات محفوظة.</p> : (<ul className="space-y-2 text-sm">{marks.map((m) => { const c = m.chapters as unknown as Rel<{ number: number; title: string; works: { slug: string; title: string } }>; return c && (
          <li key={m.id} className="flex items-center justify-between gap-2"><Link className="hover:text-gold" href={`/works/${c.works.slug}/chapters/${c.number}`}>{c.works.title} — {c.title} ({toArabicDigits(Math.round(Number(m.position) * 100))}٪)</Link>
            <RemoveBookmarkForm id={m.id} /></li>); })}</ul>)}</section>

      <section className="lg:col-span-2 panel border-danger"><h2 className="font-title text-2xl text-danger mb-2">حذف الحساب</h2>
        <p className="text-sm text-muted mb-4">يُحذف حسابك وبياناتك الخاصة نهائيًا. تعليقاتك التي تلقّت ردودًا تبقى مجهولة الاسم بنص محذوف ليبقى النقاش مفهومًا؛ والباقي يُمحى. لا يمكن التراجع.</p>
        <DeleteAccountForm /></section>
    </div>
  );
}

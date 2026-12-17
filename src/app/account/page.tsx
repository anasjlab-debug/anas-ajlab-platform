import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { removeBookmark, updateNotificationPrefs, updateProfile } from "@/app/actions/reader";
import { deleteAccountAction } from "@/app/actions/auth";
import { ActionForm, Field } from "@/components/Form";
import { EmptyState } from "@/components/WorkCard";
import { formatDate, toArabicDigits } from "@/lib/text";

export const metadata: Metadata = { title: "حسابي", robots: { index: false } };

const PREF_LABELS: [string, string][] = [["new_chapter", "فصول جديدة في الأعمال التي أتابعها"], ["reply", "ردود على تعليقاتي"], ["author_reply", "ردود الكاتب"], ["reaction", "تفاعلات على تعليقاتي"], ["announcement", "إعلانات النشر"], ["badge", "الأوسمة الجديدة"]];

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const viewer = await requireUser("/account");
  const { notice } = await searchParams;
  const supabase = await createClient();
  const [{ data: profile }, { data: priv }, { data: badges }, { data: favs }, { data: progress }, { data: marks }, { data: email }] = await Promise.all([
    supabase.from("profiles").select("username, display_name, bio").eq("id", viewer.id).single(),
    supabase.from("profile_private").select("real_name, notification_prefs").eq("user_id", viewer.id).single(),
    supabase.from("user_badges").select("awarded_at, badges(name_ar, description_ar)").eq("user_id", viewer.id).order("awarded_at"),
    supabase.from("favorites").select("works(slug, title)").eq("user_id", viewer.id),
    supabase.from("reading_progress").select("progress, completed, updated_at, chapters(number, title), works(slug, title)").eq("user_id", viewer.id).order("updated_at", { ascending: false }).limit(8),
    supabase.from("bookmarks").select("id, position, created_at, chapters(number, title, works(slug, title))").eq("user_id", viewer.id).order("created_at", { ascending: false }).limit(20),
    supabase.auth.getUser().then((r) => ({ data: r.data.user?.email ?? null })),
  ]);
  const prefs = (priv?.notification_prefs ?? {}) as Record<string, boolean>;
  type Rel<T> = T | null;
  return (
    <div className="container-x py-12 grid gap-10 lg:grid-cols-2">
      <div className="lg:col-span-2"><h1 className="font-title text-5xl text-gold">حسابي</h1>
        {notice === "password-changed" && <p role="status" className="panel mt-4 text-ok">تم تغيير كلمة المرور.</p>}
        <p className="text-muted text-sm mt-2">بريدك: <span dir="ltr">{email}</span> — خاص بك ولا يظهر لأي زائر.</p></div>

      <section><h2 className="font-title text-2xl mb-3">الملف الشخصي</h2>
        <ActionForm action={updateProfile} submit="حفظ">{(s) => (<>
          <Field name="displayName" label="اسم العرض (علني)" state={s} defaultValue={profile?.display_name} />
          <Field name="username" label="اسم المستخدم (علني)" state={s} defaultValue={profile?.username} />
          <Field name="realName" label="الاسم الحقيقي (اختياري، خاص)" state={s} required={false} defaultValue={priv?.real_name ?? ""} />
          <div><label htmlFor="bio" className="label">نبذة (اختياري)</label><textarea id="bio" name="bio" className="textarea !min-h-[90px]" maxLength={500} defaultValue={profile?.bio ?? ""} /></div></>)}</ActionForm></section>

      <section><h2 className="font-title text-2xl mb-3">الإشعارات</h2>
        <ActionForm action={updateNotificationPrefs} submit="حفظ التفضيلات">{() => (<ul className="space-y-2">{PREF_LABELS.map(([k, l]) => (
          <li key={k}><label className="flex items-center gap-2"><input type="checkbox" name={k} defaultChecked={prefs[k] ?? true} /> {l}</label></li>))}</ul>)}</ActionForm></section>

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
            <form action={removeBookmark.bind(null, m.id)}><button className="btn btn-ghost btn-sm">حذف</button></form></li>); })}</ul>)}</section>

      <section className="lg:col-span-2 panel border-danger"><h2 className="font-title text-2xl text-danger mb-2">حذف الحساب</h2>
        <p className="text-sm text-muted mb-4">يُحذف حسابك وبياناتك الخاصة نهائيًا. تعليقاتك التي تلقّت ردودًا تبقى مجهولة الاسم بنص محذوف ليبقى النقاش مفهومًا؛ والباقي يُمحى. لا يمكن التراجع.</p>
        <ActionForm action={deleteAccountAction} submit="احذف حسابي نهائيًا" danger>{(s) => <Field name="confirm" label="اكتب كلمة «حذف» للتأكيد" state={s} />}</ActionForm></section>
    </div>
  );
}

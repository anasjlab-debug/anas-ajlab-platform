import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { adminReply, moderateComment, moderateCommunityPost, moderatePrediction, resolveReport, resolveSocialReport, setBan } from "@/app/actions/studio";
import { ConfirmForm, QuickForm, StudioForm } from "@/components/studio";
import { EmptyState } from "@/components/WorkCard";
import { formatDate } from "@/lib/text";

type C = { id: string; body: string; status: string; is_spoiler: boolean; is_featured: boolean; created_at: string; profiles: { display_name: string; username: string } | null; works: { slug: string; title: string } | null; chapters: { number: number; title: string } | null };

export default async function Moderation({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter = "pending" } = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("comments").select("id, body, status, is_spoiler, is_featured, created_at, profiles!comments_user_id_fkey(display_name, username), works(slug, title), chapters(number, title)").order("created_at", { ascending: false }).limit(50);
  if (["pending", "approved", "rejected", "hidden"].includes(filter)) q = q.eq("status", filter);
  const [commentsResult, reportsResult, predictionsResult, socialReportsResult] = await Promise.all([
    q,
    supabase.from("reports").select("id, reason, created_at, comment_id, comments(id, body, status, profiles!comments_user_id_fkey(display_name))").eq("status", "open").order("created_at").limit(30),
    supabase.from("predictions").select("id, body, created_at, profiles(display_name), works(title)").eq("status", "pending").order("created_at").limit(30),
    supabase.from("social_reports").select("id, reason, created_at, post_id, user_id, community_posts(id, body, is_hidden, profiles!community_posts_user_id_fkey(id, display_name, username)), target:profiles!social_reports_user_id_fkey(id, display_name, username)").eq("status", "open").order("created_at").limit(30),
  ]);
  if (commentsResult.error || reportsResult.error || predictionsResult.error || socialReportsResult.error) throw new Error("تعذّر تحميل بيانات الإشراف.");
  const comments = commentsResult.data, reports = reportsResult.data, preds = predictionsResult.data, socialReports = socialReportsResult.data;
  const tabs: [string, string][] = [["pending", "بانتظار المراجعة"], ["approved", "معتمدة"], ["hidden", "مخفية"], ["rejected", "مرفوضة"], ["all", "الكل"]];
  return (
    <div className="space-y-12">
      <h1 className="font-title text-4xl text-gold">الإشراف</h1>

      {(reports?.length ?? 0) > 0 && (
        <section><h2 className="font-title text-2xl mb-3 text-danger">بلاغات مفتوحة</h2>
          <ul className="space-y-3">{reports!.map((r) => { const c = r.comments as unknown as { id: string; body: string; status: string; profiles: { display_name: string } | null } | null; return (
            <li key={r.id} className="panel"><p className="text-sm text-muted">السبب: {r.reason} · {formatDate(r.created_at, true)}</p>
              {c && <p className="font-read text-lg my-2"><b>{c.profiles?.display_name}:</b> {c.body}</p>}
              <div className="flex flex-wrap gap-2">{c && <QuickForm action={moderateComment.bind(null, c.id, "hide")} label="إخفاء التعليق" />}<QuickForm action={resolveReport.bind(null, r.id, "reviewed")} label="تمت المعالجة" /><QuickForm action={resolveReport.bind(null, r.id, "dismissed")} label="تجاهل البلاغ" /></div></li>); })}</ul></section>
      )}

      {(socialReports?.length ?? 0) > 0 && (
        <section><h2 className="font-title text-2xl mb-3 text-danger">بلاغات المجتمع</h2>
          <ul className="space-y-3">{(socialReports ?? []).map((report) => {
            const post = report.community_posts as unknown as { id: string; body: string; is_hidden: boolean; profiles: { id: string; display_name: string; username: string } | null } | null;
            const target = report.target as unknown as { id: string; display_name: string; username: string } | null;
            return (
              <li key={report.id} className="panel">
                <p className="text-sm text-muted">السبب: {report.reason} · {formatDate(report.created_at, true)}</p>
                {post && <div className="my-2"><p className="font-read">{post.body}</p><p className="text-xs text-muted">كاتب المنشور: {post.profiles?.display_name ?? "قارئ"} · {post.is_hidden ? "مخفى" : "ظاهر"}</p></div>}
                {target && <p className="my-2">بلاغ عن القارئ: <Link className="text-gold" href={`/readers/${encodeURIComponent(target.username)}`}>{target.display_name} (@{target.username})</Link></p>}
                {!post && !target && <p className="my-2 text-sm text-muted">حُذف المحتوى أو الحساب المبلّغ عنه.</p>}
                <div className="flex flex-wrap gap-2">
                  {post && !post.is_hidden && <QuickForm action={moderateCommunityPost.bind(null, post.id, true)} label="إخفاء المنشور" />}
                  {target && <QuickForm action={setBan.bind(null, target.id, true)} label="تقييد القارئ" />}
                  <QuickForm action={resolveSocialReport.bind(null, report.id, "reviewed")} label="تمت المعالجة" />
                  <QuickForm action={resolveSocialReport.bind(null, report.id, "dismissed")} label="تجاهل البلاغ" />
                </div>
              </li>
            );
          })}</ul>
        </section>
      )}

      <section><h2 className="font-title text-2xl mb-3">التعليقات</h2>
        <nav className="flex flex-wrap gap-2 mb-4" aria-label="تصفية التعليقات">{tabs.map(([k, l]) => <Link key={k} href={`/studio/moderation?filter=${k}`} className={`btn btn-sm ${filter === k ? "btn-solid" : "btn-ghost"}`}>{l}</Link>)}</nav>
        {!comments?.length ? <EmptyState title="لا تعليقات في هذا التصنيف" /> : (
          <ul className="space-y-3">{(comments as unknown as C[]).map((c) => (
            <li key={c.id} className="panel">
              <p className="text-sm text-muted"><b className="text-ivory">{c.profiles?.display_name ?? "قارئ محذوف"}</b> <span dir="ltr">@{c.profiles?.username}</span> · {c.works?.title}{c.chapters ? ` — الفصل ${c.chapters.number}` : ""} · {formatDate(c.created_at, true)}{c.is_spoiler && " · ⚠ حرق"}{c.is_featured && " · ★ مميّز"}</p>
              <p className="font-read text-lg my-2 whitespace-pre-wrap">{c.body}</p>
              <div className="flex flex-wrap gap-2">
                {c.status !== "approved" && <QuickForm action={moderateComment.bind(null, c.id, "approve")} label="اعتماد" className="btn btn-sm" />}
                {c.status === "pending" && <QuickForm action={moderateComment.bind(null, c.id, "reject")} label="رفض" />}
                {c.status === "approved" && <QuickForm action={moderateComment.bind(null, c.id, "hide")} label="إخفاء" />}
                {c.status === "approved" && (c.is_featured ? <QuickForm action={moderateComment.bind(null, c.id, "unfeature")} label="إلغاء التمييز" /> : <QuickForm action={moderateComment.bind(null, c.id, "feature")} label="تمييز ★" />)}
                <ConfirmForm action={moderateComment.bind(null, c.id, "delete")} label="حذف" message="حذف التعليق وردوده نهائيًا؟" />
                {c.works && <Link className="btn btn-ghost btn-sm" href={`/works/${c.works.slug}${c.chapters ? `/chapters/${c.chapters.number}` : ""}#comment-${c.id}`} target="_blank">فتح في الموقع</Link>}
              </div>
              {c.status === "approved" && (<details className="mt-3"><summary className="cursor-pointer text-gold text-sm">ردّ كاتب</summary>
                <StudioForm action={adminReply} submit="نشر الردّ" className="space-y-2 mt-2"><input type="hidden" name="parentId" value={c.id} /><label htmlFor={`rp-${c.id}`} className="sr-only">الردّ</label><textarea id={`rp-${c.id}`} name="body" className="textarea !min-h-[90px]" required minLength={2} maxLength={2000} /></StudioForm></details>)}
            </li>))}</ul>)}
      </section>

      <section><h2 className="font-title text-2xl mb-3">توقعات بانتظار المراجعة</h2>
        {!preds?.length ? <p className="text-muted text-sm">لا شيء ينتظر.</p> : <ul className="space-y-3">{preds.map((p) => (<li key={p.id} className="panel"><p className="text-sm text-muted">{(p.profiles as unknown as { display_name: string } | null)?.display_name} · {(p.works as unknown as { title: string } | null)?.title}</p><p className="my-1">{p.body}</p>
          <div className="flex gap-2"><QuickForm action={moderatePrediction.bind(null, p.id, "approve")} label="اعتماد" className="btn btn-sm" /><QuickForm action={moderatePrediction.bind(null, p.id, "reject")} label="رفض" /><ConfirmForm action={moderatePrediction.bind(null, p.id, "delete")} label="حذف" message="حذف التوقع؟" /></div></li>))}</ul>}</section>
    </div>
  );
}

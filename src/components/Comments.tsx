import Link from "next/link";
import { Star } from "lucide-react";
import type { CommentRow } from "@/lib/data";
import { formatDate, toArabicDigits } from "@/lib/text";
import { CommentForm, ReactionBar, ReplyBox, ReportButton, SpoilerText } from "@/components/community";

export function Comments({ comments, reactions, mine, workId, chapterId, path, viewerId, page, pageCount, total }: {
  comments: CommentRow[]; reactions: Record<string, Record<string, number>>; mine: Record<string, string>;
  workId: string; chapterId?: string; path: string; viewerId: string | null; page: number; pageCount: number; total: number;
}) {
  const loggedIn = !!viewerId;
  const roots = comments.filter((c) => !c.parent_id).sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
  const replies = (id: string) => comments.filter((c) => c.parent_id === id);

  const Item = ({ c, nested = false }: { c: CommentRow; nested?: boolean }) => {
    const name = c.profiles?.display_name ?? "قارئ سابق";
    const body = <p className="whitespace-pre-wrap font-read text-lg leading-loose">{c.body}</p>;
    return (
      <div id={`comment-${c.id}`} className={`${nested ? "ms-6 border-s border-line ps-4" : ""} py-4`}>
        <div className="flex flex-wrap items-center gap-2 text-sm mb-1">
          {c.profiles ? <Link href={`/readers/${encodeURIComponent(c.profiles.username)}`} className={`font-semibold hover:text-gold ${c.is_author_reply ? "text-gold" : ""}`}>{name}</Link> : <b>{name}</b>}
          {c.is_author_reply && <span className="badge">الكاتب</span>}
          {c.is_featured && <span className="badge"><Star size={11} className="inline" aria-hidden /> مميّز</span>}
          {c.status === "pending" && <span className="badge !text-muted">قيد المراجعة — يراه صاحبه فقط</span>}
          <span className="text-muted text-xs">{formatDate(c.created_at, true)}</span>
        </div>
        {c.is_spoiler ? <SpoilerText>{body}</SpoilerText> : body}
        {c.status === "approved" && (
          <div className="flex flex-wrap items-center gap-2 mt-2 no-print">
            <ReactionBar commentId={c.id} counts={reactions[c.id] ?? {}} mine={mine[c.id]} loggedIn={loggedIn} />
            <ReplyBox workId={workId} chapterId={chapterId} parentId={c.id} path={path} loggedIn={loggedIn} />
            {c.user_id !== viewerId && <ReportButton commentId={c.id} loggedIn={loggedIn} />}
          </div>
        )}
      </div>
    );
  };

  return (
    <section aria-labelledby="comments-h" className="mt-14">
      <h2 id="comments-h" className="font-title text-3xl text-gold mb-4">النقاش ({toArabicDigits(total)})</h2>
      <CommentForm workId={workId} chapterId={chapterId} path={path} loggedIn={loggedIn} />
      {comments.length === 0 ? <p className="text-muted mt-6">لا تعليقات بعد. كن أول من يفتح النقاش.</p> : (
        <ul className="divide-y divide-line mt-4">
          {roots.map((c) => (<li key={c.id}><Item c={c} />{replies(c.id).map((r) => <Item key={r.id} c={r} nested />)}</li>))}
        </ul>
      )}
      {pageCount > 1 && (
        <nav aria-label="صفحات التعليقات" className="mt-5 flex items-center justify-between gap-4">
          {page > 1 ? <Link className="btn btn-sm" href={`${path}?commentsPage=${page - 1}#comments-h`}>الأحدث</Link> : <span />}
          <span className="text-sm text-muted">صفحة {toArabicDigits(page)} من {toArabicDigits(pageCount)}</span>
          {page < pageCount ? <Link className="btn btn-sm" href={`${path}?commentsPage=${page + 1}#comments-h`}>الأقدم</Link> : <span />}
        </nav>
      )}
    </section>
  );
}

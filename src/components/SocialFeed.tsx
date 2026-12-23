"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Flag, Heart, MessageCircle, Trash2, UserPlus, UserX } from "lucide-react";
import {
  createCommunityPost,
  deleteCommunityPost,
  editCommunityPost,
  postCommunityComment,
  reportSocialContent,
  toggleClubMembership,
  toggleCommunityPostLike,
  toggleReaderBlock,
  toggleReaderFollow,
  toggleChallengeParticipation,
  advanceChallenge,
} from "@/app/actions/reader";
import type { ActionState } from "@/app/actions/result";
import { Feedback } from "@/components/Form";
import { useRouter } from "next/navigation";

export function CommunityPostForm({ loggedIn, works }: { loggedIn: boolean; works: { id: string; title: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createCommunityPost, null);
  if (!loggedIn) return (
    <div className="social-composer panel">
      <p className="text-muted">شارك قراءةً، توصيةً أو سؤالًا أدبيًا.</p>
      <Link href="/auth/register" className="btn btn-solid btn-sm mt-3">أنشئ حسابًا للمشاركة</Link>
    </div>
  );
  return (
    <form action={action} className="social-composer panel space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="post-kind" className="label">نوع المشاركة</label>
          <select id="post-kind" name="kind" className="select" defaultValue="thought">
            <option value="thought">فكرة أدبية</option><option value="experience">تجربة قراءة</option>
            <option value="recommendation">توصية بكتاب</option><option value="question">سؤال للنقاش</option>
            <option value="review">مراجعة قصيرة</option><option value="quotation">اقتباس أدبي</option>
            <option value="discussion">نقاش حول عمل</option>
          </select>
        </div>
        {works.length > 0 && <div><label htmlFor="post-work" className="label">عمل مرتبط</label>
          <select id="post-work" name="workId" className="select" defaultValue=""><option value="">بدون عمل محدد</option>
            {works.map((work) => <option key={work.id} value={work.id}>{work.title}</option>)}</select></div>}
      </div>
      <label htmlFor="post-body" className="sr-only">محتوى المنشور</label>
      <textarea id="post-body" name="body" className="textarea" required maxLength={3000} placeholder="ما الذي قرأته أو فكرته مؤخرًا؟" />
      <div className="flex items-center justify-between gap-3"><Feedback state={state} />
        <button className="btn btn-solid btn-sm" disabled={pending}>{pending ? "جارٍ النشر…" : "نشر"}</button></div>
    </form>
  );
}

export function PostActions({ postId, authorId, body, liked, likeCount, commentCount, loggedIn, own }: {
  postId: string; authorId: string; body: string; liked: boolean; likeCount: number; commentCount: number; loggedIn: boolean; own: boolean;
}) {
  const router = useRouter();
  const [likedState, setLikedState] = useState(liked);
  const [likes, setLikes] = useState(likeCount);
  const [msg, setMsg] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<"post" | "user">("post");
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [editState, setEditState] = useState<ActionState>(null);
  const [state, action, reportPending] = useActionState<ActionState, FormData>(reportSocialContent, null);

  const like = () => {
    if (!loggedIn) { setMsg("سجّل الدخول للإعجاب بالمشاركة"); return; }
    const previousLiked = likedState;
    const previousLikes = likes;
    const next = !likedState;
    setLikedState(next); setLikes((count) => Math.max(0, count + (next ? 1 : -1)));
    start(async () => {
      const r = await toggleCommunityPostLike(postId);
      if (r.error) { setLikedState(previousLiked); setLikes(previousLikes); setMsg(r.error); }
    });
  };
  const remove = async () => {
    if (!own) return;
    if (!window.confirm("هل تريد حذف هذا المنشور؟ لا يمكن التراجع عن الحذف.")) return;
    start(async () => {
      const result = await deleteCommunityPost(postId);
      if (result.error) setMsg(result.error);
      else router.refresh();
    });
  };
  return (
    <>
      <div className="post-actions">
        <button className={`post-action ${likedState ? "is-active" : ""}`} type="button" onClick={like} aria-pressed={likedState} disabled={pending}>
          <Heart size={17} fill={likedState ? "currentColor" : "none"} aria-hidden /><span>{likes}</span>
        </button>
        <a className="post-action" href={`#comments-${postId}`}><MessageCircle size={17} aria-hidden /><span>{commentCount}</span></a>
        {own && <>
          <button className="post-action" type="button" onClick={() => setEditing((value) => !value)} aria-expanded={editing}>تعديل</button>
          <button className="post-action" type="button" onClick={remove} aria-label="حذف المنشور" disabled={pending}><Trash2 size={16} aria-hidden /> حذف</button>
        </>}
        {!own && loggedIn && <button className="post-action" type="button" onClick={() => { setReportTarget("post"); setReportOpen((open) => !open); }} aria-expanded={reportOpen}>
          <Flag size={16} aria-hidden /><span>إبلاغ عن منشور</span>
        </button>}
        {!own && loggedIn && <button className="post-action" type="button" onClick={() => { setReportTarget("user"); setReportOpen((open) => !open); }}>
          <Flag size={16} aria-hidden /><span>إبلاغ عن قارئ</span>
        </button>}
        {msg && <span className="text-xs text-danger" role="alert">{msg}</span>}
      </div>
      {editing && own && (
        <form action={(formData) => {
          setEditState(null);
          start(async () => {
            const result = await editCommunityPost(null, formData);
            if (result?.ok) {
              setEditing(false);
              router.refresh();
            } else setEditState(result);
          });
        }} className="post-edit-form panel">
          <input type="hidden" name="postId" value={postId} />
          <label htmlFor={`edit-${postId}`} className="label">تعديل المنشور</label>
          <textarea id={`edit-${postId}`} name="body" className="textarea" required maxLength={3000} defaultValue={body} />
          <Feedback state={editState} />
          <button className="btn btn-solid btn-sm" disabled={pending}>{pending ? "جارٍ الحفظ…" : "حفظ التعديل"}</button>
        </form>
      )}
      {reportOpen && (
        <form action={action} className="post-report panel">
          {reportTarget === "post" ? <input type="hidden" name="postId" value={postId} /> : <input type="hidden" name="userId" value={authorId} />}
          <label htmlFor={`report-${postId}`} className="label">{reportTarget === "post" ? "سبب الإبلاغ عن المنشور" : "سبب الإبلاغ عن القارئ"}</label>
          <input id={`report-${postId}`} name="reason" className="input" required minLength={3} maxLength={500} />
          <Feedback state={state} />
          <button className="btn btn-sm" disabled={reportPending}>إرسال البلاغ</button>
        </form>
      )}
    </>
  );
}

export function PostCommentForm({ postId, loggedIn, parentId, label = "اكتب ردًا…" }: { postId: string; loggedIn: boolean; parentId?: string; label?: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(postCommunityComment, null);
  if (!loggedIn) return <Link className="text-gold text-sm" href="/auth/login">سجّل الدخول للمشاركة في التعليقات</Link>;
  return (
    <form action={action} className="post-comment-form">
      <input type="hidden" name="postId" value={postId} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      <label htmlFor={`comment-${postId}-${parentId ?? "root"}`} className="sr-only">رد على المنشور</label>
      <input id={`comment-${postId}-${parentId ?? "root"}`} name="body" className="input" required maxLength={1500} placeholder={label} />
      <button className="btn btn-ghost btn-sm" disabled={pending}>{pending ? "جارٍ الإرسال…" : "ردّ"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function FollowButton({ targetId, following, loggedIn }: { targetId: string; following: boolean; loggedIn: boolean }) {
  const [active, setActive] = useState(following);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () => {
    if (!loggedIn) return;
    start(async () => { const r = await toggleReaderFollow(targetId); if (r.error) setMessage(r.error); else setActive(!!r.active); });
  };
  if (!loggedIn) return <Link href="/auth/login" className="btn btn-ghost btn-sm"><UserPlus size={14} /> متابعة</Link>;
  return <span className="inline-flex flex-wrap items-center gap-2">
    <button className={`btn btn-sm ${active ? "" : "btn-ghost"}`} onClick={run} disabled={pending} aria-pressed={active}>
      <UserPlus size={14} />{active ? "تتابعه" : "متابعة"}
    </button>{message && <span className="field-error" role="alert">{message}</span>}
  </span>;
}

export function BlockButton({ targetId, blocked, loggedIn }: { targetId: string; blocked: boolean; loggedIn: boolean }) {
  const [active, setActive] = useState(blocked);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!loggedIn) return null;
  return <span>
    <button className="post-action" type="button" disabled={pending} aria-pressed={active} onClick={() => start(async () => {
      const r = await toggleReaderBlock(targetId); if (r.error) setMessage(r.error); else setActive(!!r.active);
    })}><UserX size={15} />{active ? "إلغاء الحظر" : "حظر"}</button>
    {message && <span className="field-error" role="alert">{message}</span>}
  </span>;
}

export function ClubJoinButton({ clubId, joined, loggedIn }: { clubId: string; joined: boolean; loggedIn: boolean }) {
  const [active, setActive] = useState(joined);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!loggedIn) return <Link href="/auth/login" className="btn btn-ghost btn-sm">انضم للنادي</Link>;
  return <span className="inline-flex flex-wrap items-center gap-2">
    <button className={`btn btn-sm ${active ? "" : "btn-ghost"}`} disabled={pending} aria-pressed={active} onClick={() => start(async () => {
      const r = await toggleClubMembership(clubId); if (r.error) setMessage(r.error); else setActive(!!r.active);
    })}>{active ? "عضو في النادي" : "انضم للنادي"}</button>
    {message && <span className="field-error" role="alert">{message}</span>}
  </span>;
}

export function ChallengeJoinButton({ challengeId, joined, progress: initialProgress = 0, targetCount, loggedIn }: {
  challengeId: string; joined: boolean; progress?: number; targetCount: number; loggedIn: boolean;
}) {
  const [active, setActive] = useState(joined);
  const [progress, setProgress] = useState(initialProgress);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!loggedIn) return <Link href="/auth/login" className="btn btn-ghost btn-sm">شاركني</Link>;
  return (
    <div className="flex flex-wrap gap-2">
      <button className={`btn btn-sm ${active ? "" : "btn-ghost"}`} disabled={pending} aria-pressed={active} onClick={() => start(async () => {
        const r = await toggleChallengeParticipation(challengeId); if (r.error) setMessage(r.error); else setActive(!!r.active);
      })}>{active ? "أشارك" : "شاركني"}</button>
      {active && <button className="btn btn-ghost btn-sm" disabled={pending} onClick={() => start(async () => {
        const r = await advanceChallenge(challengeId);
        if (r.error) setMessage(r.error);
        else { setProgress((value) => Math.min(targetCount, value + 1)); setMessage("حُفظ تقدّمك."); }
      })}>سجّل تقدّمًا</button>}
      {active && <span className="text-sm text-muted self-center">{progress} / {targetCount}</span>}
      {message && <span className="field-error" role="status">{message}</span>}
    </div>
  );
}

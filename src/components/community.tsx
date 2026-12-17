"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Flag, Heart, Lightbulb, Sparkles, ThumbsUp, UserPlus, Star, BookmarkPlus } from "lucide-react";
import { postComment, react, reportComment, toggleFavorite, toggleFollow, vote, postPrediction } from "@/app/actions/reader";
import type { ActionState } from "@/app/actions/result";
import { Feedback } from "@/components/Form";

const KINDS = [
  { kind: "like", label: "إعجاب", Icon: ThumbsUp },
  { kind: "love", label: "أحببته", Icon: Heart },
  { kind: "insight", label: "فكرة لافتة", Icon: Lightbulb },
  { kind: "moved", label: "أثّر فيّ", Icon: Sparkles },
] as const;

export function ReactionBar({ commentId, counts, mine, loggedIn }: { commentId: string; counts: Record<string, number>; mine?: string; loggedIn: boolean }) {
  const [state, setState] = useState({ counts, mine });
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const click = (kind: string) => {
    if (!loggedIn) { setMsg("سجّل الدخول للتفاعل"); return; }
    const prev = state;
    const next = { counts: { ...state.counts }, mine: state.mine };
    if (state.mine) next.counts[state.mine] = Math.max(0, (next.counts[state.mine] ?? 1) - 1);
    if (state.mine === kind) next.mine = undefined; else { next.mine = kind; next.counts[kind] = (next.counts[kind] ?? 0) + 1; }
    setState(next);
    start(async () => { const r = await react(commentId, kind); if (r.error) { setState(prev); setMsg(r.error === "login" ? "سجّل الدخول للتفاعل" : r.error); } });
  };
  return (
    <div className="flex flex-wrap items-center gap-1" aria-busy={pending}>
      {KINDS.map(({ kind, label, Icon }) => (
        <button key={kind} type="button" onClick={() => click(kind)} aria-pressed={state.mine === kind} aria-label={label} title={label}
          className={`btn btn-ghost btn-sm ${state.mine === kind ? "!border-gold !text-gold" : ""}`}>
          <Icon size={14} aria-hidden />{(state.counts[kind] ?? 0) > 0 && <span>{state.counts[kind]}</span>}
        </button>
      ))}
      {msg && <span role="status" className="text-xs text-muted">{msg}</span>}
    </div>
  );
}

export function SpoilerText({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      {!open && <p className="text-xs text-gold mb-1">⚠ يحتوي على حرق للأحداث</p>}
      <div className="spoiler" data-open={open} onClick={() => setOpen(true)} role={open ? undefined : "button"} tabIndex={open ? undefined : 0}
        onKeyDown={(e) => { if (!open && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setOpen(true); } }} aria-label={open ? undefined : "اضغط لإظهار التعليق"}>{children}</div>
    </div>
  );
}

export function CommentForm({ workId, chapterId, parentId, path, loggedIn, placeholder = "اكتب تعليقك…", onDone }: {
  workId: string; chapterId?: string; parentId?: string; path: string; loggedIn: boolean; placeholder?: string; onDone?: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(async (p, fd) => { const r = await postComment(p, fd); if (r?.ok) onDone?.(); return r; }, null);
  if (!loggedIn) {
    return <p className="panel text-sm text-muted"><Link className="text-gold" href={`/auth/login?next=${encodeURIComponent(path)}`}>سجّل الدخول</Link> أو <Link className="text-gold" href="/auth/register">أنشئ حسابًا مجانيًا</Link> لتشارك في النقاش.</p>;
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="workId" value={workId} /><input type="hidden" name="chapterId" value={chapterId ?? ""} />
      <input type="hidden" name="parentId" value={parentId ?? ""} /><input type="hidden" name="path" value={path} />
      <label htmlFor={`c-${parentId ?? "new"}`} className="sr-only">التعليق</label>
      <textarea id={`c-${parentId ?? "new"}`} name="body" required minLength={2} maxLength={2000} className="textarea" placeholder={placeholder} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" name="isSpoiler" /> يحتوي على حرق للأحداث</label>
        <button className="btn btn-solid btn-sm" disabled={pending}>{pending ? "جارٍ الإرسال…" : "أرسل"}</button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function ReplyBox(props: { workId: string; chapterId?: string; parentId: string; path: string; loggedIn: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>ردّ</button>;
  return <div className="mt-2"><CommentForm {...props} placeholder="اكتب ردّك…" onDone={() => setTimeout(() => setOpen(false), 1500)} /></div>;
}

export function ReportButton({ commentId, loggedIn }: { commentId: string; loggedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(reportComment, null);
  if (!loggedIn) return null;
  return (
    <span>
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}><Flag size={13} aria-hidden /> إبلاغ</button>
      {open && (
        <form action={action} className="mt-2 space-y-2 panel">
          <input type="hidden" name="commentId" value={commentId} />
          <label htmlFor={`r-${commentId}`} className="label">سبب البلاغ</label>
          <input id={`r-${commentId}`} name="reason" required minLength={3} maxLength={500} className="input" />
          <Feedback state={state} />
          <button className="btn btn-sm" disabled={pending}>إرسال البلاغ</button>
        </form>
      )}
    </span>
  );
}

/** Follow / favourite toggles. Optimistic, with login redirect when signed out. */
export function WorkActions({ workId, slug, following, favorite, loggedIn }: { workId: string; slug: string; following: boolean; favorite: boolean; loggedIn: boolean }) {
  const router = useRouter();
  const [f, setF] = useState(following); const [v, setV] = useState(favorite);
  const [msg, setMsg] = useState<string | null>(null); const [pending, start] = useTransition();
  const run = (kind: "follow" | "fav") => {
    if (!loggedIn) { router.push(`/auth/login?next=${encodeURIComponent(`/works/${slug}`)}`); return; }
    start(async () => {
      const r = await (kind === "follow" ? toggleFollow(workId, slug) : toggleFavorite(workId, slug));
      if (r.error) setMsg(r.error); else (kind === "follow" ? setF : setV)(!!r.active);
    });
  };
  return (
    <div className="flex flex-wrap gap-2" aria-busy={pending}>
      <button className={`btn btn-sm ${f ? "btn-solid" : ""}`} aria-pressed={f} onClick={() => run("follow")}><UserPlus size={14} aria-hidden /> {f ? "تتابع هذا العمل" : "تابع الفصول الجديدة"}</button>
      <button className={`btn btn-sm ${v ? "btn-solid" : "btn-ghost"}`} aria-pressed={v} onClick={() => run("fav")}><Star size={14} aria-hidden /> {v ? "في مفضلتك" : "أضف إلى المفضلة"}</button>
      {msg && <span role="alert" className="text-sm text-danger self-center">{msg}</span>}
    </div>
  );
}

export function PollCard({ poll, path, loggedIn }: {
  poll: { id: string; kind: string; question: string; closes_at: string | null; results: { option_id: string; label: string; votes: number }[]; myVote: string | null }; path: string; loggedIn: boolean;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null); const [pending, start] = useTransition();
  const [now] = useState(() => Date.now());
  const closed = poll.closes_at ? new Date(poll.closes_at).getTime() < now : false;
  const total = poll.results.reduce((s, r) => s + Number(r.votes), 0);
  const canVote = !poll.myVote && !closed;
  return (
    <div className="panel">
      <p className="eyebrow">{poll.kind === "prediction" ? "توقّع" : "استطلاع"}</p>
      <p className="font-title text-xl mb-3">{poll.question}</p>
      <ul className="space-y-2">
        {poll.results.map((r) => {
          const pct = total ? Math.round((Number(r.votes) / total) * 100) : 0;
          return (
            <li key={r.option_id}>
              {canVote ? (
                <button className="btn btn-ghost w-full justify-between" disabled={pending} onClick={() => {
                  if (!loggedIn) { router.push(`/auth/login?next=${encodeURIComponent(path)}`); return; }
                  start(async () => { const x = await vote(poll.id, r.option_id, path); if (x.error) setMsg(x.error); });
                }}>{r.label}</button>
              ) : (
                <div className="relative border border-line px-3 py-2 overflow-hidden">
                  <div className="absolute inset-y-0 start-0 bg-gold/20" style={{ width: `${pct}%` }} aria-hidden />
                  <div className="relative flex justify-between"><span>{r.label}{poll.myVote === r.option_id && " ✓"}</span><span className="text-muted text-sm">{pct}٪</span></div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted mt-2">{total} صوت{closed ? " · مغلق" : ""}</p>
      {msg && <p role="alert" className="field-error">{msg}</p>}
    </div>
  );
}

export function PredictionForm({ workId, path, loggedIn }: { workId: string; path: string; loggedIn: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(postPrediction, null);
  if (!loggedIn) return <p className="text-sm text-muted"><Link className="text-gold" href={`/auth/login?next=${encodeURIComponent(path)}`}>سجّل الدخول</Link> لتشارك بتوقعك.</p>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="workId" value={workId} /><input type="hidden" name="path" value={path} />
      <label htmlFor="pred" className="label">ما الذي تتوقع أن يحدث؟</label>
      <textarea id="pred" name="body" required minLength={3} maxLength={600} className="textarea !min-h-[90px]" />
      <Feedback state={state} />
      <button className="btn btn-sm" disabled={pending}><BookmarkPlus size={14} aria-hidden /> شارك توقعك</button>
    </form>
  );
}

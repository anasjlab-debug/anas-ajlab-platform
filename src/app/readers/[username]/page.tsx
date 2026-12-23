import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/text";
import { getViewer } from "@/lib/auth";
import { FollowButton } from "@/components/SocialFeed";

type Props = { params: Promise<{ username: string }> };

async function load(username: string) {
  const supabase = await createClient();
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id, username, display_name, bio, favorite_genres, reading_interests, favorite_books, created_at").eq("username", decodeURIComponent(username).toLowerCase()).maybeSingle();
  if (profileError) throw new Error("تعذّر تحميل الملف العام للقارئ.");
  if (!profile) return null;
  const viewer = await getViewer();
  const [badgesResult, commentsResult, postsResult, followersResult, followingResult, viewerFollowResult] = await Promise.all([
    supabase.from("user_badges").select("awarded_at, badges(name_ar, description_ar)").eq("user_id", profile.id).order("awarded_at"),
    supabase.from("comments").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("status", "approved"),
    supabase.from("community_posts").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("is_hidden", false),
    supabase.from("reader_follows").select("follower_id", { count: "exact", head: true }).eq("following_id", profile.id),
    supabase.from("reader_follows").select("following_id", { count: "exact", head: true }).eq("follower_id", profile.id),
    viewer ? supabase.from("reader_follows").select("following_id").eq("follower_id", viewer.id).eq("following_id", profile.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (badgesResult.error || commentsResult.error || postsResult.error || followersResult.error || followingResult.error || viewerFollowResult.error) throw new Error("تعذّر تحميل نشاط القارئ.");
  const badges = badgesResult.data, count = commentsResult.count;
  return {
    profile,
    badges: badges ?? [],
    comments: count ?? 0,
    posts: postsResult.count ?? 0,
    followers: followersResult.count ?? 0,
    following: followingResult.count ?? 0,
    viewer,
    isFollowing: Boolean(viewerFollowResult.data),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await load((await params).username);
  return r ? { title: `${r.profile.display_name} — قارئ في الحلقة`, robots: { index: false } } : { robots: { index: false } };
}

/** Public reader profile: only what the reader chose to make public. Never e-mail or real name. */
export default async function ReaderProfile({ params }: Props) {
  const r = await load((await params).username);
  if (!r) notFound();
  const p = r.profile as typeof r.profile & { favorite_genres?: string[]; reading_interests?: string[]; favorite_books?: string[] };
  return (
    <div className="narrow-x reader-profile py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="font-title text-5xl text-gold">{r.profile.display_name}</h1>
          <p className="text-muted" dir="ltr">@{r.profile.username}</p></div>
        {r.viewer?.id !== r.profile.id && <FollowButton targetId={r.profile.id} following={r.isFollowing} loggedIn={!!r.viewer} />}
      </div>
      <p className="text-sm text-muted mt-4">عضو منذ {formatDate(r.profile.created_at)} · {r.posts} منشور · {r.followers} متابع · {r.following} يتابع</p>
      {r.profile.bio && <p className="font-read text-xl leading-loose mt-6 whitespace-pre-line">{r.profile.bio}</p>}
      {[
        ["الأنواع المفضلة", p.favorite_genres],
        ["اهتمامات القراءة", p.reading_interests],
        ["الكتب المفضلة", p.favorite_books],
      ].map(([label, values]) => Array.isArray(values) && values.length > 0 && (
        <section key={String(label)} className="mt-6">
          <h2 className="font-title text-xl text-gold mb-2">{String(label)}</h2>
          <ul className="flex flex-wrap gap-2">{values.map((value) => <li key={value} className="badge">{value}</li>)}</ul>
        </section>
      ))}
      <h2 className="font-title text-2xl mt-10 mb-3">الأوسمة</h2>
      {r.badges.length === 0 ? <p className="text-muted text-sm">لا أوسمة بعد.</p> : (
        <ul className="grid gap-2 sm:grid-cols-2">{r.badges.map((b, i) => { const bd = b.badges as unknown as { name_ar: string; description_ar: string } | null; return (<li key={i} className="panel"><b className="text-gold font-title text-lg">{bd?.name_ar}</b><p className="text-sm text-muted">{bd?.description_ar}</p></li>); })}</ul>)}
    </div>
  );
}

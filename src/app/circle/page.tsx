import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/auth";
import { EmptyState } from "@/components/WorkCard";
import { formatDate, toBlocks } from "@/lib/text";
import { BlockButton, ChallengeJoinButton, ClubJoinButton, CommunityPostForm, FollowButton, PostActions, PostCommentForm } from "@/components/SocialFeed";

export const metadata: Metadata = { title: "حلقة القرّاء", description: "مجتمع أدبي للقرّاء والكتّاب ومشاركة التجارب الأدبية.", alternates: { canonical: "/circle" } };

const DEFAULT_GUIDELINES = `نتحدث عن الأدب بمحبة واحترام.
لا نسخر من قارئ ولا نهين أحدًا، ونختلف دون إساءة.
نضع علامة «حرق للأحداث» على كل ما يكشف ما لم يقرأه الآخرون.
لا إعلانات ولا روابط ترويجية ولا تكرار للتعليق نفسه.
يحق للمشرفين إخفاء ما يخالف هذه القواعد.`;

export default async function CirclePage() {
  const supabase = await createClient();
  const [settings, viewer, postsRes, worksRes, clubsRes, challengesRes, readersRes] = await Promise.all([
    getSettings(),
    getViewer(),
    supabase.from("community_posts").select("id, user_id, kind, body, created_at, profiles!community_posts_user_id_fkey(id, username, display_name, avatar_url), works(slug, title)").eq("is_hidden", false).order("created_at", { ascending: false }).limit(30),
    supabase.from("works").select("id, title").eq("status", "published").order("published_at", { ascending: false }).limit(40),
    supabase.from("literary_clubs").select("id, slug, name, description").order("created_at", { ascending: false }).limit(6),
    supabase.from("reading_challenges").select("id, slug, title, description, target_count").eq("is_active", true).order("created_at", { ascending: false }).limit(6),
    supabase.from("profiles").select("id, username, display_name, avatar_url, created_at").order("created_at", { ascending: false }).limit(8),
  ]);
  if ([postsRes, worksRes, clubsRes, challengesRes, readersRes].some((result) => result.error)) throw new Error("تعذّر تحميل حلقة القرّاء.");

  const posts = (postsRes.data ?? []) as unknown as {
    id: string; user_id: string; kind: string; body: string; created_at: string;
    profiles: { id: string; username: string; display_name: string; avatar_url: string | null } | null;
    works: { slug: string; title: string } | null;
  }[];
  const works = (worksRes.data ?? []) as { id: string; title: string }[];
  const clubs = (clubsRes.data ?? []) as { id: string; slug: string; name: string; description: string | null }[];
  const challenges = (challengesRes.data ?? []) as { id: string; slug: string; title: string; description: string; target_count: number }[];
  const readers = (readersRes.data ?? []) as { id: string; username: string; display_name: string; avatar_url: string | null }[];
  const postIds = posts.map((post) => post.id);

  const [likeCountsRes, likesMineRes, commentsRes, followsRes, membershipsRes, participationsRes, blocksRes] = await Promise.all([
    postIds.length ? supabase.from("community_post_like_counts").select("post_id, total").in("post_id", postIds) : Promise.resolve({ data: [], error: null }),
    viewer && postIds.length ? supabase.from("community_post_likes").select("post_id").eq("user_id", viewer.id).in("post_id", postIds) : Promise.resolve({ data: [], error: null }),
    postIds.length ? supabase.from("community_post_comments").select("id, post_id, parent_id, body, created_at, profiles(username, display_name)").in("post_id", postIds).eq("is_hidden", false).order("created_at", { ascending: false }).limit(200) : Promise.resolve({ data: [], error: null }),
    viewer ? supabase.from("reader_follows").select("following_id").eq("follower_id", viewer.id) : Promise.resolve({ data: [], error: null }),
    viewer ? supabase.from("club_memberships").select("club_id").eq("user_id", viewer.id) : Promise.resolve({ data: [], error: null }),
    viewer ? supabase.from("challenge_participants").select("challenge_id, progress").eq("user_id", viewer.id) : Promise.resolve({ data: [], error: null }),
    viewer ? supabase.from("reader_blocks").select("blocked_id").eq("blocker_id", viewer.id) : Promise.resolve({ data: [], error: null }),
  ]);
  if ([likeCountsRes, likesMineRes, commentsRes, followsRes, membershipsRes, participationsRes, blocksRes].some((result) => result.error)) throw new Error("تعذّر تحميل تفاعلات الحلقة.");

  const likeCounts = new Map(((likeCountsRes.data ?? []) as { post_id: string; total: number }[]).map((row) => [row.post_id, row.total]));
  const likedPostIds = new Set(((likesMineRes.data ?? []) as { post_id: string }[]).map((row) => row.post_id));
  const comments = (commentsRes.data ?? []) as unknown as { id: string; post_id: string; parent_id: string | null; body: string; created_at: string; profiles: { username: string; display_name: string } | null }[];
  const following = new Set(((followsRes.data ?? []) as { following_id: string }[]).map((row) => row.following_id));
  const joinedClubs = new Set(((membershipsRes.data ?? []) as { club_id: string }[]).map((row) => row.club_id));
  const joinedChallenges = new Map(((participationsRes.data ?? []) as { challenge_id: string; progress: number }[]).map((row) => [row.challenge_id, row.progress]));
  const blocked = new Set(((blocksRes.data ?? []) as { blocked_id: string }[]).map((row) => row.blocked_id));
  const kindLabels: Record<string, string> = {
    thought: "فكرة أدبية", experience: "تجربة قراءة", recommendation: "توصية", question: "سؤال",
    review: "مراجعة", quotation: "اقتباس", discussion: "نقاش",
  };

  return (
    <div className="container-x circle-page">
      <header className="page-intro">
        <p className="eyebrow">مجتمع أدبي حيّ</p>
        <h1 className="font-title text-gold">حلقة القرّاء</h1>
        <p className="text-muted">شارك انطباعك، تابع قرّاءك المفضلين، وانضم إلى نادي أو تحدٍّ أدبي.</p>
      </header>
      <div className="circle-layout grid gap-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,.7fr)]">
        <main>
          <CommunityPostForm loggedIn={!!viewer} works={works} />
          {posts.length === 0 ? (
            <EmptyState title="الحلقة تنتظر أول كلمة">اكتب فكرة أدبية أو شارك تجربة قراءة.</EmptyState>
          ) : (
            <div className="social-feed mt-6 space-y-4">
              {posts.map((post) => {
                const author = post.profiles;
                const postComments = comments.filter((comment) => comment.post_id === post.id && comment.parent_id === null).slice(0, 4);
                const own = viewer?.id === post.user_id;
                return (
                  <article key={post.id} className="social-post panel">
                    <header className="social-post-header">
                      <div className="circle-avatar" aria-hidden>{author?.display_name.slice(0, 1) ?? "ق"}</div>
                      <div className="min-w-0">
                        <Link className="font-title text-lg hover:text-gold" href={author ? `/readers/${encodeURIComponent(author.username)}` : "#"}>{author?.display_name ?? "قارئ"}</Link>
                        <p className="text-xs text-muted">
                          <span className="badge ms-2">{kindLabels[post.kind] ?? "مشاركة"}</span>
                          {formatDate(post.created_at)}
                          {post.works && <> · <Link className="hover:text-gold" href={`/works/${post.works.slug}`}>{post.works.title}</Link></>}
                        </p>
                      </div>
                      {author && !own && <FollowButton targetId={author.id} following={following.has(author.id)} loggedIn={!!viewer} />}
                    </header>
                    <p className="social-post-body font-read text-xl whitespace-pre-line">{post.body}</p>
                    {author && !own && <div className="social-block-row"><BlockButton targetId={author.id} blocked={blocked.has(author.id)} loggedIn={!!viewer} /></div>}
                    <PostActions
                      postId={post.id}
                    authorId={post.user_id}
                    body={post.body}
                    liked={likedPostIds.has(post.id)}
                    likeCount={likeCounts.get(post.id) ?? 0}
                      commentCount={comments.filter((comment) => comment.post_id === post.id).length}
                      loggedIn={!!viewer}
                      own={own}
                    />
                    <section id={`comments-${post.id}`} className="post-comments">
                      {postComments.map((comment) => (
                        <div key={comment.id} className="post-comment-thread">
                          <div className="post-comment"><b>{comment.profiles?.display_name ?? "قارئ"}</b><p>{comment.body}</p></div>
                          {comments.filter((reply) => reply.parent_id === comment.id).map((reply) => (
                            <div key={reply.id} className="post-comment post-comment-reply">
                              <b>{reply.profiles?.display_name ?? "قارئ"}</b><p>{reply.body}</p>
                            </div>
                          ))}
                          <PostCommentForm postId={post.id} parentId={comment.id} loggedIn={!!viewer} label="ردّ على التعليق…" />
                        </div>
                      ))}
                      <PostCommentForm postId={post.id} loggedIn={!!viewer} />
                    </section>
                  </article>
                );
              })}
            </div>
          )}
        </main>
        <aside className="social-sidebar space-y-6">
          <section>
            <h2 className="font-title text-2xl text-gold mb-3">نوادي القراءة</h2>
            {clubs.length === 0 ? <p className="text-sm text-muted">لا نوادٍ منشأة بعد.</p> : (
              <ul className="space-y-3">{clubs.map((club) => (
                <li key={club.id} className="panel">
                  <h3 className="font-title text-xl">{club.name}</h3>
                  {club.description && <p className="text-sm text-muted my-2">{club.description}</p>}
                  <ClubJoinButton clubId={club.id} joined={joinedClubs.has(club.id)} loggedIn={!!viewer} />
                </li>
              ))}</ul>
            )}
          </section>
          <section>
            <h2 className="font-title text-2xl text-gold mb-3">تحديات القراءة</h2>
            {challenges.length === 0 ? <p className="text-sm text-muted">لا تحديات نشطة الآن.</p> : (
              <ul className="space-y-3">{challenges.map((challenge) => (
                <li key={challenge.id} className="panel">
                  <h3 className="font-title text-xl">{challenge.title}</h3>
                  <p className="text-sm text-muted my-2">{challenge.description}</p>
                  <ChallengeJoinButton
                    challengeId={challenge.id}
                    joined={joinedChallenges.has(challenge.id)}
                    progress={joinedChallenges.get(challenge.id) ?? 0}
                    targetCount={challenge.target_count}
                    loggedIn={!!viewer}
                  />
                </li>
              ))}</ul>
            )}
          </section>
          <section>
            <h2 className="font-title text-2xl text-gold mb-3">قرّاء جدد</h2>
            <ul className="space-y-2">{readers.map((reader) => reader.id !== viewer?.id && (
              <li key={reader.id} className="flex items-center justify-between gap-2">
                <Link className="hover:text-gold" href={`/readers/${encodeURIComponent(reader.username)}`}>{reader.display_name}</Link>
                <FollowButton targetId={reader.id} following={following.has(reader.id)} loggedIn={!!viewer} />
              </li>
            ))}</ul>
          </section>
          <section className="panel">
            <h2 className="font-title text-xl text-gold mb-2">آداب الحلقة</h2>
            <div className="space-y-2 text-sm">{toBlocks(settings?.community_guidelines || DEFAULT_GUIDELINES.replace(/\n/g, "\n\n")).map((b, i) => b.type === "p" ? <p key={i}>{b.text}</p> : null)}</div>
          </section>
        </aside>
      </div>
    </div>
  );
}

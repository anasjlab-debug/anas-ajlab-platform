import Link from "next/link";
import { BookOpen, CalendarClock, Quote } from "lucide-react";
import { getAuthor, getFeaturedWork, getLatestChapters, getQuoteOfDay, getRecentWorks, getSettings, getUpcoming } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/env";
import { Cover, EmptyState, WorkCard } from "@/components/WorkCard";
import { Countdown } from "@/components/Countdown";
import { KIND_LABEL } from "@/lib/site";
import { formatDate, toArabicDigits, truncate } from "@/lib/text";

export default async function HomePage() {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const [author, featured, latest, recent, quote, upcoming, settings] = await Promise.all([
    getAuthor(), getFeaturedWork(), getLatestChapters(5), getRecentWorks(6), getQuoteOfDay(), getUpcoming(4), getSettings(),
  ]);
  const authorName = author?.name_ar || author?.name_en || "أنس أجلاب";

  return (
    <>
      {settings?.announcement && <aside className="container-x pt-6" aria-live="polite"><p className="panel border-gold text-center">{settings.announcement}</p></aside>}
      <section className="container-x home-hero" aria-labelledby="home-title">
        <div className="home-hero-copy">
          <p className="eyebrow mb-4">منصة أنس أجلاب الأدبية</p>
          <h1 id="home-title" className="font-title">{authorName}</h1>
          <p className="home-hero-tagline font-title text-gold mt-5">{author?.tagline ?? "رواية، شعر، وتأملات"}</p>
          <p className="home-hero-description mt-5">اقرأ مجانًا بلا تسجيل. وإن أحببت، انضمّ إلى حلقة القرّاء لتتابع الفصول الجديدة وتشارك رأيك وتوقعاتك.</p>
          <div className="home-hero-actions mt-8">
            <Link href="/library" className="btn btn-solid">تصفّح المكتبة</Link>
            <Link href="/circle" className="btn">حلقة القرّاء</Link>
          </div>
        </div>
        {featured ? (
          <Link href={`/works/${featured.slug}`} className="home-hero-book group">
            <p className="eyebrow mb-4">من المكتبة · العمل المختار</p>
            <Cover work={featured} />
            <p className="home-hero-book-title font-title group-hover:text-gold transition-colors">{featured.title}</p>
            <p className="text-center text-sm text-muted">{KIND_LABEL[featured.kind]}</p>
          </Link>
        ) : (
          <div className="home-hero-book home-hero-empty">
            <div className="home-hero-sigil" aria-hidden><BookOpen size={84} strokeWidth={1} /></div>
            <div className="home-hero-empty-copy">
              <p className="eyebrow">رفّ ينتظر الحكاية</p>
              <p className="font-title text-2xl">سيظهر هنا العمل المختار حين ينشره الكاتب.</p>
            </div>
          </div>
        )}
      </section>

      <div className="container-x"><hr className="rule" /></div>

      <section className="container-x home-section grid gap-10 md:grid-cols-2">
        <div>
          <div className="home-section-heading"><div><p className="eyebrow">على امتداد الحكاية</p><h2 className="font-title">أحدث الفصول</h2></div></div>
          {latest.length === 0 ? <EmptyState title="لا فصول منشورة بعد" /> : (
            <ul className="home-latest-list space-y-3">
              {latest.map((c) => (
                <li key={c.id}>
                  <Link href={`/works/${c.works.slug}/chapters/${c.number}`} className="home-latest-link panel block hover:text-gold transition-colors">
                    <span className="home-latest-work text-sm text-muted">{c.works.title}</span>
                    <span className="home-latest-title font-title">الفصل {toArabicDigits(c.number)}: {c.title}</span>
                    {c.published_at && <time className="home-latest-date text-xs text-muted" dateTime={c.published_at}>{formatDate(c.published_at)}</time>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <div className="home-section-heading"><div><p className="eyebrow">موعد اللقاء القادم</p><h2 className="font-title flex items-center gap-2"><CalendarClock aria-hidden /> الفصول القادمة</h2></div></div>
          {upcoming.length === 0 ? <EmptyState title="لا مواعيد معلنة">حين يجدول الكاتب فصلًا جديدًا سيظهر موعده هنا.</EmptyState> : (
            <ul className="space-y-3">
              {upcoming.map((u, i) => (
                <li key={u.id} className="panel upcoming-card">
                  <p className="text-sm text-muted">{u.work!.title} · الفصل {toArabicDigits(u.number)}</p>
                  {u.teaser && <p className="font-title text-lg my-1">{truncate(u.teaser, 120)}</p>}
                  <p className="text-sm">{formatDate(u.scheduled_at, true)}</p>
                  {i === 0 && <div className="mt-2"><Countdown to={u.scheduled_at} /></div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {quote && (
        <section className="home-quote">
          <figure className="narrow-x py-14 text-center">
            <Quote className="mx-auto text-gold mb-4" aria-hidden />
            <blockquote className="font-title text-3xl md:text-5xl leading-relaxed">{quote.text}</blockquote>
            <figcaption className="text-muted mt-4 text-sm">
              {quote.work ? <Link href={`/works/${quote.work.slug}`} className="hover:text-gold">— {quote.work.title}</Link> : quote.source_note ? `— ${quote.source_note}` : null}
            </figcaption>
          </figure>
        </section>
      )}

      <section className="container-x home-section">
        <div className="home-section-heading"><div><p className="eyebrow">رفوف مفتوحة</p><h2 className="font-title">أعمال حديثة</h2></div><Link href="/library" className="text-sm text-muted hover:text-gold">كل الأعمال ←</Link></div>
        {recent.length === 0 ? <EmptyState title="المكتبة فارغة حاليًا" /> : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 md:gap-7">{recent.map((w) => <WorkCard key={w.id} work={w} />)}</div>
        )}
      </section>

      <section className="container-x home-section home-editorial-grid">
        <article className="home-editorial-card">
          <p className="eyebrow">صوت الكاتب</p>
          <h2 className="font-title text-gold mb-2">عن الكاتب</h2>
          {author?.biography ? <p className="text-muted">{truncate(author.biography, 300)}</p> : <p className="text-muted">ستظهر هنا نبذة الكاتب حين يكتبها من الاستوديو.</p>}
          <Link href="/author" className="btn btn-sm mt-4">اقرأ المزيد</Link>
        </article>
        <article className="home-editorial-card">
          <p className="eyebrow">قراءةٌ يرافقها الحوار</p>
          <h2 className="font-title text-gold mb-2">حلقة القرّاء</h2>
          <p className="text-muted">نقاشات حول كل فصل، توقعات واستطلاعات، وردود من الكاتب نفسه. الانضمام مجاني.</p>
          <Link href="/circle" className="btn btn-sm mt-4">ادخل الحلقة</Link>
        </article>
      </section>
    </>
  );
}

function SetupNotice() {
  return (
    <div className="narrow-x py-24">
      <h1 className="font-title text-4xl text-gold mb-4">المنصة تنتظر الإعداد</h1>
      <p className="text-muted">لم تُضبط متغيرات الاتصال بـ Supabase بعد. انسخ <code dir="ltr">.env.example</code> إلى <code dir="ltr">.env.local</code> واملأ القيم، ثم أعد التشغيل. التفاصيل في <code dir="ltr">docs/DEPLOYMENT.md</code>.</p>
    </div>
  );
}

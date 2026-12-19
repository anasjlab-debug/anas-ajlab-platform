import type { Metadata } from "next";
import Link from "next/link";
import { searchWorks } from "@/lib/data";
import { EmptyState, WorkCard } from "@/components/WorkCard";
import { KIND_LABEL } from "@/lib/site";

export const metadata: Metadata = { title: "المكتبة", description: "روايات ودواوين ومقالات وقصص أنس أجلاب.", alternates: { canonical: "/library" } };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; sort?: string }> }) {
  const sp = await searchParams;
  const works = await searchWorks(sp);
  const active = Boolean(sp.q || sp.kind);
  return (
    <div className="container-x library-page">
      <header className="page-intro">
        <p className="eyebrow">رفوف مفتوحة للقراءة</p>
        <h1 className="font-title text-gold">المكتبة</h1>
        <p className="text-muted">كل الأعمال مفتوحة للقراءة بلا تسجيل. ابحث في العناوين، أو اختر النوع والترتيب.</p>
      </header>
      <form role="search" className="library-filter grid gap-3 md:grid-cols-[2fr_1fr_1fr_auto]">
        <div><label htmlFor="q" className="label">بحث</label><input id="q" name="q" defaultValue={sp.q ?? ""} className="input" placeholder="عنوان، كلمة مفتاحية…" maxLength={80} /></div>
        <div><label htmlFor="kind" className="label">النوع</label>
          <select id="kind" name="kind" defaultValue={sp.kind ?? ""} className="select"><option value="">الكل</option>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label htmlFor="sort" className="label">الترتيب</label>
          <select id="sort" name="sort" defaultValue={sp.sort ?? "newest"} className="select"><option value="newest">الأحدث</option><option value="oldest">الأقدم</option><option value="title">الأبجدي</option></select></div>
        <div className="flex items-end"><button className="btn btn-solid w-full" type="submit">تطبيق</button></div>
      </form>
      {works.length === 0 ? (
        <EmptyState title={active ? "لا نتائج مطابقة" : "لا أعمال منشورة بعد"}>
          {active ? <Link href="/library" className="text-gold">إزالة التصفية</Link> : "سيظهر هنا كل ما ينشره الكاتب."}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">{works.map((w) => <WorkCard key={w.id} work={w} />)}</div>
      )}
    </div>
  );
}

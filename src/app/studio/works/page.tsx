import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { KIND_LABEL } from "@/lib/site";
import { EmptyState } from "@/components/WorkCard";

const STATUS: Record<string, string> = { draft: "مسودة", published: "منشور", archived: "مؤرشف" };

export default async function StudioWorks() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("works").select("id, title, slug, kind, status, is_featured, updated_at").order("updated_at", { ascending: false });
  if (error) throw new Error("تعذّر تحميل الأعمال في الاستوديو.");
  return (
    <div>
      <div className="flex items-center justify-between mb-6"><h1 className="font-title text-4xl text-gold">الأعمال</h1><Link href="/studio/works/new" className="btn btn-solid">عمل جديد</Link></div>
      {!data?.length ? <EmptyState title="لا أعمال بعد">ابدأ بإنشاء روايتك أو ديوانك الأول.</EmptyState> : (
        <ul className="divide-y divide-line">{data.map((w) => (
          <li key={w.id}><Link href={`/studio/works/${w.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-gold">
            <span className="font-title text-xl">{w.title}{w.is_featured && <span className="badge ms-2">مختار</span>}</span>
            <span className="text-sm text-muted">{KIND_LABEL[w.kind]} · {STATUS[w.status]}</span></Link></li>))}</ul>)}
    </div>
  );
}

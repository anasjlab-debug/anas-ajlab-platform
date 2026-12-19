import { createClient } from "@/lib/supabase/server";
import { revealEmail, setBan } from "@/app/actions/studio";
import { QuickForm, RevealEmail } from "@/components/studio";
import { formatDate } from "@/lib/text";

export default async function ReadersPage() {
  const supabase = await createClient();
  const [readersResult, privateResult] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name, created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("profile_private").select("user_id, is_banned"),
  ]);
  if (readersResult.error || privateResult.error) throw new Error("تعذّر تحميل قائمة القرّاء.");
  const readers = readersResult.data, priv = privateResult.data;
  const banned = new Set((priv ?? []).filter((p) => p.is_banned).map((p) => p.user_id));
  return (
    <div className="space-y-6">
      <h1 className="font-title text-4xl text-gold">القرّاء</h1>
      <p className="text-sm text-muted">البريد الإلكتروني خاص. يمكنك إظهاره عند الضرورة فقط، ويُسجَّل كل اطلاع في سجل التدقيق. المقيَّد لا يستطيع التعليق أو التوقع.</p>
      {!readers?.length ? <p className="text-muted">لا قرّاء مسجّلون بعد.</p> : (
        <ul className="divide-y divide-line">{readers.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span><b>{r.display_name}</b> <span dir="ltr" className="text-muted text-sm">@{r.username}</span> <span className="text-xs text-muted">· {formatDate(r.created_at)}</span>{banned.has(r.id) && <span className="badge ms-2 !text-danger">مقيَّد</span>}</span>
            <span className="flex items-center gap-2"><RevealEmail userId={r.id} reveal={revealEmail} />
              <QuickForm action={setBan.bind(null, r.id, !banned.has(r.id))} label={banned.has(r.id) ? "رفع التقييد" : "تقييد"} /></span></li>))}</ul>)}
    </div>
  );
}

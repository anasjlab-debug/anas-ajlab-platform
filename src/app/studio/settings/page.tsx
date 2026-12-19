import { createClient } from "@/lib/supabase/server";
import { broadcast, saveAuthor, saveSettings } from "@/app/actions/studio";
import { Area, Input, StudioForm } from "@/components/studio";

export default async function SettingsPage() {
  const supabase = await createClient();
  const [authorResult, settingsResult] = await Promise.all([supabase.from("author_profile").select("*").eq("id", 1).single(), supabase.from("site_settings").select("*").eq("id", 1).single()]);
  if (authorResult.error || settingsResult.error) throw new Error("تعذّر تحميل إعدادات الاستوديو.");
  const a = authorResult.data, s = settingsResult.data;
  const socials = Object.entries((a?.socials as Record<string, string>) ?? {}).map(([k, v]) => `${k}=${v}`).join("\n");
  return (
    <div className="space-y-12">
      <h1 className="font-title text-4xl text-gold">الكاتب والإعدادات</h1>
      <section><h2 className="font-title text-2xl mb-3">ملف الكاتب</h2>
        <StudioForm action={saveAuthor} submit="حفظ ملف الكاتب">
          <div className="grid gap-4 md:grid-cols-3"><Input name="nameAr" label="الاسم بالعربية" defaultValue={a?.name_ar} /><Input name="nameEn" label="الاسم باللاتينية" defaultValue={a?.name_en} dir="ltr" /><Input name="nameFr" label="الاسم بالفرنسية (اختياري)" defaultValue={a?.name_fr} dir="ltr" /></div>
          <Input name="tagline" label="عبارة تعريفية قصيرة" defaultValue={a?.tagline} />
          <Area name="biography" label="النبذة" defaultValue={a?.biography} rows={10} />
          <div className="grid gap-4 md:grid-cols-2"><Input name="photoUrl" label="رابط الصورة" defaultValue={a?.photo_url} dir="ltr" /><Input name="contactEmail" label="بريد التواصل العام (يظهر للجميع)" defaultValue={a?.contact_email} type="email" dir="ltr" /></div>
          <Area name="socials" label="روابط التواصل (سطر لكل رابط: الاسم=الرابط)" defaultValue={socials} rows={4} hint="مثال: Instagram=https://instagram.com/…" />
        </StudioForm></section>
      <section><h2 className="font-title text-2xl mb-3">الحلقة</h2>
        <StudioForm action={saveSettings} submit="حفظ الإعدادات">
          <label className="flex items-center gap-2"><input type="checkbox" name="moderate" defaultChecked={s?.comments_require_moderation} /> مراجعة التعليقات قبل ظهورها للعامة (موصى به)</label>
          <Area name="guidelines" label="آداب الحلقة (اتركها فارغة لاستعمال النص الافتراضي)" defaultValue={s?.community_guidelines} rows={6} />
          <Area name="announcement" label="ملاحظة عامة (اختياري)" defaultValue={s?.announcement} rows={2} />
        </StudioForm></section>
      <section><h2 className="font-title text-2xl mb-1">إعلان للقرّاء</h2><p className="text-sm text-muted mb-3">يصل كإشعار داخلي لكل من فعّل إشعارات الإعلانات. استعمله بقلّة.</p>
        <StudioForm action={broadcast} submit="أرسل الإعلان"><Input name="title" label="العنوان" required /><Area name="body" label="النص" rows={3} /><Input name="link" label="رابط داخلي (اختياري)" dir="ltr" placeholder="/works/my-novel" /></StudioForm></section>
    </div>
  );
}

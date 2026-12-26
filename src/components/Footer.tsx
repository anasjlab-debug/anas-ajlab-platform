import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getViewer } from "@/lib/auth";
import { PushSync } from "@/components/PushSync";
import { SITE } from "@/lib/site";

export async function Footer() {
  let contact: string | null = null;
  let socials: Record<string, string> = {};
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data } = await supabase.from("author_profile").select("contact_email, socials").eq("id", 1).maybeSingle();
    contact = data?.contact_email ?? null;
    socials = (data?.socials as Record<string, string>) ?? {};
  }
  const viewer = await getViewer();
  const links = Object.entries(socials).filter(([, v]) => typeof v === "string" && v.startsWith("https://"));
  return (
    <footer className="site-footer border-t border-line mt-24 no-print">
      <div className="container-x py-10 grid gap-8 md:grid-cols-3 text-sm text-muted">
        <div>
          <p className="font-title text-xl text-gold mb-2">{SITE.name}</p>
          <p>القراءة مجانية للجميع، بلا إعلانات وبلا اشتراكات.</p>
        </div>
        <div>
          <p className="text-ivory mb-2">روابط</p>
          <ul className="space-y-1">
            <li><Link href="/library" className="hover:text-gold">المكتبة</Link></li>
            <li><Link href="/circle" className="hover:text-gold">حلقة القرّاء</Link></li>
            <li><Link href="/author" className="hover:text-gold">عن الكاتب</Link></li>
            <li><Link href="/alerts" className="hover:text-gold">تنبيهات الإصدارات</Link></li>
            <li><Link href="/install" className="hover:text-gold">تثبيت التطبيق</Link></li>
            <li><Link href="/privacy" className="hover:text-gold">الخصوصية</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-ivory mb-2">تواصل</p>
          <ul className="space-y-1">
            {contact && <li><a href={`mailto:${contact}`} className="hover:text-gold">{contact}</a></li>}
            {links.map(([k, v]) => (<li key={k}><a href={v} rel="noopener noreferrer me" target="_blank" className="hover:text-gold">{k}</a></li>))}
            {!contact && links.length === 0 && <li>ستظهر وسائل التواصل هنا حين يضيفها الكاتب.</li>}
          </ul>
        </div>
      </div>
      <PushSync viewerId={viewer?.id ?? null} />
    </footer>
  );
}

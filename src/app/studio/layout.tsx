import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "استوديو الكاتب", robots: { index: false, follow: false } };

const LINKS = [
  ["/studio", "لوحة التحكم"], ["/studio/works", "الأعمال والفصول"], ["/studio/calendar", "تقويم النشر"], ["/studio/moderation", "الإشراف"], ["/studio/notifications", "مركز الإشعارات"],
  ["/studio/quotes", "الاقتباسات"], ["/studio/media", "الوسائط"], ["/studio/readers", "القرّاء"], ["/studio/settings", "الكاتب والإعدادات"],
];

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="container-x studio-shell py-8 grid grid-cols-1 gap-8 md:grid-cols-[200px_1fr]">
      <nav aria-label="قائمة الاستوديو" className="studio-nav md:sticky md:top-24 self-start">
        <p className="font-title text-2xl text-gold mb-3">الاستوديو</p>
        <ul className="flex md:block gap-2 overflow-x-auto md:space-y-1">
          {LINKS.map(([href, label]) => (<li key={href}><Link href={href} className="block px-3 py-2 whitespace-nowrap border border-transparent hover:border-line hover:text-gold">{label}</Link></li>))}
        </ul>
      </nav>
      <div className="studio-content min-w-0">{children}</div>
    </div>
  );
}

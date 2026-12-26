import { InstallGuide } from "@/components/InstallApp";

export const metadata = { title: "تثبيت التطبيق" };

export default function InstallPage() {
  return (
    <div className="narrow-x py-16">
      <h1 className="font-title text-4xl text-gold mb-2">ثبّت المنصة على جهازك</h1>
      <p className="text-muted mb-8">أيقونة على الشاشة الرئيسية، ونافذة قراءة بلا شريط المتصفح.</p>
      <InstallGuide />
    </div>
  );
}

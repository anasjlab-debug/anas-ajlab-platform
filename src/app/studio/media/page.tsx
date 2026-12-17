import { MediaManager } from "@/components/studio";

export default function MediaPage() {
  return (
    <div className="space-y-6">
      <h1 className="font-title text-4xl text-gold">الوسائط</h1>
      <p className="text-sm text-muted">صور (JPG/PNG/WebP حتى 5 ميغابايت) وصوتيات (MP3/OGG/M4A حتى 15 ميغابايت). ارفع الملف ثم انسخ رابطه وألصقه في العمل أو الفصل. ملفات SVG غير مسموحة لأسباب أمنية.</p>
      <MediaManager />
    </div>
  );
}

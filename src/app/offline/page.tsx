export const metadata = { title: "لا يوجد اتصال", robots: { index: false } };

export default function OfflinePage() {
  return (
    <div className="narrow-x offline-page py-24 text-center">
      <h1 className="font-title text-4xl text-gold mb-3">أنت غير متصل بالإنترنت</h1>
      <p className="text-muted">عُد إلى الاتصال ثم حدّث الصفحة لتكمل القراءة.</p>
    </div>
  );
}

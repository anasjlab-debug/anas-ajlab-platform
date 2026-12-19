export default function Loading() {
  return (
    <div className="container-x page-loading" role="status" aria-label="جارٍ تحميل الصفحة">
      <div>
        <div className="loading-mark" aria-hidden />
        <p className="font-title text-2xl text-gold mt-4">نهيّئ لك مساحة القراءة</p>
        <span className="sr-only">جارٍ التحميل</span>
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <div className="container-x page-loading" role="status" aria-label="جارٍ تحميل الصفحة">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny, precached brand mark */}
        <img src="/icons/icon-192.png" alt="" width={72} height={72} className="mx-auto mb-4 rounded-2xl" />
        <div className="loading-mark" aria-hidden />
        <p className="font-title text-2xl text-gold mt-4">نهيّئ لك مساحة القراءة</p>
        <span className="sr-only">جارٍ التحميل</span>
      </div>
    </div>
  );
}

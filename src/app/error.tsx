"use client";

export default function ErrorPage({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="narrow-x error-page py-24 text-center" role="alert">
      <h1 className="font-title text-3xl text-gold">تعذّر تحميل هذه الصفحة</h1>
      <p className="text-muted mt-3">حدثت مشكلة مؤقتة. حاول مرة أخرى بعد قليل.</p>
      <button className="btn btn-solid mt-6" onClick={retry}>إعادة المحاولة</button>
    </div>
  );
}

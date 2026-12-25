import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "الخصوصية", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <div className="narrow-x privacy-page py-14 space-y-4 leading-loose">
      <h1 className="font-title text-5xl text-gold">الخصوصية</h1>
      <p>القراءة في هذه المنصة لا تتطلب حسابًا ولا نتتبّعك بملفات تعريف ارتباط إعلانية؛ لا توجد إعلانات هنا.</p>
      <h2 className="font-title text-2xl text-gold">ما نحفظه عند إنشاء حساب</h2>
      <p>بريدك الإلكتروني وكلمة مرور مشفّرة (لا نراها ولا نخزّنها نصًّا)، واسم العرض واسم المستخدم، وما تحفظه بنفسك: المفضلة والمتابعات وتقدّم القراءة والعلامات والتعليقات.</p>
      <h2 className="font-title text-2xl text-gold">ما يراه الآخرون</h2>
      <p>اسم العرض واسم المستخدم والنبذة التي تكتبها وتعليقاتك المعتمدة وأوسمتك. بريدك الإلكتروني واسمك الحقيقي (إن أضفته) لا يظهران لأي زائر؛ ولا يطّلع عليهما إلا المسؤول المخوّل عند الحاجة.</p>
      <h2 className="font-title text-2xl text-gold">إحصاءات القراءة</h2>
      <p>نعدّ عدد مرات القراءة والإتمام لكل فصل كأرقام مجمّعة لا ترتبط بهويتك.</p>
      <h2 className="font-title text-2xl text-gold">تنبيهات المتصفح</h2>
      <p>لا نشترك لك في شيء دون أن تضغط «فعّل التنبيهات» ثم توافق في متصفحك. نحفظ عندها عنوان الاشتراك الذي تصدره خدمة الإشعار في متصفحك ومفتاحي تشفيره والمواضيع التي اخترتها، ونربطه بحسابك إن كنت مسجّلًا. نعرف إن كان التنبيه قد سُلّم أو نُقر لنعدّه رقمًا مجمّعًا. يمكنك إلغاء الاشتراك في أي وقت من <Link href="/alerts" className="underline hover:text-gold">صفحة التنبيهات</Link>.</p>
      <h2 className="font-title text-2xl text-gold">حذف بياناتك</h2>
      <p>يمكنك حذف حسابك في أي وقت من صفحة «حسابي»، فتُمحى بياناتك الخاصة وتُجهَّل تعليقاتك التي تتعلق بها نقاشات.</p>
    </div>
  );
}

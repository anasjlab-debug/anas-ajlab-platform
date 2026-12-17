export const SITE = {
  name: "منصة أنس أجلاب الأدبية",
  nameEn: "Anas Ajlab Literary Platform",
  authorEn: "Anas Ajlab",
  description: "دار رقمية للرواية والشعر والتأملات الأدبية، وحلقة للقرّاء حول أعمال أنس أجلاب.",
  locale: "ar_MA",
} as const;

export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export const KIND_LABEL: Record<string, string> = {
  novel: "رواية",
  poetry: "ديوان شعر",
  essay: "مقالة أدبية",
  story: "قصة قصيرة",
};

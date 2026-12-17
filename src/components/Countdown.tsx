"use client";
import { useEffect, useState } from "react";
import { toArabicDigits } from "@/lib/text";

export function Countdown({ to }: { to: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, new Date(to).getTime() - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [to]);
  if (left === null) return <span aria-hidden>…</span>;
  if (left === 0) return <span>الفصل متاح الآن — حدّث الصفحة</span>;
  const d = Math.floor(left / 86400000), h = Math.floor(left / 3600000) % 24, m = Math.floor(left / 60000) % 60, s = Math.floor(left / 1000) % 60;
  const part = (n: number, l: string) => (<span className="inline-flex flex-col items-center px-2"><b className="text-2xl font-title text-gold">{toArabicDigits(n)}</b><small className="text-muted">{l}</small></span>);
  return (<span role="timer" aria-label="الوقت المتبقي للفصل القادم" className="inline-flex">{d > 0 && part(d, "يوم")}{part(h, "ساعة")}{part(m, "دقيقة")}{part(s, "ثانية")}</span>);
}

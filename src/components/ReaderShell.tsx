"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AArrowDown, AArrowUp, Bookmark, Expand, List, Moon, Share2, Sun } from "lucide-react";
import { addBookmark, recordView, saveProgress } from "@/app/actions/reader";
import { toArabicDigits } from "@/lib/text";

type Toc = { number: number; title: string }[];
type Prefs = { size: number; leading: number; theme: "dark" | "light" };
const DEFAULTS: Prefs = { size: 1.35, leading: 2.2, theme: "dark" };

function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? { ...fallback, ...JSON.parse(v) } : fallback; } catch { return fallback; }
}
function store(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } }

export function ReaderShell({ chapterId, workSlug, number, title, isLoggedIn, serverProgress, toc, audioUrl, children }: {
  chapterId: string; workSlug: string; number: number; title: string; isLoggedIn: boolean; serverProgress: number;
  toc: Toc; audioUrl: string | null; children: React.ReactNode;
}) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [immersive, setImmersive] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resumeAt, setResumeAt] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ text: string } | null>(null);
  const articleRef = useRef<HTMLElement>(null);
  const lastSaved = useRef(0);
  const completedRef = useRef(false);
  const progressKey = `progress:${chapterId}`;

  const flash = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(null), 2500); }, []);

  // preferences + resume point: localStorage is only readable after hydration (reading it during render would mismatch SSR)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefs(load("reader-prefs", DEFAULTS));
    const local = load<{ p: number }>(progressKey, { p: 0 }).p;
    const best = Math.max(serverProgress, local);
    if (best > 0.03 && best < 0.97) setResumeAt(best);
  }, [progressKey, serverProgress]);

  // count a view once per browser session
  useEffect(() => {
    try { if (sessionStorage.getItem(`v:${chapterId}`)) return; sessionStorage.setItem(`v:${chapterId}`, "1"); } catch { /* ignore */ }
    recordView(chapterId);
  }, [chapterId]);

  const persist = useCallback((p: number, force = false) => {
    const now = Date.now();
    if (!force && now - lastSaved.current < 5000) return;
    lastSaved.current = now;
    const done = p >= 0.97;
    store(progressKey, { p });
    if (isLoggedIn && (done ? !completedRef.current || force : true)) saveProgress(chapterId, p, done || completedRef.current);
    if (done) completedRef.current = true;
  }, [chapterId, isLoggedIn, progressKey]);

  useEffect(() => {
    const onScroll = () => {
      const el = articleRef.current; if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = rect.height - window.innerHeight * 0.6;
      const p = Math.min(1, Math.max(0, total <= 0 ? 1 : -rect.top / total));
      setProgress(p);
      if (p > 0.01) persist(p);
    };
    const flush = () => { const el = articleRef.current; if (el && progress > 0.01) persist(progress, true); };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("pagehide", flush); };
  }, [persist, progress]);

  useEffect(() => {
    const onSel = () => {
      const s = window.getSelection();
      const t = s?.toString().trim() ?? "";
      if (t.length >= 8 && t.length <= 400 && articleRef.current && s?.anchorNode && articleRef.current.contains(s.anchorNode)) setSelection({ text: t });
      else setSelection(null);
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);

  const update = (patch: Partial<Prefs>) => setPrefs((p) => { const n = { ...p, ...patch }; store("reader-prefs", n); return n; });

  const resume = () => {
    const el = articleRef.current; if (!el || resumeAt === null) return;
    const total = el.getBoundingClientRect().height - window.innerHeight * 0.6;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + total * resumeAt, behavior: "smooth" });
    setResumeAt(null);
  };

  const bookmark = async () => {
    const r = await addBookmark(chapterId, progress);
    flash(r.error === "login" ? "سجّل الدخول لحفظ العلامات" : r.error ? r.error : "حُفظت العلامة");
  };

  const shareQuote = async () => {
    if (!selection) return;
    const url = `${location.origin}/works/${workSlug}/chapters/${number}`;
    const payload = `«${selection.text}»\n${url}`;
    try {
      if (navigator.share) await navigator.share({ text: payload });
      else { await navigator.clipboard.writeText(payload); flash("نُسخ الاقتباس مع الرابط"); }
    } catch { /* user cancelled */ }
  };

  const openCard = () => {
    if (!selection || selection.text.length > 280) return flash("اختر مقطعًا أقصر (حتى 280 حرفًا) لبطاقة الصورة");
    const q = new URLSearchParams({ work: workSlug, n: String(number), q: selection.text });
    window.open(`/api/quote-card?${q.toString()}`, "_blank", "noopener");
  };

  return (
    <div className="reader min-h-screen" data-theme={prefs.theme} data-immersive={immersive}
      style={{ ["--reader-size" as string]: `${prefs.size}rem`, ["--reader-leading" as string]: String(prefs.leading) }}>
      <div className="fixed top-0 inset-x-0 h-[3px] z-50 bg-[var(--r-line)]" role="progressbar" aria-label="تقدّم القراءة" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-gold transition-[width] duration-150" style={{ width: `${progress * 100}%`, marginInlineStart: 0 }} />
      </div>

      <div className="reader-chrome reader-toolbar sticky z-30 border-b border-[var(--r-line)] bg-[var(--r-bg)]/95 backdrop-blur no-print">
        <div className="narrow-x flex flex-wrap items-center justify-between gap-2 py-2 text-[var(--r-muted)]">
          <button className="btn btn-ghost btn-sm" onClick={() => setTocOpen(true)} aria-label="فهرس الفصول"><List size={16} aria-hidden /> الفهرس</button>
          <div className="flex items-center gap-1" role="group" aria-label="خيارات القراءة">
            <button className="btn btn-ghost btn-sm" onClick={() => update({ size: Math.max(1, prefs.size - 0.1) })} aria-label="تصغير الخط"><AArrowDown size={16} aria-hidden /></button>
            <button className="btn btn-ghost btn-sm" onClick={() => update({ size: Math.min(2, prefs.size + 0.1) })} aria-label="تكبير الخط"><AArrowUp size={16} aria-hidden /></button>
            <button className="btn btn-ghost btn-sm" onClick={() => update({ leading: prefs.leading >= 2.8 ? 1.8 : +(prefs.leading + 0.2).toFixed(1) })} aria-label="تغيير تباعد الأسطر">↕ {toArabicDigits(prefs.leading.toFixed(1))}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => update({ theme: prefs.theme === "dark" ? "light" : "dark" })} aria-label={prefs.theme === "dark" ? "وضع النهار" : "وضع الليل"}>{prefs.theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}</button>
            <button className="btn btn-ghost btn-sm" onClick={bookmark} aria-label="أضف علامة"><Bookmark size={16} aria-hidden /></button>
            <button className="btn btn-ghost btn-sm" onClick={() => setImmersive(true)} aria-label="وضع القراءة المنغمسة"><Expand size={16} aria-hidden /></button>
          </div>
        </div>
      </div>

      {immersive && (
        <button className="fixed top-3 start-3 z-50 btn btn-ghost btn-sm bg-[var(--r-bg)]" onClick={() => setImmersive(false)}>إنهاء الوضع المنغمس</button>
      )}

      {resumeAt !== null && (
        <div className="narrow-x pt-4"><button className="btn btn-sm" onClick={resume}>تابع من حيث توقفت ({toArabicDigits(Math.round(resumeAt * 100))}٪)</button></div>
      )}

      {audioUrl && (
        <div className="narrow-x pt-4 reader-chrome">
          <p className="text-xs text-[var(--r-muted)] mb-1">موسيقى هادئة اختيارية — لا تُشغَّل إلا بطلبك</p>
          <audio controls preload="none" src={audioUrl} className="w-full" />
        </div>
      )}

      <article ref={articleRef} className="narrow-x py-10" aria-label={title}>{children}</article>

      {selection && (
        <div className="fixed bottom-6 inset-x-0 mx-auto w-fit z-50 flex gap-2 no-print">
          <button onClick={shareQuote} className="btn btn-solid shadow-2xl"><Share2 size={16} aria-hidden /> شارك الاقتباس</button>
          <button onClick={openCard} className="btn bg-[var(--r-bg)] shadow-2xl">بطاقة صورة</button>
        </div>
      )}
      {toast && <div role="status" className="fixed bottom-20 inset-x-0 mx-auto w-fit z-50 panel text-sm text-ivory">{toast}</div>}

      {tocOpen && (
        <div className="fixed inset-0 z-[60] bg-black/70" onClick={() => setTocOpen(false)} role="dialog" aria-modal="true" aria-label="فهرس الفصول">
          <div className="reader-toc-panel absolute inset-y-0 start-0 w-[min(22rem,90vw)] bg-bg2 p-5 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4"><h2 className="font-title text-2xl text-gold">الفصول</h2><button className="btn btn-ghost btn-sm" onClick={() => setTocOpen(false)} autoFocus>إغلاق</button></div>
            <ol className="space-y-1">
              {toc.map((c) => (
                <li key={c.number}><Link href={`/works/${workSlug}/chapters/${c.number}`} className={`block px-3 py-2 hover:bg-bg3 ${c.number === number ? "text-gold" : ""}`} aria-current={c.number === number ? "page" : undefined}>
                  <span className="text-muted text-sm">{toArabicDigits(c.number)}.</span> {c.title}</Link></li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}

import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { rateLimit } from "@/lib/ratelimit";
import { clientKey } from "@/lib/request";

export const runtime = "nodejs";

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const quoteCardFontsPromise = Promise.all([
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-arabic-400-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-arabic-700-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-latin-400-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-latin-700-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-latin-ext-400-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-latin-ext-700-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-vietnamese-400-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/markazi-text-vietnamese-700-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff")),
  readFile(path.join(process.cwd(), "assets/fonts/ibm-plex-sans-arabic-arabic-700-normal.woff")),
]);

/**
 * The image renderer shapes Arabic letters correctly but lays words out left-to-right, so we wrap lines
 * ourselves and emit each line's words in reverse order inside a right-aligned row.
 */
function layoutLines(text: string, fontSize: number, maxWidth: number): string[][] {
  const charW = fontSize * 0.5, gap = fontSize * 0.24; // measured against Markazi Text
  const lines: string[][] = [];
  let current: string[] = [], width = 0;
  for (const word of text.split(" ")) {
    const w = word.length * charW;
    if (current.length && width + gap + w > maxWidth) { lines.push(current); current = []; width = 0; }
    width += (current.length ? gap : 0) + w; current.push(word);
  }
  if (current.length) lines.push(current);
  return lines.map((l) => [...l].reverse());
}

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) return new Response("not configured", { status: 503 });
  if (!rateLimit(`qcard:${await clientKey()}`, 30, 60_000).ok) return new Response("too many requests", { status: 429 });

  const sp = request.nextUrl.searchParams;
  const work = sp.get("work") ?? "", number = Number(sp.get("n")), quote = norm(sp.get("q") ?? "");
  if (!/^[a-z0-9-]{2,80}$/.test(work) || !Number.isInteger(number) || quote.length < 8 || quote.length > 280) return new Response("bad request", { status: 400 });

  const supabase = await createClient();
  const { data: w, error: workError } = await supabase.from("works").select("id, title, accent_color").eq("slug", work).maybeSingle();
  if (workError) return new Response("quote card unavailable", { status: 503 });
  if (!w) return new Response("not found", { status: 404 });
  const { data: c, error: chapterError } = await supabase.from("chapters").select("body, status, scheduled_at").eq("work_id", w.id).eq("number", number).maybeSingle();
  if (chapterError) return new Response("quote card unavailable", { status: 503 });
  const readable = c && (c.status === "published" || c.status === "archived" || (c.status === "scheduled" && c.scheduled_at && new Date(c.scheduled_at) <= new Date()));
  if (!readable || !norm(c.body).includes(quote)) return new Response("quotation not found in this chapter", { status: 404 });

  const [
    regular,
    bold,
    regularLatin,
    boldLatin,
    regularLatinExt,
    boldLatinExt,
    regularVietnamese,
    boldVietnamese,
    regularArabicFallback,
    boldArabicFallback,
  ] = await quoteCardFontsPromise;
  const gold = /^#[0-9a-f]{6}$/i.test(w.accent_color ?? "") ? (w.accent_color as string) : "#c5a46d";
  const size = quote.length > 160 ? 56 : quote.length > 90 ? 68 : 82;
  const lines = layoutLines(quote, size, 1000);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "linear-gradient(160deg,#101522,#080b12)", color: "#f2ebdd", fontFamily: "Markazi, Markazi Latin, IBM Plex Sans Arabic", direction: "ltr", border: `2px solid ${gold}55` }}>
        <div style={{ display: "flex", justifyContent: "flex-end" }}><div style={{ display: "flex", width: 96, height: 5, background: gold }} /></div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", fontSize: size, lineHeight: 1.6 }}>
          {lines.map((words, i) => (<div key={i} style={{ display: "flex", flexDirection: "row", justifyContent: "flex-end" }}>{words.map((w, j) => (<div key={j} style={{ display: "flex", marginLeft: size * 0.24 }}>{w}</div>))}</div>))}
        </div>
        <div style={{ display: "flex", flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", fontSize: 40, color: gold }}>
          <div style={{ display: "flex", flexDirection: "row", fontWeight: 700 }}>{layoutLines(w.title, 40, 700)[0]?.map((x, i) => (<div key={i} style={{ display: "flex", marginLeft: 10 }}>{x}</div>))}</div>
          <div style={{ display: "flex", flexDirection: "row", color: "#a5a5a5", fontSize: 32 }}>{["أجلاب", "أنس"].map((x, i) => (<div key={i} style={{ display: "flex", marginLeft: 8 }}>{x}</div>))}</div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 800,
      fonts: [
        { name: "Markazi", data: regular, weight: 400, style: "normal" },
        { name: "Markazi", data: bold, weight: 700, style: "normal" },
        { name: "Markazi Latin", data: regularLatin, weight: 400, style: "normal" },
        { name: "Markazi Latin", data: boldLatin, weight: 700, style: "normal" },
        { name: "Markazi Latin", data: regularLatinExt, weight: 400, style: "normal" },
        { name: "Markazi Latin", data: boldLatinExt, weight: 700, style: "normal" },
        { name: "Markazi Latin", data: regularVietnamese, weight: 400, style: "normal" },
        { name: "Markazi Latin", data: boldVietnamese, weight: 700, style: "normal" },
        { name: "IBM Plex Sans Arabic", data: regularArabicFallback, weight: 400, style: "normal" },
        { name: "IBM Plex Sans Arabic", data: boldArabicFallback, weight: 700, style: "normal" },
      ],
      headers: { "cache-control": "public, max-age=86400, s-maxage=86400" },
    },
  );
}

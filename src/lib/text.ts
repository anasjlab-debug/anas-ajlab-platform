import { SITE_TZ } from "@/lib/tz";

/** Latin-only URL slug. Returns "" when nothing usable remains (caller must supply one). */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Chapter bodies are plain text: blank line = paragraph, a line of "***" = scene break. */
export type Block = { type: "p"; text: string } | { type: "break" };

export function toBlocks(body: string): Block[] {
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => (/^(\*\s*){3,}$/.test(chunk) || /^[-–—]{3,}$/.test(chunk) ? ({ type: "break" } as Block) : ({ type: "p", text: chunk } as Block)));
}

export function readingMinutes(body: string): number {
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  return Math.max(1, Math.ceil(words / 180));
}

export function toArabicDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

export function formatDate(iso: string | Date, withTime = false): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("ar-MA-u-nu-arab-ca-gregory", {
    dateStyle: "long",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone: SITE_TZ,
  }).format(d);
}

export function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + "…";
}

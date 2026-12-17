import type { MetadataRoute } from "next";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const entries: MetadataRoute.Sitemap = ["", "/library", "/circle", "/author", "/privacy"].map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly", priority: p === "" ? 1 : 0.6 }));
  if (!isSupabaseConfigured()) return entries;
  const supabase = await createClient();
  const [{ data: works }, { data: chapters }, { data: poems }] = await Promise.all([
    supabase.from("works").select("id, slug, updated_at").in("status", ["published", "archived"]),
    supabase.from("chapters").select("number, published_at, updated_at, works!inner(slug)").in("status", ["published", "archived"]),
    supabase.from("poems").select("slug, updated_at, works!inner(slug)").in("status", ["published", "archived"]),
  ]);
  for (const w of works ?? []) entries.push({ url: `${base}/works/${w.slug}`, lastModified: w.updated_at, priority: 0.8 });
  for (const c of (chapters ?? []) as unknown as { number: number; updated_at: string; works: { slug: string } }[]) entries.push({ url: `${base}/works/${c.works.slug}/chapters/${c.number}`, lastModified: c.updated_at, priority: 0.7 });
  for (const p of (poems ?? []) as unknown as { slug: string; updated_at: string; works: { slug: string } }[]) entries.push({ url: `${base}/works/${p.works.slug}/poems/${p.slug}`, lastModified: p.updated_at, priority: 0.6 });
  return entries;
}

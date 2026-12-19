const PUBLIC_IMAGE_BUCKETS = ["covers", "media"] as const;

export function isAllowedStorageImageUrl(
  value: string | null | undefined,
  buckets: readonly string[] = PUBLIC_IMAGE_BUCKETS,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): boolean {
  if (!value || !supabaseUrl) return false;
  try {
    const url = new URL(value);
    const base = new URL(supabaseUrl);
    if (url.origin !== base.origin || url.username || url.password || url.search || url.hash) return false;
    const bucket = url.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/.+$/)?.[1];
    return !!bucket && buckets.includes(bucket);
  } catch {
    return false;
  }
}

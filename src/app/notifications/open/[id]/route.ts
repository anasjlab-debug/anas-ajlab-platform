import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-redirect";

export const dynamic = "force-dynamic";

/** Marks one of the reader's own notifications as opened, then goes to its page. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let link: string | null = null;
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    const supabase = await createClient();
    const opened = await supabase.rpc("open_notification", { p_id: id });
    link = opened.data as string | null;
    // Before migration 0008 the function does not exist: fall back to the reader's own row (RLS).
    if (opened.error) link = (await supabase.from("notifications").select("link").eq("id", id).maybeSingle()).data?.link ?? null;
  }
  return NextResponse.redirect(new URL(safeNext(link, "/notifications"), request.url));
}

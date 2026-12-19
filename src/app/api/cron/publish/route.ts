import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Fallback publisher for hosts without pg_cron. Vercel Cron (and any external pinger such as
 * cron-job.org) can call it with `Authorization: Bearer $CRON_SECRET`.
 * Readers never depend on this: the database already exposes due chapters on time.
 */
export async function GET(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "publisher is not configured" }, { status: 500 });
  }
  const { data, error } = await createServiceClient().rpc("publish_due_chapters");
  if (error) return NextResponse.json({ error: "publish failed" }, { status: 500 });
  return NextResponse.json({ published: data });
}

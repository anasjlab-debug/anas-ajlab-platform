import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/admin";
import { dispatchPush } from "@/lib/push/send";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Called by the database scheduler (its own generated token) or by cron with CRON_SECRET. */
export async function POST(request: NextRequest) {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!token || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let allowed = !!process.env.CRON_SECRET && matches(token, process.env.CRON_SECRET);
  if (!allowed && /^[0-9a-f]{64}$/.test(token)) {
    const { data } = await createServiceClient().rpc("push_verify_token", { p_token: token });
    allowed = data === true;
  }
  if (!allowed) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await dispatchPush();
  return NextResponse.json(result ?? { skipped: true });
}

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { subscriptionSchema, isPushEndpoint } from "@/lib/notifications";
import { rateLimit } from "@/lib/ratelimit";
import { isSameOrigin } from "@/lib/push/request";

export const dynamic = "force-dynamic";

function reject(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!rateLimit(`push:${ip}`, 60, 10 * 60_000).ok) return NextResponse.json({ error: "too many requests" }, { status: 429 });
  return null;
}

/** Stores (or refreshes) a browser subscription. A signed-in reader is linked by the session cookie. */
export async function POST(request: NextRequest) {
  const refused = reject(request);
  if (refused) return refused;
  const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid subscription" }, { status: 400 });
  const { endpoint, keys, topics } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("push_register", { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_topics: topics ?? null });
  if (error) {
    console.error("push register failed", { code: error.code, message: error.message });
    return NextResponse.json({ error: "registration failed" }, { status: 503 });
  }
  return NextResponse.json({ topics: data });
}

export async function DELETE(request: NextRequest) {
  const refused = reject(request);
  if (refused) return refused;
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string" || !isPushEndpoint(body.endpoint)) return NextResponse.json({ error: "invalid subscription" }, { status: 400 });
  const supabase = await createClient();
  const { error } = await supabase.rpc("push_unsubscribe", { p_endpoint: body.endpoint });
  if (error) return NextResponse.json({ error: "unsubscribe failed" }, { status: 503 });
  return NextResponse.json({ ok: true });
}

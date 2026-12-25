import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/push/request";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  if (typeof body?.token === "string" && /^[0-9a-f-]{36}$/i.test(body.token)) {
    const supabase = await createClient();
    await supabase.rpc("push_record_click", { p_token: body.token });
  }
  return new NextResponse(null, { status: 204 });
}

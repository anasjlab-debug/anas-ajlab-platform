import "server-only";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/admin";
import { isPushEndpoint } from "@/lib/notifications";

export type Delivery = {
  id: number; endpoint: string; p256dh: string; auth: string; announcement_id: string; work_id: string | null;
  category: string; title: string; body: string | null; link: string | null; image_url: string | null; click_token: string;
};

export function vapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY, privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || process.env.NEXT_PUBLIC_SITE_URL || "" };
}

export function payloadFor(d: Delivery): string {
  return JSON.stringify({
    title: d.title,
    body: d.body ?? "",
    url: d.link ?? "/",
    image: d.image_url ?? undefined,
    tag: d.work_id ?? d.announcement_id,
    token: d.click_token,
  });
}

/** Returns the push service's HTTP status, or 0 for a network failure (which is retried). */
export type Transport = (delivery: Delivery, payload: string) => Promise<number>;

const webPushTransport = (config: NonNullable<ReturnType<typeof vapidConfig>>): Transport => async (d, payload) => {
  try {
    const res = await webpush.sendNotification(
      { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
      payload,
      { vapidDetails: config, TTL: 86_400, timeout: 10_000 },
    );
    return res.statusCode;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (!status) console.error("push send failed", e instanceof Error ? e.message : "unknown error");
    return status ?? 0;
  }
};

/** Drains the queue in batches until it is empty or the time budget is spent. Safe to run concurrently. */
export async function drainQueue(db: SupabaseClient, transport: Transport, budgetMs = 40_000) {
  const started = Date.now();
  const result = { attempted: 0, delivered: 0 };
  while (Date.now() - started < budgetMs) {
    const { data, error } = await db.rpc("push_claim_deliveries", { p_limit: 50 });
    if (error) throw new Error(`push claim failed: ${error.message}`);
    const batch = (data ?? []) as Delivery[];
    if (!batch.length) break;
    for (let i = 0; i < batch.length; i += 10) {
      await Promise.all(batch.slice(i, i + 10).map(async (d) => {
        const status = isPushEndpoint(d.endpoint) ? await transport(d, payloadFor(d)) : 410;
        result.attempted++;
        if (status >= 200 && status < 300) result.delivered++;
        const { error: completeError } = await db.rpc("push_complete_delivery", { p_id: d.id, p_http_status: status });
        if (completeError) console.error("push completion failed", completeError.message);
      }));
    }
  }
  return result;
}

/** Never throws: publishing and Studio actions must not fail because push is unavailable. */
export async function dispatchPush() {
  try {
    const config = vapidConfig();
    if (!config || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
    return await drainQueue(createServiceClient(), webPushTransport(config));
  } catch (e) {
    console.error("push dispatch failed", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

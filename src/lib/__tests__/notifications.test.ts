import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { announcementSchema, isPushEndpoint, isSafeInternalPath, subscriptionSchema } from "@/lib/notifications";
import { drainQueue, payloadFor, type Delivery } from "@/lib/push/send";
import { isSameOrigin } from "@/lib/push/request";

const delivery = (id: number, endpoint = "https://fcm.googleapis.com/fcm/send/abc"): Delivery => ({
  id, endpoint, p256dh: "p", auth: "a", announcement_id: "n1", work_id: null, category: "announcement",
  title: "عنوان", body: null, link: null, image_url: null, click_token: "t",
});

describe("push endpoint guard", () => {
  it("accepts the real push services", () => {
    for (const url of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://db5p.notify.windows.com/w/?token=x"]) {
      expect(isPushEndpoint(url)).toBe(true);
    }
  });
  it("rejects anything the server should not call", () => {
    for (const url of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/x", "https://fcm.googleapis.com.evil.test/x", "https://evil.test/https://fcm.googleapis.com/x", "https://fcm.googleapis.com@evil.test/x", "https://fcm.googleapis.com:8443/x"]) {
      expect(isPushEndpoint(url)).toBe(false);
    }
  });
});

describe("input validation", () => {
  const base = { id: "a0000000-0000-4000-8000-000000000001", title: "إعلان", body: "", category: "announcement", audience: "everyone", link: "", imageUrl: "", workId: "", mode: "send" };
  it("only allows same-site destinations", () => {
    expect(isSafeInternalPath("/works/x")).toBe(true);
    for (const bad of ["//evil.test", "/\\evil.test", "https://evil.test", "javascript:alert(1)", "/a\nb"]) expect(isSafeInternalPath(bad)).toBe(false);
  });
  it("requires a work for the followers audience", () => {
    expect(announcementSchema.safeParse(base).success).toBe(true);
    expect(announcementSchema.safeParse({ ...base, audience: "followers" }).success).toBe(false);
  });
  it("rejects malformed subscriptions", () => {
    expect(subscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "short", auth: "short" } }).success).toBe(false);
  });
  it("requires a same-origin request", () => {
    const request = (origin?: string) => new Request("https://site.test/api", { headers: { host: "site.test", ...(origin ? { origin } : {}) } });
    expect(isSameOrigin(request("https://site.test"))).toBe(true);
    expect(isSameOrigin(request("https://evil.test"))).toBe(false);
    expect(isSameOrigin(request())).toBe(false);
  });
});

describe("delivery worker", () => {
  function fakeDb(batches: Delivery[][]) {
    const completed: [number, number][] = [];
    const rpc = vi.fn(async (name: string, args: Record<string, number>) => {
      if (name === "push_claim_deliveries") return { data: batches.shift() ?? [], error: null };
      completed.push([args.p_id, args.p_http_status]);
      return { data: null, error: null };
    });
    return { db: { rpc } as unknown as SupabaseClient, completed };
  }
  it("records every outcome and stops when the queue is empty", async () => {
    const { db, completed } = fakeDb([[delivery(1), delivery(2), delivery(3, "https://evil.test/x")]]);
    const transport = vi.fn(async (d: Delivery) => (d.id === 1 ? 201 : 503));
    await expect(drainQueue(db, transport)).resolves.toEqual({ attempted: 3, delivered: 1 });
    expect(completed.sort()).toEqual([[1, 201], [2, 503], [3, 410]]);
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("builds a payload that always has a destination", () => {
    expect(JSON.parse(payloadFor(delivery(1)))).toMatchObject({ url: "/", tag: "n1", token: "t" });
  });
});

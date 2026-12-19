import { describe, expect, it } from "vitest";
import { slugify, toBlocks, readingMinutes, toArabicDigits, truncate } from "../text";
import { safeNext } from "../safe-redirect";
import { rateLimit } from "../ratelimit";
import { registerSchema, commentSchema, chapterSchema, workSchema } from "../validation";
import { isAllowedStorageImageUrl } from "../storage-url";

describe("text", () => {
  it("slugifies latin and returns empty for pure Arabic", () => {
    expect(slugify("The Last Rain!")).toBe("the-last-rain");
    expect(slugify("المطر الأخير")).toBe("");
  });
  it("splits paragraphs and scene breaks without touching the wording", () => {
    const b = toBlocks("الأولى\n\n***\n\nالثانية\nسطر ثان");
    expect(b).toEqual([{ type: "p", text: "الأولى" }, { type: "break" }, { type: "p", text: "الثانية\nسطر ثان" }]);
  });
  it("estimates reading time, minimum one minute", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutes(Array(361).fill("كلمة").join(" "))).toBe(3);
  });
  it("converts digits and truncates", () => {
    expect(toArabicDigits(2026)).toBe("٢٠٢٦");
    expect(truncate("a".repeat(50), 10)).toHaveLength(10);
  });
});

describe("safeNext (open-redirect protection)", () => {
  it.each([
    ["https://evil.test", "/"],
    ["//evil.test", "/"],
    ["/\\evil.test", "/"],
    ["javascript:alert(1)", "/"],
    ["", "/"],
    ["/\nfoo", "/"],
  ])("rejects %s", (input, out) => expect(safeNext(input)).toBe(out));
  it("accepts same-site paths", () => {
    expect(safeNext("/works/a/chapters/2?x=1#c")).toBe("/works/a/chapters/2?x=1#c");
    expect(safeNext(null, "/account")).toBe("/account");
  });
});

describe("rateLimit", () => {
  it("blocks after the limit and recovers after the window", () => {
    const k = "t" + Math.random();
    expect(rateLimit(k, 2, 1000, 0).ok).toBe(true);
    expect(rateLimit(k, 2, 1000, 10).ok).toBe(true);
    const blocked = rateLimit(k, 2, 1000, 20);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
    expect(rateLimit(k, 2, 1000, 1500).ok).toBe(true);
  });
});

describe("validation", () => {
  const good = { email: "A@Example.com", password: "kitab12345", username: "قارئ_1", displayName: "قارئ" };
  it("accepts a valid registration and normalises the email", () => {
    const r = registerSchema.safeParse(good);
    expect(r.success && r.data.email).toBe("a@example.com");
  });
  it("rejects weak passwords and bad usernames", () => {
    expect(registerSchema.safeParse({ ...good, password: "short1" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...good, password: "onlyletterslong" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...good, username: "a b" }).success).toBe(false);
  });
  it("limits comment length", () => {
    expect(commentSchema.safeParse({ body: "x".repeat(2001) }).success).toBe(false);
    expect(commentSchema.safeParse({ body: "نص جميل" }).success).toBe(true);
  });
  it("requires a future date for scheduled chapters", () => {
    const base = { title: "ف", slug: "ch-1", number: "1", body: "x", status: "scheduled" };
    expect(chapterSchema.safeParse({ ...base }).success).toBe(false);
    expect(chapterSchema.safeParse({ ...base, scheduledAt: new Date(Date.now() - 1000).toISOString() }).success).toBe(false);
    expect(chapterSchema.safeParse({ ...base, scheduledAt: new Date(Date.now() + 3600_000).toISOString() }).success).toBe(true);
  });
  it("rejects non-https media URLs and bad slugs", () => {
    const base = { title: "ر", slug: "ok-slug", kind: "novel", status: "draft" };
    expect(workSchema.safeParse({ ...base, coverUrl: "http://x.test/a.png" }).success).toBe(false);
    expect(workSchema.safeParse({ ...base, coverUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(workSchema.safeParse({ ...base, slug: "Bad Slug" }).success).toBe(false);
    expect(workSchema.safeParse({ ...base, coverUrl: "https://x.test/a.png" }).success).toBe(true);
  });
});

describe("Supabase image URLs", () => {
  const base = "https://project-id.supabase.co";
  it("allows public images only from the configured project and selected bucket", () => {
    expect(isAllowedStorageImageUrl(`${base}/storage/v1/object/public/covers/book.webp`, ["covers"], base)).toBe(true);
    expect(isAllowedStorageImageUrl(`${base}/storage/v1/object/public/media/chapter.webp`, ["media"], base)).toBe(true);
  });
  it("rejects other hosts, buckets, and query-string URLs", () => {
    expect(isAllowedStorageImageUrl("https://other.supabase.co/storage/v1/object/public/covers/book.webp", ["covers"], base)).toBe(false);
    expect(isAllowedStorageImageUrl(`${base}/storage/v1/object/public/avatars/photo.webp`, ["covers"], base)).toBe(false);
    expect(isAllowedStorageImageUrl(`${base}/storage/v1/object/public/covers/book.webp?token=x`, ["covers"], base)).toBe(false);
  });
});

import { zonedLocalToUtc, utcToZonedInput } from "../tz";
describe("scheduling time zone conversion", () => {
  // Offsets come from the tz database: Morocco was UTC+1 until 2026-09-20 and is on permanent UTC+0 since.
  it("uses UTC+1 for Morocco before the September 2026 switch", () => {
    expect(zonedLocalToUtc("2026-07-01T20:00", "Africa/Casablanca")!.toISOString()).toBe("2026-07-01T19:00:00.000Z");
  });
  it("uses UTC+0 for Morocco after the switch (launch week, 2026-12-19)", () => {
    expect(zonedLocalToUtc("2026-12-19T20:00", "Africa/Casablanca")!.toISOString()).toBe("2026-12-19T20:00:00.000Z");
  });
  it("handles zones with DST on both sides of a change (Europe/Paris)", () => {
    expect(zonedLocalToUtc("2026-12-19T20:00", "Europe/Paris")!.toISOString()).toBe("2026-12-19T19:00:00.000Z");
    expect(zonedLocalToUtc("2026-07-01T20:00", "Europe/Paris")!.toISOString()).toBe("2026-07-01T18:00:00.000Z");
  });
  it("round-trips through the datetime-local input", () => {
    for (const tz of ["Africa/Casablanca", "Europe/Paris", "America/New_York"]) {
      const d = zonedLocalToUtc("2026-12-20T20:00", tz)!;
      expect(utcToZonedInput(d, tz)).toBe("2026-12-20T20:00");
    }
  });
  it("rejects malformed input", () => {
    expect(zonedLocalToUtc("tomorrow")).toBeNull();
  });
});

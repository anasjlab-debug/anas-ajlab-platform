import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { detectPlatform, dismissedRecently, guideFor, STARTUP_IMAGES } from "@/lib/pwa";

const png = (path: string) => { const b = readFileSync(path); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

describe("web app manifest", () => {
  const m = manifest();
  it("is installable", () => {
    expect(m.name && m.short_name && m.start_url === "/" && m.display === "standalone").toBeTruthy();
    expect(m.icons?.some((i) => i.sizes === "192x192")).toBe(true);
    expect(m.icons?.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
  });
  it("declares icons at their real size", () => {
    for (const icon of m.icons ?? []) expect(png(`public${icon.src}`).join("x")).toBe(icon.sizes);
  });
  it("has a correctly sized image for every iOS startup screen", () => {
    for (const s of STARTUP_IMAGES) expect(`/splash/${png(`public${s.url}`).join("x")}.png`).toBe(s.url);
  });
});

describe("service worker", () => {
  const sw = readFileSync("public/sw.js", "utf8");
  it("precaches only the public offline page and icon, without cookies", () => {
    expect(sw).toContain('const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];');
    expect(sw).toContain('credentials: "omit"');
  });
  it("never stores page or API responses", () => {
    expect(sw.match(/cache\.put/g)).toHaveLength(1);
    expect(sw).toContain('if (!hashed && !url.pathname.startsWith("/icons/")) return;');
  });
});

describe("install helpers", () => {
  it("recognises platforms, including iPadOS", () => {
    expect(detectPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)")).toBe("ios");
    expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe("ios");
    expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X)")).toBe("other");
    expect(detectPlatform("Mozilla/5.0 (Linux; Android 15)")).toBe("android");
  });
  it("picks the steps that fit the browser", () => {
    expect(guideFor("Mozilla/5.0 (iPhone) Version/18.0 Safari/604.1")).toBe("ios-safari");
    expect(guideFor("Mozilla/5.0 (iPhone) CriOS/130.0")).toBe("ios-other");
    expect(guideFor("Mozilla/5.0 (Linux; Android 15) Chrome/130")).toBe("android");
    expect(guideFor("Mozilla/5.0 (Windows NT 10.0) Chrome/130")).toBe("desktop");
    expect(guideFor("Mozilla/5.0 (iPhone) Instagram 300")).toBe("inapp");
  });
  it("stays quiet for two weeks after dismissal", () => {
    const now = 1_800_000_000_000;
    expect(dismissedRecently(String(now - 86_400_000), now)).toBe(true);
    expect(dismissedRecently(String(now - 15 * 86_400_000), now)).toBe(false);
    expect(dismissedRecently(null, now)).toBe(false);
  });
});

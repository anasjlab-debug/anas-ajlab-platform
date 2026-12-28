/** iPhone and iPad portrait screens: [CSS width, CSS height, pixel ratio]. One image per size lives in public/splash. */
const SCREENS: [number, number, number][] = [
  [375, 667, 2], [414, 896, 2], [414, 896, 3], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [428, 926, 3],
  [430, 932, 3], [440, 956, 3], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1194, 2], [1024, 1366, 2],
];

export const STARTUP_IMAGES = SCREENS.map(([w, h, r]) => ({
  url: `/splash/${w * r}x${h * r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}));

export type Platform = "ios" | "android" | "other";
export type Guide = "inapp" | "ios-safari" | "ios-other" | "android" | "desktop";

export function detectPlatform(userAgent: string, touchPoints = 0): Platform {
  // iPadOS presents itself as a Mac; the touch screen gives it away.
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1)) return "ios";
  return /android/i.test(userAgent) ? "android" : "other";
}

/** Which written steps apply to this browser. In-app browsers usually cannot install at all. */
export function guideFor(userAgent: string, touchPoints = 0): Guide {
  if (/FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|musical_ly|; wv\)/i.test(userAgent)) return "inapp";
  const platform = detectPlatform(userAgent, touchPoints);
  if (platform !== "ios") return platform === "other" ? "desktop" : platform;
  return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(userAgent) ? "ios-other" : "ios-safari";
}

export const DISMISS_DAYS = 14;

export function dismissedRecently(stored: string | null, now = Date.now()): boolean {
  const at = Number(stored);
  return Number.isFinite(at) && at > 0 && now - at < DISMISS_DAYS * 86_400_000;
}

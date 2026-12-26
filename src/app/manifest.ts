import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name, short_name: "أنس أجلاب", description: SITE.description, lang: "ar", dir: "rtl",
    id: "/", start_url: "/", scope: "/", display: "standalone", background_color: "#080b12", theme_color: "#080b12",
    categories: ["books", "education"], prefer_related_applications: false,
    shortcuts: [
      { name: "المكتبة", url: "/library", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "حلقة القرّاء", url: "/circle", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "تنبيهات الإصدارات", url: "/alerts", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

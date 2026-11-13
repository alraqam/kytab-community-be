import type { MetadataRoute } from "next";

/** Installable app (PWA). Colors follow the regular theme tokens. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kytab Davra",
    short_name: "Kytab Davra",
    description: "Kitobxonlar hamjamiyati: spoylersiz kitob klublari, javon va taqrizlar.",
    lang: "uz",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f9fafc",
    theme_color: "#1f5fa7",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}

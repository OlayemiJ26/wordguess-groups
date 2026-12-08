import type { MetadataRoute } from "next";

// No start_url on purpose: adding to the home screen from a league page reopens that league.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WordRush",
    short_name: "WordRush",
    description: "Guess the five-letter word. Solo, live group games and head-to-head leagues.",
    scope: "/",
    display: "standalone",
    background_color: "#0f1420",
    theme_color: "#0f1420",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

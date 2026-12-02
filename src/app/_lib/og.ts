import type { OpenGraphImage } from "@core/client/meta";

export interface OgUrlOptions {
  title?: string;
  description?: string;
  eyebrow?: string;
  theme?: "light" | "dark";
}

export function buildOgImageUrl(options: OgUrlOptions = {}): string {
  const params = new URLSearchParams();
  if (options.title) params.set("title", options.title);
  if (options.description) params.set("description", options.description);
  if (options.eyebrow) params.set("eyebrow", options.eyebrow);
  if (options.theme) params.set("theme", options.theme);
  const query = params.toString();
  return query ? `/api/og?${query}` : "/api/og";
}

export function buildOgMetadata(
  options: OgUrlOptions & { alt?: string } = {},
): {
  openGraphImages: OpenGraphImage[];
  twitterImages: string[];
} {
  const url = buildOgImageUrl(options);
  return {
    openGraphImages: [
      {
        url,
        width: 1200,
        height: 630,
        type: "image/png",
        alt: options.alt ?? options.title ?? "Julian Maggio",
      },
    ],
    twitterImages: [url],
  };
}

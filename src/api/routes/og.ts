import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Elysia, t } from "elysia";
import type { Font } from "satori";
import { env } from "../../../core/server/env.js";
import { siteConfig } from "../../../site.config.js";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const MAX_TITLE_LEN = 120;
const MAX_DESCRIPTION_LEN = 180;
const MAX_EYEBROW_LEN = 60;
const MAX_CACHE_ENTRIES = 64;

export type OgTheme = "light" | "dark";

export interface OgImageParams {
  title?: string | undefined;
  description?: string | undefined;
  eyebrow?: string | undefined;
  theme?: OgTheme | undefined;
}

interface Palette {
  bg: string;
  fg: string;
  muted: string;
  border: string;
}

const PALETTES: Record<OgTheme, Palette> = {
  light: {
    bg: "#faf8f5",
    fg: "#222222",
    muted: "#555555",
    border: "#e0dad0",
  },
  dark: {
    bg: "#161513",
    fg: "#edeae4",
    muted: "#a6a097",
    border: "#2e2b27",
  },
};

let cachedRequire: ReturnType<typeof createRequire> | null = null;
let satoriModulePromise: Promise<typeof import("satori")> | null = null;
let resvgModulePromise: Promise<typeof import("@resvg/resvg-wasm")> | null =
  null;
let wasmInitPromise: Promise<void> | null = null;
let cachedFonts: Font[] | null = null;

function resolveViaRequire(specifier: string): string {
  if (!cachedRequire) {
    cachedRequire = createRequire(join(process.cwd(), "package.json"));
  }
  return cachedRequire.resolve(specifier);
}

function readBufferAsArrayBuffer(
  directPath: string,
  specifier: string,
): ArrayBuffer {
  const filePath = existsSync(directPath)
    ? directPath
    : resolveViaRequire(specifier);
  const buf = readFileSync(filePath);
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return copy.buffer;
}

function loadSatori(): Promise<typeof import("satori")> {
  if (!satoriModulePromise) {
    satoriModulePromise = import("satori").catch((err: unknown) => {
      satoriModulePromise = null;
      throw err;
    });
  }
  return satoriModulePromise;
}

function loadResvg(): Promise<typeof import("@resvg/resvg-wasm")> {
  if (!resvgModulePromise) {
    resvgModulePromise = import("@resvg/resvg-wasm").catch((err: unknown) => {
      resvgModulePromise = null;
      throw err;
    });
  }
  return resvgModulePromise;
}

function ensureWasm(): Promise<void> {
  if (!wasmInitPromise) {
    wasmInitPromise = (async () => {
      const { initWasm } = await loadResvg();
      const wasmBytes = readBufferAsArrayBuffer(
        join(process.cwd(), "node_modules/@resvg/resvg-wasm/index_bg.wasm"),
        "@resvg/resvg-wasm/index_bg.wasm",
      );
      try {
        await initWasm(wasmBytes);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!/already initialized/i.test(message)) {
          wasmInitPromise = null;
          throw err;
        }
      }
    })();
  }
  return wasmInitPromise;
}

function loadFonts(): Font[] {
  if (cachedFonts) return cachedFonts;

  cachedFonts = [
    {
      name: "Libre Baskerville",
      data: readBufferAsArrayBuffer(
        join(
          process.cwd(),
          "node_modules/@fontsource/libre-baskerville/files/libre-baskerville-latin-400-normal.woff",
        ),
        "@fontsource/libre-baskerville/files/libre-baskerville-latin-400-normal.woff",
      ),
      weight: 400,
      style: "normal",
    },
    {
      name: "Libre Baskerville",
      data: readBufferAsArrayBuffer(
        join(
          process.cwd(),
          "node_modules/@fontsource/libre-baskerville/files/libre-baskerville-latin-400-italic.woff",
        ),
        "@fontsource/libre-baskerville/files/libre-baskerville-latin-400-italic.woff",
      ),
      weight: 400,
      style: "italic",
    },
    {
      name: "Libre Baskerville",
      data: readBufferAsArrayBuffer(
        join(
          process.cwd(),
          "node_modules/@fontsource/libre-baskerville/files/libre-baskerville-latin-700-normal.woff",
        ),
        "@fontsource/libre-baskerville/files/libre-baskerville-latin-700-normal.woff",
      ),
      weight: 700,
      style: "normal",
    },
  ];
  return cachedFonts;
}

function logOgError(err: unknown) {
  if (env.NODE_ENV === "test") return;
  const record =
    typeof err === "object" && err !== null
      ? (err as {
          name?: unknown;
          message?: unknown;
          specifier?: unknown;
          referrer?: unknown;
          stack?: unknown;
        })
      : null;
  const details = {
    level: "error",
    scope: "og",
    name:
      typeof record?.name === "string"
        ? record.name
        : err instanceof Error
          ? err.name
          : typeof err,
    message:
      typeof record?.message === "string"
        ? record.message
        : err instanceof Error
          ? err.message
          : String(err),
    ...(typeof record?.specifier === "string"
      ? { specifier: record.specifier }
      : {}),
    ...(typeof record?.referrer === "string"
      ? { referrer: record.referrer }
      : {}),
    timestamp: new Date().toISOString(),
  };
  console.error(JSON.stringify(details));
}

function clampText(
  value: string | undefined,
  maxLength: number,
): string | undefined {
  if (!value) return undefined;
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function resolveHostname(): string {
  try {
    return new URL(siteConfig.url).hostname.replace(/^www\./, "");
  } catch {
    return siteConfig.name;
  }
}

interface SatoriNode {
  type: string;
  props: {
    style?: Record<string, string | number>;
    children?: string | SatoriNode | Array<string | SatoriNode>;
  };
}

export async function renderOgSvg(params: OgImageParams = {}): Promise<string> {
  const customTitle = clampText(params.title, MAX_TITLE_LEN);
  const title = customTitle ?? siteConfig.name;
  const description =
    clampText(params.description, MAX_DESCRIPTION_LEN) ??
    (customTitle
      ? undefined
      : clampText(siteConfig.description, MAX_DESCRIPTION_LEN));
  const eyebrow = clampText(params.eyebrow, MAX_EYEBROW_LEN);
  const theme: OgTheme = params.theme === "dark" ? "dark" : "light";
  const palette = PALETTES[theme];
  const host = resolveHostname();

  const titleFontSize = title.length > 52 ? 46 : title.length > 28 ? 56 : 68;

  const mainChildren: SatoriNode[] = [];
  if (eyebrow) {
    mainChildren.push({
      type: "div",
      props: {
        style: {
          fontSize: 24,
          color: palette.muted,
          marginBottom: 22,
          letterSpacing: "0.01em",
        },
        children: eyebrow,
      },
    });
  }

  mainChildren.push({
    type: "div",
    props: {
      style: {
        fontSize: titleFontSize,
        fontWeight: 400,
        lineHeight: 1.2,
        letterSpacing: "-0.02em",
        color: palette.fg,
      },
      children: title,
    },
  });

  if (description) {
    mainChildren.push({
      type: "div",
      props: {
        style: {
          fontSize: 27,
          lineHeight: 1.48,
          color: palette.muted,
          marginTop: 28,
          maxWidth: 960,
        },
        children: description,
      },
    });
  }

  const tree: SatoriNode = {
    type: "div",
    props: {
      style: {
        width: OG_WIDTH,
        height: OG_HEIGHT,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: palette.bg,
        color: palette.fg,
        paddingTop: 76,
        paddingRight: 96,
        paddingBottom: 64,
        paddingLeft: 96,
        fontFamily: "Libre Baskerville",
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flex: 1,
            },
            children: mainChildren,
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              flexShrink: 0,
              borderTopWidth: 1,
              borderTopStyle: "solid",
              borderTopColor: palette.border,
              paddingTop: 28,
              fontSize: 22,
            },
            children: [
              {
                type: "div",
                props: {
                  style: { color: palette.fg },
                  children: siteConfig.name,
                },
              },
              {
                type: "div",
                props: {
                  style: { color: palette.muted },
                  children: host,
                },
              },
            ],
          },
        },
      ],
    },
  };

  const { default: satori } = await loadSatori();
  return satori(tree as unknown as Parameters<typeof satori>[0], {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: loadFonts(),
  });
}

export async function renderOgPng(
  params: OgImageParams = {},
): Promise<Uint8Array> {
  const [svg, { Resvg }] = await Promise.all([
    renderOgSvg(params),
    loadResvg(),
    ensureWasm(),
  ]);
  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: OG_WIDTH,
    },
  });
  return resvg.render().asPng();
}

export function createOgRoute() {
  const pngCache = new Map<string, Uint8Array>();

  return new Elysia({ name: "og-route" }).get(
    "/og",
    async ({ query }) => {
      const theme: OgTheme = query.theme === "dark" ? "dark" : "light";
      const params: OgImageParams = {
        title: query.title,
        description: query.description,
        eyebrow: query.eyebrow,
        theme,
      };
      const cacheKey = JSON.stringify([
        clampText(params.title, MAX_TITLE_LEN) ?? "",
        clampText(params.description, MAX_DESCRIPTION_LEN) ?? "",
        clampText(params.eyebrow, MAX_EYEBROW_LEN) ?? "",
        theme,
      ]);

      let png = pngCache.get(cacheKey);
      if (!png) {
        try {
          png = await renderOgPng(params);
        } catch (err) {
          logOgError(err);
          throw err;
        }
        if (pngCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = pngCache.keys().next().value;
          if (oldestKey !== undefined) pngCache.delete(oldestKey);
        }
        pngCache.set(cacheKey, png);
      }

      const body = new Uint8Array(png);
      return new Response(body, {
        status: 200,
        headers: {
          "content-type": "image/png",
          "cache-control":
            "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
        },
      });
    },
    {
      query: t.Object({
        title: t.Optional(t.String()),
        description: t.Optional(t.String()),
        eyebrow: t.Optional(t.String()),
        theme: t.Optional(t.Union([t.Literal("light"), t.Literal("dark")])),
      }),
      detail: {
        summary: "Dynamic OpenGraph Image",
        description:
          "Generates a 1200x630 PNG social preview image styled with the site's typography and palette.",
        tags: ["Media"],
      },
    },
  );
}

export const ogRoute = createOgRoute();

import { fileURLToPath, URL } from "node:url";
import type { Plugin, UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import { siteConfig } from "../../site.config.ts";
import { THEME_INIT_SCRIPT } from "../shared/csp.ts";
import { inlineSmallCssPlugin } from "./inline-css.ts";
import { prerenderPlugin } from "./prerender.ts";
import { routesCodegenPlugin } from "./routes-codegen.ts";
import { sitemapPlugin } from "./sitemap.ts";

function htmlMetadataPlugin(): Plugin {
  return {
    name: "core-html-metadata",
    transformIndexHtml(html) {
      const themeScriptTag = `<script data-default="${siteConfig.defaultTheme}">${THEME_INIT_SCRIPT}</script>`;
      const withThemeScript = /<meta\s+charset="[^"]*"\s*\/?>/i.test(html)
        ? html.replace(
            /<meta\s+charset="[^"]*"\s*\/?>/i,
            (match) => `${match}\n    ${themeScriptTag}`,
          )
        : html.replace("<head>", `<head>\n    ${themeScriptTag}`);

      return {
        html: withThemeScript.replace(
          /<title>.*?<\/title>/,
          `<title>${siteConfig.title}</title>`,
        ),
        tags: [
          {
            tag: "meta",
            attrs: { name: "description", content: siteConfig.description },
            injectTo: "head",
          },
          {
            tag: "meta",
            attrs: { property: "og:type", content: "website" },
            injectTo: "head",
          },
          {
            tag: "meta",
            attrs: { property: "og:title", content: siteConfig.title },
            injectTo: "head",
          },
          {
            tag: "meta",
            attrs: {
              property: "og:description",
              content: siteConfig.description,
            },
            injectTo: "head",
          },
          {
            tag: "meta",
            attrs: { property: "og:url", content: siteConfig.url },
            injectTo: "head",
          },
          {
            tag: "meta",
            attrs: { name: "twitter:card", content: "summary" },
            injectTo: "head",
          },
          {
            tag: "meta",
            attrs: { name: "theme-color", content: "#faf8f5" },
            injectTo: "head",
          },
          {
            tag: "link",
            attrs: { rel: "canonical", href: siteConfig.url },
            injectTo: "head",
          },
        ],
      };
    },
  };
}

export function createViteConfig(overrides: UserConfig = {}): UserConfig {
  const apiTarget = process.env.API_URL ?? "http://localhost:3000";
  const appDir = fileURLToPath(new URL("../../src/app", import.meta.url));
  const routesOutFile = fileURLToPath(
    new URL("../client/routes.gen.d.ts", import.meta.url),
  );
  const { plugins, resolve, server, preview, build, ...rest } = overrides;

  const existingOutput = build?.rolldownOptions?.output;
  const mergedOutput = Array.isArray(existingOutput)
    ? existingOutput
    : {
        codeSplitting: {
          groups: [
            {
              name: "react-vendor",
              test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: "router-vendor",
              test: /[\\/]node_modules[\\/]react-router[\\/]/,
              priority: 15,
            },
          ],
        },
        ...existingOutput,
      };

  return {
    ...rest,
    plugins: [
      react(),
      htmlMetadataPlugin(),
      inlineSmallCssPlugin(),
      routesCodegenPlugin(appDir, routesOutFile),
      sitemapPlugin(appDir, siteConfig.url),
      prerenderPlugin(appDir),
      ...(plugins ?? []),
    ],
    resolve: {
      ...resolve,
      alias: {
        "@": fileURLToPath(new URL("../../src", import.meta.url)),
        "@core": fileURLToPath(new URL("../../core", import.meta.url)),
        "@site": fileURLToPath(
          new URL("../../site.config.ts", import.meta.url),
        ),
        ...(typeof resolve?.alias === "object" && !Array.isArray(resolve.alias)
          ? resolve.alias
          : {}),
      },
    },
    build: {
      ...build,
      rolldownOptions: {
        ...build?.rolldownOptions,
        output: mergedOutput,
      },
    },
    server: {
      ...server,
      proxy: {
        "/api": apiTarget,
        ...server?.proxy,
      },
    },
    preview: {
      ...preview,
      proxy: {
        "/api": apiTarget,
        ...preview?.proxy,
      },
    },
  };
}

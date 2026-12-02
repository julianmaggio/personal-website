import { fileURLToPath, URL } from "node:url";
import type { Plugin, UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import { siteConfig } from "../../site.config.ts";
import { THEME_INIT_SCRIPT } from "../shared/csp.ts";
import { inlineSmallCssPlugin } from "./inline-css.ts";
import { createMdxPlugin, discoverNoteRoutes } from "./mdx.ts";
import { prerenderPlugin } from "./prerender.ts";
import { readRootMetadataBase, routesCodegenPlugin } from "./routes-codegen.ts";
import { sitemapPlugin } from "./sitemap.ts";

function themeBootstrapPlugin(defaultTheme: string): Plugin {
  return {
    name: "core-theme-bootstrap",
    transformIndexHtml(html) {
      const themeScriptTag = `<script data-default="${defaultTheme}">${THEME_INIT_SCRIPT}</script>`;
      return /<meta\s+charset="[^"]*"\s*\/?>/i.test(html)
        ? html.replace(
            /<meta\s+charset="[^"]*"\s*\/?>/i,
            (match) => `${match}\n    ${themeScriptTag}`,
          )
        : html.replace("<head>", `<head>\n    ${themeScriptTag}`);
    },
  };
}

export function createViteConfig(overrides: UserConfig = {}): UserConfig {
  const apiTarget = process.env.API_URL ?? "http://localhost:3000";
  const appDir = fileURLToPath(new URL("../../src/app", import.meta.url));
  const notesDir = fileURLToPath(
    new URL("../../src/content/notes", import.meta.url),
  );
  const routesOutFile = fileURLToPath(
    new URL("../client/routes.gen.d.ts", import.meta.url),
  );
  const sitemapBaseUrl =
    process.env.SITE_URL ?? readRootMetadataBase(appDir) ?? siteConfig.url;
  const resolveExtraStaticPaths = () => discoverNoteRoutes(notesDir);
  const { plugins, resolve, server, preview, build, define, ...rest } =
    overrides;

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
    define: {
      "import.meta.env.VITE_VERCEL": JSON.stringify(process.env.VERCEL ?? ""),
      ...define,
    },
    plugins: [
      createMdxPlugin(),
      react(),
      themeBootstrapPlugin(siteConfig.defaultTheme),
      inlineSmallCssPlugin(),
      routesCodegenPlugin(appDir, routesOutFile),
      sitemapPlugin(appDir, sitemapBaseUrl, resolveExtraStaticPaths),
      prerenderPlugin(appDir, resolveExtraStaticPaths),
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

import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { build as viteBuild, type Plugin } from "vite";
import { discoverAppRoutes } from "./routes-codegen.ts";

export interface PrerenderHeadMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  ogImage?: string;
  noIndex: boolean;
}

type PrerenderResult =
  | { skipped: true }
  | { skipped: false; appHtml: string; headMeta: PrerenderHeadMeta };

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function upsertHeadTag(
  html: string,
  pattern: RegExp,
  replacement: string | null,
): string {
  if (pattern.test(html)) {
    return replacement === null
      ? html.replace(pattern, "")
      : html.replace(pattern, () => replacement);
  }

  if (replacement === null) return html;
  return html.replace("</head>", () => `    ${replacement}\n  </head>`);
}

export function applyPrerenderedHtml(
  shellHtml: string,
  routePath: string,
  appHtml: string,
  headMeta: PrerenderHeadMeta,
): string {
  let html = shellHtml.replace(
    /<div id="root"><\/div>/,
    () =>
      `<div id="root" data-ssg-route="${escapeHtml(routePath)}">${appHtml}</div>`,
  );

  html = html.replace(
    /<title>[\s\S]*?<\/title>/,
    () => `<title>${escapeHtml(headMeta.title)}</title>`,
  );

  html = upsertHeadTag(
    html,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${escapeHtml(headMeta.description)}">`,
  );
  html = upsertHeadTag(
    html,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:title" content="${escapeHtml(headMeta.title)}">`,
  );
  html = upsertHeadTag(
    html,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:description" content="${escapeHtml(headMeta.description)}">`,
  );
  html = upsertHeadTag(
    html,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:url" content="${escapeHtml(headMeta.canonicalUrl)}">`,
  );
  html = upsertHeadTag(
    html,
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/,
    headMeta.ogImage
      ? `<meta property="og:image" content="${escapeHtml(headMeta.ogImage)}">`
      : null,
  );
  html = upsertHeadTag(
    html,
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/,
    headMeta.noIndex
      ? '<meta name="robots" content="noindex, nofollow">'
      : null,
  );
  html = upsertHeadTag(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    `<link rel="canonical" href="${escapeHtml(headMeta.canonicalUrl)}">`,
  );

  return html;
}

interface SsrEntryModule {
  renderRoute(pathname: string): Promise<PrerenderResult>;
}

export function prerenderPlugin(appDir: string): Plugin {
  let rootDir = process.cwd();
  let outDir = "dist";
  let isSsrBuild = false;

  return {
    name: "core-ssg-prerender",
    apply: "build",
    configResolved(config) {
      rootDir = config.root;
      outDir = resolve(config.root, config.build.outDir);
      isSsrBuild = Boolean(config.build.ssr);
    },
    async closeBundle() {
      if (isSsrBuild || process.env.SKIP_PRERENDER === "true") {
        return;
      }

      const indexPath = join(outDir, "index.html");
      if (!existsSync(indexPath)) {
        return;
      }

      const shellHtml = readFileSync(indexPath, "utf8");
      // Preserve an empty-root SPA shell for dynamic routes and 404 fallbacks.
      writeFileSync(join(outDir, "_shell.html"), shellHtml, "utf8");

      const staticRoutes = discoverAppRoutes(appDir).filter(
        (route) => !route.isDynamic,
      );
      if (staticRoutes.length === 0) {
        return;
      }

      const ssrOutDir = join(rootDir, "node_modules", ".tmp", "ssr-prerender");
      const entryServerPath = fileURLToPath(
        new URL("../client/entry-server.ts", import.meta.url),
      );

      try {
        await viteBuild({
          configFile: false,
          root: rootDir,
          logLevel: "silent",
          plugins: [react()],
          resolve: {
            alias: {
              "@": fileURLToPath(new URL("../../src", import.meta.url)),
              "@core": fileURLToPath(new URL("../../core", import.meta.url)),
              "@site": fileURLToPath(
                new URL("../../site.config.ts", import.meta.url),
              ),
            },
          },
          build: {
            ssr: entryServerPath,
            outDir: ssrOutDir,
            emptyOutDir: true,
            minify: false,
            rolldownOptions: {
              output: {
                entryFileNames: "entry-server.mjs",
              },
            },
          },
        });

        const builtEntry = join(ssrOutDir, "entry-server.mjs");
        const entryUrl = `${pathToFileURL(builtEntry).href}?t=${Date.now()}`;
        const ssrModule = (await import(entryUrl)) as SsrEntryModule;

        for (const route of staticRoutes) {
          const rendered = await ssrModule.renderRoute(route.routePath);
          if (rendered.skipped) {
            continue;
          }

          const finalHtml = applyPrerenderedHtml(
            shellHtml,
            route.routePath,
            rendered.appHtml,
            rendered.headMeta,
          );

          const targetPath =
            route.routePath === "/"
              ? indexPath
              : join(outDir, route.routePath.replace(/^\/+/, ""), "index.html");
          mkdirSync(dirname(targetPath), { recursive: true });
          writeFileSync(targetPath, finalHtml, "utf8");
        }
      } finally {
        rmSync(ssrOutDir, { recursive: true, force: true });
      }
    },
  };
}

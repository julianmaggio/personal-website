import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { matchRoutes } from "react-router";
import {
  applyTitleTemplate,
  computeDocumentMeta,
  type Metadata,
} from "../core/client/meta.js";
import {
  buildRoutesFromGlobs,
  resolveRouteMeta,
  segmentToRoutePath,
  type ComponentModule,
  type LayoutModule,
  type LayoutProps,
  type PageLoader,
  type PageModule,
} from "../core/client/router-core.js";
import { inlineCssLinks } from "../core/vite/inline-css.ts";
import { discoverNoteRoutes } from "../core/vite/mdx.ts";
import { applyPrerenderedHtml } from "../core/vite/prerender.ts";
import {
  discoverAppRoutes,
  readRootMetadataBase,
  renderRoutesTypeFile,
  routeFromRelativeDir,
} from "../core/vite/routes-codegen.ts";
import { buildSitemapXml } from "../core/vite/sitemap.ts";
import { resolveCssColorSwatch } from "../src/app/_lib/color.ts";
import { detectCodeFileKind } from "../src/app/_lib/file-badge.ts";

function makeLayout(label: string): LayoutModule {
  const Layout = ({ children }: LayoutProps) => children;
  Object.defineProperty(Layout, "name", { value: label });
  return { default: Layout };
}

function makeComponent(label: string): ComponentModule {
  const Component = () => null;
  Object.defineProperty(Component, "name", { value: label });
  return { default: Component };
}

function makePage(label: string, title?: string): PageLoader {
  const Page = () => null;
  Object.defineProperty(Page, "name", { value: label });
  return async () => ({
    default: Page,
    meta: title ? { title } : undefined,
  });
}

describe("core/client/router-core", () => {
  it("transforms Next.js App Router segments into React Router path syntax", () => {
    expect(segmentToRoutePath("about")).toBe("about");
    expect(segmentToRoutePath("[slug]")).toBe(":slug");
    expect(segmentToRoutePath("[...path]")).toBe("*");
    expect(segmentToRoutePath("[[...path]]")).toBe("*");
    expect(segmentToRoutePath("(marketing)")).toBeUndefined();
  });

  it("resolves both static and functional dynamic route metadata", () => {
    const staticMeta = resolveRouteMeta(
      { title: "Styleguide", noIndex: true },
      { params: {}, data: undefined },
    );
    expect(staticMeta).toEqual({ title: "Styleguide", noIndex: true });

    const dynamicMeta = resolveRouteMeta(
      ({ params, data }) => ({
        title: `Post: ${params.slug}`,
        description: String((data as { summary?: string })?.summary ?? ""),
      }),
      { params: { slug: "hello-world" }, data: { summary: "A test post" } },
    );
    expect(dynamicMeta).toEqual({
      title: "Post: hello-world",
      description: "A test post",
    });
  });

  it("builds nested layouts, standalone pages, route groups, dynamic routes, catch-alls, and 404s", async () => {
    const rootLayout = makeLayout("RootLayout");
    const rootError = makeComponent("RootError");
    const rootNotFound = makeComponent("RootNotFound");
    const marketingLayout = makeLayout("MarketingLayout");
    const notesLayout = makeLayout("NotesLayout");
    const notesLoading = makeComponent("NotesLoading");

    const routes = buildRoutesFromGlobs({
      layouts: {
        "../../src/app/layout.tsx": rootLayout,
        "../../src/app/(marketing)/layout.tsx": marketingLayout,
        "../../src/app/notes/layout.tsx": notesLayout,
      },
      errors: {
        "../../src/app/error.tsx": rootError,
      },
      loadings: {
        "../../src/app/notes/loading.tsx": notesLoading,
      },
      notFounds: {
        "../../src/app/not-found.tsx": rootNotFound,
      },
      pages: {
        "../../src/app/page.tsx": makePage("HomePage", "Home"),
        "../../src/app/about/page.tsx": makePage("AboutPage", "About"),
        "../../src/app/(marketing)/pricing/page.tsx": makePage(
          "PricingPage",
          "Pricing",
        ),
        "../../src/app/notes/page.tsx": makePage("NotesPage", "Notes"),
        "../../src/app/notes/featured/page.tsx": makePage("FeaturedNotePage"),
        "../../src/app/notes/[slug]/page.tsx": makePage("NoteDetailPage"),
        "../../src/app/docs/[...slug]/page.tsx": makePage("DocsPage"),
        "../../src/app/_private/ignored/page.tsx": makePage("IgnoredPage"),
      },
    });

    expect(routes).toHaveLength(1);
    const root = routes[0];
    expect(root?.path).toBe("/");
    expect(root?.Component?.displayName).toBe("Layout(RootLayout)");
    expect(root?.children?.[0]?.ErrorBoundary).toBe(rootError.default);

    const homeMatches = matchRoutes(routes, "/");
    expect(homeMatches).toHaveLength(3);
    expect(homeMatches?.at(-1)?.route.index).toBe(true);

    const aboutMatches = matchRoutes(routes, "/about");
    expect(aboutMatches).toHaveLength(3);
    expect(aboutMatches?.[0]?.route.Component?.displayName).toBe(
      "Layout(RootLayout)",
    );
    expect(aboutMatches?.at(-1)?.route.path).toBe("about");
    const aboutLazy = aboutMatches?.at(-1)?.route.lazy;
    expect(typeof aboutLazy).toBe("function");
    if (typeof aboutLazy === "function") {
      const resolved = await aboutLazy();
      expect(resolved.Component?.name).toBe("AboutPage");
      expect(resolved.handle).toEqual({ metadata: { title: "About" } });
    }

    const notesMatches = matchRoutes(routes, "/notes");
    expect(notesMatches).toHaveLength(4);
    expect(notesMatches?.[2]?.route.Component?.displayName).toBe(
      "Layout(NotesLayout)",
    );
    expect(notesMatches?.[2]?.route.HydrateFallback).toBe(notesLoading.default);
    expect(notesMatches?.[3]?.route.index).toBe(true);

    const pricingMatches = matchRoutes(routes, "/pricing");
    expect(
      pricingMatches
        ?.map((m) => m.route.Component?.displayName)
        .filter(Boolean),
    ).toEqual(["Layout(RootLayout)", "Layout(MarketingLayout)"]);

    const featuredMatches = matchRoutes(routes, "/notes/featured");
    expect(featuredMatches?.at(-1)?.route.path).toBe("featured");

    const postMatches = matchRoutes(routes, "/notes/hello-world");
    expect(postMatches?.at(-1)?.route.path).toBe(":slug");
    expect(postMatches?.at(-1)?.params.slug).toBe("hello-world");

    const docsMatches = matchRoutes(routes, "/docs/guides/getting-started");
    expect(docsMatches?.at(-1)?.route.path).toBe("*");
    expect(docsMatches?.at(-1)?.params["*"]).toBe("guides/getting-started");

    const privateMatches = matchRoutes(routes, "/_private/ignored");
    expect(privateMatches?.at(-1)?.route.Component).toBe(rootNotFound.default);

    const missingMatches = matchRoutes(routes, "/does/not/exist");
    expect(missingMatches?.at(-1)?.route.Component).toBe(rootNotFound.default);
  });

  it("nests sibling error.tsx and not-found.tsx inside a directory's layout.tsx", () => {
    const notesLayout = makeLayout("NotesLayout");
    const notesError = makeComponent("NotesError");
    const notesNotFound = makeComponent("NotesNotFound");

    const routes = buildRoutesFromGlobs({
      layouts: {
        "../../src/app/notes/layout.tsx": notesLayout,
      },
      errors: {
        "../../src/app/notes/error.tsx": notesError,
      },
      notFounds: {
        "../../src/app/notes/not-found.tsx": notesNotFound,
      },
      pages: {
        "../../src/app/notes/page.tsx": makePage("NotesPage"),
      },
    });

    const missingInNotes = matchRoutes(routes, "/notes/a/b/c");
    expect(
      missingInNotes?.map((m) => m.route.Component?.displayName),
    ).toContain("Layout(NotesLayout)");
    expect(
      missingInNotes?.some((m) => m.route.ErrorBoundary === notesError.default),
    ).toBe(true);
    expect(missingInNotes?.at(-1)?.route.Component).toBe(notesNotFound.default);
  });

  it("supports eager PageModule entries alongside lazy PageLoaders and propagates prerender flag", () => {
    const Home = () => null;
    const eagerHome: PageModule = {
      default: Home,
      meta: { title: "Home" },
      prerender: false,
    };

    const routes = buildRoutesFromGlobs({
      pages: {
        "../../src/app/page.tsx": eagerHome,
        "../../src/app/about/page.tsx": makePage("AboutPage", "About"),
      },
    });

    const homeMatches = matchRoutes(routes, "/");
    const homeRoute = homeMatches?.at(-1)?.route;
    expect(homeRoute?.Component).toBe(Home);
    expect(homeRoute?.lazy).toBeUndefined();
    expect(homeRoute?.handle).toEqual({
      metadata: { title: "Home" },
      prerender: false,
    });

    const aboutMatches = matchRoutes(routes, "/about");
    expect(typeof aboutMatches?.at(-1)?.route.lazy).toBe("function");
  });
});

describe("core/vite/inline-css & core/vite/prerender", () => {
  it("inlines small local CSS assets and keeps oversized or remote stylesheets external", () => {
    const html = [
      "<html><head>",
      '<link rel="stylesheet" crossorigin href="/assets/small.css">',
      '<link rel="stylesheet" crossorigin href="/assets/large.css">',
      '<link rel="stylesheet" href="https://cdn.example.com/ext.css">',
      "</head></html>",
    ].join("\n");

    const assets: Record<string, string> = {
      "assets/small.css": "body{margin:0}",
      "assets/large.css": "a{color:red}".repeat(2000),
    };

    const result = inlineCssLinks(html, (key) => assets[key], 1024);
    expect(result.inlinedKeys).toEqual(["assets/small.css"]);
    expect(result.html).toContain("<style>body{margin:0}</style>");
    expect(result.html).toContain('href="/assets/large.css"');
    expect(result.html).toContain('href="https://cdn.example.com/ext.css"');
  });

  it("injects prerendered markup and updates route-specific head metadata", () => {
    const shell = [
      "<!doctype html>",
      '<html lang="en">',
      "  <head>",
      '    <meta charset="UTF-8" />',
      "    <title>Default</title>",
      '    <meta name="description" content="Stale desc" data-meta="managed">',
      "  </head>",
      "  <body>",
      '    <div id="root"></div>',
      "  </body>",
      "</html>",
    ].join("\n");

    const computed = computeDocumentMeta(
      [
        {
          handle: {
            metadata: {
              metadataBase: "https://example.com",
              title: { default: "Site", template: "% | julianmaggio" },
              openGraph: { type: "website", siteName: "Julian" },
              twitter: { card: "summary" },
            } satisfies Metadata,
          },
          params: {},
          data: undefined,
        },
        {
          handle: {
            metadata: {
              title: "Styleguide",
              description: "Typography reference.",
              openGraph: { images: "/og.png" },
              robots: { index: false, follow: false },
            } satisfies Metadata,
          },
          params: {},
          data: undefined,
        },
      ],
      "/styleguide",
    );

    const rendered = applyPrerenderedHtml(
      shell,
      "/styleguide",
      "<main><h1>Styleguide</h1></main>",
      computed,
    );

    expect(rendered).toContain(
      '<div id="root" data-ssg-route="/styleguide"><main><h1>Styleguide</h1></main></div>',
    );
    expect(rendered).toContain("<title>Styleguide | julianmaggio</title>");
    expect(rendered).not.toContain("Stale desc");
    expect(rendered).toContain(
      '<meta name="description" content="Typography reference." data-meta="managed">',
    );
    expect(rendered).toContain(
      '<meta property="og:url" content="https://example.com/styleguide" data-meta="managed">',
    );
    expect(rendered).toContain(
      '<meta property="og:image" content="https://example.com/og.png" data-meta="managed">',
    );
    expect(rendered).toContain(
      '<meta name="robots" content="noindex, nofollow" data-meta="managed">',
    );
    expect(rendered).toContain(
      '<link rel="canonical" href="https://example.com/styleguide" data-meta="managed">',
    );
  });

  it("supports %s and % title templates, absolute titles, nested layout merging, and custom meta tags", () => {
    expect(applyTitleTemplate("% | julianmaggio", "Notes")).toBe(
      "Notes | julianmaggio",
    );
    expect(applyTitleTemplate("%s — Docs", "Intro")).toBe("Intro — Docs");

    const rootMeta: Metadata = {
      metadataBase: "https://julianmaggio.com",
      title: { default: "Julian Maggio", template: "% | julianmaggio" },
      description: "Root desc",
      openGraph: { type: "website", siteName: "julianmaggio" },
      themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#faf8f5" },
        { media: "(prefers-color-scheme: dark)", color: "#161513" },
      ],
    };

    // Root route uses title.default without applying template
    const homeDoc = computeDocumentMeta(
      [{ handle: { metadata: rootMeta }, params: {}, data: undefined }],
      "/",
    );
    expect(homeDoc.title).toBe("Julian Maggio");
    expect(homeDoc.canonicalUrl).toBe("https://julianmaggio.com/");

    // Child layout overrides template; page overrides title with absolute bypass
    const absoluteDoc = computeDocumentMeta(
      [
        { handle: { metadata: rootMeta }, params: {}, data: undefined },
        {
          handle: {
            metadata: {
              title: { default: "Blog", template: "%s — Blog" },
              other: { "fediverse:creator": "@julian" },
            } satisfies Metadata,
          },
          params: {},
          data: undefined,
        },
        {
          handle: {
            metadata: ({
              params,
            }: {
              params: Record<string, string | undefined>;
            }) => ({
              title: { absolute: `Exact ${params.slug}` },
              alternates: { canonical: `/custom/${params.slug}` },
              keywords: ["web", "bun"],
            }),
          },
          params: { slug: "post" },
          data: undefined,
        },
      ],
      "/blog/post",
    );

    expect(absoluteDoc.title).toBe("Exact post");
    expect(absoluteDoc.canonicalUrl).toBe(
      "https://julianmaggio.com/custom/post",
    );
    expect(
      absoluteDoc.metaTags.find((t) => t.key === "keywords")?.content,
    ).toBe("web, bun");
    expect(
      absoluteDoc.metaTags.find((t) => t.key === "fediverse:creator")?.content,
    ).toBe("@julian");
    expect(
      absoluteDoc.metaTags.filter((t) => t.key === "theme-color"),
    ).toHaveLength(2);
  });
});

describe("core/vite/routes-codegen & sitemap", () => {
  it("converts relative directories into route paths and TypeScript route literals", () => {
    expect(routeFromRelativeDir("")).toEqual({
      routePath: "/",
      typeLiteral: '"/"',
      isDynamic: false,
    });
    expect(routeFromRelativeDir("(marketing)/pricing")).toEqual({
      routePath: "/pricing",
      typeLiteral: '"/pricing"',
      isDynamic: false,
    });
    expect(routeFromRelativeDir("blog/[slug]")).toEqual({
      routePath: "/blog/:slug",
      typeLiteral: "`/blog/${string}`",
      isDynamic: true,
    });
    expect(routeFromRelativeDir("docs/[...slug]")).toEqual({
      routePath: "/docs/*",
      typeLiteral: "`/docs/${string}`",
      isDynamic: true,
    });
  });

  it("discovers real src/app routes, MDX notes, noIndex flags, and generates sitemap XML", () => {
    const appDir = resolve(process.cwd(), "src/app");
    const notesDir = resolve(process.cwd(), "src/content/notes");
    const routes = discoverAppRoutes(appDir);
    const notePaths = discoverNoteRoutes(notesDir);

    const home = routes.find((r) => r.routePath === "/");
    const music = routes.find((r) => r.routePath === "/music");
    const notes = routes.find((r) => r.routePath === "/notes");

    expect(home?.noIndex).toBe(false);
    expect(music?.noIndex).toBe(false);
    expect(notes?.noIndex).toBe(false);
    expect(notePaths).toContain("/notes/styleguide");
    expect(readRootMetadataBase(appDir)).toBe("https://www.julianmaggio.com");

    const generated = renderRoutesTypeFile(routes);
    expect(generated).toContain("export type AppRoute = ");
    expect(generated).toContain('"/"');
    expect(generated).toContain('"/music"');
    expect(generated).toContain('"/notes"');
    expect(generated).toContain("`/notes/${string}`");

    const indexablePaths = [
      ...routes
        .filter((r) => !r.isDynamic && !r.noIndex)
        .map((r) => r.routePath),
      ...notePaths,
    ];
    const xml = buildSitemapXml("https://www.julianmaggio.com", indexablePaths);
    expect(xml).toContain("<loc>https://www.julianmaggio.com/</loc>");
    expect(xml).toContain("<loc>https://www.julianmaggio.com/music</loc>");
    expect(xml).toContain("<loc>https://www.julianmaggio.com/notes</loc>");
    expect(xml).toContain(
      "<loc>https://www.julianmaggio.com/notes/styleguide</loc>",
    );

    // Verify noIndex route detection and MDX draft exclusion
    const tempRoot = mkdtempSync(join(tmpdir(), "routes-test-"));
    try {
      const tempApp = join(tempRoot, "app");
      const tempNotes = join(tempRoot, "notes");
      mkdirSync(join(tempApp, "private"), { recursive: true });
      mkdirSync(tempNotes, { recursive: true });
      writeFileSync(
        join(tempApp, "private", "page.tsx"),
        `export const metadata = { robots: { index: false } }; export default function P() { return null; }`,
      );
      writeFileSync(
        join(tempNotes, "published.mdx"),
        `---\ntitle: Published\n---\nHello`,
      );
      writeFileSync(
        join(tempNotes, "wip.mdx"),
        `---\ntitle: WIP\ndraft: true\n---\nSecret`,
      );

      expect(discoverAppRoutes(tempApp)[0]?.noIndex).toBe(true);
      expect(discoverNoteRoutes(tempNotes)).toEqual(["/notes/published"]);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("detects valid CSS color notations and color tokens without false positives", () => {
    expect(resolveCssColorSwatch("#faf8f5")).toBe("#faf8f5");
    expect(resolveCssColorSwatch("#2f855a73")).toBe("#2f855a73");
    expect(resolveCssColorSwatch("rgb(47, 133, 90)")).toBe("rgb(47, 133, 90)");
    expect(resolveCssColorSwatch("rgba(47, 133, 90, 0.45)")).toBe(
      "rgba(47, 133, 90, 0.45)",
    );
    expect(resolveCssColorSwatch("hsl(220 100% 40% / 80%)")).toBe(
      "hsl(220 100% 40% / 80%)",
    );
    expect(resolveCssColorSwatch("hwb(38 15% 20% / 70%)")).toBe(
      "hwb(38 15% 20% / 70%)",
    );
    expect(resolveCssColorSwatch("oklch(0.62 0.14 155)")).toBe(
      "oklch(0.62 0.14 155)",
    );
    expect(resolveCssColorSwatch("oklab(0.65 -0.1 0.08 / 60%)")).toBe(
      "oklab(0.65 -0.1 0.08 / 60%)",
    );
    expect(resolveCssColorSwatch("color(display-p3 0.2 0.5 0.9)")).toBe(
      "color(display-p3 0.2 0.5 0.9)",
    );
    expect(
      resolveCssColorSwatch("color-mix(in oklch, #0044cc 65%, white)"),
    ).toBe("color-mix(in oklch, #0044cc 65%, white)");
    expect(resolveCssColorSwatch("var(--color-bg)")).toBe("var(--color-bg)");
    expect(resolveCssColorSwatch("--color-link")).toBe("var(--color-link)");

    // Rejects non-color code, invalid hex lengths, and unsafe strings
    expect(resolveCssColorSwatch("code()")).toBeNull();
    expect(resolveCssColorSwatch("#12345")).toBeNull();
    expect(resolveCssColorSwatch("red")).toBeNull();
    expect(resolveCssColorSwatch("--font-mono")).toBeNull();
    expect(resolveCssColorSwatch("rgb(0,0,0); background: url(x)")).toBeNull();
  });

  it("detects inline file paths and dotfiles without false positives", () => {
    expect(detectCodeFileKind("_print.scss")).toBe("style");
    expect(detectCodeFileKind("src/app/page.tsx")).toBe("ts");
    expect(detectCodeFileKind("src/app/notes/[slug]/page.tsx")).toBe("ts");
    expect(detectCodeFileKind("styleguide.mdx")).toBe("mdx");
    expect(detectCodeFileKind("package.json")).toBe("config");
    expect(detectCodeFileKind(".env.local")).toBe("config");
    expect(detectCodeFileKind("index.html")).toBe("web");
    expect(detectCodeFileKind("deploy.sh")).toBe("shell");

    expect(detectCodeFileKind("api.music.get()")).toBeNull();
    expect(detectCodeFileKind("https://example.com/app.ts")).toBeNull();
    expect(detectCodeFileKind("hello@julianmaggio.com")).toBeNull();
    expect(detectCodeFileKind("data.status")).toBeNull();
  });
});

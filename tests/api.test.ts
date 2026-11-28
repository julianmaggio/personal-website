import { describe, expect, it } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { treaty } from "@elysiajs/eden";
import { Elysia } from "elysia";
import vercelApp from "../api/index.js";
import { parseClientEnv } from "../core/client/env.js";
import { createApp, type App } from "../core/server/app.js";
import { parseEnv } from "../core/server/env.js";
import {
  createFullStackHandler,
  negotiateEncoding,
  safeResolvePath,
} from "../core/server/static.js";
import {
  buildApiCsp,
  buildAppCsp,
  buildDocsCsp,
  COOP_HEADER,
  HSTS_HEADER,
} from "../core/shared/csp.js";
import { siteConfig } from "../site.config.js";
import {
  createMusicRoute,
  parseLastFmRecentTracks,
} from "../src/api/routes/music.js";

describe("core/server/env & core/client/env", () => {
  it("defaults ENABLE_API_DOCS to true in development and false in production", () => {
    expect(parseEnv({ NODE_ENV: "development" }).ENABLE_API_DOCS).toBe(true);
    expect(parseEnv({ NODE_ENV: "production" }).ENABLE_API_DOCS).toBe(false);
    expect(
      parseEnv({ NODE_ENV: "production", ENABLE_API_DOCS: "true" })
        .ENABLE_API_DOCS,
    ).toBe(true);
  });

  it("parses CORS_ORIGINS, rate-limit, and Last.fm settings", () => {
    const parsed = parseEnv({
      CORS_ORIGINS: " https://a.example.com , https://b.example.com ",
      RATE_LIMIT_MAX: "25",
      RATE_LIMIT_WINDOW_MS: "15000",
      LASTFM_API_KEY: " secret-key ",
      LASTFM_USERNAME: " julian ",
      MUSIC_CACHE_TTL_MS: "45000",
    });
    expect(parsed.CORS_ORIGINS).toEqual([
      "https://a.example.com",
      "https://b.example.com",
    ]);
    expect(parsed.RATE_LIMIT_MAX).toBe(25);
    expect(parsed.RATE_LIMIT_WINDOW_MS).toBe(15_000);
    expect(parsed.LASTFM_API_KEY).toBe("secret-key");
    expect(parsed.LASTFM_USERNAME).toBe("julian");
    expect(parsed.MUSIC_CACHE_TTL_MS).toBe(45_000);
  });

  it("rejects invalid server and client env values", () => {
    expect(() => parseEnv({ PORT: "not-a-port" })).toThrow();
    expect(() => parseEnv({ PORT: "70000" })).toThrow();
    expect(() => parseEnv({ RATE_LIMIT_MAX: "-5" })).toThrow();
    expect(() => parseEnv({ RATE_LIMIT_WINDOW_MS: "500" })).toThrow();
    expect(() => parseEnv({ MUSIC_CACHE_TTL_MS: "500" })).toThrow();
    expect(() => parseEnv({ SITE_URL: "ftp://invalid.example.com" })).toThrow();
    expect(() => parseEnv({ ENABLE_API_DOCS: "maybe" })).toThrow();

    expect(parseClientEnv({}).ENABLE_VERCEL_ANALYTICS).toBe(false);
    expect(parseClientEnv({}).ENABLE_VERCEL_SPEED_INSIGHTS).toBe(false);
    expect(
      parseClientEnv({ VITE_VERCEL: "1", MODE: "production", DEV: false }),
    ).toMatchObject({
      ENABLE_VERCEL_ANALYTICS: true,
      ENABLE_VERCEL_SPEED_INSIGHTS: true,
    });
    expect(
      parseClientEnv({
        VITE_VERCEL: "1",
        MODE: "production",
        DEV: false,
        VITE_ENABLE_VERCEL_ANALYTICS: "false",
      }),
    ).toMatchObject({
      ENABLE_VERCEL_ANALYTICS: false,
      ENABLE_VERCEL_SPEED_INSIGHTS: true,
    });
    expect(
      parseClientEnv({
        VITE_ENABLE_VERCEL_INSIGHTS: "true",
        MODE: "production",
      }),
    ).toMatchObject({
      ENABLE_VERCEL_ANALYTICS: true,
      ENABLE_VERCEL_SPEED_INSIGHTS: true,
      ENABLE_VERCEL_INSIGHTS: true,
    });
    expect(() =>
      parseClientEnv({ VITE_ENABLE_VERCEL_ANALYTICS: "invalid" }),
    ).toThrow();
    expect(() =>
      parseClientEnv({ VITE_ENABLE_VERCEL_SPEED_INSIGHTS: "invalid" }),
    ).toThrow();
  });
});

describe("Elysia API", () => {
  const devApp = createApp({
    env: parseEnv({ NODE_ENV: "test", ENABLE_API_DOCS: "true" }),
  });

  const prodPrivateApp = createApp({
    env: parseEnv({ NODE_ENV: "production", ENABLE_API_DOCS: "false" }),
    enableLogging: false,
  });

  it("imports api/index.ts without binding a listening port", () => {
    expect(vercelApp.server).toBeNull();
  });

  it("serves GET /api/health with security headers and x-request-id", async () => {
    const res = await devApp.handle(new Request("http://localhost/api/health"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("cross-origin-opener-policy")).toBe(COOP_HEADER);
    expect(res.headers.get("content-security-policy")).toBe(buildApiCsp());
    expect(res.headers.get("strict-transport-security")).toBeNull();
    expect(res.headers.get("x-request-id")).toBeTruthy();

    const httpsRes = await devApp.handle(
      new Request("https://julianmaggio.com/api/health"),
    );
    expect(httpsRes.headers.get("strict-transport-security")).toBe(HSTS_HEADER);

    const body = (await res.json()) as { status: string; timestamp: string };
    expect(body.status).toBe("ok");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("propagates valid incoming x-request-id and emits structured JSON logs in production", async () => {
    const prodLogs: string[] = [];
    const loggedProdApp = createApp({
      env: parseEnv({ NODE_ENV: "production", ENABLE_API_DOCS: "false" }),
      enableLogging: true,
      logSink: (line) => prodLogs.push(line),
    });

    const res = await loggedProdApp.handle(
      new Request("http://localhost/api/health", {
        headers: { "x-request-id": "req-custom-123" },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("req-custom-123");
    expect(prodLogs).toHaveLength(1);

    const entry = JSON.parse(prodLogs[0] ?? "{}") as {
      level: string;
      requestId: string;
      method: string;
      path: string;
      status: number;
      durationMs: number;
    };
    expect(entry.level).toBe("info");
    expect(entry.requestId).toBe("req-custom-123");
    expect(entry.method).toBe("GET");
    expect(entry.path).toBe("/api/health");
    expect(entry.status).toBe(200);
    expect(typeof entry.durationMs).toBe("number");
  });

  it("enforces configurable API rate limiting while exempting /api/health", async () => {
    const limitedApp = createApp({
      env: parseEnv({
        NODE_ENV: "test",
        RATE_LIMIT_MAX: "2",
        RATE_LIMIT_WINDOW_MS: "60000",
      }),
    });

    const headers = { "x-forwarded-for": "203.0.113.10" };
    const r1 = await limitedApp.handle(
      new Request("http://localhost/api", { headers }),
    );
    expect(r1.status).toBe(200);
    expect(r1.headers.get("x-ratelimit-limit")).toBe("2");
    expect(r1.headers.get("x-ratelimit-remaining")).toBe("1");

    const r2 = await limitedApp.handle(
      new Request("http://localhost/api", { headers }),
    );
    expect(r2.status).toBe(200);
    expect(r2.headers.get("x-ratelimit-remaining")).toBe("0");

    const r3 = await limitedApp.handle(
      new Request("http://localhost/api", { headers }),
    );
    expect(r3.status).toBe(429);
    expect(r3.headers.get("retry-after")).toBeTruthy();
    const errBody = (await r3.json()) as { error: { code: string } };
    expect(errBody.error.code).toBe("TOO_MANY_REQUESTS");

    // Health endpoint stays exempt even when the client IP is rate-limited
    const healthRes = await limitedApp.handle(
      new Request("http://localhost/api/health", { headers }),
    );
    expect(healthRes.status).toBe(200);

    // RATE_LIMIT_MAX=0 disables rate limiting cleanly
    const unlimitedApp = createApp({
      env: parseEnv({ NODE_ENV: "test", RATE_LIMIT_MAX: "0" }),
    });
    const unlimitedRes = await unlimitedApp.handle(
      new Request("http://localhost/api", { headers }),
    );
    expect(unlimitedRes.status).toBe(200);
    expect(unlimitedRes.headers.get("x-ratelimit-limit")).toBeNull();
  });

  it("serves GET /api with dynamic docs URL and handles coffee easter egg", async () => {
    const res = await devApp.handle(
      new Request("https://preview.example.com/api"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      greeting: string;
      message: string;
      docs: string;
      github: string;
    };
    expect(body.docs).toBe("https://preview.example.com/api/docs");
    expect(body.github).toBe(siteConfig.githubUrl);

    const coffeeRes = await devApp.handle(
      new Request("http://localhost/api?coffee"),
    );
    expect(coffeeRes.status).toBe(418);
    const coffeeBody = (await coffeeRes.json()) as {
      error: string;
      message: string;
      tip: string;
    };
    expect(coffeeBody.error).toContain("418");

    const falseCoffeeRes = await devApp.handle(
      new Request("http://localhost/api?coffee=false"),
    );
    expect(falseCoffeeRes.status).toBe(200);
  });

  it("serves OpenAPI docs with pinned Scalar version, absolute spec URL, and 418 schema", async () => {
    for (const path of ["/api/docs", "/api/docs/"]) {
      const res = await devApp.handle(new Request(`http://localhost${path}`));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-security-policy")).toBe(buildDocsCsp());
      const html = await res.text();
      expect(html).toContain('"url":"/api/docs/json"');
      expect(html).toContain(
        `@scalar/api-reference@${siteConfig.api.scalarVersion}`,
      );
      expect(html).toContain(siteConfig.api.description);
      expect(html).not.toContain("Development documentation");
    }

    const specRes = await devApp.handle(
      new Request("http://localhost/api/docs/json"),
    );
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as {
      info: { title: string; description: string };
      paths: Record<string, { get?: { responses?: Record<string, unknown> } }>;
    };
    expect(spec.info.title).toBe(siteConfig.api.title);
    expect(spec.info.description).toBe(siteConfig.api.description);
    expect(spec.paths["/"]?.get?.responses?.["200"]).toBeDefined();
    expect(spec.paths["/"]?.get?.responses?.["418"]).toBeDefined();
    expect(spec.paths["/health"]?.get?.responses?.["200"]).toBeDefined();
    expect(spec.paths["/music"]?.get?.responses?.["200"]).toBeDefined();
  });

  it("disables OpenAPI docs when ENABLE_API_DOCS is false", async () => {
    const res = await prodPrivateApp.handle(
      new Request("http://localhost/api/docs"),
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("returns structured JSON 404 envelopes for unknown endpoints", async () => {
    const res = await devApp.handle(
      new Request("http://localhost/api/nonexistent"),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("enforces opt-in CORS allowlist only when configured", async () => {
    const noCorsRes = await devApp.handle(
      new Request("http://localhost/api/health", {
        headers: { origin: "https://evil.example.com" },
      }),
    );
    expect(noCorsRes.headers.get("access-control-allow-origin")).toBeNull();

    const corsApp = createApp({
      env: parseEnv({
        NODE_ENV: "production",
        CORS_ORIGINS: "https://allowed.example.com",
      }),
      enableLogging: false,
    });

    const allowedRes = await corsApp.handle(
      new Request("http://localhost/api/health", {
        headers: { origin: "https://allowed.example.com" },
      }),
    );
    expect(allowedRes.headers.get("access-control-allow-origin")).toBe(
      "https://allowed.example.com",
    );

    const blockedRes = await corsApp.handle(
      new Request("http://localhost/api/health", {
        headers: { origin: "https://evil.example.com" },
      }),
    );
    expect(blockedRes.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("maintains full Eden Treaty type safety across 200 and 418 responses", async () => {
    const client = treaty<App>(devApp);

    const health = await client.api.health.get();
    expect(health.error).toBeNull();
    expect(health.data?.status).toBe("ok");

    const ok = await client.api.get();
    expect(ok.error).toBeNull();
    expect(ok.data?.github).toBe(siteConfig.githubUrl);

    const teapot = await client.api.get({ query: { coffee: "1" } });
    expect(teapot.data).toBeNull();
    expect(teapot.error?.status).toBe(418);
    if (teapot.error?.status === 418) {
      expect(teapot.error.value.tip).toContain("espresso");
    }

    const music = await client.api.music.get();
    expect(music.error).toBeNull();
    expect(music.data?.status).toBe("offline");
  });

  it("parses Last.fm payloads and caches /api/music with stale fallback on errors", async () => {
    expect(
      parseLastFmRecentTracks({
        recenttracks: {
          track: [
            {
              name: "Nude",
              artist: { "#text": "Radiohead" },
              url: "https://www.last.fm/music/Radiohead/_/Nude",
              "@attr": { nowplaying: "true" },
            },
          ],
        },
      }),
    ).toEqual({
      status: "playing",
      track: "Nude",
      artist: "Radiohead",
      url: "https://www.last.fm/music/Radiohead/_/Nude",
    });

    // Rejects non-http(s) URLs and parses single-object Last.fm responses
    expect(
      parseLastFmRecentTracks({
        recenttracks: {
          track: {
            name: "Midnight City",
            artist: { "#text": "M83" },
            url: "javascript:alert(1)",
            date: { uts: "1700000000" },
          },
        },
      }),
    ).toEqual({
      status: "recent",
      track: "Midnight City",
      artist: "M83",
      playedAt: new Date(1_700_000_000 * 1000).toISOString(),
    });

    expect(parseLastFmRecentTracks({})).toEqual({ status: "offline" });

    // Live route caching, TTL refresh, and stale fallback on upstream errors
    let clock = 1_000_000;
    let fetchCalls = 0;
    const responses: Array<() => Promise<Response>> = [
      async () =>
        Response.json({
          recenttracks: {
            track: [
              {
                name: "Nude",
                artist: { "#text": "Radiohead" },
                url: "https://www.last.fm/music/Radiohead/_/Nude",
                "@attr": { nowplaying: "true" },
              },
            ],
          },
        }),
      async () =>
        Response.json({
          recenttracks: {
            track: [
              {
                name: "Midnight City",
                artist: { "#text": "M83" },
                date: { uts: "1700000000" },
              },
            ],
          },
        }),
      async () => new Response("upstream down", { status: 503 }),
    ];

    const musicApp = new Elysia().use(
      createMusicRoute({
        apiKey: "test-key",
        username: "julian",
        cacheTtlMs: 30_000,
        now: () => clock,
        fetchImpl: async () => {
          const next = responses[fetchCalls++];
          if (!next) throw new Error("unexpected fetch");
          return next();
        },
      }),
    );

    // Concurrent requests within TTL share a single upstream fetch
    const [r1, r2] = await Promise.all([
      musicApp.handle(new Request("http://localhost/music")),
      musicApp.handle(new Request("http://localhost/music")),
    ]);
    expect(fetchCalls).toBe(1);
    expect(r1.headers.get("cache-control")).toBe(
      "public, max-age=0, s-maxage=30, stale-while-revalidate=120",
    );
    expect(await r1.json()).toEqual({
      status: "playing",
      track: "Nude",
      artist: "Radiohead",
      url: "https://www.last.fm/music/Radiohead/_/Nude",
    });
    expect(await r2.json()).toEqual({
      status: "playing",
      track: "Nude",
      artist: "Radiohead",
      url: "https://www.last.fm/music/Radiohead/_/Nude",
    });

    // Advance past TTL -> fetches recent track
    clock += 31_000;
    const r3 = await musicApp.handle(new Request("http://localhost/music"));
    expect(fetchCalls).toBe(2);
    expect(await r3.json()).toEqual({
      status: "recent",
      track: "Midnight City",
      artist: "M83",
      playedAt: new Date(1_700_000_000 * 1000).toISOString(),
    });

    // Upstream failure falls back to previous cached track cleanly
    clock += 31_000;
    const r4 = await musicApp.handle(new Request("http://localhost/music"));
    expect(fetchCalls).toBe(3);
    expect(r4.status).toBe(200);
    expect(await r4.json()).toEqual({
      status: "recent",
      track: "Midnight City",
      artist: "M83",
      playedAt: new Date(1_700_000_000 * 1000).toISOString(),
    });
  });
});

describe("core/server/static (standalone full-stack handler)", () => {
  it("negotiates br and gzip encodings according to Accept-Encoding quality values", () => {
    expect(negotiateEncoding("gzip, deflate, br")).toBe("br");
    expect(negotiateEncoding("gzip, deflate")).toBe("gzip");
    expect(negotiateEncoding("br;q=0.5, gzip;q=0.9")).toBe("gzip");
    expect(negotiateEncoding("br;q=0, gzip;q=0")).toBeNull();
    expect(negotiateEncoding(null)).toBeNull();
  });

  it("keeps vercel.json CSP, COOP, and HSTS headers in sync with core/shared/csp.ts", () => {
    const vercelConfig = JSON.parse(
      readFileSync(resolve(process.cwd(), "vercel.json"), "utf8"),
    ) as {
      headers: Array<{
        source: string;
        headers: Array<{ key: string; value: string }>;
      }>;
      rewrites: Array<{ source: string; destination: string }>;
    };

    const rootRule = vercelConfig.headers.find((h) => h.source === "/(.*)");
    const docsRule = vercelConfig.headers.find(
      (h) => h.source === "/api/docs(.*)",
    );

    const headerMap = (
      rule: { headers: Array<{ key: string; value: string }> } | undefined,
    ) =>
      Object.fromEntries(
        (rule?.headers ?? []).map((h) => [h.key.toLowerCase(), h.value]),
      );

    const rootHeaders = headerMap(rootRule);
    const docsHeaders = headerMap(docsRule);

    expect(rootHeaders["content-security-policy"]).toBe(buildAppCsp());
    expect(rootHeaders["cross-origin-opener-policy"]).toBe(COOP_HEADER);
    expect(rootHeaders["strict-transport-security"]).toBe(HSTS_HEADER);
    expect(docsHeaders["content-security-policy"]).toBe(buildDocsCsp());
    expect(
      vercelConfig.rewrites.find((r) => r.source === "/(.*)")?.destination,
    ).toBe("/_shell.html");
  });

  it("serves static assets with br/gzip compression, prerendered routes, _shell.html fallback, and delegates /api/*", async () => {
    const tempDist = mkdtempSync(join(tmpdir(), "site-dist-"));
    try {
      mkdirSync(join(tempDist, "assets"), { recursive: true });
      mkdirSync(join(tempDist, "styleguide"), { recursive: true });
      const largeJs = "console.log('hello performance world');\n".repeat(120);
      writeFileSync(
        join(tempDist, "index.html"),
        '<!doctype html><html><body><div id="root" data-ssg-route="/">HOME</div></body></html>',
      );
      writeFileSync(
        join(tempDist, "_shell.html"),
        '<!doctype html><html><body><div id="root"></div></body></html>',
      );
      writeFileSync(
        join(tempDist, "styleguide", "index.html"),
        '<!doctype html><html><body><div id="root" data-ssg-route="/styleguide">STYLEGUIDE</div></body></html>',
      );
      writeFileSync(join(tempDist, "assets", "small.js"), "console.log('ok');");
      writeFileSync(join(tempDist, "assets", "bundle.js"), largeJs);

      const apiApp = createApp({
        env: parseEnv({ NODE_ENV: "test", RATE_LIMIT_MAX: "0" }),
      });
      const handler = createFullStackHandler(apiApp, tempDist);

      // Root serves prerendered index.html with CSP & COOP (and no HSTS on HTTP)
      const homeRes = await handler(new Request("http://localhost/"));
      expect(homeRes.status).toBe(200);
      expect(homeRes.headers.get("cache-control")).toBe("no-cache");
      expect(homeRes.headers.get("content-security-policy")).toBe(
        buildAppCsp(),
      );
      expect(homeRes.headers.get("cross-origin-opener-policy")).toBe(
        COOP_HEADER,
      );
      expect(homeRes.headers.get("strict-transport-security")).toBeNull();
      expect(await homeRes.text()).toContain("HOME");

      // HTTPS proxy requests receive HSTS
      const httpsHomeRes = await handler(
        new Request("http://localhost/", {
          headers: { "x-forwarded-proto": "https" },
        }),
      );
      expect(httpsHomeRes.headers.get("strict-transport-security")).toBe(
        HSTS_HEADER,
      );

      // Prerendered directory route resolves directly without redirect
      const styleguideRes = await handler(
        new Request("http://localhost/styleguide"),
      );
      expect(styleguideRes.status).toBe(200);
      expect(await styleguideRes.text()).toContain("STYLEGUIDE");

      // Unknown dynamic/404 routes fall back to empty _shell.html
      const fallbackRes = await handler(
        new Request("http://localhost/unknown-route"),
      );
      expect(fallbackRes.status).toBe(200);
      const fallbackHtml = await fallbackRes.text();
      expect(fallbackHtml).toContain('<div id="root"></div>');
      expect(fallbackHtml).not.toContain("HOME");

      // Small asset stays uncompressed (< 1 KiB threshold) with immutable cache header
      const smallAssetRes = await handler(
        new Request("http://localhost/assets/small.js", {
          headers: { "accept-encoding": "gzip, br" },
        }),
      );
      expect(smallAssetRes.status).toBe(200);
      expect(smallAssetRes.headers.get("cache-control")).toContain("immutable");
      expect(smallAssetRes.headers.get("content-encoding")).toBeNull();

      // Large JS asset negotiates Brotli & Gzip and round-trips losslessly
      const brRes = await handler(
        new Request("http://localhost/assets/bundle.js", {
          headers: { "accept-encoding": "gzip, deflate, br" },
        }),
      );
      expect(brRes.status).toBe(200);
      expect(brRes.headers.get("content-encoding")).toBe("br");
      expect(brRes.headers.get("vary")).toBe("Accept-Encoding");
      const brBytes = new Uint8Array(await brRes.arrayBuffer());
      expect(brBytes.byteLength).toBeLessThan(largeJs.length);
      expect(brotliDecompressSync(brBytes).toString("utf8")).toBe(largeJs);

      const gzipRes = await handler(
        new Request("http://localhost/assets/bundle.js", {
          headers: { "accept-encoding": "gzip" },
        }),
      );
      expect(gzipRes.status).toBe(200);
      expect(gzipRes.headers.get("content-encoding")).toBe("gzip");
      const gzipBytes = new Uint8Array(await gzipRes.arrayBuffer());
      expect(gunzipSync(gzipBytes).toString("utf8")).toBe(largeJs);

      // HEAD returns compression headers with empty body
      const headRes = await handler(
        new Request("http://localhost/assets/bundle.js", {
          method: "HEAD",
          headers: { "accept-encoding": "br" },
        }),
      );
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get("content-encoding")).toBe("br");
      expect(Number(headRes.headers.get("content-length"))).toBe(
        brBytes.byteLength,
      );
      expect((await headRes.arrayBuffer()).byteLength).toBe(0);

      // Missing asset returns 404 instead of index.html
      const missingAssetRes = await handler(
        new Request("http://localhost/assets/missing.js"),
      );
      expect(missingAssetRes.status).toBe(404);

      // Path traversal attempts are rejected
      expect(safeResolvePath(tempDist, "/../package.json")).toBeNull();
      expect(safeResolvePath(tempDist, "/assets/..%5cpackage.json")).toBeNull();
      const traversalRes = await handler(
        new Request("http://localhost/assets/%2e%2e%5cpackage.json"),
      );
      expect(traversalRes.status).toBe(403);

      // /api/* delegates directly to Elysia
      const apiRes = await handler(new Request("http://localhost/api/health"));
      expect(apiRes.status).toBe(200);
      const apiMissingRes = await handler(
        new Request("http://localhost/api/does-not-exist"),
      );
      expect(apiMissingRes.status).toBe(404);
      expect(apiMissingRes.headers.get("content-type")).toContain(
        "application/json",
      );
    } finally {
      rmSync(tempDist, { recursive: true, force: true });
    }
  });
});

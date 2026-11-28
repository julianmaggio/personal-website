import { Elysia, t } from "elysia";
import { env } from "../../../core/server/env.js";

const LASTFM_ENDPOINT = "https://ws.audioscrobbler.com/2.0/";
const DEFAULT_TIMEOUT_MS = 4_000;

export type MusicStatus =
  | {
      status: "playing";
      track: string;
      artist: string;
      url?: string;
    }
  | {
      status: "recent";
      track: string;
      artist: string;
      url?: string;
      playedAt?: string;
    }
  | {
      status: "offline";
    };

export interface CreateMusicRouteOptions {
  apiKey?: string;
  username?: string;
  cacheTtlMs?: number;
  timeoutMs?: number;
  fetchImpl?: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>;
  now?: () => number;
}

const MusicStatusSchema = t.Union([
  t.Object({
    status: t.Literal("playing"),
    track: t.String(),
    artist: t.String(),
    url: t.Optional(t.String()),
  }),
  t.Object({
    status: t.Literal("recent"),
    track: t.String(),
    artist: t.String(),
    url: t.Optional(t.String()),
    playedAt: t.Optional(t.String()),
  }),
  t.Object({
    status: t.Literal("offline"),
  }),
]);

function sanitizeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) return undefined;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed upstream URLs
  }
  return undefined;
}

interface RawLastFmTrack {
  name?: unknown;
  url?: unknown;
  artist?: { "#text"?: unknown } | unknown;
  date?: { uts?: unknown } | unknown;
  "@attr"?: { nowplaying?: unknown } | unknown;
}

export function parseLastFmRecentTracks(payload: unknown): MusicStatus {
  if (!payload || typeof payload !== "object") {
    return { status: "offline" };
  }

  const recentTracks = (payload as { recenttracks?: { track?: unknown } })
    .recenttracks;
  const rawTrackList = recentTracks?.track;
  const firstTrack = Array.isArray(rawTrackList)
    ? (rawTrackList[0] as RawLastFmTrack | undefined)
    : (rawTrackList as RawLastFmTrack | undefined);

  if (!firstTrack || typeof firstTrack !== "object") {
    return { status: "offline" };
  }

  const track =
    typeof firstTrack.name === "string" ? firstTrack.name.trim() : "";
  const artistObj = firstTrack.artist;
  const artist =
    artistObj &&
    typeof artistObj === "object" &&
    typeof (artistObj as { "#text"?: unknown })["#text"] === "string"
      ? ((artistObj as { "#text": string })["#text"] ?? "").trim()
      : "";

  if (!track || !artist) {
    return { status: "offline" };
  }

  const url = sanitizeHttpUrl(firstTrack.url);
  const attr = firstTrack["@attr"];
  const isNowPlaying =
    Boolean(attr) &&
    typeof attr === "object" &&
    (attr as { nowplaying?: unknown }).nowplaying === "true";

  if (isNowPlaying) {
    return url
      ? { status: "playing", track, artist, url }
      : { status: "playing", track, artist };
  }

  const dateObj = firstTrack.date;
  let playedAt: string | undefined;
  if (
    dateObj &&
    typeof dateObj === "object" &&
    typeof (dateObj as { uts?: unknown }).uts === "string"
  ) {
    const seconds = Number.parseInt((dateObj as { uts: string }).uts, 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      playedAt = new Date(seconds * 1000).toISOString();
    }
  }

  return {
    status: "recent",
    track,
    artist,
    ...(url ? { url } : {}),
    ...(playedAt ? { playedAt } : {}),
  };
}

export function createMusicRoute(options: CreateMusicRouteOptions = {}) {
  const apiKey = options.apiKey ?? env.LASTFM_API_KEY;
  const username = options.username ?? env.LASTFM_USERNAME;
  const cacheTtlMs = options.cacheTtlMs ?? env.MUSIC_CACHE_TTL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;

  let cached: { value: MusicStatus; expiresAt: number } | null = null;
  let inFlight: Promise<MusicStatus> | null = null;

  const cacheTtlSeconds = Math.max(1, Math.floor(cacheTtlMs / 1000));
  const staleWindowSeconds = Math.max(cacheTtlSeconds * 4, 120);

  async function fetchFreshStatus(): Promise<MusicStatus> {
    if (!apiKey || !username) {
      return { status: "offline" };
    }

    const endpoint = new URL(LASTFM_ENDPOINT);
    endpoint.searchParams.set("method", "user.getrecenttracks");
    endpoint.searchParams.set("user", username);
    endpoint.searchParams.set("api_key", apiKey);
    endpoint.searchParams.set("format", "json");
    endpoint.searchParams.set("limit", "1");

    const response = await fetchImpl(endpoint.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`Last.fm responded with HTTP ${response.status}`);
    }

    const json: unknown = await response.json();
    return parseLastFmRecentTracks(json);
  }

  async function getCachedStatus(): Promise<MusicStatus> {
    const timestamp = now();
    if (cached && timestamp < cached.expiresAt) {
      return cached.value;
    }

    if (inFlight) {
      return inFlight;
    }

    const previousValue = cached?.value;
    inFlight = fetchFreshStatus()
      .then((fresh) => {
        cached = { value: fresh, expiresAt: now() + cacheTtlMs };
        return fresh;
      })
      .catch(() => {
        const fallback: MusicStatus = previousValue ?? { status: "offline" };
        cached = { value: fallback, expiresAt: now() + cacheTtlMs };
        return fallback;
      })
      .finally(() => {
        inFlight = null;
      });

    return inFlight;
  }

  return new Elysia({ name: "music-route" }).get(
    "/music",
    async ({ set }) => {
      if (!apiKey || !username) {
        set.headers["cache-control"] =
          env.NODE_ENV === "production"
            ? "public, max-age=0, s-maxage=60"
            : "no-store";
        return { status: "offline" as const };
      }

      set.headers["cache-control"] =
        `public, max-age=0, s-maxage=${cacheTtlSeconds}, stale-while-revalidate=${staleWindowSeconds}`;
      return getCachedStatus();
    },
    {
      response: {
        200: MusicStatusSchema,
      },
      detail: {
        summary: "Live Music Status",
        description:
          "Returns the currently playing or most recently played Last.fm track, cached server-side and at the edge.",
        tags: ["Status"],
      },
    },
  );
}

export const musicRoute = createMusicRoute();

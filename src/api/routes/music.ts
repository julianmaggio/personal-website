import { Elysia, t } from "elysia";
import { env } from "../../../core/server/env.js";

const SPOTIFY_TOKEN_ENDPOINT = "https://accounts.spotify.com/api/token";
const SPOTIFY_CURRENTLY_PLAYING_ENDPOINT =
  "https://api.spotify.com/v1/me/player/currently-playing";
const SPOTIFY_RECENTLY_PLAYED_ENDPOINT =
  "https://api.spotify.com/v1/me/player/recently-played";
const DEFAULT_TIMEOUT_MS = 5_000;
const ERROR_CACHE_TTL_MS = 5_000;
const RECENT_LISTENS_LIMIT = 15;

export type MusicStatus =
  | {
      status: "playing";
      track: string;
      artist: string;
      album?: string;
      url?: string;
    }
  | {
      status: "recent";
      track: string;
      artist: string;
      album?: string;
      url?: string;
      playedAt?: string;
    }
  | {
      status: "offline";
    };

export interface MusicTrack {
  track: string;
  artist: string;
  album?: string;
  url?: string;
  playedAt?: string;
}

export interface MusicOverview {
  configured: boolean;
  nowPlaying: MusicStatus;
  recent: MusicTrack[];
}

export interface CreateMusicRouteOptions {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  cacheTtlMs?: number;
  timeoutMs?: number;
  fetchImpl?: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>;
  now?: () => number;
  onError?: (error: unknown) => void;
}

const MusicStatusSchema = t.Union([
  t.Object({
    status: t.Literal("playing"),
    track: t.String(),
    artist: t.String(),
    album: t.Optional(t.String()),
    url: t.Optional(t.String()),
  }),
  t.Object({
    status: t.Literal("recent"),
    track: t.String(),
    artist: t.String(),
    album: t.Optional(t.String()),
    url: t.Optional(t.String()),
    playedAt: t.Optional(t.String()),
  }),
  t.Object({
    status: t.Literal("offline"),
  }),
]);

const MusicTrackSchema = t.Object({
  track: t.String(),
  artist: t.String(),
  album: t.Optional(t.String()),
  url: t.Optional(t.String()),
  playedAt: t.Optional(t.String()),
});

const MusicOverviewSchema = t.Object({
  configured: t.Boolean(),
  nowPlaying: MusicStatusSchema,
  recent: t.Array(MusicTrackSchema),
});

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

function parseIsoTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) return undefined;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return undefined;
  return new Date(parsed).toISOString();
}

interface RawSpotifyArtist {
  name?: unknown;
}

interface RawSpotifyAlbum {
  name?: unknown;
}

interface RawSpotifyExternalUrls {
  spotify?: unknown;
}

interface RawSpotifyTrack {
  name?: unknown;
  artists?: unknown;
  album?: RawSpotifyAlbum | unknown;
  external_urls?: RawSpotifyExternalUrls | unknown;
}

interface RawSpotifyCurrentlyPlaying {
  is_playing?: unknown;
  currently_playing_type?: unknown;
  item?: RawSpotifyTrack | unknown;
}

interface RawSpotifyRecentItem {
  played_at?: unknown;
  track?: RawSpotifyTrack | unknown;
}

function extractSpotifyTrack(rawTrack: unknown): {
  track: string;
  artist: string;
  album?: string;
  url?: string;
} | null {
  if (!rawTrack || typeof rawTrack !== "object") {
    return null;
  }

  const candidate = rawTrack as RawSpotifyTrack;
  const track = typeof candidate.name === "string" ? candidate.name.trim() : "";

  const artistNames = Array.isArray(candidate.artists)
    ? candidate.artists
        .map((entry) =>
          entry &&
          typeof entry === "object" &&
          typeof (entry as RawSpotifyArtist).name === "string"
            ? ((entry as RawSpotifyArtist).name as string).trim()
            : "",
        )
        .filter((name) => name.length > 0)
    : [];
  const artist = artistNames.join(", ");

  if (!track || !artist) {
    return null;
  }

  const albumObj =
    candidate.album && typeof candidate.album === "object"
      ? (candidate.album as RawSpotifyAlbum)
      : undefined;
  const album =
    typeof albumObj?.name === "string" && albumObj.name.trim().length > 0
      ? albumObj.name.trim()
      : undefined;

  const externalUrls =
    candidate.external_urls && typeof candidate.external_urls === "object"
      ? (candidate.external_urls as RawSpotifyExternalUrls)
      : undefined;
  const url = sanitizeHttpUrl(externalUrls?.spotify);

  return {
    track,
    artist,
    ...(album ? { album } : {}),
    ...(url ? { url } : {}),
  };
}

export function parseSpotifyCurrentlyPlaying(
  payload: unknown,
): Extract<MusicStatus, { status: "playing" }> | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const data = payload as RawSpotifyCurrentlyPlaying;
  if (data.is_playing !== true) {
    return null;
  }

  if (
    data.currently_playing_type !== undefined &&
    data.currently_playing_type !== "track"
  ) {
    return null;
  }

  const fields = extractSpotifyTrack(data.item);
  if (!fields) {
    return null;
  }

  return {
    status: "playing",
    ...fields,
  };
}

export function parseSpotifyRecentlyPlayed(
  payload: unknown,
  limit = RECENT_LISTENS_LIMIT,
): MusicTrack[] {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const items = (payload as { items?: unknown }).items;
  if (!Array.isArray(items)) {
    return [];
  }

  const tracks: MusicTrack[] = [];
  for (const rawItem of items) {
    if (tracks.length >= limit) break;
    if (!rawItem || typeof rawItem !== "object") continue;

    const item = rawItem as RawSpotifyRecentItem;
    const fields = extractSpotifyTrack(item.track);
    if (!fields) continue;

    const playedAt = parseIsoTimestamp(item.played_at);
    tracks.push({
      ...fields,
      ...(playedAt ? { playedAt } : {}),
    });
  }

  return tracks;
}

export function parseSpotifyMostRecent(payload: unknown): MusicStatus {
  const firstTrack = parseSpotifyRecentlyPlayed(payload, 1)[0];
  if (!firstTrack) {
    return { status: "offline" };
  }

  return {
    status: "recent",
    ...firstTrack,
  };
}

function defaultLogError(err: unknown) {
  if (env.NODE_ENV === "test") return;
  const message = err instanceof Error ? err.message : String(err);
  if (env.NODE_ENV === "production") {
    console.warn(
      JSON.stringify({
        level: "warn",
        scope: "music",
        message,
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }
  console.warn(`[music] ${message}`);
}

interface CacheResult<T> {
  value: T;
  degraded: boolean;
}

interface TimedCache<T> {
  get: () => Promise<CacheResult<T>>;
}

function createTimedCache<T>(options: {
  fetcher: () => Promise<T>;
  fallback: () => T;
  ttlMs: number;
  errorTtlMs: number;
  now: () => number;
  onError: (err: unknown) => void;
}): TimedCache<T> {
  let cached: { value: T; expiresAt: number; degraded: boolean } | null = null;
  let inFlight: Promise<CacheResult<T>> | null = null;

  return {
    async get(): Promise<CacheResult<T>> {
      const timestamp = options.now();
      if (cached && timestamp < cached.expiresAt) {
        return { value: cached.value, degraded: cached.degraded };
      }

      if (inFlight) {
        return inFlight;
      }

      const previousValue = cached && !cached.degraded ? cached.value : null;
      inFlight = options
        .fetcher()
        .then((fresh) => {
          cached = {
            value: fresh,
            expiresAt: options.now() + options.ttlMs,
            degraded: false,
          };
          return { value: fresh, degraded: false };
        })
        .catch((err: unknown) => {
          options.onError(err);
          const value = previousValue ?? options.fallback();
          const degraded = previousValue === null;
          cached = {
            value,
            expiresAt: options.now() + options.errorTtlMs,
            degraded,
          };
          return { value, degraded };
        })
        .finally(() => {
          inFlight = null;
        });

      return inFlight;
    },
  };
}

export function createMusicRoute(options: CreateMusicRouteOptions = {}) {
  const clientId = options.clientId ?? env.SPOTIFY_CLIENT_ID;
  const clientSecret = options.clientSecret ?? env.SPOTIFY_CLIENT_SECRET;
  let activeRefreshToken = options.refreshToken ?? env.SPOTIFY_REFRESH_TOKEN;
  const isConfigured = Boolean(clientId && clientSecret && activeRefreshToken);

  const cacheTtlMs = options.cacheTtlMs ?? env.MUSIC_CACHE_TTL_MS;
  const errorCacheTtlMs = Math.min(cacheTtlMs, ERROR_CACHE_TTL_MS);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const onError = options.onError ?? defaultLogError;

  const cacheTtlSeconds = Math.max(1, Math.floor(cacheTtlMs / 1000));
  const staleWindowSeconds = Math.max(cacheTtlSeconds * 4, 120);

  let cachedAccessToken: { token: string; expiresAt: number } | null = null;
  let tokenInFlight: Promise<string> | null = null;

  async function getAccessToken(
    signal: AbortSignal,
    forceRefresh = false,
  ): Promise<string> {
    if (
      !forceRefresh &&
      cachedAccessToken &&
      now() < cachedAccessToken.expiresAt
    ) {
      return cachedAccessToken.token;
    }

    if (tokenInFlight) {
      return tokenInFlight;
    }

    const basicAuth = Buffer.from(
      `${clientId ?? ""}:${clientSecret ?? ""}`,
      "utf8",
    ).toString("base64");
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: activeRefreshToken ?? "",
    });

    tokenInFlight = fetchImpl(SPOTIFY_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            `Spotify token refresh failed with HTTP ${response.status}`,
          );
        }

        const json = (await response.json()) as {
          access_token?: unknown;
          expires_in?: unknown;
          refresh_token?: unknown;
        };

        if (
          typeof json.access_token !== "string" ||
          json.access_token.trim().length === 0
        ) {
          throw new Error(
            "Spotify token response did not include access_token",
          );
        }

        if (
          typeof json.refresh_token === "string" &&
          json.refresh_token.trim().length > 0
        ) {
          activeRefreshToken = json.refresh_token.trim();
        }

        const expiresInSec =
          typeof json.expires_in === "number" &&
          Number.isFinite(json.expires_in) &&
          json.expires_in > 0
            ? json.expires_in
            : 3600;
        const ttlMs = Math.max(30, expiresInSec - 60) * 1000;

        cachedAccessToken = {
          token: json.access_token,
          expiresAt: now() + ttlMs,
        };
        return json.access_token;
      })
      .finally(() => {
        tokenInFlight = null;
      });

    return tokenInFlight;
  }

  async function fetchSpotifyJson(
    url: string,
    signal: AbortSignal,
  ): Promise<unknown> {
    const requestOnce = async (forceRefresh: boolean) => {
      const token = await getAccessToken(signal, forceRefresh);
      return fetchImpl(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal,
      });
    };

    let response = await requestOnce(false);
    if (response.status === 401) {
      cachedAccessToken = null;
      response = await requestOnce(true);
    }

    if (response.status === 204) {
      return null;
    }

    if (!response.ok) {
      throw new Error(`Spotify responded with HTTP ${response.status}`);
    }

    return (await response.json()) as unknown;
  }

  async function fetchFreshStatus(): Promise<MusicStatus> {
    if (!isConfigured) {
      return { status: "offline" };
    }

    const signal = AbortSignal.timeout(timeoutMs);
    // Warm token before parallel fan-out so both endpoints share one refresh
    await getAccessToken(signal);

    const [playingRes, recentRes] = await Promise.allSettled([
      fetchSpotifyJson(SPOTIFY_CURRENTLY_PLAYING_ENDPOINT, signal),
      fetchSpotifyJson(`${SPOTIFY_RECENTLY_PLAYED_ENDPOINT}?limit=1`, signal),
    ]);

    if (playingRes.status === "fulfilled") {
      const playingNow = parseSpotifyCurrentlyPlaying(playingRes.value);
      if (playingNow) {
        return playingNow;
      }
    }

    if (recentRes.status === "fulfilled") {
      if (playingRes.status === "rejected") {
        onError(playingRes.reason);
      }
      return parseSpotifyMostRecent(recentRes.value);
    }

    if (playingRes.status === "fulfilled") {
      onError(recentRes.reason);
      return { status: "offline" };
    }

    throw playingRes.reason;
  }

  async function fetchFreshOverview(): Promise<MusicOverview> {
    if (!isConfigured) {
      return {
        configured: false,
        nowPlaying: { status: "offline" },
        recent: [],
      };
    }

    const signal = AbortSignal.timeout(timeoutMs);
    await getAccessToken(signal);

    const [playingRes, recentRes] = await Promise.allSettled([
      fetchSpotifyJson(SPOTIFY_CURRENTLY_PLAYING_ENDPOINT, signal),
      fetchSpotifyJson(
        `${SPOTIFY_RECENTLY_PLAYED_ENDPOINT}?limit=${RECENT_LISTENS_LIMIT}`,
        signal,
      ),
    ]);

    if (playingRes.status === "rejected" && recentRes.status === "rejected") {
      throw playingRes.reason;
    }

    if (playingRes.status === "rejected") onError(playingRes.reason);
    if (recentRes.status === "rejected") onError(recentRes.reason);

    const playingNow =
      playingRes.status === "fulfilled"
        ? parseSpotifyCurrentlyPlaying(playingRes.value)
        : null;
    const recent =
      recentRes.status === "fulfilled"
        ? parseSpotifyRecentlyPlayed(recentRes.value, RECENT_LISTENS_LIMIT)
        : [];
    const nowPlaying: MusicStatus =
      playingNow ??
      (recent[0] ? { status: "recent", ...recent[0] } : { status: "offline" });

    return {
      configured: true,
      nowPlaying,
      recent,
    };
  }

  const statusCache = createTimedCache<MusicStatus>({
    fetcher: fetchFreshStatus,
    fallback: () => ({ status: "offline" }),
    ttlMs: cacheTtlMs,
    errorTtlMs: errorCacheTtlMs,
    now,
    onError,
  });

  const overviewCache = createTimedCache<MusicOverview>({
    fetcher: fetchFreshOverview,
    fallback: () => ({
      configured: isConfigured,
      nowPlaying: { status: "offline" },
      recent: [],
    }),
    ttlMs: cacheTtlMs,
    errorTtlMs: errorCacheTtlMs,
    now,
    onError,
  });

  function applyCacheHeaders(
    headers: Record<string, string | number | undefined>,
    degraded: boolean,
  ) {
    headers["cache-control"] = degraded
      ? "no-store"
      : `public, max-age=0, s-maxage=${cacheTtlSeconds}, stale-while-revalidate=${staleWindowSeconds}`;
  }

  return new Elysia({ name: "music-route" })
    .get(
      "/music",
      async ({ set }) => {
        if (!isConfigured) {
          set.headers["cache-control"] =
            env.NODE_ENV === "production"
              ? "public, max-age=0, s-maxage=60"
              : "no-store";
          return { status: "offline" as const };
        }

        const { value, degraded } = await statusCache.get();
        applyCacheHeaders(set.headers, degraded);
        return value;
      },
      {
        response: {
          200: MusicStatusSchema,
        },
        detail: {
          summary: "Live Music Status",
          description:
            "Returns the currently playing or most recently played Spotify track, cached server-side and at the edge.",
          tags: ["Status"],
        },
      },
    )
    .get(
      "/music/overview",
      async ({ set }) => {
        if (!isConfigured) {
          set.headers["cache-control"] =
            env.NODE_ENV === "production"
              ? "public, max-age=0, s-maxage=60"
              : "no-store";
          return {
            configured: false,
            nowPlaying: { status: "offline" as const },
            recent: [],
          };
        }

        const { value, degraded } = await overviewCache.get();
        applyCacheHeaders(set.headers, degraded);
        return value;
      },
      {
        response: {
          200: MusicOverviewSchema,
        },
        detail: {
          summary: "Music Listening Log",
          description:
            "Returns live listening status and recent Spotify plays, cached server-side and at the edge.",
          tags: ["Status"],
        },
      },
    );
}

export const musicRoute = createMusicRoute();

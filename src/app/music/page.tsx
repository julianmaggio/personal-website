import { AppLink } from "@core/client/link";
import type { Metadata } from "@core/client/meta";
import { useGet } from "@core/client/snag";
import { buildOgMetadata } from "../_lib/og";
import { formatAbsoluteTime, formatRelativeTime } from "../_lib/time";

const musicOg = buildOgMetadata({
  title: "Music",
  eyebrow: "Listening log",
  description: "Live listening status and recent tracks from Spotify.",
});

export const metadata: Metadata = {
  title: "Music",
  description: "Live listening status and recent tracks from Spotify.",
  openGraph: {
    images: musicOg.openGraphImages,
  },
  twitter: {
    images: musicOg.twitterImages,
  },
};

export default function MusicPage() {
  const { data: overview, error } = useGet("/api/music/overview", {
    refreshInterval: 60_000,
    errorRetryCount: 1,
  });

  const nowPlaying = overview?.nowPlaying;
  const playedAgo =
    nowPlaying?.status === "recent" && nowPlaying.playedAt
      ? formatRelativeTime(nowPlaying.playedAt)
      : undefined;
  const playedTitle =
    nowPlaying?.status === "recent" && nowPlaying.playedAt
      ? formatAbsoluteTime(nowPlaying.playedAt)
      : undefined;

  const showNowPlayingAlbum =
    nowPlaying &&
    nowPlaying.status !== "offline" &&
    Boolean(nowPlaying.album) &&
    nowPlaying.album?.toLowerCase() !== nowPlaying.track.toLowerCase();

  // Avoid repeating the top listen directly underneath "Last played"
  const recentTracks =
    overview && nowPlaying?.status === "recent"
      ? overview.recent.slice(1)
      : (overview?.recent ?? []);

  return (
    <main className="prose">
      <h1>Music</h1>

      <p>
        A live log of what I&apos;ve been listening to, pulled from Spotify.
      </p>

      <p className="music-status" aria-live="polite">
        {!overview && !error && (
          <span className="music-muted">Checking Spotify&hellip;</span>
        )}

        {error && !overview && (
          <span className="music-muted">
            Unable to load listening status right now.
          </span>
        )}

        {overview && nowPlaying?.status === "offline" && (
          <span className="music-muted">
            {overview.configured
              ? "Nothing played recently."
              : "Spotify tracking is not configured."}
          </span>
        )}

        {nowPlaying && nowPlaying.status !== "offline" && (
          <>
            <span
              className={
                nowPlaying.status === "playing"
                  ? "status-dot is-playing"
                  : "status-dot"
              }
              aria-hidden="true"
            />
            <span>
              {nowPlaying.status === "playing"
                ? "Currently listening to "
                : "Last played "}
              {nowPlaying.url ? (
                <a
                  href={nowPlaying.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="track-link"
                  title={nowPlaying.album}
                >
                  {nowPlaying.track}
                </a>
              ) : (
                <span title={nowPlaying.album}>{nowPlaying.track}</span>
              )}{" "}
              by {nowPlaying.artist}
              {showNowPlayingAlbum && (
                <>
                  , from <em>{nowPlaying.album}</em>
                </>
              )}
              {nowPlaying.status === "recent" && playedAgo && (
                <>
                  ,{" "}
                  <time
                    className="inline-time"
                    dateTime={nowPlaying.playedAt}
                    title={playedTitle}
                  >
                    {playedAgo}
                  </time>
                </>
              )}
              .
            </span>
          </>
        )}
      </p>

      {recentTracks.length > 0 && (
        <section aria-labelledby="recent-heading">
          <h2 id="recent-heading">Recent listens</h2>

          <ul className="music-log">
            {recentTracks.map((item, index) => {
              const relTime = item.playedAt
                ? formatRelativeTime(item.playedAt)
                : undefined;
              const absTime = item.playedAt
                ? formatAbsoluteTime(item.playedAt)
                : undefined;

              return (
                <li
                  key={`${item.playedAt ?? index}-${item.track}-${item.artist}`}
                  className="music-log-row"
                >
                  <span className="music-log-track">
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="track-link"
                        title={item.album}
                      >
                        {item.track}
                      </a>
                    ) : (
                      <span title={item.album}>{item.track}</span>
                    )}
                    <span className="music-muted"> &mdash; {item.artist}</span>
                  </span>

                  {relTime && (
                    <time
                      className="music-log-time inline-time tabular-nums"
                      dateTime={item.playedAt}
                      title={absTime}
                    >
                      {relTime}
                    </time>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="meta">
        <AppLink to="/">Back to home</AppLink>
      </footer>
    </main>
  );
}

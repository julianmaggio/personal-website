import { AppLink } from "@core/client/link";
import { useGet } from "@core/client/snag";
import { formatAbsoluteTime, formatRelativeTime } from "./_lib/time";

export default function HomePage() {
  const { data: music } = useGet("/api/music", {
    refreshInterval: 60_000,
    errorRetryCount: 1,
  });

  const playedAgo =
    music?.status === "recent" && music.playedAt
      ? formatRelativeTime(music.playedAt)
      : undefined;
  const playedTitle =
    music?.status === "recent" && music.playedAt
      ? formatAbsoluteTime(music.playedAt)
      : undefined;

  return (
    <main className="prose">
      <h1>Julian Maggio</h1>

      <p>
        Building things for the web. This site is currently under construction,
        but the engine behind it is already running.
      </p>

      <p>
        If you are an engineer or curious human, you can explore the backend
        directly via <a href="/api">api</a>.
      </p>

      <blockquote>
        <p>
          &ldquo;It always takes longer than you expect, even when you take into
          account Hofstadter&apos;s Law.&rdquo;
        </p>
        <cite>Douglas Hofstadter</cite>
      </blockquote>

      <footer className="colophon">
        <span className="colophon-key">Source</span>
        <span className="colophon-val">
          <a
            href="https://github.com/julianmaggio/personal-website"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
        </span>

        <span className="colophon-key">Writing</span>
        <span className="colophon-val">
          <AppLink to="/notes">notes</AppLink>
        </span>

        <span className="colophon-key">
          {music?.status === "playing"
            ? "Listening"
            : music?.status === "recent"
              ? "Last played"
              : "Music"}
        </span>
        <span className="colophon-val" aria-live="polite">
          {music && music.status !== "offline" ? (
            <>
              <span
                className={
                  music.status === "playing"
                    ? "status-dot is-playing"
                    : "status-dot"
                }
                aria-hidden="true"
              />
              <span>
                {music.url ? (
                  <a
                    href={music.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="track-link"
                    title={music.album}
                  >
                    {music.track}
                  </a>
                ) : (
                  <span title={music.album}>{music.track}</span>
                )}{" "}
                &mdash; {music.artist}
                {music.status === "recent" && playedAgo && (
                  <>
                    ,{" "}
                    <time
                      className="inline-time"
                      dateTime={music.playedAt}
                      title={playedTitle}
                    >
                      {playedAgo}
                    </time>
                  </>
                )}
                <span aria-hidden="true"> &middot; </span>
                <AppLink to="/music">music</AppLink>
              </span>
            </>
          ) : (
            <AppLink to="/music">music</AppLink>
          )}
        </span>
      </footer>
    </main>
  );
}

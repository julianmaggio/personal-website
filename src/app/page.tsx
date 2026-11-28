import { useGet } from "@core/client/snag";

function formatRelativeTime(isoDate: string): string | undefined {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return undefined;

  const diffSeconds = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSeconds < 60) return "just now";

  const minutes = Math.floor(diffSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export default function HomePage() {
  const { data: music } = useGet("/api/music", {
    refreshInterval: 60_000,
    errorRetryCount: 1,
  });

  const playedAgo =
    music?.status === "recent" && music.playedAt
      ? formatRelativeTime(music.playedAt)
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

        {music && music.status !== "offline" && (
          <>
            <span className="colophon-key">
              {music.status === "playing" ? "Listening" : "Last played"}
            </span>
            <span className="colophon-val" aria-live="polite">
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
                  >
                    {music.track}
                  </a>
                ) : (
                  music.track
                )}{" "}
                &mdash; {music.artist}
                {playedAgo ? `, ${playedAgo}` : ""}
              </span>
            </span>
          </>
        )}
      </footer>
    </main>
  );
}

import { siteConfig } from "@site";
import type { RouteMeta } from "@core/client/router-core";

export const meta: RouteMeta = {
  title: siteConfig.title,
  description: siteConfig.description,
};

export default function HomePage() {
  return (
    <main className="prose">
      <h1>{siteConfig.name}</h1>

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

      <div className="meta">
        <p>
          Source code available on{" "}
          <a
            href={siteConfig.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          .
        </p>
      </div>
    </main>
  );
}

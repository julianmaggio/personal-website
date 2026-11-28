import { AppLink } from "@core/client/link";
import type { Metadata } from "@core/client/meta";
import { useTheme, type ThemePreference } from "@core/client/theme";

export const metadata: Metadata = {
  title: "Styleguide",
  description: "Typography, prose elements, and color token reference.",
  robots: { index: false, follow: false },
};

const THEME_OPTIONS: readonly ThemePreference[] = ["light", "dark", "system"];

export default function StyleguidePage() {
  const { theme, resolvedTheme, setTheme } = useTheme();

  return (
    <main className="prose">
      <time dateTime="2026-11-27">Typography &amp; Token Reference</time>
      <h1>Styleguide</h1>

      <p className="lead">
        Living reference for every element styled by{" "}
        <code>src/styles/_tokens.scss</code> and{" "}
        <code>src/styles/_prose.scss</code>.
      </p>

      <div
        role="group"
        aria-label="Theme preference"
        style={{ display: "flex", gap: "0.5rem", marginBottom: "1.5rem" }}
      >
        {THEME_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            className="btn"
            aria-pressed={theme === option}
            onClick={() => setTheme(option)}
            style={
              theme === option
                ? {
                    borderColor: "var(--color-link)",
                    color: "var(--color-link)",
                  }
                : undefined
            }
          >
            {option[0]?.toUpperCase() + option.slice(1)}
          </button>
        ))}
        <small style={{ alignSelf: "center", marginLeft: "0.25rem" }}>
          resolved: <code>{resolvedTheme}</code>
        </small>
      </div>

      <h2 id="links">Headings, Links &amp; Inline Elements</h2>

      <p>
        Links inside <code>.prose</code> receive accessible decorative markers:{" "}
        <a href="#links">anchor link</a>,{" "}
        <AppLink to="/">internal route</AppLink>, and{" "}
        <a
          href="https://elysiajs.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          external link
        </a>
        . Inline modifiers include <mark>highlighted text</mark>, shortcuts like{" "}
        <kbd>Cmd</kbd> + <kbd>K</kbd>, inline <code>code()</code>, and{" "}
        <small>small secondary captions</small>.
      </p>

      <h3>Lists &amp; Definitions</h3>

      <ul>
        <li>
          Unordered item one
          <ul>
            <li>Nested unordered item</li>
          </ul>
        </li>
        <li>Unordered item two</li>
      </ul>

      <ol>
        <li>Ordered step one</li>
        <li>Ordered step two</li>
      </ol>

      <dl>
        <dt>CSS Custom Properties</dt>
        <dd>
          Defined in <code>_tokens.scss</code> for runtime theming.
        </dd>
        <dt>Semantic Tables</dt>
        <dd>
          Wrapped in <code>.table-wrap</code> to scroll without breaking ARIA
          table semantics.
        </dd>
      </dl>

      <h4>Code Block &amp; Blockquote</h4>

      <pre>
        <code>{`import { api } from "@core/client/api";\n\nconst { data, error } = await api.api.health.get();`}</code>
      </pre>

      <blockquote>
        <p>Simplicity is prerequisite for reliability.</p>
        <cite>Edsger W. Dijkstra</cite>
      </blockquote>

      <h2>Table &amp; Horizontal Rule</h2>

      <div className="table-wrap">
        <table>
          <caption>Design tokens exposed in _tokens.scss.</caption>
          <thead>
            <tr>
              <th>Token</th>
              <th>Role</th>
              <th>Light</th>
              <th>Dark</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <code>--color-bg</code>
              </td>
              <td>Page background</td>
              <td>
                <code>#faf8f5</code>
              </td>
              <td>
                <code>#161513</code>
              </td>
            </tr>
            <tr>
              <td>
                <code>--color-fg</code>
              </td>
              <td>Primary ink</td>
              <td>
                <code>#222222</code>
              </td>
              <td>
                <code>#edeae4</code>
              </td>
            </tr>
            <tr>
              <td>
                <code>--color-link</code>
              </td>
              <td>Interactive links</td>
              <td>
                <code>#0044cc</code>
              </td>
              <td>
                <code>#7aa7ff</code>
              </td>
            </tr>
            <tr>
              <td>
                <code>--color-border</code>
              </td>
              <td>Dividers &amp; frames</td>
              <td>
                <code>#e0dad0</code>
              </td>
              <td>
                <code>#2e2b27</code>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <hr />

      <div className="meta">
        <p>
          <AppLink to="/">Back to home</AppLink>
        </p>
      </div>
    </main>
  );
}

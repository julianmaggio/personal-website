import { useTheme, type ThemePreference } from "@core/client/theme";

const THEME_OPTIONS: readonly ThemePreference[] = ["light", "dark", "system"];

export function ThemeSwitcher() {
  const { theme, resolvedTheme, setTheme } = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="no-print"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "0.5rem",
        margin: "1.25rem 0 1.75rem",
      }}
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
      <small style={{ marginLeft: "0.25rem" }}>
        resolved: <code>{resolvedTheme}</code>
      </small>
    </div>
  );
}

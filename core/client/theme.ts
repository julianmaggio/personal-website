import { useEffect, useSyncExternalStore } from "react";
import { siteConfig, type DefaultTheme } from "@site";

export type ThemePreference = DefaultTheme;
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "theme";

const listeners = new Set<() => void>();
let initialized = false;

function isValidTheme(value: string | null): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

function getSystemTheme(): ResolvedTheme {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  return preference === "system" ? getSystemTheme() : preference;
}

export function readStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return siteConfig.defaultTheme;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidTheme(stored) ? stored : siteConfig.defaultTheme;
  } catch {
    return siteConfig.defaultTheme;
  }
}

export function applyThemeToDom(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference);
  if (typeof document !== "undefined") {
    if (resolved === "dark") {
      document.documentElement.dataset.theme = "dark";
    } else {
      delete document.documentElement.dataset.theme;
    }

    const themeColorMetas = document.head.querySelectorAll(
      'meta[name="theme-color"]',
    );
    const activeColor = resolved === "dark" ? "#161513" : "#faf8f5";
    for (const meta of themeColorMetas) {
      meta.setAttribute("content", activeColor);
    }
  }
  return resolved;
}

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function ensureGlobalListeners() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  if (typeof window.matchMedia === "function") {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", () => {
      if (readStoredTheme() === "system") {
        applyThemeToDom("system");
        notifyListeners();
      }
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === THEME_STORAGE_KEY) {
      applyThemeToDom(readStoredTheme());
      notifyListeners();
    }
  });
}

export function setTheme(preference: ThemePreference): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Ignore storage failures in private browsing contexts.
    }
  }
  applyThemeToDom(preference);
  notifyListeners();
}

export function toggleTheme(): ResolvedTheme {
  const next: ResolvedTheme =
    resolveTheme(readStoredTheme()) === "dark" ? "light" : "dark";
  setTheme(next);
  return next;
}

function subscribe(listener: () => void): () => void {
  ensureGlobalListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ThemePreference {
  return readStoredTheme();
}

function getServerSnapshot(): ThemePreference {
  return siteConfig.defaultTheme;
}

function getResolvedSnapshot(): ResolvedTheme {
  return resolveTheme(readStoredTheme());
}

function getResolvedServerSnapshot(): ResolvedTheme {
  return siteConfig.defaultTheme === "dark" ? "dark" : "light";
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/**
 * Registers a global single-key shortcut (default `"d"`) to toggle between
 * light and dark themes, ignoring modifier combos and editable inputs.
 */
export function useThemeShortcut(key = "d"): void {
  useEffect(() => {
    const normalizedKey = key.toLowerCase();

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.repeat ||
        isEditableTarget(event.target)
      ) {
        return;
      }

      if (event.key.toLowerCase() === normalizedKey) {
        toggleTheme();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [key]);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const resolvedTheme = useSyncExternalStore(
    subscribe,
    getResolvedSnapshot,
    getResolvedServerSnapshot,
  );

  function cycleTheme() {
    const order: readonly ThemePreference[] = ["light", "dark", "system"];
    const next = order[(order.indexOf(theme) + 1) % order.length] ?? "light";
    setTheme(next);
  }

  return {
    theme,
    resolvedTheme,
    setTheme,
    cycleTheme,
  };
}

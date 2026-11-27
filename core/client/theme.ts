import { useSyncExternalStore } from "react";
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

export interface ClientEnv {
  ENABLE_VERCEL_ANALYTICS: boolean;
  ENABLE_VERCEL_SPEED_INSIGHTS: boolean;
  /** Backwards-compatible alias for `ENABLE_VERCEL_SPEED_INSIGHTS`. */
  ENABLE_VERCEL_INSIGHTS: boolean;
  DEV: boolean;
  MODE: string;
}

type RawClientEnv = Record<string, string | boolean | undefined>;

function parseBooleanFlag(
  name: string,
  value: string | boolean | undefined,
  fallback: boolean,
): boolean {
  if (value === undefined || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  throw new Error(
    `Invalid ${name} "${value}". Expected "true", "false", "1", or "0".`,
  );
}

export function parseClientEnv(
  raw: RawClientEnv = (import.meta.env ?? {}) as RawClientEnv,
): ClientEnv {
  const mode =
    typeof raw.MODE === "string" && raw.MODE ? raw.MODE : "development";
  const dev = typeof raw.DEV === "boolean" ? raw.DEV : mode === "development";
  const isVercelDeploy = parseBooleanFlag(
    "VITE_VERCEL",
    raw.VITE_VERCEL,
    false,
  );

  // Shorthand flag (`VITE_ENABLE_VERCEL_INSIGHTS`) can enable/disable both;
  // individual flags take precedence when explicitly provided.
  const sharedDefault = parseBooleanFlag(
    "VITE_ENABLE_VERCEL_INSIGHTS",
    raw.VITE_ENABLE_VERCEL_INSIGHTS,
    isVercelDeploy && !dev,
  );

  const enableAnalytics = parseBooleanFlag(
    "VITE_ENABLE_VERCEL_ANALYTICS",
    raw.VITE_ENABLE_VERCEL_ANALYTICS,
    sharedDefault,
  );
  const enableSpeedInsights = parseBooleanFlag(
    "VITE_ENABLE_VERCEL_SPEED_INSIGHTS",
    raw.VITE_ENABLE_VERCEL_SPEED_INSIGHTS,
    sharedDefault,
  );

  return {
    ENABLE_VERCEL_ANALYTICS: enableAnalytics,
    ENABLE_VERCEL_SPEED_INSIGHTS: enableSpeedInsights,
    ENABLE_VERCEL_INSIGHTS: enableSpeedInsights,
    DEV: dev,
    MODE: mode,
  };
}

export const clientEnv: ClientEnv = parseClientEnv();

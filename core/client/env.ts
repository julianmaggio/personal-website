export interface ClientEnv {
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

  return {
    ENABLE_VERCEL_INSIGHTS: parseBooleanFlag(
      "VITE_ENABLE_VERCEL_INSIGHTS",
      raw.VITE_ENABLE_VERCEL_INSIGHTS,
      false,
    ),
    DEV: dev,
    MODE: mode,
  };
}

export const clientEnv: ClientEnv = parseClientEnv();

import { lazy, Suspense, useEffect, useState } from "react";
import { clientEnv } from "./env";

const LazyTelemetryClient = lazy(() =>
  import("./VercelTelemetryClient").then((mod) => ({
    default: mod.VercelTelemetryClient,
  })),
);

export interface VercelTelemetryProps {
  analytics?: boolean;
  speedInsights?: boolean;
}

export function VercelTelemetry({
  analytics = clientEnv.ENABLE_VERCEL_ANALYTICS,
  speedInsights = clientEnv.ENABLE_VERCEL_SPEED_INSIGHTS,
}: VercelTelemetryProps = {}) {
  const [mounted, setMounted] = useState(false);
  const enabled = analytics || speedInsights;

  useEffect(() => {
    if (enabled) {
      setMounted(true);
    }
  }, [enabled]);

  if (!mounted || !enabled) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <LazyTelemetryClient
        analytics={analytics}
        speedInsights={speedInsights}
      />
    </Suspense>
  );
}

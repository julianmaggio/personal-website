import { Analytics } from "@vercel/analytics/react";
import { computeRoute, SpeedInsights } from "@vercel/speed-insights/react";
import { useLocation, useParams } from "react-router";

export interface VercelTelemetryClientProps {
  analytics: boolean;
  speedInsights: boolean;
}

export function VercelTelemetryClient({
  analytics,
  speedInsights,
}: VercelTelemetryClientProps) {
  const location = useLocation();
  const params = useParams();
  const definedParams: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      definedParams[key] = value;
    }
  }
  const route = computeRoute(location.pathname, definedParams);

  return (
    <>
      {analytics ? <Analytics route={route} path={location.pathname} /> : null}
      {speedInsights ? <SpeedInsights route={route} /> : null}
    </>
  );
}

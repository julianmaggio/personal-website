import { lazy, Suspense, useEffect, useState } from "react";
import {
  ScrollRestoration,
  useLocation,
  useMatches,
  useNavigation,
} from "react-router";
import { clientEnv } from "./env";
import { computeDocumentMeta } from "./meta";
import type { LayoutProps } from "./router-core";

const LazySpeedInsights = lazy(() =>
  import("@vercel/speed-insights/react").then((mod) => ({
    default: mod.SpeedInsights,
  })),
);

function upsertMetaTag(
  attr: "name" | "property",
  key: string,
  content: string | undefined,
) {
  const selector = `meta[${attr}="${key}"]`;
  const existing = document.head.querySelector(selector);

  if (!content) {
    existing?.remove();
    return;
  }

  if (existing) {
    existing.setAttribute("content", content);
    return;
  }

  const meta = document.createElement("meta");
  meta.setAttribute(attr, key);
  meta.setAttribute("content", content);
  document.head.appendChild(meta);
}

function upsertCanonicalLink(href: string) {
  const existing = document.head.querySelector('link[rel="canonical"]');
  if (existing) {
    existing.setAttribute("href", href);
    return;
  }
  const link = document.createElement("link");
  link.setAttribute("rel", "canonical");
  link.setAttribute("href", href);
  document.head.appendChild(link);
}

export function RootRuntimeShell({ children }: LayoutProps) {
  const matches = useMatches();
  const location = useLocation();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";
  const [mountInsights, setMountInsights] = useState(false);

  useEffect(() => {
    if (clientEnv.ENABLE_VERCEL_INSIGHTS) {
      setMountInsights(true);
    }
  }, []);

  useEffect(() => {
    const docMeta = computeDocumentMeta(
      matches.map((match) => ({
        handle: match.handle,
        params: match.params,
        data: match.loaderData,
      })),
      location.pathname,
    );

    document.title = docMeta.title;
    upsertMetaTag("name", "description", docMeta.description);
    upsertMetaTag("property", "og:title", docMeta.title);
    upsertMetaTag("property", "og:description", docMeta.description);
    upsertMetaTag("property", "og:url", docMeta.canonicalUrl);
    upsertMetaTag("property", "og:image", docMeta.ogImage);
    upsertMetaTag(
      "name",
      "robots",
      docMeta.noIndex ? "noindex, nofollow" : undefined,
    );
    upsertCanonicalLink(docMeta.canonicalUrl);
  }, [matches, location.pathname]);

  return (
    <>
      <div
        className="route-progress"
        data-loading={isLoading ? "true" : undefined}
        aria-hidden="true"
      />
      {children}
      <ScrollRestoration />
      {mountInsights ? (
        <Suspense fallback={null}>
          <LazySpeedInsights />
        </Suspense>
      ) : null}
    </>
  );
}

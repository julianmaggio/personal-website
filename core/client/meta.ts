import { siteConfig } from "@site";
import { resolveRouteMeta, type RouteHandle } from "./router-core";

export interface MetaMatchInput {
  handle?: unknown;
  params: Readonly<Record<string, string | undefined>>;
  data: unknown;
}

export interface ResolvedDocumentMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  ogImage?: string;
  noIndex: boolean;
}

export function computeDocumentMeta(
  matches: readonly MetaMatchInput[],
  pathname: string,
): ResolvedDocumentMeta {
  const matchWithMeta = [...matches]
    .reverse()
    .find(
      (match) => (match.handle as RouteHandle | undefined)?.meta !== undefined,
    );

  const handle = matchWithMeta?.handle as RouteHandle | undefined;
  const meta = matchWithMeta
    ? resolveRouteMeta(handle?.meta, {
        params: matchWithMeta.params,
        data: matchWithMeta.data,
      })
    : undefined;

  const title = meta?.title
    ? meta.title === siteConfig.title
      ? siteConfig.title
      : `${meta.title} — ${siteConfig.name}`
    : siteConfig.title;
  const description = meta?.description ?? siteConfig.description;
  const canonicalUrl =
    meta?.canonical ?? new URL(pathname, siteConfig.url).toString();

  return {
    title,
    description,
    canonicalUrl,
    ogImage: meta?.ogImage,
    noIndex: Boolean(meta?.noIndex),
  };
}

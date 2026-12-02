import {
  createElement,
  type AnchorHTMLAttributes,
  type ComponentType,
  type TableHTMLAttributes,
} from "react";
import type { MDXComponents } from "mdx/types";
import { Link } from "react-router";
import { CodeBlock } from "./_components/CodeBlock";
import { InlineCode } from "./_components/InlineCode";

interface MdxNoteModule {
  default: ComponentType<{ components?: MDXComponents }>;
  frontmatter?: Record<string, unknown>;
  readingTime?: number;
}

export interface NoteEntry {
  slug: string;
  title: string;
  date: string;
  description?: string;
  readingTime: number;
  draft: boolean;
  Component: ComponentType<{ components?: MDXComponents }>;
}

const noteModules = import.meta.glob<MdxNoteModule>(
  "../../content/notes/*.mdx",
  { eager: true },
);

function parseSlug(filePath: string): string {
  const filename = filePath.split("/").pop() ?? "";
  return filename.replace(/\.mdx$/, "");
}

function normalizeDate(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value.trim())) {
    return value.trim().slice(0, 10);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return "";
}

function buildNotesList(): NoteEntry[] {
  const entries: NoteEntry[] = [];

  for (const [path, mod] of Object.entries(noteModules)) {
    const slug = parseSlug(path);
    if (!slug || slug.startsWith("_")) continue;

    const fm = mod.frontmatter ?? {};
    const draft = fm.draft === true;
    if (draft && !import.meta.env.DEV) continue;

    const title =
      typeof fm.title === "string" && fm.title.trim().length > 0
        ? fm.title.trim()
        : slug;
    const date = normalizeDate(fm.date);
    const description =
      typeof fm.description === "string" && fm.description.trim().length > 0
        ? fm.description.trim()
        : undefined;

    const readingTime =
      typeof mod.readingTime === "number" &&
      Number.isFinite(mod.readingTime) &&
      mod.readingTime >= 1
        ? Math.round(mod.readingTime)
        : 1;

    entries.push({
      slug,
      title,
      date,
      ...(description ? { description } : {}),
      readingTime,
      draft,
      Component: mod.default,
    });
  }

  entries.sort(
    (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
  );
  return entries;
}

const ALL_NOTES: readonly NoteEntry[] = buildNotesList();
const NOTES_BY_SLUG = new Map<string, NoteEntry>(
  ALL_NOTES.map((note) => [note.slug, note]),
);

export function getAllNotes(): readonly NoteEntry[] {
  return ALL_NOTES;
}

export function getNoteBySlug(slug: string | undefined): NoteEntry | undefined {
  if (!slug) return undefined;
  return NOTES_BY_SLUG.get(slug);
}

export function formatNoteDate(isoDate: string): string {
  if (!isoDate) return "";
  const parsed = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed)) return isoDate;

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

function MdxLink({
  href,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (href && href.startsWith("/") && !href.startsWith("/api")) {
    return createElement(Link, { to: href, ...rest }, children);
  }
  if (href && /^https?:\/\//i.test(href)) {
    return createElement(
      "a",
      { href, target: "_blank", rel: "noopener noreferrer", ...rest },
      children,
    );
  }
  return createElement("a", { href, ...rest }, children);
}

function MdxTable(props: TableHTMLAttributes<HTMLTableElement>) {
  return createElement(
    "div",
    { className: "table-wrap" },
    createElement("table", props),
  );
}

export const mdxComponents: MDXComponents = {
  a: MdxLink,
  code: InlineCode,
  pre: CodeBlock,
  table: MdxTable,
};

import type { MouseEvent } from "react";
import { useParams } from "react-router";
import { AppLink } from "@core/client/link";
import type { Metadata, MetadataContext } from "@core/client/meta";
import { buildOgMetadata } from "../../_lib/og";
import { formatNoteDate, getNoteBySlug, mdxComponents } from "../_notes";

export function generateMetadata({ params }: MetadataContext): Metadata {
  const note = getNoteBySlug(params.slug);
  if (!note) {
    return {
      title: "Note not found",
      robots: { index: false, follow: false },
    };
  }

  const formattedDate = formatNoteDate(note.date);
  const og = buildOgMetadata({
    title: note.title,
    description: note.description,
    eyebrow: formattedDate ? `Note · ${formattedDate}` : "Note",
  });

  return {
    title: note.title,
    description: note.description,
    openGraph: {
      type: "article",
      images: og.openGraphImages,
    },
    twitter: {
      images: og.twitterImages,
    },
  };
}

export default function NoteDetailPage() {
  const { slug } = useParams();
  const note = getNoteBySlug(slug);

  if (!note) {
    return (
      <main className="prose">
        <h1>Note not found</h1>
        <p>The note you are looking for does not exist or has been moved.</p>
        <p>
          <AppLink to="/notes">Back to notes</AppLink>
        </p>
      </main>
    );
  }

  const Content = note.Component;
  const formattedDate = formatNoteDate(note.date);

  function handleArticleClick(event: MouseEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const anchor = target.closest<HTMLAnchorElement>(
      'a.heading-anchor[href^="#"]',
    );
    if (!anchor) return;

    const hash = anchor.getAttribute("href");
    if (!hash || typeof window === "undefined") return;

    const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    void navigator.clipboard
      ?.writeText(fullUrl)
      .then(() => {
        anchor.dataset.copied = "true";
        setTimeout(() => {
          delete anchor.dataset.copied;
        }, 1_500);
      })
      .catch(() => {
        // Clipboard API unavailable or denied.
      });
  }

  return (
    <article className="prose" onClick={handleArticleClick}>
      {(formattedDate || note.readingTime > 0) && (
        <p className="note-meta">
          {formattedDate && (
            <time className="inline-time" dateTime={note.date}>
              {formattedDate}
            </time>
          )}
          {formattedDate && <span aria-hidden="true"> &middot; </span>}
          <span className="tabular-nums">{note.readingTime} min read</span>
        </p>
      )}
      <h1>{note.title}</h1>

      <Content components={mdxComponents} />

      <footer className="meta">
        <AppLink to="/notes">All notes</AppLink>
        <span aria-hidden="true"> &middot; </span>
        <AppLink to="/">Home</AppLink>
      </footer>
    </article>
  );
}

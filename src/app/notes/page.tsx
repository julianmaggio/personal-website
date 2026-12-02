import { AppLink } from "@core/client/link";
import type { Metadata } from "@core/client/meta";
import { buildOgMetadata } from "../_lib/og";
import { formatNoteDate, getAllNotes } from "./_notes";

const notesOg = buildOgMetadata({
  title: "Notes",
  eyebrow: "Writing",
  description: "Short notes on web engineering, tools, and building things.",
});

export const metadata: Metadata = {
  title: "Notes",
  description: "Short notes on web engineering, tools, and building things.",
  openGraph: {
    images: notesOg.openGraphImages,
  },
  twitter: {
    images: notesOg.twitterImages,
  },
};

export default function NotesIndexPage() {
  const notes = getAllNotes();

  return (
    <main className="prose">
      <h1>Notes</h1>

      <p>Short notes on web engineering, tools, and building things.</p>

      {notes.length === 0 ? (
        <p className="music-muted">No notes published yet.</p>
      ) : (
        <ul className="notes-list">
          {notes.map((note) => (
            <li key={note.slug} className="notes-row">
              <div className="notes-row-head">
                <AppLink to={`/notes/${note.slug}`} className="note-link">
                  {note.title}
                </AppLink>
                {note.date && (
                  <time
                    className="notes-date inline-time tabular-nums"
                    dateTime={note.date}
                  >
                    {formatNoteDate(note.date)}
                  </time>
                )}
              </div>
              {note.description && (
                <p className="notes-summary">{note.description}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      <footer className="meta">
        <AppLink to="/">Back to home</AppLink>
      </footer>
    </main>
  );
}

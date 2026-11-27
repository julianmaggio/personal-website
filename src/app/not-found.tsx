import { Link } from "react-router";

export default function NotFoundPage() {
  return (
    <main className="prose">
      <h1>404 — Page not found</h1>
      <p>The page you are looking for does not exist or has moved.</p>
      <p>
        <Link to="/">Return home</Link>
      </p>
    </main>
  );
}

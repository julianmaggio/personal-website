import { isRouteErrorResponse, Link, useRouteError } from "react-router";

export default function RouteErrorPage() {
  const error = useRouteError();

  let title = "Something went wrong";
  let detail = "An unexpected error occurred while loading this page.";

  if (isRouteErrorResponse(error)) {
    title = `${error.status} ${error.statusText}`.trim();
    if (typeof error.data === "string" && error.data.length > 0) {
      detail = error.data;
    }
  } else if (import.meta.env.DEV && error instanceof Error) {
    detail = error.message;
  }

  return (
    <main className="prose">
      <h1>{title}</h1>
      <p>{detail}</p>
      <p>
        <Link to="/">Back to home</Link>
      </p>
    </main>
  );
}

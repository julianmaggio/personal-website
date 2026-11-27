import { Elysia, status, t } from "elysia";
import { siteConfig } from "../../../site.config.js";

function isTruthyQueryFlag(value: string | undefined): boolean {
  if (value === undefined) return false;
  const normalized = value.trim().toLowerCase();
  return normalized !== "false" && normalized !== "0";
}

export const welcomeRoute = new Elysia({ name: "welcome-route" }).get(
  "/",
  ({ query, request }) => {
    // Easter egg for curious visitors inspecting the repository or API.
    if (isTruthyQueryFlag(query.coffee)) {
      return status(418, {
        error: "418 I'm a teapot 🫖",
        message: "You requested coffee, but this server runs strictly on tea.",
        tip: "Try brewing an espresso locally instead.",
      });
    }

    const docsUrl = new URL("/api/docs", request.url).toString();

    return {
      greeting: "Hey there! 👋",
      message: siteConfig.api.description,
      docs: docsUrl,
      github: siteConfig.githubUrl,
    };
  },
  {
    query: t.Object({
      coffee: t.Optional(t.String()),
    }),
    response: {
      200: t.Object({
        greeting: t.String(),
        message: t.String(),
        docs: t.String(),
        github: t.String(),
      }),
      418: t.Object({
        error: t.String(),
        message: t.String(),
        tip: t.String(),
      }),
    },
    detail: {
      summary: "API Landing Page",
      description: "The main entryway for API visitors.",
      tags: ["General"],
    },
  },
);

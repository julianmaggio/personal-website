import { openapi } from "@elysia/openapi";
import { siteConfig } from "../../../site.config.js";

export function createOpenApiPlugin(enabled: boolean) {
  return openapi({
    enabled,
    path: "/docs",
    documentation: {
      info: {
        title: siteConfig.api.title,
        description: siteConfig.api.description,
        version: siteConfig.api.version,
      },
      servers: [
        {
          url: "/api",
          description: "Default API Server",
        },
      ],
    },
    scalar: {
      url: "/api/docs/json",
      version: siteConfig.api.scalarVersion,
      forceDarkModeState: "light",
      hideDarkModeToggle: true,
      theme: "light",
    },
  });
}

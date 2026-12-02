import { Elysia } from "elysia";
import { healthRoute } from "./routes/health.js";
import { musicRoute } from "./routes/music.js";
import { ogRoute } from "./routes/og.js";
import { welcomeRoute } from "./routes/welcome.js";

export const apiRoutes = new Elysia()
  .use(healthRoute)
  .use(welcomeRoute)
  .use(musicRoute)
  .use(ogRoute);

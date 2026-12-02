import { env } from "../server/env.js";

const HOST = "127.0.0.1";
const PORT = 8888;
const REDIRECT_URI = `http://${HOST}:${PORT}/callback`;
const SCOPES = ["user-read-currently-playing", "user-read-recently-played"];

const clientId = env.SPOTIFY_CLIENT_ID;
const clientSecret = env.SPOTIFY_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error(
    "Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET in .env / .env.local.",
  );
  console.error("1. Create an app at https://developer.spotify.com/dashboard");
  console.error(`2. Add Redirect URI: ${REDIRECT_URI}`);
  console.error(
    "3. Put SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET into .env.local, then re-run `bun run spotify:auth`.",
  );
  process.exit(1);
}

const state = crypto.randomUUID();

const authorizeUrl = new URL("https://accounts.spotify.com/authorize");
authorizeUrl.searchParams.set("response_type", "code");
authorizeUrl.searchParams.set("client_id", clientId);
authorizeUrl.searchParams.set("scope", SCOPES.join(" "));
authorizeUrl.searchParams.set("redirect_uri", REDIRECT_URI);
authorizeUrl.searchParams.set("state", state);

console.log("\nSpotify OAuth setup");
console.log("-------------------");
console.log(
  `1. Make sure this exact Redirect URI is saved in your Spotify app settings:\n   ${REDIRECT_URI}\n`,
);
console.log(
  `2. Open this URL in your browser and approve access:\n   ${authorizeUrl.toString()}\n`,
);
console.log(`Waiting for callback on ${REDIRECT_URI} ...`);

const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/callback") {
      return new Response("Not found", { status: 404 });
    }

    const error = url.searchParams.get("error");
    if (error) {
      console.error(`\nSpotify authorization denied: ${error}`);
      queueMicrotask(() => {
        server.stop();
        process.exit(1);
      });
      return new Response(`Authorization failed: ${error}`, { status: 400 });
    }

    const returnedState = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (!code || returnedState !== state) {
      return new Response("Invalid state or missing authorization code.", {
        status: 400,
      });
    }

    try {
      const basicAuth = Buffer.from(
        `${clientId}:${clientSecret}`,
        "utf8",
      ).toString("base64");
      const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: REDIRECT_URI,
        }).toString(),
      });

      const body = (await tokenRes.json()) as {
        refresh_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenRes.ok || !body.refresh_token) {
        const reason =
          body.error_description ?? body.error ?? `HTTP ${tokenRes.status}`;
        console.error(`\nToken exchange failed: ${reason}`);
        queueMicrotask(() => {
          server.stop();
          process.exit(1);
        });
        return new Response(`Token exchange failed: ${reason}`, {
          status: 500,
        });
      }

      console.log("\nSuccess! Add this line to .env.local (and Vercel env):\n");
      console.log(`SPOTIFY_REFRESH_TOKEN=${body.refresh_token}\n`);

      queueMicrotask(() => {
        server.stop();
        process.exit(0);
      });

      return new Response(
        "Spotify connected! You can close this tab and check your terminal for SPOTIFY_REFRESH_TOKEN.",
        { headers: { "content-type": "text/plain; charset=utf-8" } },
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`\nUnexpected error during token exchange: ${message}`);
      queueMicrotask(() => {
        server.stop();
        process.exit(1);
      });
      return new Response(`Error: ${message}`, { status: 500 });
    }
  },
});

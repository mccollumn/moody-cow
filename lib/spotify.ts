import "server-only";
import { getSession } from "./session";

// Endpoints used here are all in the Personal-tier OpenAPI spec:
// POST /me/playlists, POST /playlists/{id}/items.
const API = "https://api.spotify.com/v1";
const ACCOUNTS = "https://accounts.spotify.com";

// Only what the app needs: create a private playlist and add tracks to it.
export const SCOPES = ["playlist-modify-private"];

const MAX_RETRIES = 3;
const MAX_RETRY_WAIT_S = 30;

export class SpotifyError extends Error {
  constructor(
    public status: number,
    public userMessage: string,
    public reason?: string,
  ) {
    super(userMessage);
  }
}

/** Set once Spotify reports QUOTA_EXCEEDED; we stop calling until restart. */
let quotaExceeded = false;

function env(name: string): string {
  const value = process.env[name];
  if (value === "") {
    // Next.js never overrides an existing variable with .env.local, even an empty one.
    throw new Error(
      `${name} is set but empty in the environment that started the server, which overrides ` +
        `.env.local. Run \`unset ${name}\` (or open a new terminal) and restart the dev server.`,
    );
  }
  if (!value) throw new Error(`${name} is not set in .env.local`);
  return value;
}

export function redirectUri(): string {
  return env("SPOTIFY_REDIRECT_URI");
}

export function authorizeUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: env("SPOTIFY_CLIENT_ID"),
    scope: SCOPES.join(" "),
    redirect_uri: redirectUri(),
    state,
  });
  return `${ACCOUNTS}/authorize?${params}`;
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};

async function tokenRequest(body: URLSearchParams): Promise<TokenResponse> {
  const basic = Buffer.from(`${env("SPOTIFY_CLIENT_ID")}:${env("SPOTIFY_CLIENT_SECRET")}`).toString(
    "base64",
  );
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new SpotifyError(
      res.status,
      "Spotify sign-in failed. Please sign in again.",
    );
  }
  return res.json();
}

export async function exchangeCode(code: string) {
  const token = await tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
    }),
  );
  const session = await getSession();
  session.accessToken = token.access_token;
  session.refreshToken = token.refresh_token;
  session.expiresAt = Date.now() + token.expires_in * 1000;
  await session.save();
}

const REAUTH = "Your Spotify session expired. Please sign in again.";

/** Returns a valid access token, refreshing it if needed. */
async function accessToken(forceRefresh = false): Promise<string> {
  const session = await getSession();
  if (!session.accessToken || !session.refreshToken) {
    throw new SpotifyError(401, "Please sign in with Spotify first.");
  }
  const expiringSoon = !session.expiresAt || session.expiresAt - Date.now() < 60_000;
  if (!forceRefresh && !expiringSoon) return session.accessToken;

  try {
    const token = await tokenRequest(
      new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: session.refreshToken,
      }),
    );
    session.accessToken = token.access_token;
    // Spotify may or may not rotate the refresh token.
    if (token.refresh_token) session.refreshToken = token.refresh_token;
    session.expiresAt = Date.now() + token.expires_in * 1000;
    await session.save();
    return token.access_token;
  } catch {
    // Refresh failed: clear tokens so the user re-authorizes.
    session.destroy();
    throw new SpotifyError(401, REAUTH);
  }
}

function messageFor(status: number): string {
  switch (status) {
    case 400:
      return "Spotify rejected the request as invalid.";
    case 401:
      return REAUTH;
    case 403:
      return (
        "Spotify refused access. Likely causes: your account isn't on this app's " +
        "User Management allowlist (max 5 users), the app owner's Spotify Premium " +
        "has lapsed, or a required permission (scope) is missing. Try signing out and in again."
      );
    case 404:
      return "Spotify couldn't find what we asked for.";
    case 429:
      return "Spotify is rate limiting this app. Please wait a moment and try again.";
    case 500:
    case 502:
    case 503:
      return "Spotify is having trouble right now. Please try again shortly.";
    default:
      return `Spotify returned an unexpected error (${status}).`;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readReason(res: Response): Promise<string | undefined> {
  try {
    const body = await res.json();
    return body?.reason ?? body?.error?.reason;
  } catch {
    return undefined;
  }
}

/** Calls the Web API with auth, token refresh, 429 handling and clear errors. */
async function spotifyFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (quotaExceeded) {
    throw new SpotifyError(
      429,
      "This app has used up its Spotify request quota. Try again later.",
      "QUOTA_EXCEEDED",
    );
  }

  let token = await accessToken();
  let refreshed = false;

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    });

    if (res.ok) {
      return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
    }

    if (res.status === 401 && !refreshed) {
      token = await accessToken(true);
      refreshed = true;
      continue;
    }

    if (res.status === 429) {
      const reason = await readReason(res);
      if (reason === "QUOTA_EXCEEDED") {
        quotaExceeded = true;
        throw new SpotifyError(
          429,
          "This app has used up its Spotify request quota. Try again later.",
          reason,
        );
      }
      const retryAfter = Number(res.headers.get("Retry-After") ?? "1");
      if (attempt < MAX_RETRIES && retryAfter <= MAX_RETRY_WAIT_S) {
        await sleep(Math.max(1, retryAfter) * 1000);
        continue;
      }
      throw new SpotifyError(429, messageFor(429), reason);
    }

    throw new SpotifyError(res.status, messageFor(res.status));
  }
}

export async function createPlaylist(name: string, description: string) {
  return spotifyFetch<{ id: string; external_urls?: { spotify?: string } }>("/me/playlists", {
    method: "POST",
    body: JSON.stringify({ name, description, public: false }),
  });
}

export async function addItems(playlistId: string, uris: string[]) {
  // Max 100 items per request.
  for (let i = 0; i < uris.length; i += 100) {
    await spotifyFetch(`/playlists/${encodeURIComponent(playlistId)}/items`, {
      method: "POST",
      body: JSON.stringify({ uris: uris.slice(i, i + 100) }),
    });
  }
}

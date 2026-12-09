import "server-only";
import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";

export type SessionData = {
  accessToken?: string;
  refreshToken?: string;
  /** Epoch ms when the access token expires. */
  expiresAt?: number;
  /** CSRF state for the in-flight OAuth login. */
  oauthState?: string;
};

function sessionOptions(): SessionOptions {
  const password = process.env.SESSION_PASSWORD;
  if (!password || password.length < 32) {
    throw new Error("SESSION_PASSWORD must be set to at least 32 characters in .env.local");
  }
  return {
    cookieName: "moody_cow_session",
    password,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      // Local dev runs on http://127.0.0.1, so only require HTTPS in production.
      secure: process.env.NODE_ENV === "production",
    },
  };
}

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), sessionOptions());
}

import type { NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { exchangeCode, redirectUri } from "@/lib/spotify";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  // Use the registered redirect URI's origin: Next may normalize 127.0.0.1 to
  // localhost, and the session cookie only exists on the original host.
  const home = new URL("/", redirectUri());

  const session = await getSession();
  const expectedState = session.oauthState;
  session.oauthState = undefined;
  await session.save();

  const error = params.get("error");
  if (error) {
    home.searchParams.set("authError", error === "access_denied" ? "denied" : "failed");
    return Response.redirect(home, 302);
  }

  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || state !== expectedState) {
    home.searchParams.set("authError", "state");
    return Response.redirect(home, 302);
  }

  try {
    await exchangeCode(code);
  } catch {
    home.searchParams.set("authError", "failed");
  }
  return Response.redirect(home, 302);
}

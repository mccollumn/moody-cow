import { getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  return Response.json({ signedIn: Boolean(session.accessToken && session.refreshToken) });
}

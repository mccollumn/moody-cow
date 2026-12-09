import { z } from "zod";
import { sanitizeGenres } from "@/lib/genres";
import { MOODS } from "@/lib/mood";
import { pickTracks } from "@/lib/picker";
import { ReccoBeatsError } from "@/lib/reccobeats";
import { getSession } from "@/lib/session";

const BodySchema = z.object({
  mood: z.enum(MOODS),
  genres: z.unknown().optional(),
});

/** Picks songs for a mood. Doesn't touch the user's Spotify account. */
export async function POST(request: Request) {
  // Check sign-in before calling ReccoBeats, so anonymous requests cost nothing.
  const session = await getSession();
  if (!session.accessToken) {
    return Response.json({ error: "Please sign in with Spotify first." }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    const tracks = await pickTracks(parsed.data.mood, sanitizeGenres(parsed.data.genres));
    if (tracks.length === 0) {
      return Response.json(
        { error: "Couldn't find enough songs for that mood. Try again or pick other genres." },
        { status: 404 },
      );
    }
    return Response.json({ tracks });
  } catch (error) {
    if (error instanceof ReccoBeatsError) {
      return Response.json({ error: error.userMessage }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: "Something went wrong picking songs." }, { status: 500 });
  }
}

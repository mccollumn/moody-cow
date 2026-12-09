import { z } from "zod";
import { sanitizeGenres } from "@/lib/genres";
import { MOODS } from "@/lib/mood";
import { pickTracks } from "@/lib/picker";
import { ReccoBeatsError } from "@/lib/reccobeats";
import { getSession } from "@/lib/session";
import { addItems, createPlaylist, SpotifyError } from "@/lib/spotify";

const BodySchema = z.object({
  mood: z.enum(MOODS),
  genres: z.unknown().optional(),
});

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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
  const { mood } = parsed.data;
  const genres = sanitizeGenres(parsed.data.genres);

  try {
    const tracks = await pickTracks(mood, genres);
    if (tracks.length === 0) {
      return Response.json(
        { error: "Couldn't find enough songs for that mood. Try again or pick other genres." },
        { status: 404 },
      );
    }

    const genreText = genres.length ? genres.join(", ") : "mixed genres";
    const name = `${capitalize(mood)} · ${genreText}`;
    const description = `A ${mood} playlist (${genreText}), picked from your facial expression. Made with moody-cow.`;

    const playlist = await createPlaylist(name, description);
    await addItems(
      playlist.id,
      tracks.map((t) => t.uri),
    );

    return Response.json({
      playlistId: playlist.id,
      url: playlist.external_urls?.spotify ?? `https://open.spotify.com/playlist/${playlist.id}`,
      added: tracks.length,
    });
  } catch (error) {
    if (error instanceof SpotifyError || error instanceof ReccoBeatsError) {
      return Response.json({ error: error.userMessage }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: "Something went wrong creating the playlist." }, { status: 500 });
  }
}

import { z } from "zod";
import { sanitizeGenres } from "@/lib/genres";
import { MOODS } from "@/lib/mood";
import { defaultPlaylistName, MAX_PLAYLIST_NAME } from "@/lib/playlist-name";
import { addItems, createPlaylist, SpotifyError } from "@/lib/spotify";

const BodySchema = z.object({
  mood: z.enum(MOODS),
  genres: z.unknown().optional(),
  /** The user's chosen name; blank falls back to the suggested name. */
  name: z.string().max(MAX_PLAYLIST_NAME).optional(),
  uris: z
    .array(z.string().regex(/^spotify:track:[A-Za-z0-9]{22}$/))
    .min(1)
    .max(50),
});

/** Saves already-picked songs to a new private playlist, only when the user asks. */
export async function POST(request: Request) {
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
  const uris = [...new Set(parsed.data.uris)];

  const genreText = genres.length ? genres.join(", ") : "mixed genres";
  const name = parsed.data.name?.trim() || defaultPlaylistName(mood, genres);
  const description = `A ${mood} playlist (${genreText}), picked from your facial expression. Made with moody-cow.`;

  try {
    const playlist = await createPlaylist(name, description);
    await addItems(playlist.id, uris);
    return Response.json({
      playlistId: playlist.id,
      name,
      url: playlist.external_urls?.spotify ?? `https://open.spotify.com/playlist/${playlist.id}`,
      added: uris.length,
    });
  } catch (error) {
    if (error instanceof SpotifyError) {
      return Response.json({ error: error.userMessage }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: "Something went wrong saving the playlist." }, { status: 500 });
  }
}

import type { Genre } from "./genres";
import type { Mood } from "./mood";

export const MAX_PLAYLIST_NAME = 100;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Suggested name, shown pre-filled for the user to edit before saving. */
export function defaultPlaylistName(mood: Mood, genres: Genre[]): string {
  return `${capitalize(mood)} · ${genres.length ? genres.join(", ") : "mixed genres"}`;
}

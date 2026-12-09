// Our own genre list. Deliberately not Spotify's genre seeds: that endpoint is
// deprecated, and Spotify content must never be fed to an AI model.
export const GENRES = [
  "pop",
  "rock",
  "hip-hop",
  "R&B",
  "jazz",
  "classical",
  "electronic",
  "indie",
  "country",
  "metal",
  "folk",
  "latin",
  "k-pop",
  "lo-fi",
  "soul",
] as const;

export type Genre = (typeof GENRES)[number];

export const MAX_GENRES = 5;

const GENRE_SET = new Set<string>(GENRES);

export function isGenre(value: unknown): value is Genre {
  return typeof value === "string" && GENRE_SET.has(value);
}

/** Keep only known genres, de-duplicated, capped at MAX_GENRES. */
export function sanitizeGenres(input: unknown): Genre[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter(isGenre))].slice(0, MAX_GENRES);
}

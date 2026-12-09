import "server-only";
import { GENRES, type Genre } from "./genres";
import { GENRE_ARTISTS } from "./genre-artists";
import { MOOD_TARGETS, type Mood } from "./mood";
import { artistTracks, audioFeatures, findArtist, type RbTrack } from "./reccobeats";

const PLAYLIST_SIZE = 20;
const MIN_TRACKS = 5;
const ARTISTS_PER_PLAYLIST = 8;
const TRACKS_PER_ARTIST = 40;
const MAX_PER_ARTIST = 3;
const CONCURRENCY = 2;
/** Random jitter added to each track's distance, so repeat runs vary. */
const JITTER = 0.08;

// Skip live recordings, demos, alternate takes and the like.
const UNWANTED =
  /\b(live|demo|take \d+|rehearsal|karaoke|commentary|interview|instrumental version|session)\b/i;

const SPOTIFY_TRACK = /open\.spotify\.com\/track\/([A-Za-z0-9]{22})/;

export type PickedTrack = { uri: string; title: string; artist: string };

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Picks artists spread evenly across the chosen genres (all genres if none). */
function chooseArtists(genres: Genre[]): string[] {
  const pool = (genres.length ? genres : shuffle([...GENRES]).slice(0, 3)).map((g) =>
    shuffle(GENRE_ARTISTS[g]),
  );
  const chosen: string[] = [];
  for (let round = 0; chosen.length < ARTISTS_PER_PLAYLIST; round++) {
    let added = false;
    for (const artists of pool) {
      if (round < artists.length && chosen.length < ARTISTS_PER_PLAYLIST) {
        chosen.push(artists[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return chosen;
}

async function inBatches<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    out.push(...(await Promise.all(items.slice(i, i + CONCURRENCY).map(fn))));
  }
  return out;
}

/** An artist's most popular studio tracks, one per song title. */
function usableTracks(tracks: RbTrack[]): RbTrack[] {
  const seen = new Set<string>();
  return tracks
    .filter((t) => t.href && SPOTIFY_TRACK.test(t.href) && !UNWANTED.test(t.trackTitle))
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
    .filter((t) => {
      const base = t.trackTitle.split(" - ")[0].split(" (")[0].trim().toLowerCase();
      if (seen.has(base)) return false;
      seen.add(base);
      return true;
    })
    .slice(0, TRACKS_PER_ARTIST);
}

export async function pickTracks(mood: Mood, genres: Genre[]): Promise<PickedTrack[]> {
  const target = MOOD_TARGETS[mood];
  const names = chooseArtists(genres);

  const artists = (await inBatches(names, findArtist)).filter((a) => a !== null);
  const perArtist = await inBatches(artists, async (artist) => ({
    artist,
    tracks: usableTracks(await artistTracks(artist.id)),
  }));

  const candidates = perArtist.flatMap(({ artist, tracks }) =>
    tracks.map((track) => ({ track, artist })),
  );
  const features = await audioFeatures(candidates.map((c) => c.track.id));

  const scored = candidates
    .filter((c) => features.has(c.track.id))
    .map((c) => {
      const f = features.get(c.track.id)!;
      const distance = Math.hypot(f.valence - target.valence, f.energy - target.energy);
      return { ...c, score: distance + Math.random() * JITTER };
    })
    .sort((a, b) => a.score - b.score);

  const picked: PickedTrack[] = [];
  const perArtistCount = new Map<string, number>();
  const seenUris = new Set<string>();
  for (const { track, artist } of scored) {
    if (picked.length >= PLAYLIST_SIZE) break;
    const count = perArtistCount.get(artist.id) ?? 0;
    const uri = `spotify:track:${track.href!.match(SPOTIFY_TRACK)![1]}`;
    if (count >= MAX_PER_ARTIST || seenUris.has(uri)) continue;
    perArtistCount.set(artist.id, count + 1);
    seenUris.add(uri);
    picked.push({ uri, title: track.trackTitle, artist: artist.name });
  }

  return picked.length >= MIN_TRACKS ? shuffle(picked) : [];
}

import "server-only";

// ReccoBeats: free, keyless music database with audio features.
// https://reccobeats.com/docs. Only ReccoBeats IDs and our own artist names are
// ever sent here, never data from the Spotify API.
const API = "https://api.reccobeats.com/v1";
const TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
// ReccoBeats has sent Retry-After values around 16s.
const MAX_RETRY_WAIT_S = 20;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export class ReccoBeatsError extends Error {
  constructor(
    public status: number,
    public userMessage: string,
  ) {
    super(userMessage);
  }
}

export type RbArtist = { id: string; name: string; href?: string };
export type RbTrack = {
  id: string;
  trackTitle: string;
  artists: RbArtist[];
  href?: string;
  popularity?: number;
};
export type RbAudioFeatures = { id: string; valence: number; energy: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function rbFetch<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      throw new ReccoBeatsError(503, "The music service didn't respond. Please try again.");
    }

    if (res.ok) return (await res.json()) as T;

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After") ?? "2");
      if (attempt < MAX_RETRIES && retryAfter <= MAX_RETRY_WAIT_S) {
        await sleep(Math.max(1, retryAfter) * 1000);
        continue;
      }
      throw new ReccoBeatsError(429, "The music service is busy. Please wait a minute and try again.");
    }
    if (res.status === 404) {
      throw new ReccoBeatsError(404, "The music service couldn't find that.");
    }
    if (res.status === 403) {
      throw new ReccoBeatsError(403, "The music service refused the request.");
    }
    throw new ReccoBeatsError(
      res.status >= 500 ? 503 : 502,
      "The music service had a problem. Please try again.",
    );
  }
}

function cached<T>(fn: (key: string) => Promise<T>, ttlMs = CACHE_TTL_MS) {
  const cache = new Map<string, { value: Promise<T>; expires: number }>();
  return (key: string): Promise<T> => {
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = fn(key);
    cache.set(key, { value, expires: Date.now() + ttlMs });
    value.catch(() => cache.delete(key)); // don't cache failures
    return value;
  };
}

/** Finds an artist by exact name (case-insensitive), or null. */
export const findArtist = cached(async (name: string): Promise<RbArtist | null> => {
  const params = new URLSearchParams({ searchText: name, size: "10" });
  const data = await rbFetch<{ content: RbArtist[] }>(`/artist/search?${params}`);
  const wanted = name.toLowerCase();
  return data.content.find((a) => a.name.toLowerCase() === wanted) ?? null;
}, Infinity); // artist IDs don't change; look each one up once per server run

/** Up to 50 of an artist's tracks (one page, to keep request counts low). */
export const artistTracks = cached(async (artistId: string): Promise<RbTrack[]> => {
  try {
    const page = await rbFetch<{ content: RbTrack[] }>(
      `/artist/${encodeURIComponent(artistId)}/track?size=50&page=0`,
    );
    return page.content;
  } catch (e) {
    if (e instanceof ReccoBeatsError && e.status === 404) return [];
    throw e;
  }
});

const featureCache = new Map<string, { value: RbAudioFeatures | null; expires: number }>();

/** Audio features by ReccoBeats track ID; tracks without features are omitted. */
export async function audioFeatures(ids: string[]): Promise<Map<string, RbAudioFeatures>> {
  const result = new Map<string, RbAudioFeatures>();
  const missing: string[] = [];
  for (const id of ids) {
    const hit = featureCache.get(id);
    if (hit && hit.expires > Date.now()) {
      if (hit.value) result.set(id, hit.value);
    } else {
      missing.push(id);
    }
  }

  // Max 40 IDs per request.
  for (let i = 0; i < missing.length; i += 40) {
    const batch = missing.slice(i, i + 40);
    const data = await rbFetch<{ content: RbAudioFeatures[] }>(
      `/audio-features?ids=${batch.map(encodeURIComponent).join(",")}`,
    ).catch((e) => {
      if (e instanceof ReccoBeatsError && e.status === 404) return { content: [] };
      throw e;
    });
    const found = new Map(data.content.map((f) => [f.id, f]));
    for (const id of batch) {
      const f = found.get(id) ?? null;
      featureCache.set(id, { value: f, expires: Date.now() + CACHE_TTL_MS });
      if (f) result.set(id, f);
    }
  }
  return result;
}

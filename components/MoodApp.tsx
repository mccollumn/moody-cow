"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { sanitizeGenres, type Genre } from "@/lib/genres";
import { classifyMood, MOODS, type MoodReading } from "@/lib/mood";
import { CameraCapture } from "./CameraCapture";
import { GenrePicker } from "./GenrePicker";

type PlaylistResult = {
  playlistId: string;
  url: string;
  added: number;
};

const AUTH_ERRORS: Record<string, string> = {
  denied: "Spotify sign-in was cancelled.",
  state: "Spotify sign-in couldn't be verified. Please try again.",
  failed:
    "Spotify sign-in failed. Check that the redirect URI in your Spotify app settings matches exactly.",
};

// Genres persist between visits in localStorage.
const GENRES_KEY = "moody-cow:genres";
const genreListeners = new Set<() => void>();
let genresCache: { raw: string | null; value: Genre[] } = { raw: null, value: [] };

function readGenres(): Genre[] {
  const raw = localStorage.getItem(GENRES_KEY);
  if (raw !== genresCache.raw) {
    let value: Genre[] = [];
    try {
      value = sanitizeGenres(raw ? JSON.parse(raw) : []);
    } catch {}
    genresCache = { raw, value };
  }
  return genresCache.value;
}

function writeGenres(genres: Genre[]) {
  localStorage.setItem(GENRES_KEY, JSON.stringify(genres));
  genreListeners.forEach((l) => l());
}

function subscribeGenres(listener: () => void) {
  genreListeners.add(listener);
  return () => genreListeners.delete(listener);
}

const NO_GENRES: Genre[] = [];

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`);
  return data as T;
}

export function MoodApp() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const genres = useSyncExternalStore(subscribeGenres, readGenres, () => NO_GENRES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mood, setMood] = useState<MoodReading | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistResult | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("authError");
    if (code) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    fetch("/api/session")
      .then((r) => r.json())
      .then((d) => {
        setSignedIn(Boolean(d.signedIn));
        if (code) setAuthError(AUTH_ERRORS[code] ?? AUTH_ERRORS.failed);
      })
      .catch(() => setSignedIn(false));
  }, []);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setSignedIn(false);
    setMood(null);
    setPlaylist(null);
  }, []);

  async function handleCapture(blendshapes: Record<string, number>) {
    setError(null);
    setPlaylist(null);
    // Mood is read on-device; only the mood label is sent to the server.
    const reading = classifyMood(blendshapes);
    setMood(reading);
    try {
      setBusy(true);
      setPlaylist(await postJson<PlaylistResult>("/api/playlist", { mood: reading.mood, genres }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (signedIn === null) {
    return <p className="text-zinc-500">Loading…</p>;
  }

  if (!signedIn) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="max-w-md text-zinc-600 dark:text-zinc-400">
          Show the camera how you feel and get a Spotify playlist to match. Sign in so we can save
          the playlist to your account.
        </p>
        {authError && <p className="text-sm text-red-600">{authError}</p>}
        <a
          href="/api/auth/login"
          className="rounded-full bg-green-600 px-6 py-2 font-medium text-white hover:bg-green-700"
        >
          Sign in with Spotify
        </a>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex justify-end">
        <button type="button" onClick={signOut} className="text-sm text-zinc-500 underline">
          Sign out
        </button>
      </div>

      <GenrePicker value={genres} onChange={writeGenres} />

      <p className="text-xs text-zinc-500">
        Your camera feed stays on this device. Only the detected mood is sent, to pick songs.
      </p>

      <CameraCapture disabled={busy} onCapture={handleCapture} />

      {busy && (
        <p className="text-center text-sm text-zinc-500" role="status">
          Picking songs and building your playlist…
        </p>
      )}
      {error && <p className="text-center text-sm text-red-600">{error}</p>}

      {mood && (
        <section className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
          <h2 className="text-lg font-semibold capitalize">
            You seem {mood.mood}{" "}
            <span className="text-sm font-normal text-zinc-500">
              ({Math.round(mood.confidence * 100)}% confident)
            </span>
          </h2>
          <details className="mt-2 text-xs text-zinc-500">
            <summary className="cursor-pointer">Expression scores</summary>
            <ul className="mt-1 grid grid-cols-3 gap-x-4">
              {MOODS.map((m) => (
                <li key={m} className={m === mood.mood ? "font-semibold" : undefined}>
                  {m}: {mood.scores[m].toFixed(2)}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      {playlist && (
        <section className="flex flex-col gap-2">
          {/* Spotify's embed player carries Spotify's logo and attribution. */}
          <iframe
            title="Your mood playlist on Spotify"
            src={`https://open.spotify.com/embed/playlist/${encodeURIComponent(playlist.playlistId)}`}
            width="100%"
            height="380"
            allow="encrypted-media"
            loading="lazy"
            className="rounded-xl"
          />
          <p className="text-sm text-zinc-500">
            Added {playlist.added} songs.{" "}
            <a href={playlist.url} target="_blank" rel="noreferrer" className="underline">
              Open in Spotify
            </a>
          </p>
        </section>
      )}
    </div>
  );
}

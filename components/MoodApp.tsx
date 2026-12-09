"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { sanitizeGenres, type Genre } from "@/lib/genres";
import { classifyMood, MOODS, type Mood, type MoodReading } from "@/lib/mood";
import { defaultPlaylistName, MAX_PLAYLIST_NAME } from "@/lib/playlist-name";
import { CameraCapture } from "./CameraCapture";
import { GenrePicker } from "./GenrePicker";
import { SongPlayer } from "./SongPlayer";

type Track = { uri: string; title: string; artist: string };

/** Songs picked for one capture, plus what they were picked for. */
type SongPick = { mood: Mood; genres: Genre[]; tracks: Track[] };

type PlaylistResult = {
  playlistId: string;
  name: string;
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
  const [busy, setBusy] = useState<"songs" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mood, setMood] = useState<MoodReading | null>(null);
  const [songs, setSongs] = useState<SongPick | null>(null);
  const [playlistName, setPlaylistName] = useState("");
  // Song shown in the player; playRequest bumps on each click to (re)start it.
  const [selected, setSelected] = useState<{ uri: string; playRequest: number } | null>(null);
  const [playingUri, setPlayingUri] = useState<string | null>(null);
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
    setSongs(null);
    setPlaylist(null);
  }, []);

  async function handleCapture(blendshapes: Record<string, number>) {
    setError(null);
    setSongs(null);
    setSelected(null);
    setPlayingUri(null);
    setPlaylist(null);
    // Mood is read on-device; only the mood label is sent to the server.
    const reading = classifyMood(blendshapes);
    setMood(reading);
    try {
      setBusy("songs");
      const { tracks } = await postJson<{ tracks: Track[] }>("/api/songs", {
        mood: reading.mood,
        genres,
      });
      setSongs({ mood: reading.mood, genres, tracks });
      setSelected({ uri: tracks[0].uri, playRequest: 0 });
      setPlaylistName(defaultPlaylistName(reading.mood, genres));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  // Only runs when the user clicks "Save to Spotify playlist".
  async function saveToPlaylist() {
    if (!songs) return;
    setError(null);
    try {
      setBusy("saving");
      setPlaylist(
        await postJson<PlaylistResult>("/api/playlist", {
          mood: songs.mood,
          genres: songs.genres,
          name: playlistName.trim(),
          uris: songs.tracks.map((t) => t.uri),
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  if (signedIn === null) {
    return <p className="text-zinc-500">Loading…</p>;
  }

  if (!signedIn) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="max-w-md text-zinc-600 dark:text-zinc-400">
          Show the camera how you feel and get songs to match. Sign in with Spotify to start; you
          can save the songs to a playlist if you like them.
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

      <CameraCapture disabled={busy !== null} onCapture={handleCapture} />

      {busy === "songs" && (
        <p className="text-center text-sm text-zinc-500" role="status">
          Picking songs for your mood…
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

      {songs && (
        <section className="flex flex-col gap-3">
          <h3 className="font-medium">Songs for your mood</h3>
          {selected && (
            <SongPlayer
              key={songs.tracks[0].uri}
              uri={selected.uri}
              playRequest={selected.playRequest}
              onPlayingChange={setPlayingUri}
            />
          )}
          <p className="text-xs text-zinc-500">
            Click a song to play it. Full songs need you signed in to Spotify in this browser;
            otherwise you&apos;ll hear previews.
          </p>
          <ol className="flex flex-col text-sm">
            {songs.tracks.map((t) => {
              const isSelected = selected?.uri === t.uri;
              const isPlaying = playingUri === t.uri;
              return (
                <li key={t.uri} className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() =>
                      setSelected((prev) => ({
                        uri: t.uri,
                        playRequest: (prev?.playRequest ?? 0) + 1,
                      }))
                    }
                    className={`flex flex-1 items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900 ${
                      isSelected ? "bg-zinc-100 font-medium dark:bg-zinc-900" : ""
                    }`}
                  >
                    <span aria-hidden className="w-4 text-green-600">
                      {isPlaying ? "♪" : "▸"}
                    </span>
                    <span>
                      {t.title} <span className="font-normal text-zinc-500">· {t.artist}</span>
                    </span>
                  </button>
                  <a
                    href={`https://open.spotify.com/track/${t.uri.split(":")[2]}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${t.title} in Spotify`}
                    className="px-1 text-zinc-400 hover:text-zinc-600"
                  >
                    ↗
                  </a>
                </li>
              );
            })}
          </ol>

          {!playlist && (
            <form
              className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
              onSubmit={(e) => {
                e.preventDefault();
                saveToPlaylist();
              }}
            >
              <label htmlFor="playlist-name" className="text-sm font-medium">
                Playlist name
              </label>
              <input
                id="playlist-name"
                type="text"
                value={playlistName}
                maxLength={MAX_PLAYLIST_NAME}
                onChange={(e) => setPlaylistName(e.target.value)}
                disabled={busy !== null}
                className="rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
              <button
                type="submit"
                disabled={busy !== null || playlistName.trim() === ""}
                className="self-start rounded-full border border-green-600 px-5 py-2 text-sm font-medium text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-green-400 dark:hover:bg-green-950"
              >
                {busy === "saving" ? "Saving…" : "Save to Spotify playlist"}
              </button>
            </form>
          )}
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
            Saved {playlist.added} songs to &quot;{playlist.name}&quot; (private).{" "}
            <a href={playlist.url} target="_blank" rel="noreferrer" className="underline">
              Open in Spotify
            </a>
          </p>
        </section>
      )}
    </div>
  );
}

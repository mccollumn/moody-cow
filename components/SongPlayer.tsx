"use client";

import { useEffect, useRef } from "react";

// Spotify Embed iFrame API: https://developer.spotify.com/documentation/embeds/references/iframe-api
// Plays songs in Spotify's embedded player. It uses no Web API quota and needs
// no OAuth scopes. Listeners signed in to Spotify in this browser get full
// tracks; everyone else gets previews.
const SCRIPT_URL = "https://open.spotify.com/embed/iframe-api/v1";

type PlaybackUpdate = {
  playingURI: string;
  isPaused: boolean;
  isBuffering: boolean;
  duration: number;
  position: number;
};

type EmbedController = {
  loadEntity(uri: string): void;
  play(): void;
  destroy(): void;
  addListener(event: "ready", cb: () => void): void;
  addListener(event: "playback_update", cb: (e: { data: PlaybackUpdate }) => void): void;
};

type IFrameApi = {
  createController(
    element: HTMLElement,
    options: { url: string; width?: number | string; height?: number },
    callback: (controller: EmbedController) => void,
  ): void;
};

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameApi) => void;
  }
}

let apiPromise: Promise<IFrameApi> | null = null;

function loadIframeApi(): Promise<IFrameApi> {
  apiPromise ??= new Promise((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Couldn't load the Spotify player."));
    };
    document.body.appendChild(script);
  });
  return apiPromise;
}

const trackUrl = (uri: string) => `https://open.spotify.com/track/${uri.split(":")[2]}`;

/**
 * Embedded Spotify player. Shows `uri` without playing; whenever `playRequest`
 * changes, loads and plays `uri` (so clicking the same song again restarts it).
 */
export function SongPlayer({
  uri,
  playRequest,
  onPlayingChange,
}: {
  uri: string;
  playRequest: number;
  /** Reports which song is playing, or null when paused. */
  onPlayingChange?: (playingUri: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<EmbedController | null>(null);
  /** A song clicked before the player finished loading; played once it's ready. */
  const pendingRef = useRef<string | null>(null);
  const initialUri = useRef(uri);
  const onPlayingChangeRef = useRef(onPlayingChange);

  useEffect(() => {
    onPlayingChangeRef.current = onPlayingChange;
  }, [onPlayingChange]);

  // Create the player once. Spotify replaces the element we give it, so hand it
  // a child we create ourselves rather than one React manages.
  useEffect(() => {
    let cancelled = false;
    let controller: EmbedController | null = null;
    const mount = document.createElement("div");
    containerRef.current?.appendChild(mount);

    loadIframeApi()
      .then((api) => {
        if (cancelled) return;
        api.createController(
          mount,
          { url: trackUrl(initialUri.current), width: "100%", height: 152 },
          (c) => {
            if (cancelled) {
              c.destroy();
              return;
            }
            controller = c;
            controllerRef.current = c;
            if (pendingRef.current) {
              c.loadEntity(pendingRef.current);
              c.play();
              pendingRef.current = null;
            }
            c.addListener("playback_update", (e) => {
              onPlayingChangeRef.current?.(e.data.isPaused ? null : e.data.playingURI);
            });
          },
        );
      })
      .catch(() => {
        if (containerRef.current) {
          containerRef.current.textContent = "Couldn't load the Spotify player.";
        }
      });

    return () => {
      cancelled = true;
      controllerRef.current = null;
      if (controller) controller.destroy();
      else mount.remove();
    };
  }, []);

  // Play the selected song when the user clicks one.
  useEffect(() => {
    if (playRequest === 0) return;
    const controller = controllerRef.current;
    if (!controller) {
      pendingRef.current = uri;
      return;
    }
    controller.loadEntity(uri);
    controller.play();
  }, [uri, playRequest]);

  return <div ref={containerRef} className="min-h-[152px] w-full overflow-hidden rounded-xl" />;
}

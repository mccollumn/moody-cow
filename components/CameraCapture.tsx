"use client";

import { useEffect, useRef, useState } from "react";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";

// Keep the wasm version in step with the installed @mediapipe/tasks-vision.
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

// Average scores over the last N frames so one blink doesn't decide the mood.
const SMOOTHING_FRAMES = 15;

type Status = "loading" | "no-face" | "ready" | "error";

/** Camera preview with on-device face tracking. Frames never leave the browser. */
export function CameraCapture({
  disabled,
  onCapture,
}: {
  disabled: boolean;
  /** Called with blendshape scores averaged over recent frames. */
  onCapture: (blendshapes: Record<string, number>) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const historyRef = useRef<Record<string, number>[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | undefined;
    let landmarker: FaceLandmarker | undefined;
    let raf = 0;

    async function start() {
      try {
        const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
        });

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 } },
          audio: false,
        });
        if (cancelled) return;

        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();

        let lastTime = -1;
        const loop = () => {
          if (cancelled || !landmarker) return;
          if (video.readyState >= 2 && video.currentTime !== lastTime) {
            lastTime = video.currentTime;
            const result = landmarker.detectForVideo(video, performance.now());
            const categories = result.faceBlendshapes?.[0]?.categories;
            if (categories?.length) {
              const frame: Record<string, number> = {};
              for (const c of categories) {
                if (c.categoryName !== "_neutral") frame[c.categoryName] = c.score;
              }
              historyRef.current = [...historyRef.current, frame].slice(-SMOOTHING_FRAMES);
              setStatus("ready");
            } else {
              historyRef.current = [];
              setStatus("no-face");
            }
          }
          raf = requestAnimationFrame(loop);
        };
        loop();
      } catch (error) {
        if (cancelled) return;
        setStatus("error");
        setErrorMessage(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Camera access was blocked. Allow camera access in your browser to continue."
            : "Couldn't start the camera or face tracker.",
        );
      }
    }

    start();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
    };
  }, []);

  function averagedScores(): Record<string, number> {
    const frames = historyRef.current;
    const sums: Record<string, number> = {};
    for (const frame of frames) {
      for (const [name, score] of Object.entries(frame)) sums[name] = (sums[name] ?? 0) + score;
    }
    return Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, v / frames.length]));
  }

  function capture() {
    const scores = averagedScores();
    if (Object.keys(scores).length > 0) onCapture(scores);
  }

  const hint: Record<Status, string> = {
    loading: "Starting camera and face tracker…",
    "no-face": "Center your face in the frame.",
    ready: "Face detected. Hold your expression and capture.",
    error: errorMessage,
  };

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-zinc-900">
        {/* Mirrored for display only; the tracker sees the unmirrored frame. */}
        <video
          ref={videoRef}
          playsInline
          muted
          className="h-full w-full -scale-x-100 object-cover"
        />
      </div>
      <p
        className={`text-sm ${status === "error" ? "text-red-600" : "text-zinc-500"}`}
        role="status"
      >
        {hint[status]}
      </p>
      <button
        type="button"
        onClick={capture}
        disabled={disabled || status !== "ready"}
        className="rounded-full bg-green-600 px-6 py-2 font-medium text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Read my mood
      </button>
    </div>
  );
}

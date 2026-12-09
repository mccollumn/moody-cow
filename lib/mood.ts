// Rule-based mood detection from MediaPipe Face Landmarker blendshapes.
// Runs in the browser: no face data leaves the device, only the mood label.
// The weights are first guesses; tune them against real faces (the debug panel
// in the UI shows the per-mood scores).

export const MOODS = [
  "happy",
  "excited",
  "calm",
  "neutral",
  "tired",
  "sad",
  "anxious",
  "angry",
  "surprised",
] as const;

export type Mood = (typeof MOODS)[number];

export function isMood(value: unknown): value is Mood {
  return typeof value === "string" && (MOODS as readonly string[]).includes(value);
}

/** Target audio features per mood (0 to 1), used to pick matching songs. */
export const MOOD_TARGETS: Record<Mood, { valence: number; energy: number }> = {
  happy: { valence: 0.85, energy: 0.65 },
  excited: { valence: 0.85, energy: 0.9 },
  calm: { valence: 0.6, energy: 0.3 },
  neutral: { valence: 0.5, energy: 0.5 },
  tired: { valence: 0.35, energy: 0.2 },
  sad: { valence: 0.15, energy: 0.25 },
  anxious: { valence: 0.35, energy: 0.45 },
  angry: { valence: 0.2, energy: 0.9 },
  surprised: { valence: 0.7, energy: 0.75 },
};

/** Below this, no expression is strong enough and we call it neutral. */
const NEUTRAL_THRESHOLD = 0.3;

export type MoodReading = {
  mood: Mood;
  /** 0 to 1. */
  confidence: number;
  /** Every mood's score, for the debug panel. */
  scores: Record<Mood, number>;
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));

export function classifyMood(blendshapes: Record<string, number>): MoodReading {
  const b = (name: string) => blendshapes[name] ?? 0;
  const pair = (name: string) => (b(`${name}Left`) + b(`${name}Right`)) / 2;

  const smile = pair("mouthSmile");
  const cheek = pair("cheekSquint");
  const frown = pair("mouthFrown");
  const browDown = pair("browDown");
  const browOuterUp = pair("browOuterUp");
  const browInnerUp = b("browInnerUp");
  const eyeWide = pair("eyeWide");
  const blink = pair("eyeBlink");
  const press = pair("mouthPress");
  const sneer = pair("noseSneer");
  const jawOpen = b("jawOpen");

  const notSmiling = 1 - smile;
  const activity = Math.max(jawOpen, eyeWide, browDown, browInnerUp, frown, sneer);

  const scores: Record<Mood, number> = {
    happy: clamp(smile * 0.8 + cheek * 0.3),
    excited: clamp(smile * (jawOpen + eyeWide) * 1.2),
    calm: smile > 0.08 && smile < 0.45 ? clamp(0.5 - activity) : 0,
    neutral: NEUTRAL_THRESHOLD,
    tired: clamp(blink * 0.9 * notSmiling * (1 - eyeWide)),
    sad: clamp((frown * 0.6 + browInnerUp * 0.6) * notSmiling),
    anxious: clamp((browInnerUp * 0.4 + eyeWide * 0.3 + press * 0.4) * notSmiling),
    angry: clamp((browDown * 0.7 + sneer * 0.5 + press * 0.2) * notSmiling),
    surprised: clamp((jawOpen * 0.5 + eyeWide * 0.4 + browOuterUp * 0.4) * notSmiling),
  };

  let mood: Mood = "neutral";
  for (const m of MOODS) if (scores[m] > scores[mood]) mood = m;

  // Confidence: how clearly the winner beats the runner-up.
  const sorted = Object.values(scores).sort((x, y) => y - x);
  const confidence = clamp(0.5 + (sorted[0] - sorted[1]) * 2);

  return { mood, confidence, scores };
}

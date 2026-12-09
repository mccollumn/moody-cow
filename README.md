# moody-cow

Point your camera at your face, and moody-cow reads your mood and builds a Spotify playlist to match. Free to run: no AI API costs.

- Face tracking and mood detection run entirely in your browser (MediaPipe). Only the mood label leaves your device.
- Songs come from the free ReccoBeats API: tracks by artists in your chosen genres, picked by how well their audio features fit the mood.
- The playlist is saved privately to your Spotify account.

## Setup

1. Create an app at https://developer.spotify.com/dashboard. The app owner needs Spotify Premium. Under Settings, add this redirect URI exactly:
   `http://127.0.0.1:3000/api/auth/callback`
   Under User Management, add the Spotify account(s) that will use the app (max 5).
2. Fill in `.env.local` (see `.env.example`) with the Spotify Client ID and Secret.
3. `npm install`, then `npm run dev`, then open http://127.0.0.1:3000 (not `localhost`).

Tune mood detection in `lib/mood.ts` (open "Expression scores" under the result to see the numbers) and the genre artists in `lib/genre-artists.ts`.

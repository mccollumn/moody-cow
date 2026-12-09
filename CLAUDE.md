# moody-cow

Web app that reads the user's facial expression via the camera, infers the mood on-device, and builds a Spotify playlist for that mood. No paid services: mood comes from MediaPipe rules, songs from the free ReccoBeats API.

@AGENTS.md

## Layout

- `lib/mood.ts`: rule-based mood from MediaPipe blendshapes (runs in the browser) and each mood's target valence/energy
- `lib/genre-artists.ts`: our own artist list per genre; `lib/picker.ts`: pulls those artists' tracks from ReccoBeats and picks the ones whose audio features are closest to the mood target
- `lib/reccobeats.ts`: ReccoBeats client (no key; rate limited, honors Retry-After, caches results)
- `app/api/auth/*`: Spotify sign-in (Authorization Code flow; tokens in an encrypted iron-session cookie)
- `app/api/songs`: takes `{mood, genres}` and returns picked tracks; doesn't touch the user's Spotify account
- `app/api/playlist`: takes `{mood, genres, uris}` and saves them to a new private playlist. Only called when the user clicks save; never create playlists automatically
- Dev server binds to `127.0.0.1:3000` (`npm run dev`), because Spotify rejects `localhost` redirect URIs

## ReccoBeats

- The recommendation endpoint ignores genre, so don't use it; use artist tracks + audio features instead.
- It rate limits aggressively (Retry-After around 16s). Keep request counts low, cache, and never load-test it.
- It blocks some user agents (403 for Python's default); Node's fetch works.

## Privacy

- Camera frames and expression scores never leave the browser. Only the mood label is sent to the server.
- Never send Spotify API data (search results, user library, top items) to ReccoBeats or any AI/ML service. Only our own artist names and ReccoBeats IDs go to ReccoBeats.
- Genres come from our own list in `lib/genres.ts`, never from Spotify, and the server drops unknown values.

## Spotify Web API

When building with the Spotify Web API on a Personal app:
- Use the app's confirmed tier. If the tier is unknown, start with Personal.
  If the tier affects what you can build, ask the developer to select the app
  and check its Web API tier at https://developer.spotify.com/dashboard.
  A Client ID alone doesn't identify the tier. Find the matching guide and
  spec at https://developer.spotify.com/llms.txt.
- Use the OpenAPI spec as the source of truth for paths, parameters and schemas:
  https://developer.spotify.com/reference/web-api/open-api-schema-personal.yaml
  Use only the endpoints in this spec. Others aren't available to Personal
  apps. Don't guess.
- Personal apps are for personal, non-commercial use. Only the app owner and
  up to 5 users added on the app's User Management page can use the app.
  Anyone else gets a 403, even after signing in successfully.
- Personal apps share request quotas across the developer account and also
  have rate limits. If the developer needs commercial use or a wider audience,
  point them to https://developer.spotify.com/business/apply and keep using
  the app's current tier while the application is pending.
- The app owner needs Spotify Premium, or every request returns 403. Users
  who sign in don't need Premium, except to control playback.
- For user data, use Authorization Code with PKCE, or Authorization Code if
  there's a secure backend. Use Client Credentials only for public data.
- Redirect URIs must use HTTPS, except loopback addresses like
  http://127.0.0.1:PORT/callback. Never use localhost or wildcards. Register
  loopback URIs with a port; with PKCE, any port works if the path matches.
  Tell the user the exact redirect URI to add, and how: open
  https://developer.spotify.com/dashboard, select their app, and add it under
  Redirect URIs in the app's settings.
- Request only the scopes the app needs.
- If the app needs the Client Secret, create a .env file with a placeholder and
  ask the user to add the secret there. Never ask the user to paste the secret
  into the chat, and never expose it client-side.
- Store tokens securely, refresh them, and re-authorize when the refresh fails.
- On a 429, check the reason field in the response body. If it's
  QUOTA_EXCEEDED, stop calling the affected endpoints and don't retry
  automatically. Otherwise, wait for the time in the Retry-After header and
  retry a few times at most. Cache responses to stay within the quota.
- On a 403, tell the user the likely cause: the user isn't on the allowlist,
  the app owner isn't Premium, a scope is missing, or (for playback) the
  user isn't Premium.
- Handle every documented HTTP error and show a clear message to the user.
- Follow the Developer Terms (https://developer.spotify.com/terms): store or
  cache Spotify content only as strictly necessary, and never use it to train
  or feed a machine learning or AI model.
- Attribute Spotify content with the Spotify logo, as described in the Design
  Guidelines (https://developer.spotify.com/documentation/design).

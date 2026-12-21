# soraka.tv Anime Cast Ecosystem — Setup & Verification Guide

## 1. What Works Out of the Box (No External Credentials Needed)
- **Dedicated 10-Foot Smart TV Receiver (`/cast` and `?tv=1`)**:
  - Generates a cryptographically random 6-digit numeric pairing code (`POST /api/cast/create`).
  - Displays a scannable SVG QR code encoding `https://<your-origin>/?pair=<code>`.
  - Enforces a 3-minute pairing expiry timer with automatic code regeneration (`POST /api/cast/regenerate`).
  - Connects live via WebSocket (`/ws/cast`) with heartbeat monitoring and automatic reconnect.
  - Plays HLS (`.m3u8` via `hls.js`), MP4, YouTube embeds, and Manga pages, with subtitle `<track>` switching, audio track selection, buffering/error recovery, and full keyboard/TV-remote navigation (`Arrow` keys, `Space`/`Enter`, `M`, `F`).
- **Mobile / Web Sender & Remote Control (`CastModal`)**:
  - Pair via 6-digit numeric code, phone camera QR scan (`BarcodeDetector` API where supported, with graceful manual fallback), or `?pair=<code>` deep link.
  - Transforms into a full live remote control once paired: Play/Pause, Seek ±10s, interactive progress scrubber, Volume/Mute, Next/Previous Episode, Subtitle selector, Audio track selector, Fullscreen toggle, and Disconnect.
  - Automatically falls back to authenticated REST commands (`POST /api/cast/command`) if the WebSocket temporarily disconnects.
- **Security Safeguards**:
  - Pairing codes and session tokens are stored on the server **only as SHA-256 hashes** and compared in constant time.
  - Pairing codes are **one-time use** and expire after 2–5 minutes (default 3 min).
  - Pairing attempts are rate-limited with temporary lockout after repeated invalid attempts.
  - All control, status, heartbeat, and disconnect APIs and WebSocket frames require a valid short-lived Bearer token (`tvToken` or `senderToken`), kept strictly in JS memory.
- **Legacy `?cast=CODE` Room Links**: Fully preserved for backward compatibility.

## 2. Official Google Cast / Chromecast Setup (External Requirements)
To enable native Chromecast device discovery and playback via `src/utils/googleCast.ts`:
1. Register a developer account at the [Google Cast SDK Developer Console](https://cast.google.com/publish).
2. Create a **Styled Media Receiver** or **Custom Web Receiver** application pointing to your HTTPS receiver URL (e.g., `https://<your-domain>/cast`).
3. Register your Chromecast / Google TV test device serial numbers for development testing (or publish the app for public devices).
4. Set the environment variable:
   ```env
   VITE_GOOGLE_CAST_APP_ID=YOUR_REGISTERED_APP_ID
   ```
5. Rebuild and deploy over **HTTPS** (Google Cast SDK requires a secure context and Chromium/Chrome browser).

## 3. Smart TV Browser & Platform Notes
- **Android TV / Google TV**: Open `https://<your-domain>/cast` in TV browser (or wrap as a WebView/TWA). Supports keyboard/D-pad `Arrow` + `Enter` navigation.
- **Samsung Tizen / LG webOS**: Open `https://<your-domain>/cast` in the built-in TV browser. For standalone store apps, package the receiver URL with HTTPS and valid TLS certificates.
- **CORS & Streaming**: Ensure proxied/direct HLS streams serve `Access-Control-Allow-Origin` headers for `<video crossOrigin="anonymous">` and WebVTT subtitle tracks.

## 4. API & WebSocket Reference
- `POST /api/cast/create` — TV creates session, receives `sessionId`, `tvToken`, `pairingCode` (once), `pairingExpiresAt`, `pairingUrl`.
- `POST /api/cast/regenerate` — Authenticated TV rotates expired pairing code.
- `POST /api/cast/pair` — Rate-limited sender validates 6-digit code, receives `senderToken` and session snapshot.
- `GET /api/cast/status?sessionId=...` — Authenticated connection/presence status.
- `GET /api/cast/session?sessionId=...` — Authorized full session state.
- `POST /api/cast/command` — Authenticated playback command HTTP fallback.
- `POST /api/cast/disconnect` — Safely disconnects sender (rotates code) or ends session.
- `POST /api/cast/heartbeat` — Keeps session alive and reports expiry.
- `WS /ws/cast` — Real-time hub supporting `tv:register`, `tv:heartbeat`, `tv:ready`, `tv:playback-state`, `tv:playback-progress`, `sender:pair`, `sender:auth`, `sender:play`, `sender:pause`, `sender:seek`, `sender:volume`, `sender:mute`, `sender:next`, `sender:previous`, `sender:subtitle`, `sender:audio`, `sender:fullscreen`, `sender:page`, `sender:load-media`, `sender:disconnect`.

## 5. Verification Checklist for Physical Devices
- Open `/cast` on a real Smart TV browser and verify 6-digit code + QR readability from 10 feet.
- Scan QR code from iOS Safari and Android Chrome cameras; confirm `/?pair=<code>` opens Cast modal pre-filled.
- Pair over local Wi-Fi and cellular networks; confirm WebSocket playback sync latency and reconnection on network switch.
- Test Chromecast discovery after configuring `VITE_GOOGLE_CAST_APP_ID`.

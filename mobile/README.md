# Portfolio Inbox (Android)

A small Android app that receives live chat messages and voice calls from the portfolio's
"Chat or call" button. Messages and calls arrive as push notifications even when the app is closed.

```
Visitor's browser ──Firestore (chat, call signalling)──▶ Phone app
        │                                                  ▲
        └── POST /api/live-notify (Vercel) ──FCM push──────┘
Voice: WebRTC, browser ⇄ phone (STUN, or Cloudflare TURN when configured)
```

## One-time setup

### 1. Firebase project (free Spark plan is enough)

1. Create a project at <https://console.firebase.google.com>.
2. **Build → Authentication → Sign-in method**: enable **Anonymous** (visitors) and **Email/Password** (you).
3. **Build → Firestore Database**: create a database (production mode).
4. Deploy the rules from the repo root:
   `npx firebase-tools deploy --only firestore:rules --project <your-project-id>`
   (or paste `firestore.rules` into Firestore → Rules and publish).
5. **Project settings → Your apps**:
   - Add a **Web app**. Its config gives you `apiKey`, `authDomain`, `projectId`, `appId`.
   - Add an **Android app** with package `com.emmyade.portfolioinbox`. Download
     `google-services.json` into this `mobile/` folder.
6. **Project settings → Service accounts → Generate new private key**. This JSON is a secret.

### 2. Website (Vercel)

Add these in Vercel → Project Settings → Environment Variables, then redeploy:

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | From the web app config |
| `FIREBASE_SERVICE_ACCOUNT` | The whole service-account JSON (or `base64 -w0` of it) |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN` | Optional, see "Calls on mobile data" |

The chat button stays hidden until the `VITE_FIREBASE_*` values are present.

### 3. Your owner account

From the repo root, with `FIREBASE_SERVICE_ACCOUNT` in `.env`:

```bash
node scripts/live-chat-owner.mjs you@example.com   # asks for the password at a hidden prompt
```

This creates the account and marks it as the owner. Only that account can read conversations
and answer calls.

### 4. Build and install the APK

```bash
cd mobile
cp .env.example .env        # fill in the same Firebase web values + your site URL
npm install
npx eas-cli login           # free Expo account
npx eas-cli build -p android --profile apk
```

EAS builds in the cloud and prints a link and QR code. Open it on your phone, download the APK
and install it (allow "Install unknown apps" for your browser when Android asks).
The repo-root `.easignore` uploads only `mobile/` to EAS, including `.env` and `google-services.json` even though
git ignores them.

Building locally instead needs JDK 17 and the Android SDK:
`npx expo prebuild -p android && cd android && ./gradlew assembleRelease`.

### 5. On the phone

1. Open **Portfolio Inbox** and sign in with the owner account.
2. Tap **Allow** for Notifications and Microphone, then **Continue**.
3. Android settings → Apps → Portfolio Inbox → Battery → **Unrestricted**. Without this, some
   phones (Xiaomi, Tecno, Infinix, Samsung, Huawei) delay or drop pushes for closed apps.

## How it behaves

- **Message**: you get a notification with the visitor's name and text. Tap it to open the thread
  and reply; the reply appears live in the visitor's chat window. Several messages within
  30 seconds give one notification.
- **Call**: you get a high-priority "Incoming call" notification with a ringtone. Tap it to open the
  call screen and choose Answer or Decline. If the app is open, it rings on screen straight away.
  Visitors' calls ring for 45 seconds, then they are asked to leave a message.
- **Presence**: the site shows "Online now" while the app is open on your phone, otherwise "Away,
  but notified on my phone".

## Calls on mobile data

Peer-to-peer audio works on most Wi-Fi, but carrier networks often need a TURN relay. Create a
TURN key in Cloudflare (Dashboard → Realtime → TURN Server, free tier 1,000 GB a month) and set
`CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` in Vercel. Both the site and the app
fetch short-lived credentials from `/api/live-ice`, so nothing secret ships in either.

## Files

| File | Role |
| --- | --- |
| `App.js` | Auth gate, permission setup, push registration, routing, ringing-call listener |
| `src/call.js` | Answers the visitor's WebRTC offer, trickles ICE through Firestore |
| `src/notifications.js` | Notification channels (`messages`, `calls`), permissions, FCM token |
| `src/presence.js` | Online status shown on the site |
| `src/audio.js` | Speakerphone, in-app ringtone, proximity sensor (react-native-incall-manager) |
| `../api/live-notify.js` | Sends the push; reads the text from Firestore, never from the request |
| `../api/live-ice.js` | ICE/TURN servers for signed-in callers |
| `../firestore.rules` | Who can read and write what |
| `../src/components/liveChat/` | The website button, chat panel and visitor call logic |

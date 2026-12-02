# AfterClass mobile app

The AfterClass app for iOS and Android, built with React Native, Expo SDK 58 and Expo Router. It is a native app designed for small screens — not a WebView — and it uses the **same backend, accounts, database and business rules** as the website, through the v1 HTTP API.

This document is for engineers. Read `AGENTS.md` in this folder before changing Expo-specific code: the SDK moves quickly and older patterns are often wrong.

## How it fits together

```
apps/mobile ──HTTP──▶ /api/v1 (mounted by apps/web, implemented in packages/server)
     │
     ├─ @afterclass/api-client      typed fetch client; the only way the app talks to the backend
     ├─ @afterclass/core            shared rules: fees, state labels, integrity screening, catalogue
     └─ @afterclass/design-tokens   brand colours, type scale, spacing shared with the website
```

- **No business logic lives in the app.** The server decides what an account may do on every request. The app shows what the server returns (for example `booking.can.pay`) and handles 403/404 gracefully instead of assuming a role.
- **`@afterclass/server` must never be imported here.** `metro.config.js` refuses to bundle it.
- **Types are contract-checked.** `packages/server/test/api-contract.ts` fails `tsc` if a server response type stops matching the client's.

## Folder map

| Path | What it holds |
| --- | --- |
| `app.json` | Expo config: name, scheme `afterclass`, bundle/package id `app.afterclass.mobile`, plugins |
| `metro.config.js` | Monorepo resolution for the shared packages (see "Windows note") |
| `src/app/` | Routes (Expo Router). Every file is a screen; `_layout.tsx` files are navigators |
| `src/app/(auth)/` | Welcome, sign in, register, forgot password, check email, two-step code |
| `src/app/(app)/student/` | Student tabs: Home, Explore, Community, Inbox, Profile |
| `src/app/(app)/talent/` | Talent tabs: Dashboard, Opportunities, Bookings, Inbox, Earnings |
| `src/app/(app)/partner/[orgId]/` | Partner tabs for one organisation: Dashboard, Requests, Talent, Bookings, Account |
| `src/app/(app)/…` | Shared stack screens: requests, bookings, conversations, community, settings, support, talent set-up, organisation screens |
| `src/app/+native-intent.ts` | Rewrites incoming web links to native routes |
| `src/components/ui/` | Design-system components (text, buttons, forms, cards, states, bottom sheet) |
| `src/components/` | Feature components shared by several screens (cards, panels, fee summaries, reporting) |
| `src/lib/` | API client instance and token store, auth/workspace context, data hooks, formatting, links, push |
| `src/theme.ts` | Adapts `@afterclass/design-tokens` to React Native styles |

### Navigation and workspaces

One account can hold several workspaces. The tab set on screen follows the selected workspace, which is remembered on the device:

| Workspace | Tabs |
| --- | --- |
| Student | Home · Explore · Community · Inbox · Profile |
| Talent | Dashboard · Opportunities · Bookings · Inbox · Earnings |
| Partner (per organisation) | Dashboard · Requests · Talent · Bookings · Account |

Switch workspace from **Profile** (student) or **Account → My account and workspaces** (talent, partner). Staff accounts cannot sign in on mobile; the operations console is web-only and the API answers 403.

Detail screens are shared across workspaces. `/bookings/[id]`, for example, serves the student, the specialist and partner staff: the server returns the viewer's perspective and the actions they may take.

### Security notes

- The session token is stored with `expo-secure-store` (Keychain / Keystore), never in AsyncStorage, logs or analytics. On web builds it is kept in memory only.
- Any `401 UNAUTHENTICATED` response signs the device out locally.
- Payment never happens inside the app. Checkout opens the provider's hosted page in the system browser; the booking is confirmed only when the server receives the provider's signed webhook. The only provider today is the clearly labelled **simulated** one — no card details are requested and no money moves.
- Notification text is generic by design (no names, amounts or message content).

## Configuration

One environment variable, read at build time:

| Variable | Purpose | Default |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | Base URL of the v1 API | `http://10.0.2.2:3000/api/v1` on Android, `http://localhost:3000/api/v1` elsewhere |

`EXPO_PUBLIC_*` values are embedded in the app bundle. Never put a secret in one.

The website origin (for policy pages and the simulated checkout page) is derived from the API URL by removing `/api/v1`.

## Running it locally

All commands are run from the repository root unless stated. **On Windows, use a shell whose current directory has an upper-case drive letter** (`D:\Afterclass`, not `d:\Afterclass`) — see the Windows note below.

1. Start the backend and website (this also serves the API):

   ```bash
   npm run db:up        # PostgreSQL in Docker
   npm run db:migrate
   npm run db:seed      # synthetic demonstration accounts
   npm run dev          # http://localhost:3000
   ```

2. Start the Expo dev server:

   ```bash
   npm run dev:mobile   # same as: cd apps/mobile && npx expo start
   ```

3. Open the app on a target:

| Target | How | API URL to use |
| --- | --- | --- |
| Android emulator | Press `a` in the Expo terminal (Android Studio emulator running) | Default works (`10.0.2.2` is the host machine) |
| iOS simulator (macOS only) | Press `i` | Default works (`localhost`) |
| Physical device, same Wi-Fi | Scan the QR code with Expo Go or a development build | Set `EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:3000/api/v1` before `expo start` |

   For a physical device the Next.js dev server must accept LAN connections (`next dev -H 0.0.0.0`) and your firewall must allow port 3000. Email links (verification, password reset) open the website; in development read them at `http://localhost:3000/dev/mailbox`.

### Expo Go or a development build?

- **Expo Go** runs most of the app with no native build: authentication, every workspace, messaging, community, document picking.
- A **development build** (`npx expo run:android`, `npx expo run:ios`, or `eas build --profile development`) is needed for remote push notifications and for testing the app under its own `afterclass://` scheme and bundle identifier. Expo Go on Android cannot receive remote push.

`ios/` and `android/` folders are generated on demand (continuous native generation). Do not create or edit them by hand; configure native behaviour in `app.json`.

## Deep links

The app registers the `afterclass://` scheme, and `+native-intent.ts` maps website paths to native screens so the same link works on both.

```bash
# Android emulator / device (development build)
adb shell am start -W -a android.intent.action.VIEW -d "afterclass://bookings/<booking-uuid>" app.afterclass.mobile
adb shell am start -W -a android.intent.action.VIEW -d "afterclass://invite?token=<token>" app.afterclass.mobile

# iOS simulator
xcrun simctl openurl booted "afterclass://community/post/<post-uuid>"

# Either platform, also works in Expo Go
npx uri-scheme open "afterclass://conversations/<conversation-uuid>" --android
```

Mapped web paths include `/app/student/bookings/:id`, `/app/talent/bookings/:id`, `/app/partner/:org/bookings/:id`, `/app/*/requests/:id`, `/app/talent/opportunities/:id`, `/app/*/messages/:id`, `/app/community/post/:id` and `/invite?token=…` (see `src/lib/links.ts`). In-app notifications use the same mapping.

Opening `https://` links to the production domain directly in the app (iOS universal links, Android app links) additionally needs the domain's `apple-app-site-association` and `assetlinks.json` files plus `associatedDomains` / `intentFilters` in `app.json`. That is **not configured**, because no production domain is approved yet. A signed-out user who opens a deep link is taken to the welcome screen; the target is not restored after sign-in.

## Push notifications

- The server queues a push for every notification whose category the member left enabled; the worker sends them through Expo's push service only when the server environment sets `EXPO_PUSH_ENABLED=1` (off by default; not yet exercised against the live service).
- The app registers a token only on a real device in a development or production build, after the member taps **Settings → Notifications and consent → Turn on for this device**. The permission prompt is never shown on first launch.
- Expo push tokens require an EAS project: run `eas init` and add the generated `extra.eas.projectId` to `app.json`. Until then registration reports "not available in this build" and nothing breaks.
- iOS needs an APNs key and Android needs FCM credentials configured in EAS before real delivery works.

## Builds and release (outline)

```bash
npm install --global eas-cli      # or: npx eas-cli@latest <command>
eas login
eas init                          # creates the EAS project and projectId
eas build:configure               # writes eas.json with development / preview / production profiles
eas build --profile development --platform android
eas build --profile production --platform all
eas submit --platform ios         # needs an Apple Developer account and App Store Connect app
eas submit --platform android     # needs a Google Play Console app
eas update --branch production    # over-the-air JS updates
```

Before any store submission: replace the provisional icon and splash artwork in `assets/images/`, set `EXPO_PUBLIC_API_URL` to the production API in the build profile, complete the store privacy questionnaires (account data, user content, purchases are *not* in-app purchases), and confirm the launch gates in the repository's `docs/` (legal review, payment provider approval, age assurance).

## Quality checks

Run from `apps/mobile`:

```bash
npx tsc --noEmit                                   # types
npx expo lint                                      # ESLint with the Expo config, including React Compiler rules
npx expo-doctor                                    # dependency and config health
npx expo export --platform android --output-dir .expo-export-check   # full Metro bundle; delete the folder afterwards
```

And from the repository root: `npx tsc --noEmit -p packages/api-client/tsconfig.json` and `npx tsc --noEmit -p packages/server/tsconfig.json` (the latter includes the API contract assertions).

## Verified / not verified

| Check | Status |
| --- | --- |
| TypeScript: `apps/mobile`, `packages/api-client`, API contract in `packages/server` | Passed |
| `expo lint` | Passed, no errors or warnings |
| `expo-doctor` | 17 of 20 checks passed. The other 3 did not run: each calls `npm explain <package>` for a package that is correctly absent, npm exits non-zero, and the doctor reports that as an unexpected error rather than a pass |
| Android JavaScript bundle (`expo export --platform android`) | Built successfully |
| iOS JavaScript bundle (`expo export --platform ios`) | Built successfully (JavaScript only; produced on Windows) |
| Running on an Android emulator or device | **Not done** — no emulator in the build environment |
| Running on an iOS simulator or device | **Not done** — requires macOS |
| Native builds (`expo run:*`, EAS Build) | **Not done** |
| Push notification delivery | **Not done** — needs an EAS project, credentials and a physical device |
| Deep links on a device | **Not done** — mapping is implemented; commands above are for manual testing |
| Accessibility with VoiceOver / TalkBack | **Not done** — controls carry roles and labels, but no assisted-technology pass has been run |
| App Store / Play Store submission | **Not done** |

Until the device rows are done, treat screen layout and navigation behaviour as unverified: the code compiles and bundles, but nobody has yet watched it run.

## Known limitations

- **Attachment downloads.** Files can be attached and sent from the app, but downloading an attachment requires an authenticated request that saves to disk; that needs `expo-file-system`, which is not a declared dependency yet. Attachments show their name with "open on the web to download".
- **Service catalogue management** (a specialist creating and editing service listings) is on the website only. Learners can browse and request listed services in the app.
- **Two-step verification set-up** is on the website. The app handles the code prompt at sign-in.
- **Password reset** is completed on the website from the emailed link.
- **Light theme only.**
- **Date and time selection** uses built-in controls (next three weeks, half-hour steps) rather than a native picker.
- **Icons and splash** are provisional brand artwork generated for development.

## Windows note

npm creates the workspace links in `node_modules/@afterclass/*` as directory junctions. If `npm install` was run from a shell whose drive letter was lower-case (`d:\…`), the junctions point at lower-case paths and Metro, which compares paths case-sensitively, treats them as different files. `metro.config.js` therefore resolves the three shared packages directly to their source folders. If Metro still cannot resolve a module on Windows, check that your shell's current directory starts with an upper-case drive letter.

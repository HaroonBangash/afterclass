# Mobile testing report

Date: 2–3 December 2026.

## Honest status

**The app has still not run on a phone, an Android emulator or an iOS simulator.** The
development machine has no Android SDK, no Java and too little free disk (about 11–14 GB)
to install an emulator image safely, and iOS simulators need a Mac. Nothing below is a
substitute for the device checklist in the last section, which must be completed before
the mobile app is given to beta users.

What was done instead is a real **runtime** test (not a compile check): the same app code
was run in Expo's web runtime (react-native-web) and driven by a browser at phone size
against the real API and seeded data. That exercises the screens, navigation, forms, API
calls and error handling. It cannot exercise anything native.

## Web-runtime results

Run with `node apps/mobile/runtime-check/run.mjs` (the web app on :3000, `npm run web` in
`apps/mobile` on :8081). Final run:

| Measure | Result |
|---|---|
| Screens mounted and rendered with data | 61 of 61 (guest 4, student 32, talent 15, partner 10) |
| Screens with error text, blank output, stuck loading or horizontal overflow | 0 |
| Flows passed | 12 |
| Flows that need a device | 1 (sign-out confirmation uses a native alert) |
| JavaScript runtime errors | 0 |

Flows that passed:

- Signed-out visitor opening a protected route is sent to the welcome screen.
- Wrong password shows the server's message and stays on sign-in.
- Registration refuses an under-18 date of birth, then accepts an adult and reaches "check your email".
- Student, talent and partner bottom tabs exist in the required order and each opens.
- The request form blocks an empty submit and shows the integrity warning for prohibited wording.
- A request submitted in the app is stored and returned by the same API the web app uses (synchronisation).
- A message sent in a conversation appears in the thread.
- The same account moves between the student and talent workspaces.
- A foreign organisation id shows "not available", not another organisation's data.
- With the API unreachable, a screen shows an error with a retry button and recovers when the network returns.

## Defects found and fixed

| # | Severity | Defect | Fix |
|---|---|---|---|
| M-01 | P0 for mobile | `Banner` rendered a bare string inside a `View` whenever its content mixed text and a value (for example "Verified skills: …."). React Native throws on this, so the verification screen would have **crashed on iOS and Android** for every verified specialist. | Text-only children are now wrapped in a text component. |
| M-02 | P1 | The partner bookings list could fire before the organisation id was known, sending an invalid request (422). The partner requests list in the same situation would have fetched the member's **personal** requests into the organisation screen. | Both queries now wait for the id. |
| M-03 | P3 | Decorative elements used platform-specific accessibility props that are invalid in the web build. | One platform-aware helper. |

## Open mobile findings

| # | Severity | Finding |
|---|---|---|
| M-04 | P2 | On "My proposals" a button sits inside a pressable card. It works by touch, but screen readers may not reach the inner button. Restructure the card. |
| M-05 | P1 | Checkout returned to the web booking page instead of the app. **Fixed in code** (the hosted page now offers a link back into the app when opened from it); confirm on a device (row 8 below). |
| M-06 | P2 | Attachments cannot be downloaded in the app (shows "open on the web"). Needs a short-lived signed link or the file-system module. |
| M-07 | P2 | A deep link opened while signed out is not restored after sign-in. |
| M-08 | P2 | Not built on mobile: service-listing management, post editing, appeals, MFA enrolment, printable invoices. |
| M-09 | P1 | Push notifications need an EAS project id and have never been delivered to a device. |
| M-10 | P3 | Placeholder icons; light theme only; chip-based date/time picking. |

## Device test checklist (to be done by a person)

### Set-up (about 15 minutes, Android phone, no accounts needed)

1. Install **Expo Go** from the Play Store on the phone. Phone and computer must be on the same Wi-Fi.
2. On the computer: `npm run db:up`, `npm run db:seed` (if not already seeded), `npm run dev`.
3. Find the computer's Wi-Fi address (`ipconfig`, "IPv4 Address", for example `192.168.1.20`).
4. Create `apps/mobile/.env` containing `EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api/v1` (your address).
5. Allow Node.js through Windows Firewall for private networks when prompted.
6. Run `npm run dev:mobile` and scan the QR code with Expo Go.

If Expo Go reports an SDK mismatch, the project needs a development build instead
(`npx expo run:android` with Android Studio installed) — say so and stop; that is a finding.

For iPhone: the same steps with Expo Go from the App Store. A simulator needs a Mac.

### What to check — record pass/fail and a screenshot of any failure

Demo password: `afterclass-demo-2026`.

| # | Area | Steps | Expect |
|---|---|---|---|
| 1 | Launch | Open the app | Splash, then welcome screen; fonts are the brand fonts; nothing under the status bar or the home indicator |
| 2 | Sign-in | Sign in as `alex@afterclass.example` | Student home; five tabs: Home, Explore, Community, Inbox, Profile |
| 3 | Session persistence | Force-close the app and reopen | Still signed in |
| 4 | Keyboard | Open "New learning request", tap each field | The focused field stays visible above the keyboard; the submit button is reachable; "next" moves between fields |
| 5 | Request | Submit a valid request | Lands on the request; on the website the same request appears under My requests |
| 6 | Integrity warning | Type "write my essay for me" in the request | Warning appears |
| 7 | Bookings | Open a booking with a session | Times in the phone's timezone; actions match the state |
| 8 | Checkout | On a booking awaiting payment, tap pay | Browser opens the simulated provider; after paying, returning to the app shows the booking confirmed (pull to refresh) |
| 9 | Community | Open a group, open a post, react, reply, write a post | Each succeeds; a held post says so |
| 10 | Messaging | Send a message; attach a photo and a PDF | Message appears; attachment shows as scanning then available; the other side (web) sees it within seconds |
| 11 | Notifications | Open the bell; mark all read | Count clears |
| 12 | Role switch | Sign in as `maya@afterclass.example`; switch workspace from Profile | Talent tabs: Dashboard, Opportunities, Bookings, Inbox, Earnings; switching back works |
| 13 | Talent | Open an opportunity and send a proposal; open the verification screen | Proposal appears under My proposals as "in review"; **verification screen opens without crashing** (this was defect M-01) |
| 14 | Partner | Sign in as `olivia@afterclass.example` | Tabs: Dashboard, Requests, Talent, Bookings, Account; bookings and requests are the organisation's, not personal ones (defect M-02) |
| 15 | Partner request | Create a request for a learner reference | Requires a learner reference and the authorisation confirmation |
| 16 | Registration | Sign out; register with a new email | "Check your email"; the link is in `http://<computer>:3000/dev/mailbox` |
| 17 | Sign-out | Profile → Sign out | Native confirmation appears; confirming returns to welcome; reopening the app stays signed out |
| 18 | Offline | Turn on aeroplane mode, open Bookings; turn it off, tap retry | Clear error with retry; recovers |
| 19 | Slow network | Use a throttled connection if available | Loading states appear; no double submissions |
| 20 | Deep link | With the app closed, open `afterclass://bookings` from a notes app | App opens on Bookings (after sign-in if needed — known gap M-07) |
| 21 | Back gesture / hardware back | Navigate three screens deep, go back | Returns one screen at a time; never exits unexpectedly |
| 22 | Rotation and large text | Set system font size to largest | Text does not clip or overlap; buttons remain tappable |
| 23 | Screen reader | Turn on TalkBack (Android) or VoiceOver (iOS); move through sign-in and the home screen | Every control is announced with a meaningful name; order makes sense |
| 24 | Staff | Try to sign in as `admin@afterclass.example` | Refused with "available on the web only" |

Report the device model, OS version and the result of each row. Anything that fails is a
P0 or P1 for the mobile beta.

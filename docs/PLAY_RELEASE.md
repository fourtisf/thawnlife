# Google Play release: the owner's checklist

The steps to put THAWLINE on Google Play, in order. The game side is done (below); what is left
needs the owner's accounts, keys and answers, so nobody can do it from the code. Details live in
`DEPLOY.md`, `COMPLIANCE.md`, `STORE.md` and `SOFT_LAUNCH.md`; each step links there.

## Already done in the code

- Capacitor 8 Android shell, package `com.fourtis.thawline`, targets API 36 (Play's level for new
  apps and updates), portrait only, no permissions the game does not use (checked in CI).
- The release bundle: `.github/workflows/native.yml` builds `app-release.aab` on every client change
  and by hand (Actions → Native → Run workflow). With the secrets and variables of step 3 it is
  signed with the upload key and talks to the production server; `versionCode` is the run number,
  so it grows with every upload.
- Google Play Billing (`capacitor-plugin-cdv-purchase`), receipts checked by the server, refunds
  take the items back, a Restore button; random-item odds shown before spending.
- Account deletion in the app, and a `/delete-account` page for players without it.
- Report, block and a word filter for chat and names; Terms and Privacy linked from the start screen.
- Guest play on phones (no account needed to review or play), Google sign-in to keep progress.
- Store texts in English and Indonesian, the icon, the feature graphic and the eight screenshots
  (`STORE.md`; `.github/workflows/store-screenshots.yml` takes them from the real game).
- Data safety, content rating and privacy answers written out (`COMPLIANCE.md`).

## 1. Play Console account

- Open a developer account at play.google.com/console ($25 once). Choose **Organization** if there
  is a company (needs a D-U-N-S number); a **Personal** account must run a closed test with at least
  12 testers for 14 days before it may publish to production (step 9).
- Finish identity verification and the developer profile (name and email shown on the listing).

## 2. Upload key

Make it once, on a trusted computer, and keep the file and both passwords in a password manager.
Lose it and Google support has to reset it; never commit it or paste it into a chat.

```bash
keytool -genkeypair -v -keystore thawline-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

Play App Signing keeps the real signing key; this one only proves the uploads are yours.

## 3. GitHub secrets and variables (for the signed bundle)

Repository → Settings → Secrets and variables → Actions:

| Kind     | Name                         | Value                                                     |
| -------- | ---------------------------- | --------------------------------------------------------- |
| Variable | `VITE_API_URL`               | `https://api.thawline.app` (the production API)           |
| Variable | `VITE_LEGAL_URL`             | `https://thawline.app` (where the legal pages are served) |
| Variable | `VITE_GOOGLE_WEB_CLIENT_ID`  | the Web OAuth client id (DEPLOY §7.5), for Google sign-in |
| Variable | `VITE_APP_STORE_URL`         | the App Store page, once there is one (optional)          |
| Secret   | `THAWLINE_KEYSTORE_B64`      | `base64 -w0 thawline-upload.jks` (one line)               |
| Secret   | `THAWLINE_KEYSTORE_PASSWORD` | the keystore password                                     |
| Secret   | `THAWLINE_KEY_ALIAS`         | `upload`                                                  |
| Secret   | `THAWLINE_KEY_PASSWORD`      | the key password                                          |
| Secret   | `GOOGLE_SERVICES_JSON_B64`   | `base64 -w0 google-services.json` (Firebase, for push)    |

Then Actions → Native → Run workflow, and download `thawline-android-<n>` →
`app-release.aab`. The run warns when a value is missing (offline game, unsigned bundle or no push).
Building on your own computer instead: DEPLOY §7.3.

## 4. Create the app in Play Console

- App name **THAWLINE**, default language English (United States), **Game**, **Free**.
- Upload the first bundle to **Testing → Internal testing**. The package name becomes fixed with
  this first upload. Play also needs a bundle with the billing permission uploaded before it lets
  you create in-app products (step 6).

## 5. App content (Policy → App content)

| Form                                   | Answer                                                                       |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| Privacy policy                         | `https://thawline.app/privacy`                                               |
| App access                             | All functions available without special access (guest play)                  |
| Ads                                    | No, the app contains no ads                                                  |
| Content rating (IARC)                  | The questionnaire answers in COMPLIANCE "Age rating" (expect Teen / PEGI 12) |
| Target audience                        | 13 and over; not designed for children                                       |
| Data safety                            | COMPLIANCE "Google Play: Data safety"                                        |
| Account deletion                       | `https://thawline.app/delete-account`                                        |
| Government / financial / health / news | No                                                                           |

The legal pages are published by the deploy script once `LEGAL_EMAIL`, `LEGAL_COMPANY`,
`LEGAL_ADDRESS` and `LEGAL_DATA_REGION` are set in the VPS `.env` (it warns until then). Check
that they answer before you submit:

```bash
for p in privacy terms delete-account support; do curl -s -o /dev/null -w "$p %{http_code}\n" https://thawline.app/$p; done
```

## 6. In-app products and the server

- Monetize → Products → In-app products: create every product from the server's `GET /shop`, with
  ids `thawline.<id>` (dots as underscores, DEPLOY §5.2). `thawline.starter` and `thawline.builder`
  are non-consumable; the rest are consumable. Prices: COMPLIANCE "price points".
- Google Cloud: a service account with Play Console access ("View financial data", "Manage orders
  and subscriptions"); its key file on the VPS, `chmod 600`.
- VPS `.env` (DEPLOY §5.2): `GOOGLE_PACKAGE_NAME=com.fourtis.thawline`, `GOOGLE_SERVICE_ACCOUNT`
  (the key file's path), `GOOGLE_RTDN_TOKEN` (`openssl rand -hex 24`) and, during testing,
  `IAP_ALLOW_SANDBOX=1`. Then run the deploy script again.
- Real-time developer notifications: a Pub/Sub topic in Play Console → Monetization setup, with a
  push subscription to `https://api.thawline.app/iap/notify/google?token=<GOOGLE_RTDN_TOKEN>`.
- Add yourself and the testers as **license testers** (Settings → License testing), so test
  purchases cost nothing.

## 7. Google sign-in and push

- Google Cloud → Credentials: an **Android** OAuth client for `com.fourtis.thawline` with the SHA-1
  of the Play App Signing key (Play Console → Test and release → App integrity) and a second one
  with the upload key's SHA-1 (DEPLOY §7.5). Add the client ids to the API's `GOOGLE_CLIENT_IDS`.
- Firebase: add the Android app, download `google-services.json` (step 3 secret), and set
  `FCM_PROJECT_ID` / `FCM_SERVICE_ACCOUNT` on the VPS (DEPLOY §5.2).

## 8. Store listing (Grow → Store presence → Main store listing)

- Short and full description, in English and an Indonesian translation: `STORE.md`.
- Icon 512 × 512, feature graphic 1024 × 500 and the phone screenshots: `store/screenshots/play/`
  (or a fresh run of the Store screenshots workflow).
- Contact email (`LEGAL_EMAIL`), website, and the category **Strategy**.

## 9. Testing tracks, then the soft launch

1. **Internal testing**: you and the team, on the production server. Check the device sheet
   (`QA_DEVICE.md`): sign-in, a test purchase and its restore, push, account deletion, a low-end phone.
2. **Closed testing**: at least 12 testers for 14 days (required for a personal account). Collect
   crashes from Android vitals and fix them.
3. **Production**: countries limited to the Philippines first, then Indonesia once PSE is
   registered (`SOFT_LAUNCH.md`, COMPLIANCE "Indonesia"). Watch the KPI gates and admin → Funnel.

For each later update: raise `version` in `apps/game/package.json`, run the Native workflow, and
upload the new bundle. When the update changes the protocol, raise admin → Config → Minimum app
version only after the new build is live.

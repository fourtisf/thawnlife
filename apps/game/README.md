# @thawline/game

PixiJS v8 client, built with Vite and wrapped with Capacitor 8 for iOS and Android.

```bash
pnpm --filter @thawline/game dev        # http://localhost:5173
```

```bash
pnpm --filter @thawline/game build      # dist/ (web build, also the Capacitor webDir)
```

```bash
pnpm --filter @thawline/game e2e        # Playwright smoke tests against `vite preview`
```

## Mobile

The native projects (`android/`, `ios/`) are committed. Capacitor 8: Android targets API 36
(min 24), iOS 15+ with Swift Package Manager (no CocoaPods). Release steps, signing and store
keys: `docs/DEPLOY.md` §7.

Needs Node 22; JDK 21 and the Android SDK (platform 36) for Android; Xcode 26 on a Mac for iOS.

```bash
pnpm --filter @thawline/game cap:sync                 # build web, copy into both projects
```

```bash
pnpm --filter @thawline/game cap:android              # build web, sync, open Android Studio
```

```bash
pnpm --filter @thawline/game cap:ios                  # build web, sync, open Xcode
```

```bash
cd apps/game/android && ./gradlew assembleDebug       # debug APK without Android Studio
```

- **Icons and splash** come from `resources/*.svg` (the master icon, the adaptive layers, the
  splash). After changing one: `pnpm --filter @thawline/game cap:assets` (rasterizes with
  Playwright, then `@capacitor/assets` writes every size and the Play icon `store/icon-512.png`).
- **Version:** `package.json` `version` is the one number: the web build sends it as `X-Client`,
  Android's `versionName` reads it, and iOS `MARKETING_VERSION` must match
  (`test/native-project.test.ts` checks). Android's `versionCode` comes from CI
  (`-PversionCode`).
- **Push:** `google-services.json` (Android) and `GoogleService-Info.plist` (iOS) are not
  committed. Without them the apps run and pushes stay off.
- CI (`.github/workflows/native.yml`) builds the debug APK, an unsigned release bundle and an iOS
  simulator build when the client changes.

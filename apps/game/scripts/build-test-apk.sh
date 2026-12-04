#!/usr/bin/env bash
# Offline test APK for Android: the game in local play (no website, no server) with the test shop on,
# so every top-up product is granted for free on the device's own save. For testing only: it is a
# debug build (installed by hand, "install unknown apps"), never for the Play Store.
#
# Needs JDK 21 and the Android SDK (platform 36, build-tools); set ANDROID_HOME to the SDK.
# Output: apps/game/build/thawline-test-<version>.apk
#
#   pnpm --filter @thawline/game apk:test
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?set ANDROID_HOME to the Android SDK folder}"
version=$(node -p "require('./package.json').version")

# no API URL: local play; VITE_TEST_SHOP: free purchases (only ever read in local play)
VITE_API_URL='' VITE_TEST_SHOP=1 pnpm exec vite build
pnpm exec cap sync android
(cd android && ./gradlew --no-daemon assembleDebug)

mkdir -p build
out="build/thawline-test-${version}.apk"
cp android/app/build/outputs/apk/debug/app-debug.apk "$out"
echo "Test APK: apps/game/$out"
echo "Before a store build, run 'pnpm --filter @thawline/game cap:sync' again (this left the test web build in the Android project)."

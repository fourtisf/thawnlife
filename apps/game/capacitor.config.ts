import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Native shells (Capacitor 8). Android targets API 36 (Play's level for new apps and updates from
 * 31 August 2026); iOS 15+. Portrait only: set in AndroidManifest.xml and Info.plist.
 * After changing this file: `pnpm --filter @thawline/game cap:sync`.
 */
const config: CapacitorConfig = {
  appId: 'com.fourtis.thawline',
  appName: 'THAWLINE',
  webDir: 'dist',
  backgroundColor: '#0a1520',
  android: {
    allowMixedContent: false,
    // release builds never open the WebView to Chrome's remote inspector
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'never',
    // no swipe-back or link previews inside a game
    allowsLinkPreview: false,
  },
  plugins: {
    SystemBars: {
      // edge to edge; the CSS keeps the HUD inside env(safe-area-inset-*)
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
    },
    SplashScreen: {
      // the game hides it once it can show something (net/native.ts); 8 s is the safety net
      launchAutoHide: true,
      launchShowDuration: 8000,
      backgroundColor: '#0a1520',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    SocialLogin: {
      providers: { google: true, apple: true, facebook: false, twitter: false },
      logLevel: 0,
    },
  },
};

export default config;

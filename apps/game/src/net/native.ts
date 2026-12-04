/**
 * The few things the web build does differently inside the Capacitor shells (M8): which store
 * platform it runs on, and the launch splash, which stays up until the game can show something.
 */
import { Capacitor } from '@capacitor/core';

export type ClientPlatform = 'ios' | 'android' | 'web';

export const isNative = (): boolean => Capacitor.isNativePlatform();

export function clientPlatform(): ClientPlatform {
  const p = Capacitor.getPlatform();
  return p === 'ios' || p === 'android' ? p : 'web';
}

let splashHidden = false;

/**
 * Hide the native splash (fading into the start screen or the connect screen). Safe to call more
 * than once and on the web. `capacitor.config.ts` also hides it after 8 s, should boot fail.
 */
export function hideSplash(): void {
  if (splashHidden || !isNative()) return;
  splashHidden = true;
  void import('@capacitor/splash-screen')
    .then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 250 }))
    .catch(() => undefined);
}

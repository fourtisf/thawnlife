/** `@capacitor/push-notifications` behind `PushTransport` (native builds only). */
import { PushNotifications } from '@capacitor/push-notifications';
import type { PushPermission, PushTransport } from './push';

const permOf = (s: string): PushPermission =>
  s === 'granted' ? 'granted' : s === 'denied' ? 'denied' : 'prompt';

export function nativePush(platform: 'ios' | 'android'): PushTransport {
  return {
    platform,
    async permission() {
      return permOf((await PushNotifications.checkPermissions()).receive);
    },
    async register() {
      let p = permOf((await PushNotifications.checkPermissions()).receive);
      if (p === 'prompt') p = permOf((await PushNotifications.requestPermissions()).receive);
      if (p !== 'granted') return null;
      return new Promise<string | null>((resolve) => {
        const handles = [
          PushNotifications.addListener('registration', (t) => {
            resolve(t.value);
            void Promise.all(handles).then((hs) => hs.forEach((h) => void h.remove()));
          }),
          PushNotifications.addListener('registrationError', () => {
            resolve(null);
            void Promise.all(handles).then((hs) => hs.forEach((h) => void h.remove()));
          }),
        ];
        void PushNotifications.register();
      });
    },
    onOpen(cb) {
      void PushNotifications.addListener('pushNotificationActionPerformed', (a) =>
        cb((a.notification.data ?? {}) as Record<string, unknown>),
      );
    },
  };
}

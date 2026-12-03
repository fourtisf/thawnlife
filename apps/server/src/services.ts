/** Store verification and push sending built from the configuration (API and worker). */
import { readSecret, type Config } from './config';
import type { Db } from './db';
import { createIapVerifier, type IapVerifier } from './iap/verify';
import { createFcmSender, createPush, memorySender, type Push } from './push/push';

export const iapFromConfig = (config: Config, clock?: () => number): IapVerifier =>
  createIapVerifier({
    appleBundleId: config.APPLE_BUNDLE_ID,
    appleRootSha256: config.APPLE_ROOT_CA_SHA256,
    allowSandbox: config.IAP_ALLOW_SANDBOX,
    googlePackage: config.GOOGLE_PACKAGE_NAME,
    googleServiceAccount: readSecret(config.GOOGLE_SERVICE_ACCOUNT),
    testMode: config.IAP_TEST_MODE && config.NODE_ENV !== 'production',
    ...(clock ? { clock } : {}),
  });

/** FCM when configured; otherwise pushes are only kept in memory (development, tests). */
export function pushFromConfig(config: Config, db: Db, clock: () => number): Push {
  const sender =
    config.FCM_PROJECT_ID && config.FCM_SERVICE_ACCOUNT
      ? createFcmSender(config.FCM_PROJECT_ID, readSecret(config.FCM_SERVICE_ACCOUNT))
      : memorySender();
  return createPush(db, sender, clock);
}

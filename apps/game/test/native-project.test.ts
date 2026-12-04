/**
 * The native projects carry facts the stores check and the server relies on: one version number
 * (package.json, sent as X-Client), API 36 on Android, portrait only, the privacy manifest in the
 * iOS bundle and the permissions the game uses.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json')) as { version: string };

describe('native projects', () => {
  it('use the version in package.json', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
    const marketing = [...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1]);
    expect(marketing).toEqual([pkg.version, pkg.version]);
    expect(read('android/app/build.gradle')).toContain("file('../../package.json')).version");
  });

  it('target Android API 36, portrait, with only the permissions the game uses', () => {
    expect(read('android/variables.gradle')).toMatch(/targetSdkVersion = 36/);
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('android:screenOrientation="portrait"');
    expect(manifest).toContain('android.permission.POST_NOTIFICATIONS');
    for (const p of ['USE_BIOMETRIC', 'USE_FINGERPRINT', 'USE_CREDENTIALS'])
      expect(manifest).toMatch(new RegExp(`${p}" tools:node="remove"`));
  });

  it('keep iOS portrait, exempt from export compliance, with the privacy manifest bundled', () => {
    const plist = read('ios/App/App/Info.plist');
    const orient =
      /<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist)?.[1] ?? '';
    expect(orient.match(/<string>[^<]+<\/string>/g)).toEqual([
      '<string>UIInterfaceOrientationPortrait</string>',
    ]);
    expect(plist).toMatch(/<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
    expect(plist).toMatch(
      /<key>CFBundleLocalizations<\/key>\s*<array>\s*<string>en<\/string>\s*<string>id<\/string>/,
    );
    const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
    expect(pbx).toContain('PrivacyInfo.xcprivacy in Resources */,');
    expect(pbx.match(/CODE_SIGN_ENTITLEMENTS = App\/App.entitlements;/g)).toHaveLength(2);
    const privacy = read('ios/App/App/PrivacyInfo.xcprivacy');
    expect(privacy).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    expect(read('ios/App/App/App.entitlements')).toContain('com.apple.developer.applesignin');
  });
});

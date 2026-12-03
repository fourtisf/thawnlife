import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fourtis.thawline',
  appName: 'Thawline',
  webDir: 'dist',
  backgroundColor: '#06101b',
  android: { allowMixedContent: false },
  ios: { contentInset: 'never' },
  plugins: {
    SplashScreen: { backgroundColor: '#06101b' },
  },
};

export default config;

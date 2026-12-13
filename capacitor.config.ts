import type { CapacitorConfig } from '@capacitor/cli';

// Native Android / iOS apps wrap the same web build.
// After the web app is live:  npx cap add android  &&  npx cap add ios  &&  npm run cap:sync
const config: CapacitorConfig = {
  appId: 'com.marinefix.remote',
  appName: 'MarineFix Remote',
  webDir: 'dist',
};
export default config;

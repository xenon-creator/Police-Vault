import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.codelancer.policevault',
  appName: 'Police Vault',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#000000',
  },
};

export default config;

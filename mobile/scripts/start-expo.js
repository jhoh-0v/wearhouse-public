/* global __dirname */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const mode = process.argv[2] || 'lan';
const DEFAULT_EXPO_NO_DEPENDENCY_VALIDATION = '1';
const DEFAULT_EXPO_NO_TELEMETRY = '1';

function getExpoEnv() {
  return {
    ...process.env,
    EXPO_NO_DEPENDENCY_VALIDATION:
      process.env.EXPO_NO_DEPENDENCY_VALIDATION || DEFAULT_EXPO_NO_DEPENDENCY_VALIDATION,
    EXPO_NO_TELEMETRY: process.env.EXPO_NO_TELEMETRY || DEFAULT_EXPO_NO_TELEMETRY,
  };
}

if (mode === 'staging:tunnel') {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'start-staging-ngrok-tunnel.js')], {
    stdio: 'inherit',
    env: getExpoEnv(),
  });

  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }

  process.exit(result.status ?? 1);
}

const expoArgsByMode = {
  lan: ['start', '--lan'],
  tunnel: ['start', '--tunnel'],
  staging: ['start', '--lan'],
  'staging:tunnel': ['start', '--tunnel'],
  web: ['start', '--web'],
  android: ['start', '--android'],
  ios: ['start', '--ios'],
};

const expoArgs = expoArgsByMode[mode];

if (!expoArgs) {
  console.error(`Unknown Expo start mode: ${mode}`);
  process.exit(1);
}

if (mode === 'staging' || mode === 'staging:tunnel') {
  process.env.EXPO_PUBLIC_API_BASE_URL =
    process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
    'https://api.wearhouse.example.invalid/api';
}

const configuredApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();

if ((mode === 'tunnel' || mode === 'staging:tunnel') && !configuredApiBaseUrl) {
  console.error(
    'EXPO_PUBLIC_API_BASE_URL is required for Expo tunnel mode. ' +
      'Expo tunnel exposes the mobile bundle only; the backend API must be reachable through a separate URL.',
  );
  process.exit(1);
}

const localExpoCommand = path.join(
  __dirname,
  '..',
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'expo.cmd' : 'expo',
);

const result = process.platform === 'win32'
  ? spawnSync(localExpoCommand, expoArgs, {
      stdio: 'inherit',
      env: getExpoEnv(),
      shell: true,
    })
  : spawnSync(localExpoCommand, expoArgs, {
      stdio: 'inherit',
      env: getExpoEnv(),
    });

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);

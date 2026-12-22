/* global __dirname */
const { spawnSync } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const STAGING_API_BASE_URL = 'https://api.wearhouse.example.invalid/api';
const EXPO_TUNNEL_PORT = 8081;
const DEFAULT_EXPO_NO_DEPENDENCY_VALIDATION = '1';
const DEFAULT_EXPO_NO_TELEMETRY = '1';

function getExpoCommand() {
  return path.join(
    __dirname,
    '..',
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'expo.cmd' : 'expo',
  );
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();

    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });
}

function getPortOwnerHint(port) {
  if (process.platform !== 'win32') {
    return `Run: lsof -i :${port}`;
  }

  return [
    `Run: netstat -ano | findstr :${port}`,
    'Then: taskkill /PID <PID> /F',
  ].join('\n');
}

function getExpoEnv() {
  return {
    ...process.env,
    EXPO_PUBLIC_API_BASE_URL:
      process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || STAGING_API_BASE_URL,
    EXPO_FORCE_WEBCONTAINER_ENV: '1',
    EXPO_NO_DEPENDENCY_VALIDATION:
      process.env.EXPO_NO_DEPENDENCY_VALIDATION || DEFAULT_EXPO_NO_DEPENDENCY_VALIDATION,
    EXPO_NO_TELEMETRY: process.env.EXPO_NO_TELEMETRY || DEFAULT_EXPO_NO_TELEMETRY,
  };
}

const expoArgs = [
  'start',
  '--tunnel',
  '--port',
  String(EXPO_TUNNEL_PORT),
  '--clear',
];

async function main() {
  if (!(await isPortAvailable(EXPO_TUNNEL_PORT))) {
    console.error(
      `Port ${EXPO_TUNNEL_PORT} is already in use. Expo WS tunnel must use port ${EXPO_TUNNEL_PORT}.\n` +
        `${getPortOwnerHint(EXPO_TUNNEL_PORT)}`,
    );
    process.exit(1);
  }

  console.log('Starting staging Expo tunnel through Expo WS tunnel...');
  console.log('This path does not use ngrok-free.dev, so ngrok bandwidth limits cannot break the QR bundle.');

  const result = spawnSync(getExpoCommand(), expoArgs, {
    stdio: 'inherit',
    env: getExpoEnv(),
    shell: process.platform === 'win32',
  });

  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }

  process.exit(result.status ?? 1);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

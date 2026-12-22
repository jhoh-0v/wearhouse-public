# WearHouse Mobile

Expo-based mobile frontend prototype for WearHouse.

## Run

```bash
npm install
npm run start:lan
```

For a browser preview:

```bash
npm run web
```

## Backend API URL

The mobile client calls only the WearHouse backend API.

- Team staging mode uses the shared AWS App Runner backend and does not require a local backend process:

```bash
npm run start:staging
```

This command sets `EXPO_PUBLIC_API_BASE_URL` to:

```text
https://api.wearhouse.example.invalid/api
```

This is the ALB-backed ECS backend for realtime chat. The legacy App Runner URL
is HTTP staging fallback only and must not be used for realtime chat validation.

- LAN mode is the default local workflow. When `EXPO_PUBLIC_API_BASE_URL` is not set, the app infers `http://<expo-lan-host>:8080/api` from the Expo host.
- Tunnel mode must be explicit. Expo tunnel exposes the mobile bundle, not the local backend API, so `EXPO_PUBLIC_API_BASE_URL` must point to a backend URL reachable from the phone.
- Staging tunnel mode uses a local ngrok v3 executable and sets `EXPO_PACKAGER_PROXY_URL` automatically:

```bash
npm run start:staging:tunnel
```

The helper first looks for `../ngrok-local/ngrok.exe` from `mobile/`, then falls back to `ngrok` on `PATH`.

PowerShell example:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL = "https://<backend-tunnel-or-dev-api>/api"
npm run start:tunnel
```

Use `npm run start:lan` again after clearing the variable if you want the LAN fallback.

## Scope

- This directory is the mobile frontend layer for the repository.
- The current implementation is a UI-oriented prototype.
- Recommendation and virtual fitting flows still use mock client-side logic and need backend API integration before production use.

## Structure

- `app/`: Expo Router routes and screens
- `components/`: shared UI components
- `hooks/`: client hooks
- `src/`: shared frontend source such as theme tokens

## Constraints

- Backend APIs remain the source of truth for canonical data.
- Mobile must stay thin and should not own backend business rules.
- Mobile must not call AI services directly.

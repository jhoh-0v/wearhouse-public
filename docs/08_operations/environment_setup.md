# Environment Setup

## Document Purpose

This document defines the environment configuration required to run and develop the WearHouse platform.

The platform consists of multiple services that must run together in a controlled environment.

These include:

- mobile application
- backend API service
- AI service
- database
- object storage

This document describes:

- environment types
- environment configuration rules
- required development tools
- service startup requirements
- environment variable management

Deployment procedures are defined in:

docs/08_operations/deployment.md

Monitoring and logging are defined in:

docs/08_operations/monitoring.md  
docs/08_operations/logging_strategy.md

---

# Environment Types

WearHouse uses multiple environments for development and operation.

The following environments are required.

## Local Development Environment

Used by developers during feature development.

Characteristics:

- runs on developer machines
- uses development configuration
- may use mock external services
- optimized for rapid iteration

Local environments are not intended for production workloads.

---

## Staging Environment

Used for pre-production testing.

Characteristics:

- infrastructure similar to production
- production-like configuration
- integration testing environment
- safe testing of migrations and deployments

Staging environments allow teams to validate system behavior before production releases.

---

## Production Environment

Serves real platform users.

Characteristics:

- highly available infrastructure
- strict security configuration
- monitoring and alerting enabled
- autoscaling enabled

Production environments must prioritize reliability and data integrity.

---

# Environment Isolation

Each environment must be isolated.

Isolation prevents testing activity from affecting production systems.

Isolation includes:

- separate databases
- separate storage buckets
- separate AI service deployments
- separate configuration secrets

Environment isolation prevents accidental data exposure or corruption.

---

# Development Tool Requirements

Developers must install required development tools.

Minimum requirements include:

- Git
- Node.js
- Java 21 Development Kit (JDK)
- Python
- package manager (npm or yarn)

Recommended development environments include:

- Visual Studio Code
- IntelliJ IDEA

These tools support development across backend, mobile, and AI services.

---

# Backend Development Environment

The backend service implements the platform API and core business logic.

The authoritative backend bootstrap baseline is defined in:

```
docs/03_backend/backend_bootstrap.md
```

Typical setup process:

```
clone repository
      ↓
install dependencies
      ↓
configure environment variables
      ↓
start backend server
```

Example commands:

```
git clone <repository_url>
cd backend
./gradlew build
./gradlew bootRun
./gradlew test
```

The backend server should start and connect successfully to the development database.

The executable backend baseline uses:

- Java 21
- Spring Boot
- Gradle

Environment rule:

- Windows local development is allowed for coding, dependency resolution, `./gradlew build`, and `./gradlew bootRun`
- backend integration tests that rely on `Testcontainers` are canonical in `WSL2` or `CI/Linux`
- Windows local Docker Desktop is not the authoritative backend integration-test execution environment

---

# Mobile Development Environment

The mobile application requires a mobile development environment.

Typical tools include:

- Node.js
- React Native CLI or Expo
- Android Studio
- Xcode (for iOS development)

Example setup workflow:

```
install dependencies
      ↓
start development server
      ↓
launch mobile emulator
```

Example commands:

```
npm install
npm start
```

Developers should verify that the mobile application connects to the backend API successfully.

Local mobile API URL policy:

- `EXPO_PUBLIC_API_BASE_URL` is the authoritative mobile runtime API base URL when set.
- LAN development may omit `EXPO_PUBLIC_API_BASE_URL`; the mobile client may infer `http://<expo-lan-host>:8080/api` from Expo's local host URI.
- Expo tunnel development must set `EXPO_PUBLIC_API_BASE_URL` explicitly because Expo tunnel exposes the mobile bundle only and does not expose the local backend API.
- Tunnel mode must point `EXPO_PUBLIC_API_BASE_URL` to a backend URL that is reachable from the device, including the `/api` path segment.

PowerShell example for tunnel development:

```
$env:EXPO_PUBLIC_API_BASE_URL = "https://<backend-tunnel-or-dev-api>/api"
npm run start:tunnel
```

Realtime chat environment rule:

- WebSocket delivery uses the same public backend host as `EXPO_PUBLIC_API_BASE_URL`.
- If the API base URL is `https://<backend-host>/api`, the mobile client connects to `wss://<backend-host>/api/ws/chat`.
- For AWS staging or production realtime chat validation, `<backend-host>` must be the Application Load Balancer-backed ECS/Fargate runtime host, not the legacy App Runner host.
- Backend tasks in a multi-task AWS runtime must set `CHAT_REALTIME_BACKPLANE=redis` and provide `REDIS_HOST`, `REDIS_PORT`, and `REDIS_SSL_ENABLED` according to the deployed Redis/ElastiCache configuration.

Local S3 upload troubleshooting:

- clothing image upload is performed by the backend, not by Expo or the phone
- each developer machine that runs the backend in S3 mode must provide `S3_BUCKET_NAME`, `S3_REGION`, and AWS credentials visible to the backend process
- AWS credentials may be direct `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` values, or an AWS CLI profile exposed through `AWS_PROFILE`
- `aws configure` alone does not set `S3_BUCKET_NAME`; the bucket name remains a WearHouse backend environment value
- after changing Windows user environment variables, open a new terminal before starting the backend
- `scripts/run_backend_local.ps1` uses the `local` profile and therefore stores media locally instead of using S3
- use `scripts/start_backend_with_env.ps1` when validating real S3 uploads from Expo
- if Expo is running in tunnel mode, set `EXPO_PUBLIC_API_BASE_URL` to a backend URL reachable from the phone; Expo tunnel does not expose the backend API

Windows diagnostic commands:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\check_s3_connectivity.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\check_s3_connectivity.ps1 -WriteProbe
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start_backend_with_env.ps1
```

---

# AI Service Development Environment

The AI service handles machine learning tasks such as:

- clothing analysis
- recommendation reasoning
- virtual try-on generation

The AI service typically uses Python-based tooling.

Required dependencies may include:

- Python
- machine learning frameworks
- image processing libraries
- model inference frameworks

Typical setup workflow:

```
create virtual environment
      ↓
install dependencies
      ↓
start inference server
```

Example commands:

```
python -m venv venv
pip install -r requirements.txt
python server.py
```

GPU acceleration may be required for certain AI workloads.

---

# Database Environment

WearHouse uses a relational database for persistent data storage.

The canonical local backend development database target is:

- PostgreSQL 16

Development database setup includes:

```
install database server
      ↓
create development database
      ↓
configure connection credentials
      ↓
run database migrations
```

Canonical migration tool and location:

```
Flyway
database/migrations/
```

Example configuration variables:

```
DB_HOST=localhost
DB_PORT=5432
DB_NAME=wearhouse_dev
DB_USER=dev_user
DB_PASSWORD=password
```

The backend must successfully connect to the database before starting services.

---

# Object Storage Environment

Object storage is used for storing media assets.

Examples include:

- clothing images
- community media
- virtual try-on images

For Media Core v1, the canonical backend object storage target is:

- S3-compatible object storage

Media Core v1 must not depend on alternative object storage backends as the authoritative runtime target.

Example configuration variables:

```
STORAGE_PROVIDER=s3_compatible
S3_BUCKET_NAME=wearhouse-storage
S3_REGION=ap-northeast-2
AWS_PROFILE=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_ENDPOINT_URL=
AWS_ENDPOINT_URL_S3=
```

The backend service is responsible for interacting with storage systems.

Mobile clients should not interact directly with storage infrastructure.

For Media Core v1, the Media Service is responsible for generating time-limited signed URLs returned in the canonical `MediaAsset.storage_url` field.

Local developers can verify S3-compatible connectivity without exposing secret
values by running:

```
.\scripts\check_s3_connectivity.ps1 -EnvFile backend/.env.local
```

To perform a temporary put/head/delete probe against the configured bucket:

```
.\scripts\check_s3_connectivity.ps1 -EnvFile backend/.env.local -WriteProbe
```

The probe object is written under `diagnostics/` and deleted before the script
exits.

---

# Environment Variables

Environment configuration must be provided through environment variables.

Examples include:

- database connection credentials
- storage access credentials
- AI service endpoint configuration
- weather provider credentials
- authentication secrets

Example variables:

```
DATABASE_URL=
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=
AI_SERVICE_URL=
JWT_SECRET=
WEATHER_KMA_SERVICE_KEY=
WEATHER_OPENWEATHER_API_KEY=
WEATHER_OPENMETEO_ENABLED=true
CLOTHING_ANALYSIS_PROVIDER=local
CLOTHING_ANALYSIS_OPENAI_API_KEY=
CLOTHING_ANALYSIS_OPENAI_MODEL=gpt-4.1-mini
CLOTHING_ANALYSIS_TIMEOUT=45s
VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_ROOT=
```

Environment variables must never be committed to source control.

`WEATHER_KMA_SERVICE_KEY` must use the decoded data.go.kr service key form.
`WEATHER_OPENWEATHER_API_KEY` is optional for staging if the Open-Meteo fallback is enabled.
`WEATHER_OPENMETEO_ENABLED=true` enables the keyless global weather fallback used when OpenWeather is not configured or unavailable.
`CLOTHING_ANALYSIS_PROVIDER=local` keeps the deterministic offline recognition fallback.
`CLOTHING_ANALYSIS_PROVIDER=openai` enables backend-invoked OpenAI vision clothing analysis and requires either
`CLOTHING_ANALYSIS_OPENAI_API_KEY` or the shared `OPENAI_API_KEY`.
`VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_ROOT` may point to local development mannequin template images and must not be treated as a persistent user body profile.

Configuration files such as `.env` should be excluded from version control.

For local backend development in this repository:

- a committed example file may be provided for reference only
- real local secrets should be stored in a gitignored file such as `backend/.env.local`
- local helper scripts may read `backend/.env.local` and export process environment variables before starting the backend
- production and staging environments must continue to inject secrets through deployment environment variables or a secure secret manager, not through committed files

---

# Secrets Management

Sensitive configuration values must be protected.

Sensitive values include:

- database passwords
- API tokens
- storage credentials
- authentication secrets

In production environments, secrets should be managed through secure systems such as:

- secret managers
- encrypted configuration systems
- infrastructure credential stores

Secrets must never be hardcoded in application source code.

---

# Dependency Management

Each service must define dependencies explicitly.

Examples include:

Backend dependencies:

```
backend/build.gradle
```

Mobile dependencies:

```
package.json
```

AI dependencies:

```
requirements.txt
```

Dependencies must be version locked to ensure reproducible builds.

---

# Development Environment Verification

Developers should verify that the system runs correctly after setup.

Verification checklist:

1. backend API server starts successfully
2. mobile client connects to backend
3. database connection works
4. AI service responds to inference requests
5. storage uploads succeed

Successful verification confirms that the development environment is correctly configured.

For backend executable validation, a passing Testcontainers-backed integration test run is canonical in `WSL2` or `CI/Linux`.

---

# Environment Configuration Principles

Environment configuration must follow several principles.

- environments must be isolated
- secrets must be protected
- configuration must be reproducible
- services must start independently
- environment variables must control configuration

These principles help maintain reliable development and deployment environments.

---

# Future Improvements

Future improvements may include:

- containerized development environments
- automated developer onboarding scripts
- infrastructure-as-code environment provisioning
- cloud-based development workspaces

These improvements can simplify environment setup and reduce configuration errors.

---

# Summary

The WearHouse environment setup process ensures that development and operational environments are properly configured.

Key principles include:

- environment separation
- secure secret management
- reproducible dependency configuration
- service startup verification
- infrastructure consistency across environments

These practices support reliable development workflows and safe system operation.

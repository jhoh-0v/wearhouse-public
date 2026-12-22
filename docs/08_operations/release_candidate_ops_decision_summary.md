# Release Candidate Operations Decision Summary

## 목적

이 문서는 2026-04-06 기준 release candidate 운영 기본안과 실제 자산 추가 상태를 요약한다.

## 확정된 운영 방향 요약

### 1. staging DB

- 방향 확정
  - PostgreSQL 16 managed 인스턴스 1개
  - logical DB name `wearhouse_staging`
  - local/staging 분리
  - Flyway source는 `database/migrations/`
- 세부값 미정
  - provider / host / port / network policy / backup policy
- 초기 자산 추가됨
  - staging-equivalent compose postgres
  - env template
  - rehearsal script
  - `wearhouse_staging` boot / migration evidence
- 자산 미구축
  - actual managed staging DB runtime

### 2. backend deploy artifact

- 방향 확정
  - deploy artifact 기본안은 `container image`
  - local jar는 운영 배포 artifact가 아님
  - versioning 기본안은 `git sha + rc tag`
- 세부값 미정
  - registry / path / naming
- 초기 자산 추가됨
  - Dockerfile
  - .dockerignore
  - image build script
- 자산 미구축
  - image registry / publish path

### 3. deploy runtime

- 방향 확정
  - staging deploy runtime 기본안은 `containerized Linux runtime 1개`
  - 목표는 representative staging deploy rehearsal 1회 성공
- 세부값 미정
  - actual provider / runtime
- 초기 자산 추가됨
  - staging-equivalent docker compose runtime
  - rehearsal script
- 자산 미구축
  - actual external staging deploy runtime

### 4. media storage

- 방향 확정
  - `S3-compatible object storage`
  - staging / prod bucket 분리
  - owner-only access semantics 유지
  - signed URL semantics 유지
  - staging signed URL 기본 운영값 15분
- 세부값 미정
  - provider / bucket / region / lifecycle
- 초기 자산 추가됨
  - MinIO-based staging-equivalent target
  - env template
  - smoke / rehearsal scripts
  - bucket probe evidence
- 자산 미구축
  - actual external bucket / provider
  - successful backend non-local upload / retrieval smoke evidence

### 5. secrets delivery

- 방향 확정
  - `.env.local`은 운영 secret delivery path가 아님
  - 기본안은 deployment env 또는 secret manager
  - 최소안은 staging runtime env injection
  - secret 범주는 `DB / JWT / storage / AI provider keys`
- 세부값 미정
  - actual injection path / secret manager 사용 여부 / rotation automation
- 초기 자산 추가됨
  - staging-equivalent env template
  - staging-equivalent env injection path
- 자산 미구축
  - actual staging/prod secret injection setup

### 6. active client / validation gate

- 방향 확정
  - current active client는 `mobile/`
  - `frontend/`는 historical/legacy note
  - 최소 gate는 `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`
- 세부값 미정
  - mobile validation workflow 구체 형식
- 자산 미구축
  - active mobile client 기준 CI/deploy validation path

## 현재 바로 착수 가능한 작업

- staging PostgreSQL managed runtime 준비
- image registry / publish path 준비
- staging deploy runtime 준비
- actual storage provider / bucket 준비
- secret delivery path 실제 구성

## 주의

- local runtime evidence와 release candidate 운영 readiness를 혼동하지 않는다.
- staging-equivalent 자산은 빠른 검증 경로이며 actual external staging/provider를 대체하지 않는다.
- current active release gate 기준은 `mobile/`이다.
## 2026-04-06 Alignment Update

- The staging signed URL baseline remains 15 minutes, and backend code is now aligned to that value.
- Staging-equivalent validation now includes successful backend non-local upload and signed URL retrieval.
- Actual external provider, runtime, and bucket assets remain unbuilt.
## 2026-04-08 Network and Account Constraint Update

Supporting AWS network infrastructure is in scope for release candidate staging when required to preserve the documented private-runtime topology.

This includes:

- VPC
- subnets
- route tables
- internet gateway
- security groups
- App Runner VPC Connector
- NAT Gateway

These supporting resources are allowed to preserve private RDS connectivity from App Runner while still allowing outbound access to S3 and external AI providers.

For staging accounts that cannot satisfy the preferred RDS backup retention setting because of Free Tier or account-plan restrictions, staging may temporarily use the minimum backup retention value accepted by the account. The deviation must be recorded in the staging execution report.
## 2026-04-09 Staging Operations Policy Update

The release candidate staging environment now uses AWS Secrets Manager as the single operational source of truth for runtime secrets.

The staging secret rotation baseline is:

- DB password rotation every 90 days
- JWT secret rotation every 180 days or immediately on suspected exposure
- external AI provider key rotation on owner change or suspected exposure
- apply changes through Secrets Manager update followed by App Runner redeploy and smoke verification

The staging monitoring and alert baseline is:

- Discord `#운영-알림` as the primary team notification channel
- CloudWatch alarm -> SNS -> Lambda -> Discord webhook as the initial alert delivery path
- Critical alerts when App Runner service status or runtime health indicates failure, database connection failures persist, or App Runner `5xxStatusResponses` exceeds the staging threshold for 5 minutes
- Warning alerts when App Runner CPU or memory stays above 80%, RDS `FreeStorageSpace` drops below the staging threshold, or major API average response time stays above 2 seconds for 10 minutes

## 2026-06-01 Staging Hardening Decision Update

- ECR image tag mutability decision: staging repository uses `IMMUTABLE`.
- CloudWatch log retention decision: App Runner application/service logs use 30-day retention.
- RDS storage encryption decision: staging RDS must use encrypted storage. On 2026-06-01, `wearhouse-staging-postgres` was replaced with an encrypted instance. After post-cutover smoke passed, the previous unencrypted instance `wearhouse-staging-postgres-unencrypted-example` and unencrypted snapshot `wearhouse-staging-postgres-pre-encryption-example` were deleted; encrypted rollback snapshot `wearhouse-staging-postgres-encrypted-example` remains available.
- S3 bucket policy hardening decision: keep public access blocked and include HTTPS-only deny hardening.
- Legacy AI provider secrets decision: keep `GEMINI_API_KEY` and `REPLICATE_API_TOKEN` as rollback candidates for now, but do not inject them into App Runner runtime while OpenAI is the active provider.
- Release gate update: mobile ESLint/typecheck and mobile smoke were rerun against the current AWS staging API.

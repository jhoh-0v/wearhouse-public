# AWS Release Candidate 인프라 인수인계

## 참고 문서

아래 문서를 먼저 읽고 이 handoff 문서를 작업 기준으로 사용한다.

- [docs/MASTER_INDEX.md](/C:/WearHouse-Project/docs/MASTER_INDEX.md)
- [docs/system/system_spec.md](/C:/WearHouse-Project/docs/system/system_spec.md)
- [docs/08_operations/release_candidate_minimum_ops_checklist.md](/C:/WearHouse-Project/docs/08_operations/release_candidate_minimum_ops_checklist.md)
- [docs/09_development/release_candidate_infra_backlog.md](/C:/WearHouse-Project/docs/09_development/release_candidate_infra_backlog.md)
- [docs/08_operations/release_candidate_ops_decision_summary.md](/C:/WearHouse-Project/docs/08_operations/release_candidate_ops_decision_summary.md)
- [docs/08_operations/staging_postgresql_target_spec.md](/C:/WearHouse-Project/docs/08_operations/staging_postgresql_target_spec.md)
- [docs/08_operations/backend_deploy_artifact_decision_note.md](/C:/WearHouse-Project/docs/08_operations/backend_deploy_artifact_decision_note.md)
- [docs/08_operations/storage_baseline_spec.md](/C:/WearHouse-Project/docs/08_operations/storage_baseline_spec.md)
- [docs/08_operations/backend_required_secret_inventory.md](/C:/WearHouse-Project/docs/08_operations/backend_required_secret_inventory.md)
- [docs/08_operations/mobile_release_candidate_gate_note.md](/C:/WearHouse-Project/docs/08_operations/mobile_release_candidate_gate_note.md)

## 1. 문서 목적

이 문서는 WearHouse를 `internal alpha`에서 `release candidate 준비 단계`로 올리기 위해, AWS 기준 external 인프라 연결 작업을 인수인계하기 위한 실무 문서다.

핵심 목적은 다음이다.

- 이미 확정된 운영 방향을 AWS 자산 기준으로 연결한다.
- 지금까지 완료된 `staging-equivalent` 검증과 아직 없는 `actual external AWS 자산`을 명확히 구분한다.
- 인프라 담당자가 바로 RDS, ECR, App Runner, S3, Secrets Manager 연결 작업을 시작할 수 있게 한다.

주의:

- 현재 성공한 것은 `staging-equivalent` 경로다.
- `actual external AWS 자산`은 아직 없다.
- 현재 남은 것은 방향 미정이 아니라 `AWS 자산 미구축`이다.
- 코드 기능 변경보다 AWS 자산 연결이 우선이다.

## 2. 적용 범위

이 handoff 문서의 범위는 current canonical 범위 안의 release candidate 운영 연결 작업이다.

- backend deploy artifact
- staging database
- backend runtime
- media storage
- secret delivery
- mobile 기준 release gate

범위 밖:

- current canonical 범위 밖 기능
- payment / purchase / shipping / review / refund / exchange
- non-canonical try-on flow
- outfit detail / update / delete
- recommendation history / list
- comment edit / delete
- message edit / delete

## 3. AWS 확정 기준안

### 3.1 Database

- AWS 기준안: `Amazon RDS for PostgreSQL 16`
- staging DB 기본 이름: `wearhouse_staging`
- local DB와 staging DB는 명시적으로 분리
- migration source는 기존 [database/migrations](/C:/WearHouse-Project/database/migrations) 를 그대로 사용

### 3.2 Image Registry

- AWS 기준안: `Amazon ECR private repository`
- backend release deploy artifact는 `container image`
- local runnable jar는 운영 배포 artifact가 아님
- versioning 기본안: `git sha + rc tag`

### 3.3 Backend Runtime

- AWS 기준안: `AWS App Runner`
- staging runtime 기준안: `containerized Linux runtime 1개`
- 목표: representative staging deploy rehearsal 1회 성공

### 3.4 Media Storage

- AWS 기준안: `Amazon S3`
- staging bucket과 production bucket은 분리
- owner-only access semantics 유지
- signed URL semantics 유지
- staging signed URL 기본값: `15분`

### 3.5 Secrets Delivery

- AWS 기준안: `AWS Secrets Manager`
- `.env.local`은 운영용 secret delivery path가 아님
- staging / production secret은 App Runner runtime에 주입되는 형태로 연결

### 3.6 Active Client / Release Gate

- current active client: `mobile/`
- `frontend/`는 historical/legacy note로만 취급
- minimum gate:
  - `mobile lint`
  - `mobile smoke`
  - `backend-linked 핵심 흐름 확인`

## 4. 현재까지 완료된 것

### 4.1 완료 상태

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| backend container image build 자산 | 완료 | [backend/Dockerfile](/C:/WearHouse-Project/backend/Dockerfile), [build_backend_container_image.ps1](/C:/WearHouse-Project/scripts/build_backend_container_image.ps1) |
| staging-equivalent runtime 자산 | 완료 | [docker-compose.staging-equivalent.yml](/C:/WearHouse-Project/infrastructure/docker-compose.staging-equivalent.yml), [run_staging_equivalent_rehearsal.ps1](/C:/WearHouse-Project/scripts/run_staging_equivalent_rehearsal.ps1) |
| `wearhouse_staging` 기준 boot / migration | 완료 | staging-equivalent PostgreSQL + backend boot / Flyway 검증 완료 |
| non-local media upload / list / signed URL smoke | 완료 | [smoke_staging_equivalent_runtime.ps1](/C:/WearHouse-Project/scripts/smoke_staging_equivalent_runtime.ps1) 기준 성공 |
| signed URL 15분 정렬 | 완료 | backend 코드와 운영 기준 문서 정렬 완료 |
| active client 기준 정리 | 완료 | current active client는 `mobile/` |

### 4.2 미완료 상태

| 항목 | 현재 상태 | 비고 |
|---|---|---|
| actual external RDS | 미구축 | staging-equivalent만 있음 |
| actual ECR repository | 미구축 | local image build만 가능 |
| actual App Runner service | 미구축 | external runtime 없음 |
| actual S3 staging bucket | 미구축 | MinIO 기반 staging-equivalent만 있음 |
| actual Secrets Manager 연결 | 미구축 | local env injection만 있음 |
| AWS external deploy rehearsal | 미실행 | 자산 없어서 시작 불가 |
| AWS external smoke | 미실행 | 자산 없어서 시작 불가 |

정리:

- 지금까지 성공한 것은 `staging-equivalent 검증`
- AWS external 자산은 아직 없음

## 5. 인프라 담당자가 이어서 해야 할 일

아래 작업은 방향이 아니라 `AWS 자산 연결` 작업이다.

1. RDS PostgreSQL 16 staging 인스턴스 준비
2. `wearhouse_staging` DB 준비
3. ECR private repository 준비
4. App Runner service 준비
5. S3 staging bucket 준비
6. Secrets Manager secret 준비
7. backend image push 경로 준비
8. App Runner ↔ RDS / S3 / Secrets 연결 경로 준비
9. representative deploy rehearsal 실행
10. representative smoke 실행

## 6. AWS에서 실제로 준비해야 할 자산

### 6.1 Database

- Amazon RDS for PostgreSQL 16 staging 인스턴스
- logical DB name: `wearhouse_staging`
- backend runtime에서만 접근 가능한 네트워크 경로

### 6.2 Registry

- Amazon ECR private repository
- backend image push 권한

### 6.3 Runtime

- AWS App Runner service
- App Runner service가 ECR image를 pull하고 실행할 수 있는 권한

### 6.4 Storage

- Amazon S3 staging bucket
- production bucket과 분리된 bucket
- owner-only access semantics를 해치지 않는 접근 정책

### 6.5 Secrets

- AWS Secrets Manager
- DB / JWT / storage / AI provider 범주의 secret 저장 경로
- App Runner가 secret을 runtime env로 주입할 수 있는 연결 경로

## 7. 필수 환경 변수 / 시크릿 범주

실제 secret 값은 문서에 넣지 않는다. 아래는 키 이름, 범주, 주입 위치만 기록한다.

### 7.1 DB 접속 정보

- `DATABASE_URL`
- `DB_USER`
- `DB_PASSWORD`

주입 위치:

- AWS Secrets Manager 또는 App Runner runtime env

### 7.2 JWT

- `JWT_SECRET`
- `JWT_ISSUER`

주입 위치:

- AWS Secrets Manager 또는 App Runner runtime env

### 7.3 Storage

- `STORAGE_PROVIDER`
- `S3_BUCKET_NAME`
- `S3_REGION`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL`
- `AWS_ENDPOINT_URL_S3`

주입 위치:

- AWS Secrets Manager 또는 App Runner runtime env

주의:

- AWS actual S3를 연결하더라도 현재 backend가 읽는 키 이름은 위 목록을 기준으로 맞춘다.
- 키 이름을 새로 invent 하지 않는다.

### 7.4 AI Provider Key

- `RECOMMENDATION_AI_PROVIDER`
- `OPENAI_API_KEY`
- `OPENAI_BASE_URL`
- `GEMINI_API_KEY`
- `GEMINI_BASE_URL`
- `VIRTUAL_TRY_ON_GENERATION_PROVIDER`
- `VIRTUAL_TRY_ON_GEMINI_API_KEY`
- `VIRTUAL_TRY_ON_GEMINI_BASE_URL`
- `REPLICATE_API_TOKEN`
- `REPLICATE_BASE_URL`

### 7.6 2026-06-01 current App Runner provider wiring

- current App Runner runtime must use `CLOTHING_ANALYSIS_PROVIDER=openai` for release-candidate recognition quality checks
- current App Runner runtime uses `RECOMMENDATION_AI_PROVIDER=openai`
- current App Runner runtime uses `VIRTUAL_TRY_ON_GENERATION_PROVIDER=openai`
- current App Runner runtime injects `OPENAI_API_KEY` through Secrets Manager
- `GEMINI_API_KEY` and `REPLICATE_API_TOKEN` may remain in Secrets Manager for legacy provider rollback, but they are not part of the current App Runner runtime secret injection

If the service was deployed before the clothing-analysis provider variable was added, run:

```powershell
.\scripts\patch_apprunner_ai_provider_env.ps1
.\scripts\patch_apprunner_ai_provider_env.ps1 -Apply -Wait
```

This targeted patch preserves the current image and secret key mapping, updates only AI provider runtime variables, and
must be followed by fresh provider smoke against the App Runner API base URL.

Use the wrapper below to keep the paid smoke result and service-grade summary aligned:

```powershell
.\scripts\run_ai_provider_service_grade_gate.ps1 -IncludeVirtualTryOn
.\scripts\run_ai_provider_service_grade_gate.ps1 -Identifier ppp -Password "<test-password>" -IncludeVirtualTryOn -AllowPaidProviderCalls
```

The first command is dry-run only. The second command intentionally calls paid providers.

### 7.7 2026-06-01 operations hardening update

- ECR repository `wearhouse-backend-staging` uses immutable image tags.
- App Runner and alert Lambda CloudWatch log groups use 30-day retention.
- S3 bucket `wearhouse-staging-media-example` denies insecure non-HTTPS transport.
- RDS `wearhouse-staging-postgres` has been replaced with an encrypted instance because AWS cannot enable storage encryption in-place for an existing unencrypted DB instance.
- The previous unencrypted DB `wearhouse-staging-postgres-unencrypted-example` was deleted after post-cutover smoke passed.
- The unencrypted pre-encryption snapshot `wearhouse-staging-postgres-pre-encryption-example` was also deleted.
- The encrypted rollback snapshot `wearhouse-staging-postgres-encrypted-example` remains available.
- New or replacement staging RDS creation paths must use encrypted storage.

주입 위치:

- AWS Secrets Manager 또는 App Runner runtime env

## 8. 연결 순서

이 순서대로 진행한다.

1. `RDS 준비`
   - PostgreSQL 16 staging 인스턴스 준비
   - `wearhouse_staging` DB 준비
2. `ECR 준비`
   - private repository 준비
3. `App Runner 준비`
   - backend runtime 준비
4. `S3 bucket 준비`
   - staging bucket 준비
5. `Secrets Manager 준비`
   - DB / JWT / storage / AI provider 범주 secret 준비
6. `backend image push`
   - local build 자산을 ECR로 push
7. `App Runner에 env/secret 연결`
   - App Runner ↔ RDS / S3 / Secrets 연결
8. `RDS boot / migration 확인`
   - backend boot
   - Flyway migration
9. `media upload / list / signed URL smoke`
   - upload
   - list
   - signed URL HTTP access
10. `mobile 기준 release gate 확인`
   - mobile lint
   - mobile smoke
   - backend-linked 핵심 흐름 확인

## 9. 완료 기준

아래가 모두 충족되면 AWS release candidate 인프라 연결 1차 완료로 본다.

### 9.1 Infrastructure 완료 기준

- RDS PostgreSQL 16 staging 인스턴스 준비 완료
- `wearhouse_staging` DB 준비 완료
- ECR private repository 준비 완료
- App Runner service 준비 완료
- S3 staging bucket 준비 완료
- Secrets Manager 준비 완료

### 9.2 Backend 연결 완료 기준

- backend image를 ECR에 push 가능
- App Runner가 해당 image를 pull 가능
- App Runner에서 backend boot 성공
- RDS 연결 성공
- Flyway migration 성공

### 9.3 Smoke 완료 기준

- auth endpoint 응답 성공
- media upload 성공
- media list 성공
- signed URL HTTP 접근 성공

### 9.4 Release Gate 완료 기준

- active client 기준은 `mobile/`
- `frontend/`는 current release gate 기준이 아님
- 최소 gate:
  - mobile lint
  - mobile smoke
  - backend-linked 핵심 흐름 확인

## 10. 주의사항 / 범위 밖 항목

### 주의사항

- current 성공 근거는 `staging-equivalent` 기준이다.
- AWS external 자산은 아직 없다.
- 현재 남은 것은 방향 미정이 아니라 `AWS 자산 미구축`이다.
- 코드 기능 변경보다 AWS 자산 연결이 우선이다.
- `.env.local`은 운영 secret delivery path가 아니다.
- active client 기준은 `mobile/`이다.

### 범위 밖 항목

- current canonical 범위 밖 기능
- payment / purchase / shipping / review / refund / exchange
- non-canonical try-on flow
- outfit detail / update / delete
- recommendation history / list
- comment edit / delete
- message edit / delete

## 11. 첫날 해야 할 일 5개

1. AWS 계정/권한 기준으로 `RDS PostgreSQL 16`, `ECR`, `App Runner`, `S3`, `Secrets Manager` 사용 가능 여부를 바로 확인한다.
2. `wearhouse_staging` 기준으로 RDS staging 인스턴스와 DB 생성 계획을 확정하고 접속 경로를 준비한다.
3. ECR private repository와 App Runner service 생성 경로를 잡고, backend image push / pull 권한을 확인한다.
4. S3 staging bucket과 Secrets Manager secret 범주를 준비하고, App Runner runtime env/secret 주입 경로를 연결한다.
5. 자산이 준비되면 `backend boot → migration → auth endpoint → media upload/list/signed URL smoke` 순서로 AWS rehearsal을 바로 실행한다.

## 12. 2026-06-01 Current Staging Update

- App Runner service `wearhouse-staging-backend` is running image `000000000000.dkr.ecr.ap-northeast-1.amazonaws.com/wearhouse-backend-staging:970c96d-rc`.
- Backend API base URL is `https://api.staging.example.invalid/api`.
- ECR repository `wearhouse-backend-staging` uses immutable image tags.
- CloudWatch App Runner log groups use 30-day retention.
- S3 bucket `wearhouse-staging-media-example` keeps public access blocked and includes HTTPS-only deny hardening.
- Existing RDS `wearhouse-staging-postgres` is now encrypted and available.
- Previous unencrypted DB deleted after verification: `wearhouse-staging-postgres-unencrypted-example`.
- Previous unencrypted snapshot deleted after verification: `wearhouse-staging-postgres-pre-encryption-example`.
- Encrypted snapshot source: `wearhouse-staging-postgres-encrypted-example`.
- App Runner currently injects OpenAI only. `GEMINI_API_KEY` and `REPLICATE_API_TOKEN` remain as rollback candidate secrets and are not injected into runtime.
- Mobile ESLint/typecheck and mobile staging API smoke were rerun against current AWS staging API.

# AWS Release Candidate 인프라 인수인계

## 참고 문서

아래 문서를 먼저 읽고 이 handoff 문서를 운영 기준으로 사용한다.

- [docs/MASTER_INDEX.md](/C:/WearHouse-Project/docs/MASTER_INDEX.md)
- [docs/system/system_spec.md](/C:/WearHouse-Project/docs/system/system_spec.md)
- [docs/08_operations/release_candidate_minimum_ops_checklist.md](/C:/WearHouse-Project/docs/08_operations/release_candidate_minimum_ops_checklist.md)
- [docs/08_operations/release_candidate_ops_decision_summary.md](/C:/WearHouse-Project/docs/08_operations/release_candidate_ops_decision_summary.md)
- [docs/08_operations/staging_postgresql_target_spec.md](/C:/WearHouse-Project/docs/08_operations/staging_postgresql_target_spec.md)
- [docs/08_operations/backend_deploy_artifact_decision_note.md](/C:/WearHouse-Project/docs/08_operations/backend_deploy_artifact_decision_note.md)
- [docs/08_operations/storage_baseline_spec.md](/C:/WearHouse-Project/docs/08_operations/storage_baseline_spec.md)
- [docs/08_operations/backend_required_secret_inventory.md](/C:/WearHouse-Project/docs/08_operations/backend_required_secret_inventory.md)
- [docs/08_operations/mobile_release_candidate_gate_note.md](/C:/WearHouse-Project/docs/08_operations/mobile_release_candidate_gate_note.md)

## 1. 문서 목적

이 문서는 WearHouse release candidate staging 인프라를 AWS에 실제로 구축하고 검증한 결과를 운영 담당자에게 인수인계하기 위한 문서다.

핵심 목적은 다음이다.

- 실제 staging AWS 자산 구성을 기록한다.
- 배포 성공 근거와 예외 적용 내역을 남긴다.
- 다음 운영 담당자가 재배포와 점검을 바로 이어서 할 수 있게 한다.

주의:

- 이 문서는 2026-04-08 기준 실제 실행 결과를 반영한다.
- staging-equivalent 검증뿐 아니라 actual external AWS staging 검증도 완료되었다.
- production 기준 문서는 아니며 staging 운영 인수인계 문서다.

## 2. 적용 범위

이 문서의 범위는 release candidate staging 운영 연결 작업이다.

- backend deploy artifact
- staging database
- backend runtime
- media storage
- secret delivery
- backend-linked representative smoke

범위 밖:

- current canonical 범위 밖 기능
- WebSocket realtime chat runtime migration
- payment / purchase / shipping / review / refund / exchange
- non-canonical try-on flow
- outfit detail / update / delete
- recommendation history / list
- comment edit / delete
- message edit / delete
- mobile lint / mobile smoke 실행 자체

## 3. 최종 확정 기준

### 3.1 Region

- final region: `ap-northeast-1`

### 3.2 Database

- AWS 기준안: `Amazon RDS for PostgreSQL 16`
- actual engine version: `PostgreSQL 16.10`
- DB instance identifier: `wearhouse-staging-postgres`
- logical DB name: `wearhouse_staging`
- instance class: `db.t3.micro`
- endpoint: `postgres.staging.example.invalid`

### 3.3 Image Registry

- AWS 기준안: `Amazon ECR private repository`
- repository name: `wearhouse-backend-staging`
- backend release deploy artifact는 `container image`

### 3.4 Backend Runtime

- AWS 기준안: `AWS App Runner`
- service name: `wearhouse-staging-backend`
- service ARN: `arn:aws:apprunner:ap-northeast-1:000000000000:service/wearhouse-staging-backend/00000000000000000000000000000001`
- service URL: `https://api.staging.example.invalid`

Realtime chat exception:

- This App Runner runtime remains the release-candidate HTTP staging runtime.
- It is not the authoritative runtime for WebSocket realtime chat.
- Realtime chat deployment and validation must follow `docs/08_operations/realtime_chat_aws_runbook.md`.

### 3.5 Media Storage

- AWS 기준안: `Amazon S3`
- staging bucket: `wearhouse-staging-media-example`
- signed URL baseline: `15분`

### 3.6 Secrets Delivery

- AWS 기준안: `AWS Secrets Manager`
- secret prefix: `wearhouse/staging/`
- App Runner runtime secret injection 사용

## 4. 현재 상태 요약

### 4.1 완료 상태

| 항목 | 현재 상태 | 비고 |
|---|---|---|
| staging-equivalent runtime 검증 | 완료 | local representative validation 완료 |
| actual external RDS | 완료 | private path로 연결됨 |
| actual ECR repository | 완료 | image push 가능 |
| actual App Runner service | 완료 | `RUNNING` 확인 |
| actual S3 staging bucket | 완료 | bucket policy / public access block 적용 |
| actual Secrets Manager 연결 | 완료 | App Runner runtime secret injection 확인 |
| AWS external deploy rehearsal | 완료 | ECR push, App Runner pull, boot, Flyway 성공 |
| AWS external smoke | 완료 | auth / media / signed URL 성공 |

### 4.2 현재 남은 운영 항목

| 항목 | 현재 상태 | 비고 |
|---|---|---|
| mobile ESLint / mobile smoke | 완료 | 2026-06-01 current AWS staging API 기준 통과 |
| secret rotation policy | 정의됨 | Secrets Manager 갱신 후 App Runner 재배포 baseline 확정 |
| production 동형 자산 | 미구축 | 본 문서는 staging 기준 |
| 운영 모니터링 / 알람 정교화 | baseline 정의됨 | CloudWatch / Discord 기반 최소 정책 확정 |

정리:

- staging 인프라 구축과 representative smoke는 완료되었다.
- 현재 남은 것은 운영 후속 작업과 release gate 정리다.

## 5. 실제 준비된 AWS 자산

### 5.1 Supporting Network Infrastructure

- default VPC 기반 구성
- private subnet 3개
- private route table 1개
- NAT Gateway 1개
- App Runner outbound security group 1개
- RDS security group 1개
- RDS 5432 ingress는 App Runner SG만 허용
- App Runner VPC Connector: `wearhouse-staging-vpc-connector`

### 5.2 Database

- RDS PostgreSQL 16.10
- DB instance identifier: `wearhouse-staging-postgres`
- DB name: `wearhouse_staging`
- endpoint: `postgres.staging.example.invalid`
- backup retention: `1일`

### 5.3 Registry

- ECR repository: `wearhouse-backend-staging`
- verified URI: `000000000000.dkr.ecr.ap-northeast-1.amazonaws.com/wearhouse-backend-staging`
- image tag mutability: `IMMUTABLE`

### 5.4 Runtime

- App Runner service: `wearhouse-staging-backend`
- service URL: `https://api.staging.example.invalid`
- access role: `wearhouse-staging-apprunner-access-role`
- instance role: `wearhouse-staging-apprunner-instance-role`

### 5.5 Storage

- S3 bucket: `wearhouse-staging-media-example`
- public access block 적용
- HTTPS-only bucket policy hardening 적용
- instance role 기준 read/write/delete 허용

### 5.6 Secrets

- Secrets Manager prefix: `wearhouse/staging/`
- verified secrets:
  - `DATABASE_URL`
  - `DB_USER`
  - `DB_PASSWORD`
  - `JWT_SECRET`
  - `OPENAI_API_KEY`
  - `GEMINI_API_KEY`
  - `REPLICATE_API_TOKEN`

## 6. 필수 환경 변수 / 시크릿 범주

실제 secret 값은 문서에 넣지 않는다. 아래는 키 이름과 주입 범주만 기록한다.

### 6.1 DB / JWT

- `DATABASE_URL`
- `DB_USER`
- `DB_PASSWORD`
- `JWT_SECRET`
- `JWT_ISSUER`

### 6.2 Storage

- `STORAGE_PROVIDER`
- `S3_BUCKET_NAME`
- `S3_REGION`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL`
- `AWS_ENDPOINT_URL_S3`

주의:

- actual runtime에서는 AWS access key를 주입하지 않고 App Runner instance role을 사용한다.
- backend runtime이 읽는 키 이름은 문서 기준을 유지한다.

### 6.3 Clothing analysis and recommendation provider

- `CLOTHING_ANALYSIS_PROVIDER`
- `CLOTHING_ANALYSIS_OPENAI_API_KEY`
- `CLOTHING_ANALYSIS_OPENAI_MODEL`
- `CLOTHING_ANALYSIS_TIMEOUT`
- `RECOMMENDATION_AI_PROVIDER`
- `OPENAI_API_KEY`
- `OPENAI_BASE_URL`
- `GEMINI_API_KEY`
- `GEMINI_BASE_URL`

### 6.4 Virtual try-on provider

- `VIRTUAL_TRY_ON_GENERATION_PROVIDER`
- `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL`
- `VIRTUAL_TRY_ON_GEMINI_API_KEY`
- `VIRTUAL_TRY_ON_GEMINI_BASE_URL`
- `REPLICATE_API_TOKEN`
- `REPLICATE_BASE_URL`

### 6.5 2026-06-01 current App Runner provider wiring

- current App Runner runtime must use `CLOTHING_ANALYSIS_PROVIDER=openai` for release-candidate recognition quality checks
- current App Runner runtime uses `RECOMMENDATION_AI_PROVIDER=openai`
- current App Runner runtime uses `VIRTUAL_TRY_ON_GENERATION_PROVIDER=openai`
- current App Runner runtime injects `OPENAI_API_KEY` through Secrets Manager
- `GEMINI_API_KEY` and `REPLICATE_API_TOKEN` may remain in Secrets Manager for legacy provider rollback, but they are not part of the current App Runner runtime secret injection

If the App Runner service was deployed before `CLOTHING_ANALYSIS_PROVIDER=openai` was added, use the targeted patch
script instead of a full image rebuild:

```powershell
.\scripts\patch_apprunner_ai_provider_env.ps1
.\scripts\patch_apprunner_ai_provider_env.ps1 -Apply -Wait
```

The first command is a dry run. The second command updates only App Runner runtime environment variables while preserving
the existing image identifier and runtime secret key mapping. After the service returns to `RUNNING`, rerun the fresh
provider smoke against `https://api.staging.example.invalid/api`.

Use the provider service-grade gate wrapper so the fresh provider smoke and readiness summary stay in sync:

```powershell
.\scripts\run_ai_provider_service_grade_gate.ps1 -IncludeVirtualTryOn
.\scripts\run_ai_provider_service_grade_gate.ps1 -Identifier ppp -Password "<test-password>" -IncludeVirtualTryOn -AllowPaidProviderCalls
```

The first command is a no-cost dry run. The second command intentionally calls paid providers and must be used only after
cost approval and App Runner provider env verification.

### 6.6 2026-06-01 operations hardening update

- ECR repository `wearhouse-backend-staging` uses immutable image tags.
- App Runner and alert Lambda CloudWatch log groups use 30-day retention.
- S3 bucket `wearhouse-staging-media-example` denies insecure non-HTTPS transport.
- RDS `wearhouse-staging-postgres` has been replaced with an encrypted instance because AWS cannot enable storage encryption in-place for an existing unencrypted DB instance.
- The previous unencrypted DB `wearhouse-staging-postgres-unencrypted-example` was deleted after post-cutover smoke passed.
- The unencrypted pre-encryption snapshot `wearhouse-staging-postgres-pre-encryption-example` was also deleted.
- The encrypted rollback snapshot `wearhouse-staging-postgres-encrypted-example` remains available.
- New or replacement staging RDS creation paths must use encrypted storage.

## 7. 실제 연결 순서

실제 실행은 아래 순서로 진행되었다.

1. `region 확정`
   - `ap-northeast-1`로 최종 확정
2. `supporting network infrastructure 준비`
   - private subnet / route / NAT / SG / VPC connector 준비
3. `RDS 준비`
   - PostgreSQL 16 staging 인스턴스 준비
4. `ECR 준비`
   - private repository 준비
5. `S3 경로 확정`
   - 최종 bucket `wearhouse-staging-media-example` 사용
6. `Secrets Manager 준비`
   - DB / JWT / AI provider secret 저장
7. `IAM / App Runner 준비`
   - access role / instance role / service 설정
8. `backend image build / push`
   - root context 기준 Docker build
   - ECR push
9. `App Runner env/secret 연결 및 재배포`
   - RDS / S3 / Secrets / virtual try-on env 반영
10. `backend boot / Flyway 확인`
    - boot 성공
    - migration 성공
11. `representative smoke`
    - auth signup/login
    - media upload
    - media list
    - signed URL HTTP access

## 8. 완료 기준과 실제 결과

### 8.1 Infrastructure

- RDS PostgreSQL 16 staging 인스턴스 준비 완료
- `wearhouse_staging` DB 준비 완료
- ECR private repository 준비 완료
- App Runner service 준비 완료
- S3 staging bucket 준비 완료
- Secrets Manager 준비 완료
- supporting network infrastructure 준비 완료

### 8.2 Backend 연결

- backend image ECR push 성공
- App Runner image pull 성공
- backend boot 성공
- RDS 연결 성공
- Flyway migration 성공

### 8.3 Representative smoke

- auth signup 성공
- auth login 성공
- media upload 성공
- media list 성공
- signed URL HTTP access 성공

### 8.4 Latest smoke evidence

- representative uploaded media id: `5c2b5f16-15d1-4836-b863-dffded101b5d`

## 9. 운영 주의사항

- App Runner service URL의 backend API base path는 `/api`다.
- App Runner root path(`/`)는 application API base path가 아니므로 smoke는 `https://api.staging.example.invalid/api` 기준으로 실행한다.
- current clothing analysis provider must be `openai` for staging release-candidate smoke; the local fallback is only for offline development and lightweight tests.
- current virtual try-on provider is `openai`; if rolling back to `replicate`, `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL` and `REPLICATE_API_TOKEN` must both be valid.
- App Runner는 private RDS 접근을 위해 VPC Connector와 NAT Gateway 기반 egress를 사용한다.
- staging backup retention은 계정 제약으로 `1일`을 적용했다.
- `.env.local`은 운영 secret delivery path가 아니다.
- active client 기준은 `mobile/`이다.

## 10. Staging Secret Rotation Baseline

- secret source of truth
  - AWS Secrets Manager only
- rotation target
  - `DB_PASSWORD` every 90 days
  - `JWT_SECRET` every 180 days or immediately on suspected exposure
  - external AI provider keys on owner change or suspected exposure
- owner
  - primary: infra 담당자
  - secondary: backend 담당자 1인
- rotation procedure
  - issue new credential
  - update Secrets Manager
  - redeploy App Runner
  - run backend smoke and mobile smoke
  - revoke old credential after verification

## 11. Staging Monitoring And Alert Baseline

- alert channel
  - Discord `#운영-알림`
  - CloudWatch -> SNS -> Lambda -> Discord webhook
- Critical
  - 5분 이상 App Runner service status 또는 runtime health failure
  - 5분 이상 database connection failure 지속
  - 5분 이상 App Runner `5xxStatusResponses`가 staging threshold 초과
- Warning
  - 10분 이상 App Runner CPU 또는 memory 80% 이상
  - RDS `FreeStorageSpace`가 staging threshold 미만
  - 10분 이상 주요 API 평균 응답 시간 2초 초과

## 12. 인수인계 직후 확인할 일 5개

1. App Runner service `wearhouse-staging-backend` 상태와 최근 deployment 상태를 확인한다.
2. RDS `wearhouse-staging-postgres` 연결 가능 여부와 최근 로그를 확인한다.
3. S3 bucket `wearhouse-staging-media-example` 정책이 instance role 기준으로 유지되는지 확인한다.
4. Secrets Manager `wearhouse/staging/*` 값 변경 시 App Runner 재배포 절차를 따른다.
5. backend 전체 test를 장시간 timeout으로 재실행해 release gate 잔여 위험을 마감한다.

## 15. 2026-06-01 Current Staging Hardening And Validation Update

- App Runner image updated to `000000000000.dkr.ecr.ap-northeast-1.amazonaws.com/wearhouse-backend-staging:970c96d-rc`.
- ECR repository `wearhouse-backend-staging` is `IMMUTABLE`.
- App Runner application/service log groups use 30-day CloudWatch retention.
- S3 bucket policy includes `DenyInsecureTransport` and instance-role-only access statements.
- RDS `wearhouse-staging-postgres` is now `StorageEncrypted=true`.
- Previous unencrypted DB deleted after verification: `wearhouse-staging-postgres-unencrypted-example`.
- Previous unencrypted snapshot deleted after verification: `wearhouse-staging-postgres-pre-encryption-example`.
- Encrypted snapshot source: `wearhouse-staging-postgres-encrypted-example`.
- New/replacement RDS creation path must continue to use encrypted storage.
- Current runtime AI provider is OpenAI only. `GEMINI_API_KEY` and `REPLICATE_API_TOKEN` remain in Secrets Manager as rollback candidates but are not injected into App Runner.
- Mobile ESLint/typecheck and current AWS staging API smoke passed:
  - signup/login
  - dashboard
  - marketplace list
  - community feed
  - create/delete post
  - like/unlike
  - comments list
- Encrypted RDS replacement smoke passed after App Runner resume:
  - signup/login
  - dashboard
  - media list
  - create/delete post
  - like
- Pre-delete smoke passed, then unencrypted DB and unencrypted snapshot cleanup completed.

## 13. 2026-04-08 Network Infrastructure Clarification

The release candidate staging topology may provision supporting AWS network infrastructure when required to preserve the documented private-runtime architecture.

Allowed supporting infrastructure includes:

- VPC
- subnets
- route tables
- internet gateway
- security groups
- App Runner VPC Connector
- NAT Gateway

This supporting infrastructure is allowed only to preserve:

- private RDS connectivity from App Runner
- outbound access from App Runner to S3
- outbound access from App Runner to external AI providers

This clarification does not change the primary AWS service baseline for the application stack:

- Amazon RDS for PostgreSQL 16
- Amazon ECR private repository
- AWS App Runner
- Amazon S3
- AWS Secrets Manager

## 14. 2026-04-08 Staging Backup Retention Exception

For AWS accounts that cannot satisfy the preferred staging backup retention policy because of Free Tier or account-plan restrictions, staging RDS backup retention may be reduced to the minimum value accepted by the target account.

Rules:

- prefer the documented staging backup retention target when the account allows it
- if the account rejects that value, use the minimum accepted value for the account
- record the deviation in the execution report for the staging deployment
- this exception applies only to staging and does not redefine a future production backup policy

## 16. 2026-06-06 Realtime Chat Runtime Boundary

The existing App Runner service and URL in this handoff remain valid for the
HTTP release-candidate staging API described above.

Canonical realtime chat now requires WebSocket delivery for `Message` events.
That runtime must use the ECS Fargate, Application Load Balancer, and
ElastiCache Redis topology defined in:

- `docs/08_operations/realtime_chat_aws_runbook.md`
- `infrastructure/aws/cloudformation/realtime-chat-ecs-staging.yml`
- `scripts/deploy_tokyo_staging_realtime_ecs.ps1`
- `scripts/smoke_realtime_chat_websocket.ps1`

Operational rules:

- Do not validate realtime chat against the legacy App Runner URL.
- Do not set mobile `EXPO_PUBLIC_API_BASE_URL` to the App Runner URL for
  WebSocket release validation.
- Use the ALB-backed ECS backend URL for Expo tunnel, preview, and release
  builds that claim realtime chat support.
- Keep App Runner available only as the existing HTTP staging fallback until
  operations explicitly retires or replaces it.

## 17. 2026-06-06 Realtime Chat Staging Deployment

The WebSocket realtime chat staging runtime is deployed separately from App
Runner.

Deployed runtime:

- public API base URL: `https://api.wearhouse.example.invalid/api`
- public WebSocket URL: `wss://api.wearhouse.example.invalid/api/ws/chat`
- CloudFormation stack: `wearhouse-staging-realtime-chat`
- ECS cluster: `wearhouse-staging-realtime-backend`
- ECS service: `wearhouse-staging-backend-realtime`
- ALB DNS name: `loadbalancer.staging.example.invalid`
- backend image: `000000000000.dkr.ecr.ap-northeast-1.amazonaws.com/wearhouse-backend-staging:fb32617-rt-20260605190037`

Verification:

- AWS CloudFormation template validation passed.
- CloudFormation stack deployment completed.
- ECS service reached `ACTIVE` with desired count `2` and running count `2`.
- ALB target group reported two healthy targets.
- Realtime smoke against `https://api.wearhouse.example.invalid/api`
  passed with both buyer and seller WebSocket sessions receiving
  `chat_message_created`.

Mobile staging commands now default to the realtime chat backend URL above.
The App Runner URL remains valid only for the older HTTP staging fallback path.

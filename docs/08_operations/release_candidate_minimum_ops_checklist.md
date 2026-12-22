# Release Candidate Minimum Ops Checklist

## 목적

이 문서는 WearHouse를 `internal alpha`에서 `release candidate 준비 단계`로 올리기 위한 최소 운영 기준을 정의한다.

## 적용 범위

- current canonical 범위의 backend API
- current canonical 범위의 `mobile/` 클라이언트
- PostgreSQL 기반 데이터 저장소
- Media Core v1의 S3-compatible storage
- recommendation / virtual try-on의 backend orchestration 경로

## active client 기준

- current active client: `mobile/`
- `frontend/`는 historical/legacy note만 해당

## 현재 상태 요약

- 이미 있음
  - backend local runtime 설정
  - mobile local runtime 설정
  - Flyway migrations
  - backend local boot / API smoke evidence
- 문서만 있음
  - monitoring
  - logging strategy
  - rollback / incident response
- 방향 확정
  - staging DB = PostgreSQL 16 managed / `wearhouse_staging`
  - backend deploy artifact = container image
  - staging deploy runtime = containerized Linux runtime
  - media storage = S3-compatible object storage
  - secret delivery = deployment env 또는 secret manager
  - active client = `mobile/`
- 세부값 미정
  - DB provider / host / port
  - registry / path
  - runtime provider
  - storage provider / bucket / region
  - actual secret injection path
- 초기 자산 추가됨
  - [backend/Dockerfile](/C:/WearHouse-Project/backend/Dockerfile)
  - [.dockerignore](/C:/WearHouse-Project/.dockerignore)
  - [docker-compose.staging-equivalent.yml](/C:/WearHouse-Project/infrastructure/docker-compose.staging-equivalent.yml)
  - [staging-equivalent.example.env](/C:/WearHouse-Project/infrastructure/env/staging-equivalent.example.env)
  - [build_backend_container_image.ps1](/C:/WearHouse-Project/scripts/build_backend_container_image.ps1)
  - [run_staging_equivalent_rehearsal.ps1](/C:/WearHouse-Project/scripts/run_staging_equivalent_rehearsal.ps1)
  - [smoke_staging_equivalent_runtime.ps1](/C:/WearHouse-Project/scripts/smoke_staging_equivalent_runtime.ps1)
- 자산 미구축
  - actual managed staging PostgreSQL
  - actual external storage provider / bucket
  - image registry / publish path
  - actual staging deploy runtime
  - actual staging/prod secret delivery
  - centralized logging / metrics / alerting
  - mobile 기준 CI/deploy validation

## 체크리스트

### 1. runtime/env

- 해야 하는 일
  - backend / mobile runtime 전제조건을 release candidate 기준으로 고정한다.
- 왜 필요한지
  - local 실행 가능성과 운영 readiness를 혼동하지 않기 위해
- 완료 기준
  - local-only behavior와 release candidate baseline이 분리되어 문서화됨
- 증빙 자료
  - [environment_setup.md](/C:/WearHouse-Project/docs/08_operations/environment_setup.md)
  - backend boot evidence
- 문서만으로 가능한지 여부
  - 부분 가능
- 별도 infra 작업 필요 여부
  - staging/prod 확장에는 필요
- 현재 상태
  - 방향 확정 + 초기 자산 추가됨

### 2. deploy

- 해야 하는 일
  - backend deploy artifact와 deploy runtime 기준을 고정하고 실제 rehearsal 경로를 만든다.
- 왜 필요한지
  - local jar와 운영 배포 artifact를 구분해야 하기 때문
- 완료 기준
  - container image 기반 build path가 있고 representative staging deploy rehearsal 1회 성공
- 증빙 자료
  - [backend_deploy_artifact_decision_note.md](/C:/WearHouse-Project/docs/08_operations/backend_deploy_artifact_decision_note.md)
  - Dockerfile / build script / rehearsal 결과
- 문서만으로 가능한지 여부
  - 아니오
- 별도 infra 작업 필요 여부
  - 예
- 현재 상태
  - 방향 확정 + 세부값 미정 + 초기 자산 추가됨 + external deploy 자산 미구축

### 3. database/storage

- 해야 하는 일
  - staging DB와 non-local storage를 준비하고 smoke를 검증한다.
- 왜 필요한지
  - canonical persistence와 media storage가 운영 기준으로 준비돼야 하기 때문
- 완료 기준
  - staging DB migration / boot evidence 확보
  - non-local storage upload / retrieval evidence 확보
- 증빙 자료
  - [database/migrations](/C:/WearHouse-Project/database/migrations)
  - compose runtime evidence
  - storage smoke result
- 문서만으로 가능한지 여부
  - 아니오
- 별도 infra 작업 필요 여부
  - 예
- 현재 상태
  - 방향 확정 + 세부값 미정 + 초기 자산 추가됨
  - 단, backend non-local media upload smoke는 아직 실패

### 4. secrets/config

- 해야 하는 일
  - 운영 secret inventory와 실제 injection path를 연결한다.
- 왜 필요한지
  - `.env.local`을 운영 경로로 쓰면 안 되기 때문
- 완료 기준
  - DB / JWT / storage / AI provider secret이 운영 경로로 주입됨
- 증빙 자료
  - [backend_required_secret_inventory.md](/C:/WearHouse-Project/docs/08_operations/backend_required_secret_inventory.md)
  - staging/prod injection evidence
- 문서만으로 가능한지 여부
  - 부분 가능
- 별도 infra 작업 필요 여부
  - 예
- 현재 상태
  - 방향 확정 + 세부값 미정 + 초기 자산 추가됨 + actual secret delivery 미구축

### 5. monitoring/logging

- 해야 하는 일
  - 최소 logging / monitoring / alerting baseline을 실제 자산과 연결한다.
- 왜 필요한지
  - 장애 감지와 triage 경로가 있어야 하기 때문
- 완료 기준
  - runtime 로그와 availability/error signal을 운영자가 확인 가능
- 증빙 자료
  - actual log destination / alert evidence
- 문서만으로 가능한지 여부
  - 아니오
- 별도 infra 작업 필요 여부
  - 예
- 현재 상태
  - 문서만 있음

### 6. rollback/recovery

- 해야 하는 일
  - rollback path와 recovery 기준을 실제로 준비한다.
- 왜 필요한지
  - release candidate는 실패 시 되돌릴 수 있어야 하기 때문
- 완료 기준
  - rollback / recovery runbook과 representative verification evidence 존재
- 증빙 자료
  - rollback runbook
  - recovery rehearsal evidence
- 문서만으로 가능한지 여부
  - 부분 가능
- 별도 infra 작업 필요 여부
  - 예
- 현재 상태
  - 문서만 있음

### 7. mobile active client

- 해야 하는 일
  - current active client를 `mobile/` 기준으로 유지한다.
- 왜 필요한지
  - release gate가 실제 구현 surface와 맞아야 하기 때문
- 완료 기준
  - `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`이 최소 gate로 고정됨
- 증빙 자료
  - [mobile_release_candidate_gate_note.md](/C:/WearHouse-Project/docs/08_operations/mobile_release_candidate_gate_note.md)
  - backend-linked mobile smoke evidence
- 문서만으로 가능한지 여부
  - 예
- 별도 infra 작업 필요 여부
  - CI/deploy validation에서는 필요
- 현재 상태
  - 방향 확정

### 8. CI/CD

- 해야 하는 일
  - backend CI와 mobile 기준 validation을 release gate에 연결한다.
- 왜 필요한지
  - 반복 가능한 자동 검증 신호가 필요하기 때문
- 완료 기준
  - backend tests / backend API smoke / active mobile client validation path가 release gate에 포함됨
- 증빙 자료
  - backend workflows
  - mobile validation workflow
- 문서만으로 가능한지 여부
  - 부분 가능
- 별도 infra 작업 필요 여부
  - 예
- 현재 상태
  - 방향 확정 일부 + 자산 미구축

## release candidate 진입 게이트

아래가 모두 충족되어야 한다.

1. staging-equivalent가 아니라 actual staging 운영 경로가 준비됨
2. backend deploy artifact path가 실제 publish/deploy 가능 상태
3. managed staging PostgreSQL 준비
4. actual S3-compatible storage 준비
5. actual secret delivery path 준비
6. 최소 monitoring/logging baseline 준비
7. rollback/recovery 기준 준비
8. active client gate가 `mobile/` 기준으로 유지됨

## release candidate 보류 조건

- local-only evidence만 있고 staging/provider 자산이 없음
- storage target은 있으나 backend non-local upload/retrieval smoke evidence가 없음
- `.env.local`을 운영 secret path로 쓰려고 함
- `frontend/`를 current release gate로 취급함

## current canonical 범위 밖 항목

- payment / purchase / shipping / review / refund / exchange
- non-canonical try-on flow
- outfit detail / update / delete
- recommendation history / list
- comment edit / delete
- message edit / delete
## 2026-04-06 Alignment Update

- The staging signed URL baseline remains 15 minutes, and backend code is now aligned to that value.
- Staging-equivalent storage evidence now includes successful backend non-local upload, media list/retrieval, and signed URL HTTP access.
- External provider validation is still required before full release-candidate sign-off.

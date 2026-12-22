# Release Candidate Infra Backlog

## 목적

이 문서는 release candidate 전 필요한 infra / operations backlog를 정리한다.

## 관리 원칙

1. current canonical 범위 안의 운영 준비 항목만 포함한다.
2. local runtime evidence를 release candidate readiness로 혼동하지 않는다.
3. active client 기준은 `mobile/`
4. `frontend/`는 historical/legacy note만 해당
5. 상태는 `방향 확정 / 세부값 미정 / 초기 자산 추가됨 / 자산 미구축`으로 나눈다.

## release candidate 전 필수 infra 항목

- staging PostgreSQL runtime
- S3-compatible object storage
- backend deploy artifact path
- deploy runtime
- secrets delivery path
- centralized logging
- metrics / alerting
- rollback path
- active mobile client 기준 CI/deploy validation

## P0

### 1. staging PostgreSQL runtime

- 현재 상태
  - 방향 확정
    - PostgreSQL 16 managed 인스턴스 1개
    - DB 이름 기본안 `wearhouse_staging`
    - local / staging 분리
  - 세부값 미정
    - provider / host / port / network policy / backup policy
  - 초기 자산 추가됨
    - staging-equivalent compose postgres
    - env template
    - rehearsal script
    - Flyway history verification evidence
  - 자산 미구축
    - actual managed staging DB runtime
- owner role 제안
  - infra/devops
- blocker 여부
  - blocker
- 필수 여부
  - 필수
- 상태 분류
  - 방향 확정 + 세부값 미정 + 초기 staging-equivalent 자산 추가됨 + managed 자산 미구축

### 2. S3-compatible object storage

- 현재 상태
  - 방향 확정
    - S3-compatible object storage
    - staging / prod bucket 분리
    - owner-only access semantics 유지
    - signed URL semantics 유지
    - staging signed URL 기본 운영값 15분
  - 세부값 미정
    - provider / bucket / region / lifecycle
  - 초기 자산 추가됨
    - MinIO-based staging-equivalent target
    - bucket probe evidence
    - storage smoke script
  - 자산 미구축
    - actual external provider / bucket
    - successful backend non-local upload / retrieval smoke evidence
- owner role 제안
  - infra/devops
  - backend support
- blocker 여부
  - blocker
- 필수 여부
  - 필수
- 상태 분류
  - 방향 확정 + 세부값 미정 + 초기 staging-equivalent 자산 추가됨 + external provider 자산 미구축

### 3. backend deploy artifact path

- 현재 상태
  - 방향 확정
    - release candidate deploy artifact = `container image`
    - local jar는 운영 artifact 아님
    - versioning 기본안 `git sha + rc tag`
  - 세부값 미정
    - image naming / registry / path
  - 초기 자산 추가됨
    - Dockerfile
    - .dockerignore
    - image build script
  - 자산 미구축
    - image registry / publish path
- owner role 제안
  - backend
  - infra/devops
- blocker 여부
  - blocker
- 필수 여부
  - 필수
- 상태 분류
  - 방향 확정 + 세부값 미정 + 초기 artifact 자산 추가됨 + publish path 미구축

### 4. deploy runtime

- 현재 상태
  - 방향 확정
    - staging deploy runtime = `containerized Linux runtime 1개`
  - 세부값 미정
    - actual provider / runtime
  - 초기 자산 추가됨
    - staging-equivalent docker compose runtime
    - rehearsal script
  - 자산 미구축
    - actual external staging runtime
- owner role 제안
  - infra/devops
- blocker 여부
  - blocker
- 필수 여부
  - 필수
- 상태 분류
  - 방향 확정 + 세부값 미정 + 초기 runtime 자산 추가됨 + external runtime 미구축

### 5. secrets delivery path

- 현재 상태
  - 방향 확정
    - `.env.local`은 운영 경로가 아님
    - 기본안은 deployment env 또는 secret manager
    - 최소안은 staging runtime env injection
    - 범주는 DB / JWT / storage / AI provider keys
  - 세부값 미정
    - actual injection path
    - secret manager 사용 여부
    - rotation policy
  - 초기 자산 추가됨
    - staging-equivalent env template
    - gitignored local env validation path
    - rehearsal script env loading path
  - 자산 미구축
    - actual staging/prod secret injection setup
- owner role 제안
  - infra/devops
  - docs/spec
- blocker 여부
  - blocker
- 필수 여부
  - 필수
- 상태 분류
  - 방향 확정 + 세부값 미정 + 초기 env injection 자산 추가됨 + actual secret delivery 미구축

### 6. active mobile client 기준 CI/deploy validation

- 현재 상태
  - 방향 확정
    - active client는 `mobile/`
    - minimum gate는 `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`
  - 세부값 미정
    - actual validation workflow shape
  - 자산 미구축
    - mobile 기준 CI/deploy validation path
- owner role 제안
  - mobile
  - infra/devops
  - docs/spec
- blocker 여부
  - blocker
- 필수 여부
  - 필수
- 상태 분류
  - 방향 확정 + 세부값 미정 + 자산 미구축

## P1

### 7. centralized logging

- 현재 상태
  - 문서만 있음
- blocker 여부
  - high risk

### 8. metrics / alerting

- 현재 상태
  - 문서만 있음
- blocker 여부
  - high risk

### 9. rollback path

- 현재 상태
  - 문서만 있음
- blocker 여부
  - high risk

## 문서로 먼저 닫을 수 있는 항목

- active client를 `mobile/`로 유지하는 문서 정렬
- required env var inventory
- local/staging/release candidate 경계 명시

## infra 없이는 못 닫는 항목

- actual managed staging PostgreSQL
- actual S3-compatible provider / bucket
- actual staging runtime
- actual secret delivery path
- centralized logging / metrics / alerting

## 지금 단계에서 건드리면 안 되는 항목

- current canonical 범위 밖 기능
- owner-only media access 완화
- `frontend/`를 current active release gate로 되돌리는 작업
## 2026-04-06 Alignment Update

- The signed URL TTL mismatch is closed.
- The staging storage baseline remains 15 minutes, and backend code is aligned.
- Remaining storage backlog is limited to external provider/bucket assets and external staging validation.

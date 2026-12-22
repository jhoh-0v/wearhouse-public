# Release Candidate Operations Decision Agenda

## 목적

이 문서는 WearHouse의 release candidate 준비를 위한 운영 기본 결정을 회의 안건 형태로 고정한다.

이 문서는 새 기능, 새 API, 새 엔티티, 새 workflow를 정의하지 않는다.
current canonical 범위 안에서 이미 정리된 운영 초안과 infra backlog를 바탕으로,
이번 회의에서 확정해야 하는 운영 방향만 다룬다.

## 적용 범위

이 문서는 아래 범위에만 적용된다.

- backend staging runtime readiness
- database, storage, secrets, deploy runtime 운영 방향
- active mobile client 기준 release candidate validation
- current canonical 범위의 mobile/backend 운영 준비

이 문서는 아래 범위를 포함하지 않는다.

- current canonical 범위 밖 기능
- payment / purchase / shipping / review / refund / exchange
- outfit detail / update / delete
- recommendation history / list
- comment edit / delete
- message edit / delete

## active client 기준

current release candidate gate의 active client 기준은 `mobile/`이다.

- current active client: `mobile/`
- `frontend/`는 historical 또는 legacy note로만 취급한다.
- `frontend/` build 성공은 current release candidate gate의 직접 근거로 사용하지 않는다.

## 회의 안건 목록

이번 회의에서 다룰 안건은 아래 6개다.

1. staging PostgreSQL target
2. backend deploy artifact 형식
3. deploy runtime 유형
4. S3-compatible storage baseline
5. secrets delivery path
6. active mobile client 기준 validation 방식

## 안건 1. staging PostgreSQL target

### 왜 지금 결정해야 하는지

- backend staging boot, Flyway migration 검증, representative API smoke는 staging DB target이 확정되지 않으면 시작할 수 없다.
- local PostgreSQL runtime evidence는 release candidate 운영 readiness 근거가 아니다.

### 현재 기본안

- PostgreSQL 16 managed 인스턴스 1개
- local DB와 staging DB 분리
- staging DB 기본 이름 `wearhouse_staging`
- backend staging runtime에서만 접근 가능하도록 제한
- Flyway migration source는 `database/migrations/`

### 가능한 대안

- managed PostgreSQL
- self-managed PostgreSQL
- private network only 접근
- restricted public ingress with allowlist

### 추천안

- `PostgreSQL 16 managed 인스턴스 1개`를 release candidate staging DB 기본안으로 확정한다.
- DB 이름 기본안은 `wearhouse_staging`으로 둔다.
- 접근은 backend staging runtime에서만 허용하는 방향으로 고정한다.
- provider, host, port, network policy 세부값은 infra/devops가 후속 확정한다.

### 결정하지 않을 경우 blocker

- staging migration smoke 불가
- backend staging boot 검증 불가
- release candidate DB readiness 판단 불가

### 결정 후 바로 열 티켓

- `staging PostgreSQL runtime 준비`
- `staging DB credential 발급 및 전달 경로 정리`
- `staging migration smoke 실행`

### 필요한 참석자 / owner role

- infra/devops
- backend
- docs/spec

## 안건 2. backend deploy artifact 형식

### 왜 지금 결정해야 하는지

- backend는 Gradle build evidence는 있지만, release candidate에서 무엇을 deploy artifact로 볼지 확정되지 않았다.
- artifact 형식이 정해지지 않으면 deploy runtime, registry, deploy rehearsal이 모두 지연된다.

### 현재 기본안

- release candidate backend deploy artifact의 기본안은 `container image`
- runnable jar는 local/runtime evidence 용도로만 취급
- versioning 기본안은 `git sha + rc tag`

### 가능한 대안

- runnable jar 중심 수동 deploy
- container image 중심 deploy

### 추천안

- release candidate deploy artifact는 `container image`로 확정한다.
- runnable jar는 local/runtime troubleshooting artifact로만 본다.
- registry/path는 미정으로 남기되, deploy artifact 형식 자체는 확정한다.

### 결정하지 않을 경우 blocker

- backend deploy path 미확정
- runtime 준비 작업 착수 지연
- release candidate 배포 rehearsal 기준 부재

### 결정 후 바로 열 티켓

- `backend deploy artifact path 정의`
- `artifact build/versioning procedure 고정`
- `staging runtime deploy rehearsal 준비`

### 필요한 참석자 / owner role

- backend
- infra/devops
- docs/spec

## 안건 3. deploy runtime 유형

### 왜 지금 결정해야 하는지

- artifact가 있어도 어디에 올릴지 확정되지 않으면 staging deploy 검증을 시작할 수 없다.
- release candidate는 최소 1개의 staging deploy target이 필요하다.

### 현재 기본안

- `containerized Linux runtime 1개`
- 목표는 representative staging deploy rehearsal 1회 성공
- managed container runtime 또는 단일 Linux container host 중 빠르게 확보 가능한 쪽을 사용

### 가능한 대안

- managed container runtime
- 단일 Linux container host
- VM 기반 수동 runtime

### 추천안

- staging deploy runtime 유형은 `containerized Linux runtime`으로 확정한다.
- provider 또는 runtime 제품명은 아직 미정으로 둔다.
- 목표는 release candidate 전 representative staging deploy rehearsal 1회 성공으로 둔다.

### 결정하지 않을 경우 blocker

- staging deploy rehearsal 불가
- post-deploy smoke 기준 미적용
- release candidate deploy readiness 판단 불가

### 결정 후 바로 열 티켓

- `staging deploy runtime 준비`
- `backend deploy rehearsal runbook 작성`
- `post-deploy verification checklist 작성`

### 필요한 참석자 / owner role

- infra/devops
- backend

## 안건 4. S3-compatible storage baseline

### 왜 지금 결정해야 하는지

- Media Core v1, community linked media, virtual try-on preview는 non-local에서 S3-compatible storage를 전제로 한다.
- local `LocalDataUrlMediaStorageClient`는 release candidate readiness 근거가 아니다.

### 현재 기본안

- release candidate용 media storage는 `S3-compatible object storage`
- staging bucket과 production bucket 분리
- backend generated signed URL semantics 유지
- owner-only access semantics 유지
- signed URL 기본 운영값은 staging 기준 15분 만료

### 가능한 대안

- AWS S3
- S3-compatible managed storage
- S3-compatible self-hosted storage

### 추천안

- storage 유형은 `S3-compatible object storage`로 확정한다.
- staging/prod bucket은 분리한다.
- signed URL semantics와 owner-only access semantics는 backend가 유지한다.
- signed URL 기본 운영값은 staging 기준 15분 만료로 문서화한다.
- provider, bucket name, region, lifecycle 세부값은 미정으로 남긴다.

### 결정하지 않을 경우 blocker

- media staging smoke 불가
- signed URL behavior 운영 검증 불가
- media / virtual try-on 운영 readiness 판단 불가

### 결정 후 바로 열 티켓

- `staging bucket 준비`
- `storage access policy 초안`
- `storage smoke verification`

### 필요한 참석자 / owner role

- infra/devops
- backend
- docs/spec

## 안건 5. secrets delivery path

### 왜 지금 결정해야 하는지

- staging/prod runtime에서는 DB, JWT, storage, AI provider secret이 안정적으로 주입되어야 한다.
- local `.env.local` helper만으로는 release candidate 운영 readiness를 주장할 수 없다.

### 현재 기본안

- release candidate에서는 `.env.local`을 운영용 secret delivery path로 사용하지 않음
- 기본안은 `deployment environment variable 또는 secret manager`
- secret manager가 없으면 `staging runtime env injection`을 최소 운영 기본안으로 사용
- 대상 secret 범주는 `DB / JWT / storage / AI provider keys`

### 가능한 대안

- deployment environment variables
- secret manager
- infra credential store

### 추천안

- release candidate secret delivery path는 `중앙 주입 경로 1개`로 고정한다.
- secret manager가 준비되지 않았으면 staging runtime env injection을 최소 운영 기본안으로 둔다.
- key inventory는 별도 문서를 기준으로 유지하고, 값은 문서에 기록하지 않는다.

### 결정하지 않을 경우 blocker

- staging backend boot 불가
- storage/AI provider integration staging 검증 불가
- release candidate 환경 재현 불가

### 결정 후 바로 열 티켓

- `backend required secret inventory 반영`
- `staging secret injection 구성`
- `secret rotation/owner note 초안`

### 필요한 참석자 / owner role

- infra/devops
- backend
- docs/spec

## 안건 6. active mobile client 기준 validation 방식

### 왜 지금 결정해야 하는지

- current active client는 `mobile/`인데, 일부 기존 운영 문맥은 `frontend/`를 참조한다.
- release candidate gate가 어떤 client validation을 요구하는지 확정되지 않으면 운영 판단이 흔들린다.

### 현재 기본안

- current active client는 `mobile/`
- release candidate client validation 기본안은 `mobile 기준 smoke/build/validation`
- 최소 gate는 `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`
- `frontend-build.yml` 등 frontend 중심 자동화는 current active release gate가 아님

### 가능한 대안

- mobile smoke 중심
- mobile build 중심
- mobile build + smoke 병행

### 추천안

- release candidate gate는 `mobile/` 기준 validation으로 확정한다.
- 최소 gate는 `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`으로 문서화한다.
- `frontend/`는 historical note로만 유지한다.

### 결정하지 않을 경우 blocker

- active client release gate 불명확
- legacy frontend 문맥과 현재 mobile 기준이 충돌
- release candidate sign-off 기준 혼선

### 결정 후 바로 열 티켓

- `mobile release candidate validation checklist 확정`
- `legacy frontend ops note 정리`
- `release candidate gate 문서 정렬`

### 필요한 참석자 / owner role

- mobile
- docs/spec
- infra/devops

## 회의 전에 미리 읽어야 할 문서

- [release_candidate_minimum_ops_checklist.md](/C:/WearHouse-Project/docs/08_operations/release_candidate_minimum_ops_checklist.md)
- [release_candidate_infra_backlog.md](/C:/WearHouse-Project/docs/09_development/release_candidate_infra_backlog.md)
- [staging_postgresql_target_spec.md](/C:/WearHouse-Project/docs/08_operations/staging_postgresql_target_spec.md)
- [backend_deploy_artifact_decision_note.md](/C:/WearHouse-Project/docs/08_operations/backend_deploy_artifact_decision_note.md)
- [storage_baseline_spec.md](/C:/WearHouse-Project/docs/08_operations/storage_baseline_spec.md)
- [backend_required_secret_inventory.md](/C:/WearHouse-Project/docs/08_operations/backend_required_secret_inventory.md)
- [mobile_release_candidate_gate_note.md](/C:/WearHouse-Project/docs/08_operations/mobile_release_candidate_gate_note.md)

## 회의에서 반드시 결론 내야 하는 항목

- staging PostgreSQL target
- backend deploy artifact 형식
- deploy runtime 유형
- S3-compatible storage baseline
- secrets delivery path
- active mobile client 기준 validation 방식

## 회의 후 바로 생성할 실행 티켓

- infra/devops
  - staging PostgreSQL runtime 준비
  - staging deploy runtime 준비
  - staging bucket 준비
  - secret delivery path 구성
- backend
  - staging migration / boot / representative smoke 지원
  - artifact build/deploy 절차 정리
- mobile
  - mobile validation gate 기준 정리
- docs/spec
  - decision log 반영
  - checklist / backlog 정렬 반영

## 보류해도 되는 항목

- storage provider 실제 제품명
- registry/path 실제 값
- staging DB host / network 세부값
- centralized logging / metrics / alerting의 구체 구현 방식
- `frontend/` historical note 정리의 세부 범위

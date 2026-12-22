# Storage Baseline Spec For Release Candidate

## 목적

이 문서는 Media Core v1 기준 release candidate 준비에 필요한 storage baseline을 정의한다.

## 현재 결정

- 방향 확정
  - release candidate media storage 기본안은 `S3-compatible object storage`
  - staging bucket과 production bucket은 분리
  - local `LocalDataUrlMediaStorageClient`는 개발 전용
  - signed URL semantics는 backend가 유지
  - owner-only access semantics는 유지
  - staging signed URL 기본 운영값은 15분 만료
- 세부값 미정
  - provider
  - bucket naming
  - region
  - lifecycle / retention
  - access policy 세부값
- 자산 상태
  - 초기 자산 추가됨
    - [docker-compose.staging-equivalent.yml](/C:/WearHouse-Project/infrastructure/docker-compose.staging-equivalent.yml)
    - [staging-equivalent.example.env](/C:/WearHouse-Project/infrastructure/env/staging-equivalent.example.env)
    - [run_staging_equivalent_rehearsal.ps1](/C:/WearHouse-Project/scripts/run_staging_equivalent_rehearsal.ps1)
    - [smoke_staging_equivalent_runtime.ps1](/C:/WearHouse-Project/scripts/smoke_staging_equivalent_runtime.ps1)
    - MinIO-based S3-compatible bucket probe evidence
  - 자산 미구축
    - actual external staging bucket / provider
    - successful backend non-local media upload / retrieval smoke evidence

## 배경

현재 backend 구현은 local profile에서는 `LocalDataUrlMediaStorageClient`, non-local profile에서는 `S3CompatibleMediaStorageClient`를 사용한다. 따라서 release candidate readiness는 local data URL 저장이 아니라 non-local S3-compatible 경로를 기준으로 판단해야 한다.

## 현재 검증 결과

- target-side bucket probe 성공
  - staging-equivalent MinIO bucket 생성 및 object put 확인
- backend non-local upload smoke 실패
  - canonical error: `MEDIA_UPLOAD_FAILED`
- 따라서 storage target 자산은 추가되었지만, backend non-local upload/retrieval success evidence는 아직 확보되지 않았다.

## 적용 규칙

1. local data-url storage는 release candidate readiness 근거로 사용하지 않는다.
2. signed URL과 owner-only semantics는 current canonical대로 유지한다.
3. staging-equivalent MinIO 경로는 빠른 검증용 자산이며, actual provider 구축과 동일하지 않다.

## 완료 기준

1. S3-compatible baseline이 문서화됨
2. staging/prod bucket 분리 원칙이 문서화됨
3. local-only storage와 release candidate storage가 분리됨
4. staging-equivalent 자산 추가와 actual provider 미구축 상태가 분리됨
5. backend non-local upload/retrieval evidence가 아직 미확보임이 명시됨
## 2026-04-06 Alignment Update

- Backend code is now aligned to the staging signed URL baseline of 15 minutes.
- Staging-equivalent validation now includes successful backend non-local upload, media list/retrieval, and signed URL HTTP access.
- Actual external provider validation remains unverified.

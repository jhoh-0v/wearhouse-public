# Backend Required Secret Inventory For Release Candidate

## 목적

이 문서는 release candidate 준비에 필요한 backend secret / config inventory를 정리한다.

## 현재 결정

- 방향 확정
  - `.env.local`은 release candidate 운영 secret delivery path가 아니다
  - 기본안은 `deployment environment variable 또는 secret manager`
  - secret manager가 없으면 `staging runtime env injection`을 최소 운영 기본안으로 사용
  - secret 범주는 `DB / JWT / storage / AI provider keys`
- 세부값 미정
  - actual injection path
  - secret manager 사용 여부
  - provider 최종 선택
  - rotation automation
- 자산 상태
  - 초기 자산 추가됨
    - [staging-equivalent.example.env](/C:/WearHouse-Project/infrastructure/env/staging-equivalent.example.env)
    - [run_staging_equivalent_rehearsal.ps1](/C:/WearHouse-Project/scripts/run_staging_equivalent_rehearsal.ps1)
    - gitignored `infrastructure/env/staging-equivalent.env` local validation path
  - 자산 미구축
    - actual staging/prod secret injection setup

## 필수 key inventory

### DB / JWT

- `DATABASE_URL`
- `DB_USER`
- `DB_PASSWORD`
- `JWT_SECRET`
- `JWT_ISSUER`

### Storage

- `STORAGE_PROVIDER`
- `S3_BUCKET_NAME`
- `S3_REGION`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL`
- `AWS_ENDPOINT_URL_S3`

### Recommendation provider

- `CLOTHING_ANALYSIS_PROVIDER`
- `CLOTHING_ANALYSIS_OPENAI_API_KEY`
- `CLOTHING_ANALYSIS_OPENAI_MODEL`
- `CLOTHING_ANALYSIS_TIMEOUT`
- `RECOMMENDATION_AI_PROVIDER`
- `OPENAI_API_KEY`
- `OPENAI_BASE_URL`
- `GEMINI_API_KEY`
- `GEMINI_BASE_URL`

### Virtual try-on provider

- `VIRTUAL_TRY_ON_GENERATION_PROVIDER`
- `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_ROOT`
- `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL`
- `VIRTUAL_TRY_ON_OPENAI_API_KEY`
- `VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL`
- `VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE`
- `VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY`
- `VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY`
- `VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT`
- `VIRTUAL_TRY_ON_GEMINI_API_KEY`
- `VIRTUAL_TRY_ON_GEMINI_BASE_URL`
- `REPLICATE_API_TOKEN`
- `REPLICATE_BASE_URL`

### Weather provider

- `WEATHER_KMA_SERVICE_KEY`
- `WEATHER_KMA_BASE_URL`
- `WEATHER_OPENWEATHER_API_KEY` (optional when Open-Meteo fallback is enabled)
- `WEATHER_OPENWEATHER_BASE_URL`
- `WEATHER_OPENWEATHER_GEO_BASE_URL`
- `WEATHER_OPENMETEO_ENABLED`
- `WEATHER_OPENMETEO_BASE_URL`
- `WEATHER_OPENMETEO_GEO_BASE_URL`

## 적용 규칙

1. secret 값 자체는 저장소에 커밋하지 않는다.
2. local `.env.local`은 개발 편의용이며 운영 secret delivery 근거로 사용하지 않는다.
3. staging-equivalent env 파일은 로컬 검증용이며 production/staging secret delivery 완성으로 보지 않는다.

## 2026-04-09 Staging Secret Rotation Baseline

### 기본 원칙

- release candidate staging secret은 AWS Secrets Manager에서만 중앙 관리한다.
- 코드, `.env.local`, 기타 커밋 가능한 파일은 운영 secret source로 사용하지 않는다.
- 교체 작업은 무중단 배포를 전제하지 않으며, 사용자 영향이 가장 적은 시간대에 수행한다.

### 교체 대상 및 주기

- `DB_PASSWORD`
  - 90일 주기 정기 교체
- `JWT_SECRET`
  - 180일 주기 정기 교체
  - 유출 의심 시 즉시 교체
- 외부 AI provider key
  - 정기 교체 없음
  - 계정 담당자 변경 또는 유출 의심 시 수시 교체

### 담당자

- primary owner
  - infra 담당자
- secondary owner
  - backend 담당자 1인

### 표준 교체 절차

1. 새 credential 또는 key를 발급한다.
2. AWS Secrets Manager의 기존 값을 새 값으로 갱신한다.
3. App Runner 서비스를 재배포해 새 runtime secret을 반영한다.
4. backend smoke와 mobile smoke를 함께 수행한다.
5. 검증 성공 후 이전 값을 폐기한다.

## 완료 기준

1. secret 범주가 current runtime 기준으로 정리됨
2. storage 관련 키 이름이 현재 runtime wiring과 일치함
3. `.env.local`과 운영 secret delivery path가 분리됨
4. 실제 injection path 미구축 상태가 명시됨

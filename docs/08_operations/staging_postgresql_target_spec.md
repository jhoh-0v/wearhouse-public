# Staging PostgreSQL Target Spec

## 목적

이 문서는 release candidate 준비를 위한 staging PostgreSQL target을 정의한다.

## 현재 결정

- 방향 확정
  - release candidate staging DB 기본안은 `PostgreSQL 16 managed 인스턴스 1개`
  - local DB와 staging DB는 명시적으로 분리
  - staging DB 기본 이름은 `wearhouse_staging`
  - backend staging runtime에서만 접근 가능하도록 제한하는 방향
  - Flyway migration source는 `database/migrations/`
- 세부값 미정
  - provider
  - host / port
  - network policy
  - backup / restore policy
- 자산 상태
  - 초기 자산 추가됨
    - [docker-compose.staging-equivalent.yml](/C:/WearHouse-Project/infrastructure/docker-compose.staging-equivalent.yml)
    - [staging-equivalent.example.env](/C:/WearHouse-Project/infrastructure/env/staging-equivalent.example.env)
    - [run_staging_equivalent_rehearsal.ps1](/C:/WearHouse-Project/scripts/run_staging_equivalent_rehearsal.ps1)
    - `wearhouse_staging` staging-equivalent boot / migration verification path
  - 자산 미구축
    - actual managed staging DB runtime

## 배경

local backend는 `wearhouse_dev`에 붙어 동작한다. 이 local evidence는 release candidate 운영 readiness 근거가 아니며, staging-equivalent 또는 실제 staging DB가 별도로 필요하다.

## 현재 검증 근거

- staging-equivalent PostgreSQL 16 container boot
- DB logical name `wearhouse_staging` 사용
- Flyway history 직접 확인
  - versions `1..6`
  - 모두 `success = true`
- backend non-local boot 성공

## 적용 규칙

1. local DB와 staging DB를 혼용하지 않는다.
2. migration source는 기존 [database/migrations](/C:/WearHouse-Project/database/migrations) 를 그대로 사용한다.
3. staging-equivalent 자산은 검증 경로일 뿐, managed staging DB 구축을 대체하지 않는다.

## 완료 기준

1. PostgreSQL 16 managed baseline이 문서화됨
2. `wearhouse_staging` logical name이 고정됨
3. local/staging 분리 원칙이 명시됨
4. staging-equivalent 검증 자산과 actual managed staging 미구축 상태가 분리됨
## 2026-04-08 Network Clarification

The staging PostgreSQL target remains private and must stay reachable from the backend runtime through a private network path.

When the backend runtime is deployed on AWS App Runner, App Runner may use a VPC Connector to reach the private staging database.

When that App Runner workload also requires outbound access to S3 or external AI providers, supporting network infrastructure such as private subnets, route tables, and NAT Gateway may be provisioned to preserve the private database topology.

## 2026-04-08 Backup Retention Exception

The preferred staging backup retention target remains the documented baseline when the AWS account allows it.

If the target AWS account rejects that value because of Free Tier or account-plan restrictions, staging backup retention may be reduced to the minimum accepted value for that account, provided the deviation is recorded in the staging execution report.

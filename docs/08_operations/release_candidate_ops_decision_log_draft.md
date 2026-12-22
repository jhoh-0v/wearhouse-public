# Release Candidate Operations Decision Log Draft

## 목적

이 문서는 release candidate 준비를 위한 운영 결정 사항을 기록하는 decision log 초안이다.

이 문서는 회의에서 아래 안건들이 어떻게 결정되었는지 추적하기 위한 템플릿이며,
아직 세부값이 정해지지 않은 항목은 `확정(세부값 미정)`으로 명시한다.

## 사용 원칙

- 결정 상태는 아래 넷 중 하나를 사용한다.
  - `확정`
  - `확정(세부값 미정)`
  - `보류`
  - `추가 확인 필요`
- `최종 결정`에는 실제로 합의된 운영 방향만 적는다.
- 세부 provider, host, registry, bucket name처럼 미정 값은 `메모`와 `후속 작업`에 남긴다.
- active client 기준은 `mobile/`이다.
- `frontend/`는 historical 또는 legacy note로만 취급한다.

## 안건 1. staging PostgreSQL target

- 결정 상태: 확정(세부값 미정)
- 최종 결정:
  - release candidate용 staging DB는 `PostgreSQL 16 managed 인스턴스 1개`를 기본안으로 사용한다.
  - local DB와 staging DB는 명시적으로 분리한다.
  - staging DB 이름 기본안은 `wearhouse_staging`으로 둔다.
  - backend staging runtime에서만 접근 가능하도록 제한하는 방향을 기본안으로 둔다.
  - Flyway migration source는 `database/migrations/`를 그대로 사용한다.
- 결정 일자:
  - 2026-04-06
- owner:
  - infra/devops
- 후속 작업:
  - provider 선정
  - host / port / network policy 확정
  - backup policy 초안 작성
  - staging DB provision 티켓 생성
- 메모:
  - 방향은 확정
  - 세부 provider, host, port, 접근 정책은 미정
  - 자산은 아직 미구축

## 안건 2. backend deploy artifact 형식

- 결정 상태: 확정(세부값 미정)
- 최종 결정:
  - release candidate backend deploy artifact 기본안은 `container image`다.
  - runnable jar는 local/runtime evidence 용도로만 본다.
  - versioning 기본안은 `git sha + rc tag` 방식으로 둔다.
- 결정 일자:
  - 2026-04-06
- owner:
  - backend
  - infra/devops
- 후속 작업:
  - image naming/versioning 규칙 확정
  - registry/path 확정
  - build/deploy 절차 문서 반영
- 메모:
  - artifact 형식은 확정
  - registry/provider/path는 미정
  - 실제 artifact path 자산은 아직 미구축

## 안건 3. deploy runtime 유형

- 결정 상태: 확정(세부값 미정)
- 최종 결정:
  - staging deploy runtime 기본안은 `containerized Linux runtime 1개`다.
  - 목표는 representative staging deploy rehearsal 1회 성공이다.
  - managed container runtime 또는 단일 Linux container host 중 빠르게 확보 가능한 쪽을 사용한다.
- 결정 일자:
  - 2026-04-06
- owner:
  - infra/devops
- 후속 작업:
  - runtime 유형별 후보 제안
  - staging deploy target 확정
  - representative deploy rehearsal 경로 정리
- 메모:
  - runtime 유형은 확정
  - 실제 provider/runtime 제품명은 미정
  - 자산은 아직 미구축

## 안건 4. S3-compatible storage baseline

- 결정 상태: 확정(세부값 미정)
- 최종 결정:
  - release candidate용 media storage 기본안은 `S3-compatible object storage`다.
  - staging bucket과 production bucket은 분리한다.
  - local `LocalDataUrlMediaStorageClient`는 개발 전용이며 release candidate readiness 근거로 쓰지 않는다.
  - signed URL semantics는 backend가 유지한다.
  - owner-only access semantics는 유지한다.
  - signed URL 기본 운영값은 staging 기준 15분 만료다.
- 결정 일자:
  - 2026-04-06
- owner:
  - infra/devops
  - backend
- 후속 작업:
  - provider / bucket / region 확정
  - access policy 초안 작성
  - storage smoke 기준 정리
- 메모:
  - storage 방향은 확정
  - provider, bucket name, region, lifecycle 세부값은 미정
  - 자산은 아직 미구축

## 안건 5. secrets delivery path

- 결정 상태: 확정(세부값 미정)
- 최종 결정:
  - release candidate에서는 `.env.local`을 운영용 secret delivery path로 사용하지 않는다.
  - 기본안은 `deployment environment variable 또는 secret manager`를 통한 주입이다.
  - secret manager가 없으면 staging runtime env injection을 최소 운영 기본안으로 둔다.
  - 대상 secret 범주는 `DB / JWT / storage / AI provider keys`다.
- 결정 일자:
  - 2026-04-06
- owner:
  - infra/devops
- 후속 작업:
  - 실제 secret source 확정
  - runtime injection path 확정
  - owner / rotation policy 정리
- 메모:
  - 운영 방향은 확정
  - secret manager 사용 여부와 실제 injection path는 미정
  - 자산은 아직 미구축

## 안건 6. active mobile client 기준 validation 방식

- 결정 상태: 확정
- 최종 결정:
  - current active client는 `mobile/`이다.
  - `frontend/`는 release candidate gate 기준이 아니라 historical/legacy note로만 남긴다.
  - release candidate client validation 기본안은 `mobile 기준 smoke/build/validation`이다.
  - 최소 gate는 `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`이다.
  - `frontend-build.yml` 등 기존 frontend 중심 자동화는 current active release gate가 아니다.
- 결정 일자:
  - 2026-04-06
- owner:
  - mobile
  - docs/spec
- 후속 작업:
  - mobile validation checklist 확정
  - legacy frontend 운영 문맥 정리
  - release candidate gate 문서 정렬
- 메모:
  - active client 기준 자체는 확정
  - mobile deploy target 세부 운영 방식은 별도 문서/티켓으로 정리

## 회의 후 바로 열 실행 티켓 기록란

### infra/devops
- 티켓:
- owner:
- due:
- 메모:

### backend
- 티켓:
- owner:
- due:
- 메모:

### mobile
- 티켓:
- owner:
- due:
- 메모:

### docs/spec
- 티켓:
- owner:
- due:
- 메모:

## 보류 항목 기록란

아래는 이번 회의에서 방향만 잡고 후속 회의로 넘길 수 있는 항목이다.

- storage provider 실제 제품명
- staging DB host / network 세부값
- registry/path 실제 값
- centralized logging / metrics / alerting 구현 방식
- `frontend/` historical note 정리의 세부 범위

회의 결과:
- 항목:
- 보류 사유:
- 다음 확인 시점:

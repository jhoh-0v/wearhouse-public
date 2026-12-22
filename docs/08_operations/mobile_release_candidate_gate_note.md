# Mobile Release Candidate Gate Note

## 목적

이 문서는 WearHouse release candidate 운영 판단에서 active client 기준을 `mobile/`로 고정하기 위한 note다.

이 문서는 다음 목적을 가진다.

- active client release gate를 `mobile/` 기준으로 고정한다.
- legacy `frontend/` 문맥이 current release gate에 섞이지 않도록 한다.
- mobile runtime / smoke / validation의 최소 gate를 정리한다.

이 문서는 mobile feature scope를 확장하지 않는다.

## 배경

현재 저장소에는 `frontend/`와 `mobile/`가 모두 존재한다.

하지만 현재 실제 구현과 최근 검증 기준은 `mobile/` 중심이다.

확인된 사실:

- active local UI/API verification surface는 `mobile/`
- Expo web 기반 local verification도 `mobile/`에서 수행
- current release candidate ops 문서에는 일부 `frontend/` historical context가 남아 있음

## 결정해야 할 항목

아래 항목을 release gate note로 고정한다.

- current active client
- release candidate client validation 기본안
- 최소 gate 기준
- `frontend/` historical 처리 원칙

## 현재 상태

- 이미 있음
  - `mobile/`의 실제 구현 및 local verification evidence
  - backend-linked local smoke evidence
- 방향 확정
  - current active client는 `mobile/`
  - release candidate client validation 기본안은 `mobile 기준 smoke/build/validation`
  - mobile deploy pipeline 기본안은 Expo EAS Build / EAS Submit
  - 최소 gate는 `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`
  - `frontend/`는 historical/legacy note만 유지
  - `frontend-build.yml` 등 기존 frontend 중심 자동화는 current active release gate가 아님
- 세부값 미정
  - active mobile client validation workflow의 구체 형식
  - EAS 계정, App Store Connect, Google Play Console 연결 세부값
- 자산 미구축
  - active mobile client 기준 CI/deploy validation path
  - EAS preview / production build evidence

## 제안 기본안

1. active client
   - current active client는 `mobile/`

2. release gate
   - client-side runtime / smoke / build / validation은 `mobile/` 기준으로 판단
   - store-oriented build and submit pipeline은 `mobile/eas.json` 기준으로 판단

3. 최소 gate
   - `mobile lint`
   - `mobile smoke`
   - `backend-linked 핵심 흐름 확인`
   - `EAS preview build 실기기 설치 확인`

4. legacy handling
   - `frontend/` 관련 운영 문맥은 historical 또는 legacy note로만 유지
   - `frontend/` build 성공은 current active client release readiness 근거로 사용하지 않음

5. evidence rule
   - local mobile smoke는 runtime evidence
   - local mobile smoke만으로 deploy readiness를 주장하지 않음

## 미정 항목

아래는 방향은 정해졌지만 아직 세부값이 미정이다.

- mobile validation workflow의 구체 형태
- App Store Connect / Google Play Console 연결 세부값
- EAS preview / production build evidence
- `frontend/` historical 문서 정리 범위

## 완료 기준

이 문서는 아래가 충족될 때 release gate note 확정으로 본다.

1. active client가 `mobile/`로 명시됨
2. 최소 gate가 `mobile lint + mobile smoke + backend-linked 핵심 흐름 확인`으로 명시됨
3. `frontend/`가 current release gate가 아님이 명시됨
4. local mobile evidence와 deploy readiness가 구분됨
5. EAS build / submit baseline이 문서화됨
6. 실제 EAS build evidence와 store account 연결은 미정 항목으로 분리됨

이 문서는 mobile deploy pipeline의 repository baseline을 고정한다.
실제 EAS build, TestFlight, Google Play, store submission evidence가 생성되기
전까지는 store release readiness가 완료된 것으로 보지 않는다.

## owner role 제안

- primary owner
  - docs/spec
- co-owner
  - mobile
- supporting owner
  - infra/devops

## historical note

`frontend/`는 current active client release candidate gate 기준으로 사용하지 않는다.

필요하면 historical reference로만 유지한다.

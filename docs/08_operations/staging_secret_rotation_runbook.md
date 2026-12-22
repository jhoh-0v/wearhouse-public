# Staging Secret Rotation Runbook

## 목적

이 문서는 release candidate staging 환경의 secret rotation 작업을 기록하고 반복 가능한 절차로 남기기 위한 runbook이다.

## source of truth

- AWS Secrets Manager

## rotation baseline

- `DB_PASSWORD`
  - 90일 주기
- `JWT_SECRET`
  - 180일 주기
  - 유출 의심 시 즉시
- external AI provider keys
  - owner 변경 또는 유출 의심 시 교체

## owner

- primary
  - infra 담당자
- secondary
  - backend 담당자 1인

## 표준 절차

1. 새 credential 또는 key 발급
2. AWS Secrets Manager 값 갱신
3. App Runner 재배포
4. backend smoke 수행
5. mobile smoke 수행
6. 검증 성공 시 이전 값 폐기

## 작업 기록 템플릿

| 작업 일시 | 대상 시크릿 | 작업자 | 작업 사유 | Secrets Manager 갱신 | App Runner 재배포 | Backend Smoke | Mobile Smoke | 이전 값 폐기 | 비고 |
|---|---|---|---|---|---|---|---|---|---|
| YYYY-MM-DD HH:MM KST | DB_PASSWORD / JWT_SECRET / API_KEY | 이름 | 정기 교체 / 유출 의심 / 담당자 변경 | yes/no | yes/no | pass/fail | pass/fail | yes/no | 추가 메모 |

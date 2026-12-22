# AWS Infra Explain 2026-04-09

## 목적

오늘 수행한 운영 지침 `4. secret rotation`, `5. monitoring/alerting` 작업 결과를 기록한다.

## 오늘 한 일 요약

1. 문서 정책 정리
- staging secret rotation baseline 문서화
- monitoring/alert baseline 문서화
- handoff 문서에 baseline 반영

2. Secret Rotation Runbook 작성
- 파일: `docs/08_operations/staging_secret_rotation_runbook.md`
- 반영 내용:
  - `DB_PASSWORD` 90일
  - `JWT_SECRET` 180일
  - 외부 API 키 수시 교체 기준
  - 작업 기록용 Markdown 표 템플릿

3. Discord 알림 Lambda 코드 작성
- 파일: `infrastructure/aws/lambda/discord_alert.py`
- 구현 내용:
  - SNS 이벤트 수신
  - CloudWatch Alarm 메시지 파싱
  - `DISCORD_WEBHOOK_URL` 환경변수로 Discord webhook 전송

4. 모니터링 자동화 스크립트 작성/수정
- 파일: `scripts/setup_monitoring.ps1`
- 생성 대상:
  - SNS Topic `wearhouse-discord-alerts`
  - CloudWatch Alarm 3개
    - `wearhouse-staging-apprunner-5xx-critical`
    - `wearhouse-staging-apprunner-cpu-warning`
    - `wearhouse-staging-rds-free-storage-warning`
  - EventBridge Rule 2개
    - `wearhouse-staging-apprunner-critical-service-status`
    - `wearhouse-staging-apprunner-critical-operation-status`
- 주요 보정:
  - EventBridge `put-targets` JSON 형식 보정
  - JSON 파일 인코딩 문제 보정

5. 실제 AWS 배포 완료
- Region: `ap-northeast-1`
- IAM Role 생성:
  - `wearhouse-discord-alert-lambda-role`
- Lambda 배포:
  - `wearhouse-discord-alert-forwarder`
- SNS 구독 연결:
  - `wearhouse-discord-alerts` -> `wearhouse-discord-alert-forwarder`
- Lambda invoke permission 연결 완료

## 실제 검증 결과

1. 인프라 리소스 생성 검증
- CloudWatch Alarm 3개 `OK` 상태 확인
- EventBridge Rule 2개 `ENABLED` 상태 확인
- SNS Topic 구독에 Lambda endpoint 존재 확인

2. 사용자 수동 검증
- 팀 Discord 권한 제약으로 개인 Discord webhook으로 테스트
- Lambda 환경변수에 webhook 주입
- SNS 테스트 메시지 발행
- Discord 수신 성공

## 오늘 반영된 문서/코드

- `docs/08_operations/staging_secret_rotation_runbook.md`
- `docs/08_operations/monitoring.md`
- `docs/08_operations/release_candidate_ops_decision_summary.md`
- `docs/08_operations/aws_release_candidate_infra_handoff.md`
- `infrastructure/aws/lambda/discord_alert.py`
- `scripts/setup_monitoring.ps1`

## 남은 후속 작업

1. 팀 Discord webhook 최종값으로 `DISCORD_WEBHOOK_URL` 교체
2. Alert noise 확인 후 threshold 미세조정
3. rotation 작업 기록을 runbook 표 기준으로 지속 누적

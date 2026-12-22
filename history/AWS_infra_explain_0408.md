# WearHouse AWS Release Candidate 인프라 작업 설명서

## 목적

이 문서는 이번 AWS staging 인프라 구축 과정에서 우리가 실제로 무엇을 했는지, 왜 그렇게 했는지, 어디서 막혔고 어떻게 해결했는지를 조원들에게 설명하기 위한 요약 문서다.

대상은 “코드를 직접 안 만진 사람도 전체 흐름을 이해할 수 있게” 하는 것이다.

## 작업 범위

이번 작업은 `operations / infra` 레이어 작업이다.

- backend 비즈니스 로직 변경은 하지 않음
- canonical entity / API contract 변경은 하지 않음
- 실제로 한 일은 AWS staging 인프라 구축, 문서 정렬, 배포, smoke test 검증

관련 개념:

- owning layer: operations / infra
- canonical entity 직접 변경: 없음
- API endpoint 테스트: auth, media upload, media list, signed URL access
- persistence 영향: RDS, S3, Secrets Manager 연결
- AI validation 규칙 변경: 없음

## 처음 목표

처음 목표는 다음 5개 AWS 서비스를 사용해서 release candidate staging 환경을 실제로 올리는 것이었다.

- RDS PostgreSQL 16
- ECR private repository
- App Runner
- S3
- Secrets Manager

그리고 아래를 끝까지 검증하는 것이 목표였다.

- backend boot 성공
- Flyway migration 성공
- auth endpoint 성공
- media upload 성공
- media list 성공
- signed URL HTTP access 성공

## 처음에 있었던 문제

초기 문서 기준에는 다음 긴장이 있었다.

1. RDS는 private이어야 함
2. App Runner는 S3와 외부 AI provider에 나가야 함
3. App Runner가 private RDS에 붙으려면 VPC Connector가 필요함
4. VPC Connector로 private subnet에 들어가면 outbound를 위해 NAT가 필요함
5. 그런데 원래 handoff 문서에는 NAT 같은 supporting network infra 허용 문구가 없었음

즉, “private RDS 유지”와 “App Runner outbound 필요”와 “허용 서비스 제한”이 충돌했다.

그래서 먼저 문서 정렬이 필요했다.

## 문서에서 먼저 정리한 것

실행 전에 문서를 다음 방향으로 보완했다.

1. supporting network infrastructure 허용
- VPC
- subnets
- route tables
- internet gateway
- security groups
- App Runner VPC Connector
- NAT Gateway

2. staging RDS backup retention 예외 허용
- 원래 선호값은 7일
- 계정 제한으로 안 되면 staging에 한해 최소 허용값 사용 가능

3. runtime이 실제로 요구하는 env key 보완
- `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL` 추가

이 변경은 아래 문서에 반영했다.

- `docs/08_operations/aws_release_candidate_infra_handoff.md`
- `docs/08_operations/staging_postgresql_target_spec.md`
- `docs/08_operations/release_candidate_ops_decision_summary.md`
- `docs/08_operations/backend_required_secret_inventory.md`

## 서울 리전에서 있었던 일

처음엔 서울 리전 `ap-northeast-2`로 진행하려고 했다.

여기서 했던 일:

- AWS CLI 설치
- 인증 상태 확인
- VPC / subnet / security group 준비 시도
- RDS 생성 시도

막힌 이유:

1. 초반에는 권한 부족
- `DescribeVpcs`, `DescribeSubnets` 같은 EC2 조회 권한이 없었음

2. 이후 권한이 풀린 뒤에는 RDS backup retention 제한
- `backup retention 7일`이 Free Tier / account restriction에 걸림

3. App Runner는 서울 리전에서 endpoint 문제처럼 보였음
- 나중에 도쿄에서 더 본질적인 원인이 드러남

서울 리전에서는 일부 네트워크 자산을 만들었지만, 최종 경로로는 사용하지 않았다.

## 도쿄 리전으로 옮긴 이유

App Runner 지원 여부와 실제 동작 가능성을 더 명확히 확인하기 위해 `ap-northeast-1`로 전환했다.

결과적으로 도쿄 리전에서 다음이 더 명확하게 확인됐다.

- App Runner API 접근 가능 여부
- 계정의 App Runner 사용 가능 상태
- 실제 staging 자산을 끝까지 구성 가능한지

## 도쿄 리전에서 실제로 만든 것

최종 배포 리전: 아시아 태평양 (도쿄)

- `ap-northeast-1`

### 네트워크

- default VPC 기반
- private subnet 3개
- private route table 1개
- NAT Gateway 1개
- App Runner outbound security group 1개
- RDS security group 1개
- RDS 5432 inbound는 App Runner SG만 허용
- App Runner VPC Connector 1개

### 데이터베이스

- RDS PostgreSQL 16.10
- identifier: `wearhouse-staging-postgres`
- DB name: `wearhouse_staging`
- class: `db.t3.micro`
- endpoint: `postgres.staging.example.invalid`
- backup retention: `1일`

왜 1일이냐:

- 문서 선호값은 7일이었지만 계정이 거부해서 예외 규칙에 따라 staging 최소 허용값으로 낮췄다.

### 이미지 저장소

- ECR repository: `wearhouse-backend-staging`

### 스토리지

- 최종 사용 bucket: `wearhouse-staging-media-example`

처음에는 다른 bucket 이름을 쓰려 했지만:

- 기존 정책 충돌
- explicit deny
- CreateBucket 제약

등이 있어서 최종적으로 수동 생성된 bucket을 사용했다.

### 시크릿

- Secrets Manager prefix: `wearhouse/staging/`
- 실제 생성 / 사용된 secret:
  - `DATABASE_URL`
  - `DB_USER`
  - `DB_PASSWORD`
  - `JWT_SECRET`
  - `GEMINI_API_KEY`
  - `REPLICATE_API_TOKEN`

### 런타임

- App Runner service: `wearhouse-staging-backend`
- service URL: `https://api.staging.example.invalid`
- access role: `wearhouse-staging-apprunner-access-role`
- instance role: `wearhouse-staging-apprunner-instance-role`

## 중간에 실제로 막혔던 문제들

### 1. App Runner 신규 사용 문제

도쿄에서 App Runner API를 쳤을 때 처음엔 `SubscriptionRequiredException`이 나왔다.

의미:

- 계정이 App Runner를 아직 사용할 수 없는 상태였음

해결:

- 유료 플랜 업그레이드 후 재시도
- 이후 `list-services`, `list-vpc-connectors` 성공

### 2. S3 bucket 정책 / 생성 문제

기존 bucket 이름들은 정책 충돌이나 explicit deny로 막혔다.

해결:

- 콘솔에서 준비한 `wearhouse-staging-media-example`를 최종 bucket으로 사용

### 3. Docker daemon 미기동

처음 배포 시 image build에서 Docker daemon이 꺼져 있어서 실패했다.

해결:

- Docker 실행 후 재시도

### 4. Dockerfile 빌드 실패

처음에는 Docker build 중 `./gradlew not found`로 실패했다.

원인:

- Dockerfile이 프로젝트 루트 컨텍스트 기준으로 빌드되어야 했는데 그 전제가 맞지 않았음

해결:

- 프로젝트 루트에서 build하도록 정렬
- `backend/Dockerfile` 수정
- Windows CRLF 때문에 wrapper가 깨지는 문제도 같이 해결

실제 수정 포인트:

- root context 기준 `COPY`
- `sed -i 's/\\r$//' ./gradlew` 추가

### 5. App Runner 부팅 실패

이미지 pull, RDS 연결, Flyway까지는 성공했는데, Spring Boot bean 생성 단계에서 종료됐다.

실제 원인:

- `Replicate virtual try-on provider requires a mannequin image URL.`

즉:

- `VIRTUAL_TRY_ON_GENERATION_PROVIDER=replicate`
- 그런데 `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL`가 없었음

해결:

- 문서에 해당 key 추가
- App Runner env에 다음 값 주입
  - `s3://wearhouse-staging-media-example/M_160_1.png`

### 6. smoke test 404

재배포 후 앱은 떠 있었는데 smoke 첫 요청이 404였다.

원인:

- 실제 App Runner runtime에는 `/api` context path가 없었음

해결:

- smoke base URL을 service root 기준으로 수정

## 실제로 수정한 파일

### 문서

- `docs/08_operations/aws_release_candidate_infra_handoff.md`
- `docs/08_operations/backend_required_secret_inventory.md`
- `docs/08_operations/staging_postgresql_target_spec.md`
- `docs/08_operations/release_candidate_ops_decision_summary.md`

### 스크립트

- `scripts/deploy_tokyo_staging.ps1`
- `scripts/finish_tokyo_staging_deploy.ps1`

### 배포 artifact 관련

- `backend/Dockerfile`

### 저장소 위생

- `.gitignore`
  - `.env.secrets`
  - `.idea/`
  추가

## 최종적으로 검증한 것

최종 App Runner 재배포 후 실제로 확인한 것:

1. App Runner 상태
- `RUNNING`

2. backend 부팅
- 성공

3. RDS 연결
- 성공

4. Flyway migration
- 성공

5. representative smoke
- auth signup 성공
- auth login 성공
- media upload 성공
- media list 성공
- signed URL HTTP access `200`

대표 검증 산출물:

- uploaded media id: `5c2b5f16-15d1-4836-b863-dffded101b5d`

## 지금 상태에서 가능한 것

지금은 backend staging MVP API 테스트가 가능하다.

가능한 범위:

- auth
- media upload
- media list
- signed URL access

아직 별도로 마감 안 된 것:

- mobile lint
- mobile smoke
- 모바일 앱이 staging backend와 붙어서 end-to-end로 도는지

즉:

- backend 기준 MVP 검증은 가능
- mobile 포함 release gate 전체 완료는 아직 아님

## 핵심

1. 문서상 private RDS를 지키려면 App Runner + VPC Connector + NAT 구조가 필요해서, 먼저 그걸 문서에 예외 조항으로 정리했다.
2. 서울 리전은 여러 제약으로 정리되지 않아 도쿄로 옮겼다.
3. 도쿄에서 RDS, ECR, S3, Secrets, App Runner를 실제로 붙였다.
4. 중간에 App Runner 구독 문제, S3 bucket 정책 문제, Docker 문제, Dockerfile 문제, mannequin image URL 누락 문제가 있었는데 다 해결했다.
5. 최종적으로 App Runner는 `RUNNING`, Flyway는 성공, auth/media/signed URL smoke도 다 성공했다.

## 다음 작업

다음 우선순위는 이렇다.

1. mobile lint
2. mobile smoke
3. mobile이 현재 staging backend에 실제로 붙는지 확인
4. secret rotation 절차 정리
5. 모니터링 / 알람 정책 정리

## 참고할 최종 운영 문서

최종 운영 인수인계는 아래 문서를 기준으로 보면 된다.

- `docs/08_operations/aws_release_candidate_infra_handoff.md`


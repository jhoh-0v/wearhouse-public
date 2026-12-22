# WearHouse용 Codex 운영 가이드

이 문서는 WearHouse 프로젝트의 `docs/` 사양과 Codex 공식 가이드를 함께 기준으로 정리한 실전 운영 문서다.

적용 범위:
- Codex VS Code 확장
- Codex CLI
- Codex Cloud / 웹 작업 위임
- WearHouse repo 전체

---

## 1. 전제: WearHouse에서 Codex를 쓰는 방식

WearHouse는 일반적인 “빨리 코드 찍기” 프로젝트가 아니라 **spec-first 저장소**다.
따라서 Codex를 잘 쓰는 핵심은:

1. 문서를 먼저 읽게 한다
2. 작은 작업으로 나눈다
3. 각 작업에 검증 조건을 붙인다
4. 병렬 작업은 파일 충돌 없는 범위에서만 돌린다
5. 문서 밖 추측이 발생하면 구현을 멈추게 한다

즉, Codex를 “전체를 알아서 만드는 개발자”가 아니라,
**문서 기반으로 통제된 하위 작업을 수행하는 에이전트**로 써야 한다.

---

## 2. WearHouse 문서 기준으로 확정할 운영 원칙

`docs/`를 보면 현재 프로젝트는 아래 원칙을 강하게 따른다.

### 2.1 핵심 원칙
- 개발은 documentation → specification → implementation 순서를 따른다.
- canonical schema가 모든 persistent data의 단일 기준이다.
- API는 canonical API contract를 벗어나면 안 된다.
- AI는 stateless component이며 직접 persistence 하면 안 된다.
- 문서에 없는 필드 / 엔드포인트 / enum / entity / workflow는 구현 금지다.

### 2.2 저장소 구조 원칙
문서상 상위 구조는 다음으로 정리된다.

- `docs/`
- `backend/`
- `mobile/`
- `ai/`
- `infrastructure/`
- `scripts/`

Codex가 새 폴더를 만들더라도 이 구조 밖으로 나가면 안 된다.

### 2.3 브랜치 원칙
문서상 브랜치 전략은 trunk-based + controlled release다.
실제 구현 작업은 기본적으로:

- `develop`에서 분기
- `feature/*` 또는 `bugfix/*` 사용
- `main` 직접 커밋 금지

### 2.4 테스트 원칙
작업이 끝나면 가능한 범위에서 아래 검증을 붙이는 것이 기본이다.

- unit test
- integration test
- API test
- AI validation test
- 필요 시 E2E test

---

## 3. Codex에게 일을 나누는 가장 좋은 방식

## 결론
**파트별 관리 + 작업별 실행**으로 가는 게 제일 낫다.

### 사람 관리 기준(상위 분류)
- AI
- Backend
- Front/Mobile
- Database/Data
- Operations/Infra
- Review/QA

### Codex 실행 기준(실제 태스크 단위)
- spec-check
- vertical feature slice
- cross-cutting concern
- review / cleanup
- test reinforcement

즉,

- “AI 파트 전체 구현” ❌
- “Backend 전체 구현” ❌
- “의류 분석 API의 validation layer 구현” ✅
- “recommendation 조회 endpoint의 contract test 추가” ✅

---

## 4. 추천 서브에이전트 구조

하나의 거대한 Codex 세션으로 전부 처리하지 말고, 역할을 아래처럼 나누는 게 좋다.

## 4.1 필수 6개 역할

### 1) Spec Guard Agent
역할:
- 관련 문서 먼저 읽기
- 문서 충돌/누락 체크
- 수정 가능한 범위와 금지 범위 정의
- 구현 전 체크리스트 작성

산출물:
- 관련 문서 목록
- 관련 entity / API / service ownership 요약
- spec gap 여부
- 구현 가능 여부 판정

이 에이전트는 코드를 거의 안 건드리고, **작업 허가서**를 만든다고 생각하면 된다.

### 2) Backend Agent
역할:
- controller / service / repository / validator / mapper 구현
- API contract 준수
- auth / error handling 반영
- AI 결과 수용 전 validation 반영

금지:
- undocumented endpoint 추가
- canonical field 변경
- mobile 편의용 undocumented response 추가

### 3) AI Agent
역할:
- prompt / inference pipeline / output normalization
- AI contract 준수
- hallucination prevention 규칙 반영
- backend validation에 전달할 출력 설계

금지:
- persistence 직접 수행
- fictional entity 생성
- undocumented attribute 생성

### 4) Database Agent
역할:
- canonical entity 기반 schema mapping
- migration / index / constraint 설계
- data flow 문서 기준 무결성 보장

금지:
- undocumented column 추가
- 다른 서비스 데이터 ownership 침범

### 5) Front/Mobile Agent
역할:
- screen / state / navigation / API binding 구현
- backend contract 소비
- UI 상태 관리 반영

금지:
- backend business logic 구현
- AI 직접 호출
- API 응답을 임의 확장해서 사용

### 6) Review/Test Agent
역할:
- diff 리뷰
- spec compliance 리뷰
- 테스트 보강
- lint / type / test 검증
- 회귀 위험 지적

이 에이전트는 구현보다 **마지막 방어선** 역할이다.

---

## 5. 추천 작업 흐름

## 5.1 큰 작업 1개를 바로 구현시키지 말 것
예를 들어 “recommendation 시스템 구현”을 바로 던지면 실패 확률이 높다.

대신 아래 순서로 간다.

### 1단계: Spec Guard가 선행
예시 지시문:

```text
Read docs/MASTER_INDEX.md and all relevant canonical/governance/feature docs for recommendation.
Do not change code.
Return:
1) relevant docs
2) owning service
3) canonical entities
4) related APIs
5) forbidden assumptions
6) missing spec gaps
```

### 2단계: 구현 단위 분해
Spec Guard 결과를 기반으로 일을 3~6개 서브태스크로 쪼갠다.

예:
- recommendation request DTO 구현
- recommendation service query flow 구현
- AI output validator 구현
- recommendation API contract test 추가
- mobile recommendation list screen binding

### 3단계: 파일 충돌 없는 것만 병렬 실행
예:
- backend DTO + service
- AI validator
- mobile mock binding
- test case 보강

이런 조합은 괜찮다.

반면 아래는 충돌 위험이 크다.
- 같은 DTO 파일을 여러 에이전트가 동시에 수정
- 같은 module index를 여러 에이전트가 동시에 수정
- 같은 migration 파일을 동시에 수정

### 4단계: Review Agent가 마지막 검토
최종 머지는 Review/Test Agent를 거쳐야 한다.

---

## 6. WearHouse에 맞는 Codex task 템플릿

아래 템플릿을 복붙해서 쓰면 된다.

## 6.1 템플릿 A — Spec Check

```text
[Task Type]
spec-check

[Goal]
<구현 전에 문서 기준으로 작업 가능 범위를 확정한다>

[Read First]
- docs/MASTER_INDEX.md
- docs/governance/ai_development_contract.md
- docs/governance/ai_code_generation_rules.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/entity_index.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md
- <관련 feature / backend / ai / mobile 문서>

[Instructions]
- Do not modify code.
- Identify the owning service.
- Identify the canonical entities involved.
- Identify affected endpoints.
- List exact constraints.
- Report missing or conflicting spec sections.
- If the spec is incomplete, block implementation.

[Done When]
- relevant docs are listed
- service ownership is identified
- entity/API scope is identified
- forbidden assumptions are listed
- implementation feasibility is clearly stated
```

## 6.2 템플릿 B — Backend Implementation

```text
[Task Type]
backend-implementation

[Goal]
<예: clothing analysis 결과 저장 전 validation layer 구현>

[Read First]
- docs/MASTER_INDEX.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md
- docs/canonical/api_error_codes.md
- docs/03_backend/backend_architecture.md
- docs/03_backend/error_handling.md
- docs/03_backend/service_modules.md
- <관련 feature/ai 문서>

[Allowed Changes]
- backend/src/**
- backend/test/**

[Do Not Change]
- mobile/**
- ai/**
- infrastructure/**
- undocumented fields/endpoints/enums

[Instructions]
- Follow controller -> service -> repository layering.
- Keep business logic in services.
- Validate AI outputs before persistence.
- Use only canonical fields.
- Use canonical error codes only.

[Done When]
- requested flow is implemented
- no undocumented API/schema behavior is introduced
- relevant tests are added or updated
- lint/type/test checks are run if available
```

## 6.3 템플릿 C — AI Implementation

```text
[Task Type]
ai-implementation

[Goal]
<예: recommendation output normalization + validator adapter 구현>

[Read First]
- docs/MASTER_INDEX.md
- docs/canonical/ai_contract.md
- docs/canonical/canonical_data_schema.md
- docs/04_ai/ai_system_spec.md
- docs/04_ai/recommendation_pipeline.md
- docs/04_ai/recommendation_contract.md
- docs/04_ai/model_usage_policy.md
- docs/10_ai_safety/ai_validation_pipeline.md
- docs/10_ai_safety/hallucination_prevention.md

[Allowed Changes]
- ai/**
- backend/src/** only if explicitly needed for interfaces
- tests/**

[Do Not Change]
- database schema
- mobile/**
- undocumented entity fields

[Instructions]
- AI is stateless.
- Do not persist anything.
- Do not invent clothing items or attributes.
- Produce outputs only within documented contracts.
- Reject invalid outputs instead of repairing by guessing.

[Done When]
- output format matches documented contract
- backend-facing validation path is clear
- hallucination-prevention behavior is covered by tests when possible
```

## 6.4 템플릿 D — Database Task

```text
[Task Type]
database-task

[Goal]
<예: recommendation 관련 canonical entity mapping 및 index 보강>

[Read First]
- docs/MASTER_INDEX.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/entity_index.md
- docs/canonical/service_spec.md
- docs/05_data/erd.md
- docs/05_data/storage_architecture.md
- docs/05_data/data_flow.md

[Allowed Changes]
- backend/src/repository/**
- migrations/**
- schema/**
- database-related tests

[Do Not Change]
- mobile/**
- ai/**
- undocumented columns/relations

[Instructions]
- Match canonical fields exactly.
- Preserve service ownership.
- Do not add undocumented columns.
- Explain indexes and constraints in relation to documented flows.

[Done When]
- mapping matches canonical schema
- migration is consistent with ownership
- integration coverage is added when feasible
```

## 6.5 템플릿 E — Front/Mobile Task

```text
[Task Type]
front-task

[Goal]
<예: recommendation list screen API binding 구현>

[Read First]
- docs/MASTER_INDEX.md
- docs/canonical/api_contract.md
- docs/06_mobile/app_architecture.md
- docs/06_mobile/screen_spec.md
- docs/06_mobile/state_management.md
- docs/06_mobile/navigation_structure.md
- docs/06_mobile/ui_component_guidelines.md
- <관련 feature 문서>

[Allowed Changes]
- mobile/src/**

[Do Not Change]
- backend/**
- ai/**
- infrastructure/**

[Instructions]
- Consume backend APIs exactly as documented.
- Do not add hidden business logic.
- Preserve documented error handling.
- Keep domain decisions on the backend.

[Done When]
- screen/state/API binding works against documented contract
- no API shape assumptions were invented
- UI state handles loading/error/empty states clearly
```

## 6.6 템플릿 F — Review / Compliance

```text
[Task Type]
review

[Goal]
<특정 브랜치/변경사항의 spec compliance와 회귀 위험 검토>

[Read First]
- docs/MASTER_INDEX.md
- relevant governance docs
- relevant canonical docs
- relevant feature/module docs

[Instructions]
- Do not implement new features.
- Review the diff only.
- Check schema drift, API drift, service boundary violations, AI safety violations, and test gaps.
- Be explicit about severity: blocker / major / minor.

[Done When]
- findings are grouped by severity
- each issue references the violated doc or rule
- final merge recommendation is clear
```

---

## 7. Codex에 해야 하는 설정 가이드

이 부분은 실제로 꽤 중요하다. Codex 공식 문서 기준으로는 `AGENTS.md`, `config.toml`, reasoning level, approval mode, sandbox mode를 제대로 잡는 것이 일관성의 핵심이다.

## 7.1 반드시 할 설정 1 — repo 루트의 `AGENTS.md`
이미 만든 `AGENTS.md`는 유지하고, 앞으로는 아래 원칙으로 관리한다.

운영 팁:
- 길이는 너무 비대하게 키우지 않는다.
- 반복 실수만 추가한다.
- 공통 규칙은 루트 `AGENTS.md`
- 더 세부 규칙이 필요하면 `backend/AGENTS.md`, `ai/AGENTS.md`처럼 하위 디렉터리에도 둘 수 있다.

Codex는 전역 `~/.codex/AGENTS.md`와 repo 안 `AGENTS.md`를 함께 읽고, 현재 작업 디렉터리에 가까운 파일이 더 강하게 적용된다.

## 7.2 반드시 할 설정 2 — 개인 전역 설정 `~/.codex/config.toml`
개인 기본값은 전역에 두고, 저장소 전용 설정은 repo 내부 `.codex/config.toml`로 분리하는 게 좋다.

추천 원칙:
- 전역: 네 개인 작업 습관
- repo: WearHouse 전용 정책

### 전역 예시
```toml
# ~/.codex/config.toml
model = "gpt-5.3-codex"
reasoning_effort = "medium"

[profiles.safe]
reasoning_effort = "medium"
approval_policy = "on-request"

[profiles.deep]
reasoning_effort = "high"
approval_policy = "on-request"
```

설정 이름이나 세부 키는 Codex 버전에 따라 달라질 수 있으니, 실제 설치 후 Codex가 생성하는 기본 config 구조를 먼저 확인하고 거기에 맞춰 추가하는 게 안전하다.

## 7.3 반드시 할 설정 3 — repo 전용 `.codex/config.toml`
WearHouse에는 아래 성향이 맞다.

### 추천값
- 기본 모델: Codex 계열 기본 모델
- reasoning: 기본 `medium`
- approval: 기본 `on-request`
- sandbox: 기본은 빡빡하게
- 위험한 명령은 항상 승인 후

### 추천 이유
- WearHouse는 문서 확인이 중요해서 reasoning을 너무 낮추면 spec drift가 생기기 쉽다.
- 반대로 항상 high로 두면 비용/속도 손해가 있다.
- 그래서 기본 medium, 복잡한 설계/디버깅만 high가 가장 무난하다.

### repo 설정 예시
```toml
# .codex/config.toml
reasoning_effort = "medium"
approval_policy = "on-request"

[project]
# 필요한 경우 repo-specific defaults 추가
```

## 7.4 approval mode 추천
초기에는 **절대 과하게 풀지 않는 것**이 좋다.

### 추천 순서
1. 시작: `on-request` 또는 default
2. 익숙해진 뒤, 안전한 repo에서만 더 완화
3. destructive command는 계속 수동 승인

WearHouse는 schema/API drift가 치명적이라, 초기부터 full-auto로 돌리는 건 추천하지 않는다.

## 7.5 sandbox mode 추천
기본은 제한적으로 두는 게 맞다.

추천:
- 처음엔 workspace 제한
- 필요한 디렉터리만 열어주기
- 외부 인터넷/시스템 접근은 필요할 때만 허용

특히 database migration, infra command, destructive shell command는 보수적으로 운영하는 편이 좋다.

## 7.6 reasoning level 추천
공식 가이드 기준으로 low / medium / high / extra high를 작업 난이도에 맞게 조절하는 게 좋다.

### WearHouse 권장 표
- Low: 작은 리네이밍, 테스트 수정, 주석/문서 수정
- Medium: 일반적인 feature subtask, DTO/validator/service 구현
- High: 복잡한 디버깅, cross-module 수정, AI validation 설계
- Extra High: 아주 긴 계획 수립, 대규모 구조 검토

기본값은 `medium`으로 두고, 어려운 일만 명시적으로 올리는 게 좋다.

## 7.7 Plan mode 사용 규칙
복잡한 작업은 바로 코딩시키지 말고 `/plan`부터 쓰는 게 좋다.

### `/plan`을 꼭 먼저 써야 하는 경우
- 여러 문서를 조합해야 할 때
- 여러 레이어를 동시에 건드릴 때
- spec gap 가능성이 있을 때
- 처음 구현하는 큰 기능일 때

### `/plan` 없이 바로 해도 되는 경우
- 이미 문서 범위가 명확한 작은 버그
- 파일 범위가 1~3개 수준인 수정
- 테스트 보강이나 리팩터링처럼 위험도가 낮은 작업

## 7.8 Skills 도입 시점
반복되는 작업은 skill로 뽑는 게 좋다.

추천 skill 후보:
- `spec-compliance-check`
- `backend-api-task`
- `ai-output-validation`
- `mobile-contract-binding`
- `release-review`

단, 초반에는 무리해서 많이 만들지 말고 **반복 실수가 2번 이상 난 작업만** skill로 올리는 게 낫다.

---

## 8. VS Code에서 추천하는 실제 운영 방식

## 8.1 일상 작업 루틴

### 루틴 A — 작은 구현
1. 관련 문서 열기
2. Codex에 task template으로 지시
3. diff 검토
4. test/lint/type 확인
5. Review Agent prompt로 1회 더 검토

### 루틴 B — 큰 기능
1. `/plan`
2. Spec Guard prompt
3. 서브태스크 분해
4. 파일 충돌 없는 것만 병렬 위임
5. 각 결과를 diff 단위로 합치기
6. 마지막에 review task 실행

## 8.2 병렬 작업 원칙
병렬성은 Codex 강점이지만, 아래처럼 통제해야 한다.

### 병렬로 돌리기 좋은 조합
- backend service 구현
- AI validator 구현
- mobile 화면 바인딩
- test 보강

### 동시에 돌리면 안 좋은 조합
- 같은 migration 파일 수정
- 같은 DTO 파일 수정
- 같은 module export/index 수정
- 같은 error code 집합 수정

---

## 9. 추천 프롬프트 세트

## 9.1 시작 프롬프트
```text
Read AGENTS.md first.
Then read docs/MASTER_INDEX.md and all directly relevant docs before doing anything.
Do not guess undocumented behavior.
If the spec is incomplete or conflicting, stop and report it instead of implementing.
```

## 9.2 구현 프롬프트
```text
Goal:
<목표>

Context:
<관련 파일/폴더>
<관련 docs>

Constraints:
- Follow AGENTS.md.
- Follow canonical schema and canonical API contract exactly.
- Do not invent fields/endpoints/entities.
- Keep changes limited to <경로>.

Done when:
- <완료조건>
- relevant tests updated
- lint/type/test run if available
```

## 9.3 리뷰 프롬프트
```text
Review the current diff only.
Check:
1. canonical schema drift
2. API contract drift
3. service boundary violations
4. AI safety violations
5. missing tests
6. risky assumptions

Return findings grouped as blocker / major / minor.
```

---

## 10. WearHouse용 추천 시작 순서

지금 이 프로젝트에서 가장 좋은 출발 순서는 아래다.

### 1단계
루트 `AGENTS.md` 확정

### 2단계
하위 레이어별 `AGENTS.md` 추가
추천:
- `backend/AGENTS.md`
- `ai/AGENTS.md`
- `mobile/AGENTS.md`
- `infrastructure/AGENTS.md`

### 3단계
`.codex/config.toml` 추가
- approval 보수적으로
- reasoning 기본 medium

### 4단계
첫 작업은 구현이 아니라 Spec Guard로 시작
추천 첫 작업:
- recommendation feature spec map 작성
- closet upload spec map 작성
- clothing analysis spec map 작성

### 5단계
그 다음에 vertical slice 구현
추천:
- closet upload validation
- clothing analysis input/output validation
- recommendation read endpoint

---

## 11. 내가 추천하는 실제 운영안

### 제일 안전한 운영안
- 메인 세션: Spec Guard / 리뷰
- 구현 세션: Backend / AI / Front 개별 태스크
- 마지막 세션: Review/Test

### 제일 생산성 좋은 운영안
- 루트 AGENTS + 하위 AGENTS 적용
- repo config 적용
- 복잡한 건 `/plan`
- 파일 안 겹치게 병렬 2~4개 작업
- 마지막 diff review 고정

### 피해야 할 운영안
- “추천 시스템 전체 만들어” 같은 대형 프롬프트
- 문서 안 읽고 바로 구현
- approval을 처음부터 과도하게 해제
- main 기준으로 직접 작업
- 여러 에이전트가 같은 파일을 동시에 수정

---

## 12. 최종 요약

WearHouse에서 Codex를 잘 쓰는 핵심은 딱 다섯 가지다.

1. **문서 먼저**
2. **작업은 작게**
3. **병렬은 파일 안 겹치게**
4. **검증 조건을 항상 붙이기**
5. **AGENTS.md + config를 repo에 맞게 고정하기**

이 방식이면 Codex를 “자동 코더”가 아니라,
**스펙에 종속된 안정적인 구현 에이전트 팀**처럼 쓸 수 있다.

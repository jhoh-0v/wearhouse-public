# Codex Handoff: Infrastructure for Marketplace, Community, and Recommendation Updates

## Purpose

이 문서는 인프라 담당자가 본인 Codex 세션에 첨부해서 WearHouse PR #4의 배포 영향을 검토하기 위한 인수인계서다.

범위는 다음 변경사항이다.

- 커뮤니티 해시태그 및 좋아요
- 커뮤니티 최신/인기 정렬
- 중고거래 사진 등록
- 마켓 상품 이미지 표시
- 옷장 판매 상태 파생 표시
- 판매 중, 예약 중, 판매 완료 등 사용 불가능한 옷의 추천 제외
- AI 스타일 태그 vocabulary 10개 정렬

인프라 작업자는 secret 값을 문서, 로그, PR 코멘트, 터미널 출력에 기록하지 않는다.

## Current Branch and PR

기준 브랜치:

```text
codex/marketplace-community-updates
```

PR:

```text
https://github.com/jhoh-0v/wearhouse/pull/4
```

배포 검토는 이 PR 브랜치 또는 PR 병합 후 최신 `main` 기준으로 진행한다.

## Authoritative Docs

작업 전 우선 확인할 문서:

- `docs/MASTER_INDEX.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/08_operations/deployment.md`
- `docs/08_operations/environment_setup.md`
- `docs/08_operations/monitoring.md`
- `docs/08_operations/logging_strategy.md`
- `docs/08_operations/incident_response.md`
- `docs/07_features/marketplace_feature.md`
- `docs/07_features/community_feature.md`
- `docs/07_features/recommendation_feature.md`

## Deployment Impact Summary

이번 PR은 백엔드 런타임, DB 마이그레이션, 모바일 API 사용면에 영향이 있다.

새 인프라 컴포넌트는 없다.
새 필수 환경변수도 없다.

다만 기존 인프라가 다음을 정상 지원해야 한다.

- PostgreSQL Flyway migration
- multipart image upload
- backend-managed media storage
- stable media URL serving or signed media URL serving
- backend API deployment and smoke validation
- recommendation API가 `marketplace_items`를 읽을 수 있는 DB schema

## Database Migration

새 마이그레이션:

```text
database/migrations/V15__community_hashtags_and_likes.sql
```

변경 내용:

- `posts.hashtags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]` 추가
- `post_likes` 테이블 생성
- `post_likes.post_id -> posts.id`
- `post_likes.user_id -> users.id`
- `(post_id, user_id)` unique constraint
- 좋아요 조회용 index 추가

운영 메모:

- 마이그레이션은 additive change다.
- 기존 `posts` row에는 `hashtags = []` 기본값이 적용된다.
- `post_likes`는 새 테이블이므로 기존 데이터 backfill은 필요 없다.
- application code는 V15가 적용된 schema를 기대한다.
- staging에서 Flyway validation과 migration 적용 여부를 먼저 확인한다.

배포 순서 권장:

```text
1. staging DB 백업 또는 snapshot 확인
2. 새 backend artifact 배포
3. backend startup 중 Flyway V15 적용 확인
4. community like / hashtag smoke
5. marketplace upload smoke
6. recommendation generate smoke
```

현재 프로젝트는 backend startup 시 Flyway가 migration을 적용한다.
운영 환경에서 migration을 별도 job으로 실행하는 경우에도 V15가 application rollout 전에 적용되어야 한다.

## New or Changed API Surface

### Community

새 API:

```http
POST /posts/{post_id}/like
DELETE /posts/{post_id}/like
```

변경 API:

```http
GET /posts?sort=latest
GET /posts?sort=popular
POST /posts
PATCH /posts/{post_id}
GET /posts
GET /posts/{post_id}
```

응답에 포함되는 transport-only interaction fields:

```text
like_count
liked_by_me
```

`Post` canonical field 추가:

```text
hashtags
```

인프라 확인 포인트:

- API gateway, WAF, reverse proxy가 `POST`와 `DELETE` like endpoint를 차단하지 않아야 한다.
- `DELETE /posts/{post_id}/like`가 라우팅/메서드 정책에서 허용되어야 한다.
- `GET /posts?sort=popular` query parameter가 정상 전달되어야 한다.

### Marketplace

새 API:

```http
POST /marketplace/items/upload
Content-Type: multipart/form-data
```

요청은 이미지 파일과 판매글 필드를 함께 보낸다.

처리 방식:

1. backend가 기존 Closet upload workflow를 호출한다.
2. Media Service가 이미지를 저장한다.
3. `ClothingItem`이 생성된다.
4. `MarketplaceItem`이 `draft` 상태로 생성된다.

인프라 확인 포인트:

- API gateway/proxy의 multipart body size limit이 Media Core v1 기준과 맞아야 한다.
- 현재 문서 기준 이미지 최대 크기는 `10 MB`다.
- backend runtime에서 media storage client가 정상 동작해야 한다.
- local-only media path를 staging/prod readiness 근거로 보면 안 된다.
- `MarketplaceItem.image_url`은 DB column이 아니라 응답에서 파생된 값이다.

### Recommendation

변경 동작:

- 추천 생성 전에 backend가 `MarketplaceItem.status != removed`인 마켓 상품에 연결된 옷을 후보에서 제외한다.
- 제외되는 상태는 `draft`, `active`, `reserved`, `sold`다.
- `removed`는 추천 제외 사유가 아니다.

인프라 확인 포인트:

- DB migration과 marketplace schema가 누락되면 추천 생성이 실패할 수 있다.
- Recommendation Service가 추가 인프라 서비스에 의존하지는 않는다.
- DB read load가 약간 늘 수 있지만 현재는 추가 capacity planning 대상은 아니다.

## Environment Variables

이번 PR에서 새 필수 환경변수는 없다.

기존 관련 환경은 그대로 유지한다.

Media/upload 관련:

- object storage provider credentials
- media bucket/container configuration
- backend public media serving base settings, if configured

AI/recommendation 관련:

- `OPENAI_API_KEY`
- `RECOMMENDATION_AI_PROVIDER`
- `OPENAI_MODEL`
- `OPENAI_BASE_URL`

Weather/virtual try-on 관련 환경은 이번 PR에서 새로 추가되지 않았다.

주의:

- `.env.local`은 local development 전용이다.
- staging/prod는 secret manager 또는 배포 환경변수 주입 경로를 사용한다.
- secret 값을 handoff 문서나 PR에 적지 않는다.

## Storage and Upload Requirements

마켓 사진 등록은 기존 closet upload/media path를 재사용한다.

운영 환경에서 확인해야 할 것:

- `POST /marketplace/items/upload` multipart request가 backend까지 도달한다.
- 이미지 파일 type validation이 proxy 단계에서 깨지지 않는다.
- object storage write permission이 있다.
- 생성된 이미지 URL이 모바일에서 렌더링 가능하다.
- backend-relative media URL 또는 signed URL 정책이 기존 Media Core v1과 일치한다.

실패 시 주로 보일 수 있는 error code:

- `MEDIA_INVALID_TYPE`
- `MEDIA_UPLOAD_FAILED`
- `CLOTHING_ITEM_INVALID_METADATA`
- `MARKETPLACE_INVALID_CLOTHING_ITEM`
- `SERVICE_UNAVAILABLE`

## Observability Notes

추가로 보면 좋은 로그/메트릭:

- `POST /marketplace/items/upload` latency, status code, payload rejection count
- media upload failure count
- `POST /posts/{post_id}/like` and `DELETE /posts/{post_id}/like` error rate
- `GET /posts?sort=popular` latency
- `POST /recommendations/generate` error rate
- `RECOMMENDATION_ITEM_REFERENCE_INVALID`
- `RECOMMENDATION_GENERATION_FAILED`
- DB migration success/failure

로그 금지:

- raw image binary
- signed URL credential material
- API keys
- provider credentials
- full Authorization header

## Staging Smoke Checklist

배포 후 staging에서 최소 확인:

1. Backend health
   - backend process starts
   - Flyway validates 15 migrations
   - V15 migration is applied

2. Auth
   - signup
   - login
   - authenticated API request

3. Community
   - create post with hashtags
   - list posts with `sort=latest`
   - list posts with `sort=popular`
   - like a post
   - unlike a post

4. Marketplace upload
   - create listing from existing closet item
   - create listing from uploaded photo
   - uploaded listing returns `image_url`
   - listing image renders in mobile

5. Closet availability
   - closet item linked to `draft` listing shows unavailable/selling state
   - `sold` listing is reflected as sold in closet UI
   - `removed` listing no longer marks the closet item unavailable

6. Recommendation
   - generate recommendation with ordinary closet items
   - confirm item linked to non-removed marketplace listing is not returned
   - confirm removed listing does not block recommendation

7. Regression
   - profile screen loads
   - marketplace list/detail loads
   - community list/detail loads

## Rollback Notes

Application rollback:

- Rolling back backend code after V15 migration should be low risk because V15 is additive.
- Older code should ignore `posts.hashtags` and `post_likes` if it does not query those fields.

Database rollback:

- Do not drop `post_likes` or `posts.hashtags` in production rollback unless a deliberate data rollback plan exists.
- Dropping `post_likes` loses user interaction data.
- Prefer application rollback first.

Feature-level mitigation:

- If marketplace photo upload fails in staging/prod, keep existing closet-item based marketplace creation available.
- If community likes fail, disable or hide the client action while preserving post read flows.
- If recommendation availability filtering causes failures, inspect marketplace schema/migration state before changing recommendation logic.

## CI and Validation Commands

The PR was validated locally with:

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat test

cd C:\WearHouse-Project\mobile
npx tsc --noEmit

cd C:\WearHouse-Project
python -m pytest ai/tests/test_representative_clothing_analysis.py ai/tests/test_precision_clothing_analysis.py
python -m pytest ai/tests/test_train_preference_weights.py ai/tests/test_train_outfit_compatibility_weights.py ai/tests/test_evaluate_recommendation_scenarios.py ai/tests/test_evaluate_recommendation_robustness.py
```

인프라 담당자는 staging 배포 파이프라인에서 최소 backend test/build와 migration 검증을 확인한다.

## Codex Start Prompt

인프라 담당 Codex에 다음처럼 시작시키면 된다.

```text
WearHouse 인프라 작업을 이어간다. 첨부한 `codex_handoff_infra_marketplace_community_recommendation.md`를 기준으로 PR #4의 배포 영향을 검토하라.

중요 원칙:
- secret 값은 절대 출력하거나 문서화하지 않는다.
- staging/prod는 `.env.local`에 의존하지 않는다.
- V15 Flyway migration 적용 여부를 확인한다.
- multipart upload와 media storage runtime이 `POST /marketplace/items/upload`에서 정상 동작해야 한다.
- `DELETE /posts/{post_id}/like`와 `GET /posts?sort=popular`가 gateway/proxy에서 정상 라우팅되는지 확인한다.

우선순위:
1. staging DB migration plan과 rollback note를 확인한다.
2. backend deployment artifact에 V15 migration이 포함되는지 확인한다.
3. object storage/media upload path를 marketplace upload까지 smoke한다.
4. community like endpoints와 recommendation generate를 smoke한다.
5. 필요한 operations 문서나 deployment checklist를 업데이트한다.
```

## Do Not Do

- secret 값을 문서나 로그에 남기지 않는다.
- production/staging에서 local `.env.local`을 사용하지 않는다.
- production/staging에서 developer desktop media path를 사용하지 않는다.
- local file media storage를 release candidate readiness 근거로 사용하지 않는다.
- `ClothingItem.status` 같은 비문서 DB column을 추가하지 않는다.
- marketplace image를 별도 DB column으로 추가하지 않는다.
- `post_likes`를 cache-only feature로 취급하지 않는다. 좋아요는 DB persistence가 필요하다.

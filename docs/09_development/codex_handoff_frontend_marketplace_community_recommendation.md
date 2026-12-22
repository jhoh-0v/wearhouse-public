# Codex Handoff: Frontend Marketplace, Community, and Recommendation Updates

## Purpose

이 문서는 프론트엔드 담당자가 본인 Codex 세션에 첨부해서 WearHouse 모바일 UI/UX 작업을 이어가기 위한 인수인계서다.

범위는 다음 변경사항이다.

- 중고거래 사진 등록 및 옷장 연동
- 옷장 판매 상태 표시
- 판매 중, 예약 중, 판매 완료 등 사용 불가능한 옷의 추천 제외
- 커뮤니티 해시태그, 좋아요, 최신/인기 정렬
- 프로필 화면의 미지원 카드 제거
- 추천/태깅 스타일 vocabulary 정렬
- 옷장 색상 입력을 자유 텍스트가 아닌 스와치 기반 v1 palette로 정렬

프론트엔드는 백엔드 API 계약을 그대로 소비해야 하며, AI API를 직접 호출하면 안 된다.

## Current Branch and PR

기준 브랜치:

```text
codex/marketplace-community-updates
```

PR:

```text
https://github.com/jhoh-0v/wearhouse/pull/4
```

프론트 담당자는 이 PR 브랜치 기준으로 확인하거나, PR이 `main`에 병합된 뒤 최신 `main`에서 이어가면 된다.

## Authoritative Docs

작업 전 우선 확인할 문서:

- `docs/MASTER_INDEX.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/06_mobile/screen_spec.md`
- `docs/07_features/marketplace_feature.md`
- `docs/07_features/community_feature.md`
- `docs/07_features/recommendation_feature.md`
- `docs/04_ai/clothing_metadata_schema.md`
- `docs/04_ai/recommendation_contract.md`
- `docs/04_ai/recommendation_pipeline.md`

중요 원칙:

- 모바일은 백엔드 API만 호출한다.
- 모바일은 AI provider를 직접 호출하지 않는다.
- 모바일은 `ClothingItem.status` 같은 비문서 필드를 만들거나 가정하지 않는다.
- 판매 상태는 `MarketplaceItem.status`에서 파생해 표시한다.
- 추천 제외 로직의 최종 책임은 백엔드에 있다.

## Backend Contract Summary

### Marketplace Photo Upload

새 API:

```http
POST /marketplace/items/upload
Content-Type: multipart/form-data
Authorization: Bearer <access_token>
```

요청 필드:

- `image`: file, required
- `title`: string, required
- `description`: string, optional
- `price`: decimal, required
- `currency`: string, required, 기본 UI 값은 `KRW`
- `condition`: `new | like_new | good | fair | worn`
- `category`: optional ClothingCategory
- `season`: optional Season

처리 방식:

1. 백엔드가 Closet Upload Core v1 흐름으로 `ClothingItem`을 먼저 생성한다.
2. 생성된 `ClothingItem.id`를 참조하는 `MarketplaceItem`을 `draft` 상태로 생성한다.
3. 응답의 `image_url`은 `ClothingItem.image_url`에서 파생된 transport-only 필드다.

주의:

- `MarketplaceItem`은 의류 메타데이터를 복제하지 않는다.
- `ClothingItem`에는 판매 상태 필드를 추가하지 않는다.
- 사진 등록은 사실상 "옷장 등록 + 판매글 등록" 흐름이다.

### Marketplace Image Display

`MarketplaceItem` 응답에는 다음 transport-only 필드가 포함된다.

```ts
image_url: string | null
```

프론트는 리스트/상세 화면에서 이 값을 이미지로 렌더링할 수 있다.
백엔드 상대 경로가 올 수 있으므로 기존 `resolveBackendMediaUrl`를 사용한다.

### Closet Derived Availability State

옷장 화면은 사용자 본인의 마켓 상품 목록을 함께 조회해 상태를 파생한다.

표시 기준:

- `draft` → `판매 준비`
- `active` → `판매 중`
- `reserved` → `예약 중`
- `sold` → `판매 완료`
- `removed` → 표시하지 않음

중요:

- 이 상태는 `ClothingItem` 필드가 아니다.
- `MarketplaceItem.status`에서만 파생한다.
- 프론트가 별도 저장소나 로컬 상태로 판매 상태를 영속화하면 안 된다.

### Recommendation Availability

백엔드는 추천 생성 전에 다음 상태의 마켓 상품에 연결된 옷을 추천 후보에서 자동 제외한다.

- `draft`
- `active`
- `reserved`
- `sold`

`removed` 상태의 마켓 상품은 추천 제외 사유가 아니다.

프론트 지침:

- 판매 중/예약 중/판매 완료 옷을 `excluded_item_ids`로 직접 넣을 필요는 없다.
- `excluded_item_ids`는 사용자가 "이번 추천에서 제외할 옷"으로 직접 고른 추가 제외 항목에만 사용한다.
- 추천 화면에는 필요하면 "판매 중이거나 판매 완료된 옷은 추천에서 제외돼요." 정도의 안내만 표시한다.

### Community Hashtags, Likes, Sort

`Post` 응답에 다음 필드가 포함된다.

```ts
hashtags: string[];
comment_count: number;
like_count: number;
liked_by_me: boolean;
```

`comment_count`는 `Comment` 레코드에서 파생되는 transport-only 값이다.
피드/상세의 댓글 수 표시는 이 값을 사용하고, 실제 댓글 목록은
`GET /posts/{post_id}/comments`로 조회한다.

게시글 생성/수정 요청은 `hashtags`를 받을 수 있다.

```json
{
  "content": "오늘의 룩",
  "hashtags": ["daily", "minimal"],
  "visibility": "public"
}
```

백엔드 정규화:

- 앞의 `#`는 제거된다.
- 공백은 trim된다.
- 중복 태그는 제거된다.
- 빈 태그는 거절된다.

피드 정렬:

```http
GET /posts?sort=latest
GET /posts?sort=popular
```

- `latest`: 최신순
- `popular`: 좋아요 수 내림차순, 이후 최신순

좋아요 API:

```http
POST /posts/{post_id}/like
DELETE /posts/{post_id}/like
```

응답:

```json
{
  "data": {
    "post_id": "UUID",
    "like_count": 1,
    "liked_by_me": true
  }
}
```

프론트는 낙관적 업데이트를 사용할 수 있지만, 실패 시 이전 상태로 롤백해야 한다.

### Style Vocabulary

현재 v1 스타일 태그 vocabulary는 다음 10개로 고정되어 있다.

```text
casual
minimal
formal
business
classic
street
sporty
outdoor
vintage
date
```

최근 누락되어 있던 4개:

```text
business
classic
outdoor
date
```

프론트 preferred style 선택지도 이 10개와 맞춰야 한다.

권장 한글 라벨:

- `casual`: 캐주얼
- `minimal`: 미니멀
- `formal`: 포멀
- `business`: 비즈니스
- `classic`: 클래식
- `street`: 스트릿
- `sporty`: 스포티
- `outdoor`: 아웃도어
- `vintage`: 빈티지
- `date`: 데이트

### Clothing Color Palette

`ClothingItem.color`는 canonical schema상 string이지만, 현재 v1 UI/AI 흐름에서는 아래 controlled palette 값만 사용한다.
프론트는 한국어 라벨과 스와치를 보여주되, API에는 lowercase English 값을 보낸다.

| API value | UI label |
| --- | --- |
| `white` | 화이트 |
| `ivory` | 아이보리 |
| `gray` | 그레이 |
| `charcoal` | 차콜 |
| `black` | 블랙 |
| `light_pink` | 라이트 핑크 |
| `pink` | 핑크 |
| `rose` | 로즈 |
| `mauve` | 모브 |
| `peach` | 피치 |
| `coral` | 코랄 |
| `light_blue` | 라이트 블루 |
| `blue` | 블루 |
| `navy` | 네이비 |
| `beige` | 베이지 |
| `brown` | 브라운 |
| `mint` | 민트 |
| `green` | 그린 |
| `khaki` | 카키 |
| `red` | 레드 |
| `burgundy` | 버건디 |
| `yellow` | 옐로우 |
| `purple` | 퍼플 |
| `orange` | 오렌지 |
| `silver` | 실버 |
| `gold` | 골드 |

구현 지침:

- 수동 옷 추가와 옷 상세 수정 화면에서는 자유 입력 대신 색상 chip/swatch selector를 사용한다.
- 의미 있는 색상이 여러 개 있는 옷은 별도 `multicolor` 값 없이 여러 색상 chip을 선택하고, API에는 쉼표로 이어진 normalized `color` 문자열을 보낸다.
- AI 자동 태깅 결과가 틀렸을 때도 사용자는 이 palette 안에서 수정한다.
- `color_label`, `color_hex`, `display_color` 같은 새 API field나 persistent field는 만들지 않는다.
- 옷장 카드, 추천 제외 목록, 가상피팅 선택 목록 등 표시 영역에서는 `getClothingColorLabel` 같은 presentation mapping을 사용해 한국어로 보여준다.

## Current Mobile Implementation

이미 반영된 주요 파일:

- `mobile/src/services/types.ts`
- `mobile/src/services/api.ts`
- `mobile/app/(tabs)/closet.tsx`
- `mobile/app/(tabs)/community.tsx`
- `mobile/app/(tabs)/marketplace.tsx`
- `mobile/app/(tabs)/profile.tsx`
- `mobile/app/marketplace-create.tsx`
- `mobile/app/marketplace/[id].tsx`
- `mobile/app/post-create.tsx`
- `mobile/app/post/[id].tsx`
- `mobile/src/state/style-preference.ts`

현재 구현 상태:

- 커뮤니티 피드에서 실제 해시태그 표시
- 커뮤니티 피드 최신/인기 정렬
- 커뮤니티 피드/상세 좋아요 및 좋아요 취소
- 게시글 작성 시 해시태그 입력
- 마켓 등록 화면에서 `옷장에서 선택` / `사진으로 등록` 모드 제공
- 마켓 리스트/상세에서 `image_url` 렌더링
- 옷장 화면에서 파생 판매 상태 배지 표시
- 프로필 화면에서 미지원 스타일 점수/스마트 큐레이션 카드 제거

## Frontend Follow-Up Checklist

프론트 담당자가 이어서 확인하거나 다듬을 항목:

1. 마켓 사진 등록 UX
   - 사진 선택 전/후 상태가 기존 UI 컨셉과 맞는지 확인한다.
   - iOS/Android 실제 이미지 피커 권한 문구와 실패 상태를 확인한다.
   - 등록 성공 후 이동 경로가 자연스러운지 확인한다.

2. 옷장 판매 상태 표시
   - `판매 준비`, `판매 중`, `예약 중`, `판매 완료` 배지가 작은 화면에서 이미지/텍스트를 가리지 않는지 확인한다.
   - `removed` 상태는 배지를 표시하지 않는다.
   - 필터나 정렬이 추가되더라도 이 상태를 `ClothingItem` 필드처럼 취급하지 않는다.

3. 추천 화면
   - 추천 요청에서 판매 중/완료 옷을 프론트가 억지로 계산해 제외하지 않는다.
   - 사용자가 직접 제외한 옷만 `excluded_item_ids`에 넣는다.
   - 추천 결과가 적거나 실패할 때 "판매 중인 옷은 추천에서 제외됩니다" 같은 안내가 필요한지 UX 관점에서 검토한다.

4. 커뮤니티
   - 좋아요 버튼 접근성 라벨이 유지되는지 확인한다.
   - `liked_by_me`에 따라 아이콘 상태와 색상이 정확히 바뀌는지 확인한다.
   - 해시태그 입력에서 `#`를 사용자가 넣어도 UX가 어색하지 않게 처리한다.
   - `popular` 정렬 선택 상태가 시각적으로 명확해야 한다.

5. 프로필
   - 스타일 점수, 스타일 분석, 스마트 큐레이션, 활동 지표 카드는 다시 추가하지 않는다.
   - 해당 필드가 canonical API에 없기 때문에 프론트에서 가짜 데이터를 만들면 안 된다.

6. 스타일 선택
   - preferred style 선택 UI가 10개 vocabulary와 일치하는지 확인한다.
   - 사용자 표시 문구는 한글이어도 API 값은 영어 canonical vocabulary를 보낸다.

## UX Copy Guidance

권장 한국어 문구:

- 마켓 등록 방식: `옷장에서 선택`, `사진으로 등록`
- 사진 선택: `판매할 옷 사진 선택`
- 옷장 배지: `판매 준비`, `판매 중`, `예약 중`, `판매 완료`
- 추천 안내: `판매 중이거나 판매 완료된 옷은 추천에서 제외돼요.`
- 해시태그 입력: `해시태그 예: 데일리 미니멀`
- 인기 정렬: `인기`
- 좋아요 실패: `좋아요를 반영하지 못했습니다. 다시 시도해 주세요.`

## Error Handling Notes

주요 에러 매핑:

- `INVALID_REQUEST`: 입력값 누락, 잘못된 정렬 값, 중복/빈 해시태그 등
- `MARKETPLACE_INVALID_CLOTHING_ITEM`: 판매글에 연결할 옷이 유효하지 않음
- `MEDIA_INVALID_TYPE`: 지원하지 않는 이미지 형식
- `MEDIA_UPLOAD_FAILED`: 이미지 업로드 실패
- `CLOTHING_ITEM_INVALID_METADATA`: 사진 분석 또는 필수 의류 메타데이터 검증 실패
- `RECOMMENDATION_ITEM_REFERENCE_INVALID`: 추천 결과가 사용할 수 없는 옷을 참조함
- `RECOMMENDATION_GENERATION_FAILED`: 추천 생성 실패

프론트는 raw error message보다 `error.code` 기준으로 사용자 메시지를 매핑하는 것이 좋다.

## Validation Already Run

다음 검증이 통과된 상태다.

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat test

cd C:\WearHouse-Project\mobile
npx tsc --noEmit

cd C:\WearHouse-Project
python -m pytest ai/tests/test_representative_clothing_analysis.py ai/tests/test_precision_clothing_analysis.py
python -m pytest ai/tests/test_train_preference_weights.py ai/tests/test_train_outfit_compatibility_weights.py ai/tests/test_evaluate_recommendation_scenarios.py ai/tests/test_evaluate_recommendation_robustness.py
```

브라우저 스모크 확인:

- 회원가입 후 프로필 진입
- 커뮤니티 글 생성
- 해시태그 표시
- 좋아요/좋아요 취소 상태 반영
- 인기 정렬 선택
- 마켓 사진 등록 모드 전환
- 옷장 화면 진입

## Recommended Frontend Validation

프론트 담당자는 변경 후 최소 다음을 실행한다.

```powershell
cd C:\WearHouse-Project\mobile
npx tsc --noEmit
npm run lint
```

브라우저 또는 기기 스모크:

- iPhone 13 mini 크기에서 로그인/회원가입
- 옷장 빈 상태 및 옷장 아이템 카드
- 판매 상태 배지 4종
- 마켓 사진 등록
- 커뮤니티 최신/인기 정렬
- 커뮤니티 좋아요/취소
- 게시글 해시태그 생성/표시
- 추천 생성 실패/성공 상태

## Codex Start Prompt

프론트 담당 Codex에 다음처럼 시작시키면 된다.

```text
WearHouse 프론트 작업을 이어간다. 첨부한 `codex_handoff_frontend_marketplace_community_recommendation.md`를 기준으로 모바일 UI/UX를 검토하고 필요한 보완을 구현하라.

중요 원칙:
- 모바일은 백엔드 API만 호출한다.
- AI provider를 직접 호출하지 않는다.
- `ClothingItem.status`를 만들거나 가정하지 않는다.
- 옷장 판매 상태는 `MarketplaceItem.status`에서 파생해 표시한다.
- 추천에서 판매 중/예약 중/판매 완료 옷을 제외하는 최종 로직은 백엔드가 담당한다.
- 기존 WearHouse UI 컨셉과 한글 문구를 유지한다.

우선순위:
1. 마켓 사진 등록 UI/UX와 이미지 피커 상태를 점검한다.
2. 옷장 판매 상태 배지가 작은 화면에서 안정적으로 보이는지 확인한다.
3. 커뮤니티 좋아요/해시태그/인기 정렬 UX를 다듬는다.
4. 추천 화면에서 판매 상태 자동 제외 안내가 필요한지 검토한다.
5. 변경 후 `npx tsc --noEmit`과 `npm run lint`를 실행한다.
```

## Do Not Do

- `User`에 preferred style 필드를 추가하지 않는다.
- `ClothingItem`에 status, sale_status, availability 같은 필드를 추가하지 않는다.
- 커뮤니티 좋아요 수를 클라이언트 전용 저장소에 영속화하지 않는다.
- 마켓 상품에 의류 메타데이터를 복제하지 않는다.
- 판매 완료 옷을 추천에서 프론트만으로 숨기고 백엔드 검증을 생략하지 않는다.
- 프로필에 canonical API에 없는 스타일 점수/분석/활동 카드를 다시 만들지 않는다.
- OpenAI, Gemini, 기타 AI API를 모바일에서 직접 호출하지 않는다.

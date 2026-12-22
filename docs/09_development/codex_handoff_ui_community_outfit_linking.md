# UI Developer Handoff: Community Outfit Linking

작성일: 2026-06-02

이 문서는 UI 화면 구현자가 Codex에 첨부해 사용할 수 있도록, 이번 백엔드/API/모바일 서비스 계층 변경사항을 정리한다.

이번 작업은 화면 UI를 변경하지 않았다. UI 개발자는 아래 서비스 함수와 응답 필드를 사용해 화면을 연결하면 된다.

---

# 구현 완료 범위

## 1. 코디 삭제

모바일 서비스 함수:

```ts
deleteOutfit(accessToken, outfitId)
```

API:

```http
DELETE /outfits/{outfit_id}
```

응답:

```json
{
  "data": {
    "deleted": true,
    "id": "UUID"
  }
}
```

주의:

- 게시글이나 추천 기록에서 참조 중인 코디는 삭제되지 않는다.
- 이 경우 `OUTFIT_IN_USE`가 내려온다.
- UI는 "게시글이나 추천 기록에서 사용 중인 코디는 삭제할 수 없습니다." 계열 메시지를 보여주면 된다.

---

## 2. 내 피드

기존 게시글 목록 API에 `author_user_id` 파라미터를 사용할 수 있다.

모바일 서비스 함수:

```ts
getPosts(accessToken, {
  page,
  page_size,
  author_user_id: myUserId,
  sort: 'latest'
})
```

API:

```http
GET /posts?author_user_id={user_id}
```

주의:

- 내 피드는 현재 로그인 사용자의 `User.id`를 `author_user_id`에 넣어서 조회한다.
- 공개/비공개 visibility 규칙은 백엔드가 처리한다.

---

## 3. 내 코디를 게시글로 공유하기

게시글 생성 요청에 `outfit_id`를 넣으면 된다.

모바일 서비스 함수:

```ts
createPost(accessToken, {
  title,
  content,
  outfit_id,
  clothing_item_ids,
  media_asset_ids,
  hashtags,
  visibility: 'public'
})
```

API:

```http
POST /posts
PATCH /posts/{post_id}
```

백엔드 검증:

- `outfit_id`는 작성자 본인의 코디여야 한다.
- `clothing_item_ids`는 작성자 본인의 옷장 아이템이어야 한다.
- 다른 사용자의 코디나 옷 ID를 보내면 `OUTFIT_ACCESS_DENIED` 또는 `CLOTHING_ITEM_ACCESS_DENIED`가 내려온다.

---

## 4. 내가 직접 한 코디를 게시글에 올리기

저장된 코디가 없고 사용자가 직접 옷을 고른 경우, `clothing_item_ids`만 넣어 게시글을 생성하면 된다.

예시:

```ts
createPost(accessToken, {
  title: '오늘의 코디',
  content: '직접 조합한 코디',
  clothing_item_ids: [topId, bottomId, shoesId],
  hashtags: ['dailylook'],
  visibility: 'public'
})
```

주의:

- UI에서 옷장 아이템 선택기를 열어 사용자의 `ClothingItem.id` 목록을 구성한다.
- 백엔드는 해당 ID들이 모두 작성자 소유인지 검증한다.
- 게시글 응답은 옷 상세 객체를 포함하지 않고 ID 목록만 포함한다. 필요한 이미지는 옷장 API나 기존 클라이언트 캐시에서 매핑한다.

---

## 5. 다른 사람 게시글 스타일로 내 옷장 추천받기

새 모바일 서비스 함수:

```ts
generateRecommendationFromPost(accessToken, {
  source_post_id,
  occasion,
  weather_condition,
  temperature_celsius,
  preferred_style,
  excluded_item_ids
})
```

API:

```http
POST /recommendations/from-post
```

핵심 동작:

- `source_post_id`는 공개 게시글이거나 내가 볼 수 있는 내 비공개 게시글이어야 한다.
- 소스 게시글의 해시태그, 본문, 연결된 옷 태그는 스타일 참고용으로만 사용된다.
- 추천 결과 `recommended_item_ids`에는 항상 로그인 사용자의 사용 가능한 옷장 아이템만 들어간다.
- 판매중/판매완료 등 non-removed 마켓 등록 옷은 추천 후보에서 자동 제외된다.

응답은 기존 추천과 같은 `Recommendation` 타입이다.

```ts
type Recommendation = {
  id: string;
  context: {
    source_post_id: string | null;
    source_outfit_id: string | null;
  };
  recommended_item_ids: string[];
}
```

---

## 6. 게시글 북마크 저장/해제

새 모바일 서비스 함수:

```ts
bookmarkPost(accessToken, postId)
unbookmarkPost(accessToken, postId)
```

API:

```http
POST /posts/{post_id}/bookmark
DELETE /posts/{post_id}/bookmark
```

응답:

```json
{
  "data": {
    "post_id": "UUID",
    "bookmark_count": 3,
    "bookmarked_by_me": true
  }
}
```

주의:

- 좋아요와 동일하게 idempotent 동작이다.
- 이미 저장한 글을 다시 저장해도 중복 저장되지 않는다.
- 저장 해제도 여러 번 호출해도 안전하다.

---

## 7. 북마크된 게시글 모아보기

새 모바일 서비스 함수:

```ts
getBookmarkedPosts(accessToken, {
  page,
  page_size
})
```

API:

```http
GET /posts/bookmarks
```

응답은 `getPosts`와 같은 `PaginatedResponse<Post>`다.

주의:

- 현재 로그인 사용자가 저장한 게시글만 반환된다.
- 삭제된 게시글 또는 현재 사용자에게 보이지 않는 게시글은 반환되지 않는다.
- 정렬은 저장한 시점 최신순이다.

---

## 8. 게시글 우측 상단 메뉴

이미 연결 가능한 기존/신규 함수:

내 게시글:

```ts
updatePost(accessToken, postId, body)
deletePost(accessToken, postId)
```

다른 사람 게시글:

```ts
bookmarkPost(accessToken, postId)
unbookmarkPost(accessToken, postId)
generateRecommendationFromPost(accessToken, { source_post_id: postId })
getPublicUserProfile(accessToken, authorUserId)
```

UI 분기:

- `post.author_user_id === myUserId`이면 수정/삭제 메뉴를 보여준다.
- 다르면 저장, 이 스타일의 코디 추천받기, 프로필 보기를 보여줄 수 있다.

---

# 게시글 응답 필드 변경

`Post` 타입에 다음 필드가 추가됐다.

```ts
bookmark_count: number;
bookmarked_by_me: boolean;
```

기존 interaction 필드:

```ts
comment_count: number;
like_count: number;
liked_by_me: boolean;
```

UI 권장 사용:

- 저장 아이콘 채움 여부: `bookmarked_by_me`
- 저장 수 표시가 필요하면: `bookmark_count`
- 좋아요 아이콘 채움 여부: `liked_by_me`
- 좋아요 수: `like_count`

---

# 아직 구현하지 않은 범위

다음 항목은 canonical 스펙이 아직 없어서 이번 구현에 넣지 않았다.

## 차단

필요한 스펙:

- 차단 엔티티 또는 관계 정의
- 차단 API
- 피드/댓글/프로필 조회에서 차단 관계 반영 규칙
- 신고와의 관계

## 신고

필요한 스펙:

- 신고 엔티티
- 신고 대상 타입
- 중복 신고 처리
- 운영자 검토/모더레이션 상태
- 알림 또는 제재 정책

## 계정 공개/비공개 설정

필요한 스펙:

- `User` canonical 필드 추가 여부
- 공개 계정/비공개 계정이 게시글, 프로필, 팔로우 또는 검색에 미치는 영향
- 기존 `Post.visibility`와의 우선순위

---

# UI 구현 체크리스트

- 코디 상세/목록에서 삭제 버튼 연결: `deleteOutfit`
- 프로필 또는 커뮤니티에서 내 피드 연결: `getPosts({ author_user_id: myUserId })`
- 게시글 작성 화면에서 저장 코디 공유: `outfit_id`
- 게시글 작성 화면에서 직접 고른 옷 공유: `clothing_item_ids`
- 게시글 카드 저장 버튼: `bookmarkPost` / `unbookmarkPost`
- 저장 게시글 탭 또는 화면: `getBookmarkedPosts`
- 다른 사람 게시글 메뉴의 "이 스타일 추천": `generateRecommendationFromPost`
- 다른 사람 게시글 메뉴의 "프로필 보기": `getPublicUserProfile`

---

# 검증 상태

백엔드:

- `compileJava compileTestJava` 통과
- `PostControllerIntegrationTest` 통과
- `RecommendationControllerIntegrationTest` 통과
- `OutfitServiceTest` 통과

모바일:

- `npx tsc --noEmit` 통과
- `npm run lint` 통과

기타:

- `git diff --check` 통과

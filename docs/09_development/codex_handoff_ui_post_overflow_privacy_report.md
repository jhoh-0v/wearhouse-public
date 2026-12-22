# UI Handoff: 커뮤니티 게시글 메뉴, 차단/신고, 계정 공개 설정

## 목적

이 문서는 UI/UX 개발자가 커뮤니티 게시글 우측 상단 `...` 메뉴와 계정 공개/비공개 설정 화면을 구현할 때 필요한 백엔드/API 변경사항을 정리한다.

이번 백엔드 작업은 UI 화면을 구현하지 않고, 기능/API/모바일 서비스 함수만 추가했다.

## 구현된 기능

다른 사용자의 게시글 메뉴에서 사용할 수 있는 기능은 다음과 같다.

- 저장: 기존 `bookmarkPost`, `unbookmarkPost` 사용
- 이 스타일의 코디 추천받기: 기존 `generateRecommendationFromPost` 사용
- 프로필보기: 기존 `getPublicUserProfile` 사용
- 차단: 신규 `blockUser`
- 신고: 신규 `reportPost`

내 게시글 메뉴에서 사용할 수 있는 기능은 기존대로 다음 API를 사용한다.

- 수정: `updatePost`
- 삭제: `deletePost`

계정 공개/비공개 설정은 `updateAuthenticatedUser`에 `account_visibility`를 넣어 변경한다.

## 모바일 서비스 함수

파일: `mobile/src/services/api.ts`

추가된 함수:

```ts
blockUser(accessToken, blockedUserId)
unblockUser(accessToken, blockedUserId)
reportPost(accessToken, postId, body)
```

기존 함수 중 9번 메뉴에서 그대로 쓰면 되는 함수:

```ts
bookmarkPost(accessToken, postId)
unbookmarkPost(accessToken, postId)
generateRecommendationFromPost(accessToken, body)
getPublicUserProfile(accessToken, userId)
```

계정 공개/비공개 변경:

```ts
updateAuthenticatedUser(accessToken, {
  account_visibility: 'private',
})
```

## 타입

파일: `mobile/src/services/types.ts`

추가된 타입:

```ts
type AccountVisibility = 'public' | 'private';

type PostReportReason =
  | 'spam'
  | 'harassment'
  | 'inappropriate_content'
  | 'scam'
  | 'other';
```

`UserProfile`에 `account_visibility`가 추가됐다.

```ts
user.account_visibility // 'public' | 'private'
```

`UpdateUserProfileRequest`에도 `account_visibility`가 추가됐다.

## 게시글 메뉴 연결 기준

게시글의 `author_user_id`가 현재 로그인 사용자 ID와 같으면 내 게시글 메뉴로 처리한다.

내 게시글:

- 수정
- 삭제

다른 사용자 게시글:

- 저장/저장 취소
- 이 스타일의 코디 추천받기
- 프로필보기
- 차단
- 신고

## 차단 동작

차단 요청:

```ts
await blockUser(accessToken, post.author_user_id)
```

차단 해제 요청:

```ts
await unblockUser(accessToken, userId)
```

차단 후 백엔드는 다음을 자동으로 처리한다.

- 차단한 사용자와 차단당한 사용자 사이의 공개 프로필 조회 제한
- 커뮤니티 피드에서 상대방 게시글 숨김
- 게시글 상세 접근 제한
- 북마크 목록에서도 숨김
- 댓글/좋아요/북마크/신고/게시글 기반 추천도 숨겨진 게시글이면 접근 거부

차단은 idempotent라서 같은 사용자를 여러 번 차단해도 중복 row가 생기지 않는다.

## 신고 동작

신고 요청:

```ts
await reportPost(accessToken, post.id, {
  reason: 'spam',
  detail: '반복적인 홍보성 게시글입니다.',
})
```

`detail`은 생략하거나 `null`로 보낼 수 있다. 최대 500자다.

자기 게시글 신고는 거부된다.

같은 사용자가 같은 게시글을 다시 신고하면 기존 신고 기록을 반환한다. 즉 중복 신고 row는 생기지 않는다.

신고는 게시글을 자동 삭제하거나 숨기지 않는다. 운영자 검토/관리자 화면은 아직 별도 범위다.

## 계정 공개/비공개

현재 내 설정 확인:

```ts
const response = await getAuthenticatedUser(accessToken);
response.data.account_visibility;
```

비공개 전환:

```ts
await updateAuthenticatedUser(accessToken, {
  account_visibility: 'private',
})
```

공개 전환:

```ts
await updateAuthenticatedUser(accessToken, {
  account_visibility: 'public',
})
```

비공개 계정의 공개 게시글은 작성자 본인에게만 보인다.

## 에러 코드

추가된 에러 코드:

- `USER_PROFILE_PRIVATE`: 비공개 계정이거나 차단 관계 때문에 공개 프로필 조회 불가
- `USER_BLOCK_SELF_FORBIDDEN`: 자기 자신 차단 시도
- `POST_REPORT_SELF_FORBIDDEN`: 자기 게시글 신고 시도

기존 에러 코드 중 함께 처리해야 하는 코드:

- `POST_ACCESS_DENIED`: 비공개/차단 관계/게시글 visibility 때문에 게시글 접근 불가
- `POST_NOT_FOUND`: 게시글 없음
- `USER_NOT_FOUND`: 사용자 없음
- `INVALID_REQUEST`: 신고 reason 누락, detail 길이 초과 등

## UI 주의사항

- 차단 직후에는 현재 피드/북마크 목록에서 해당 작성자의 게시글을 즉시 제거하는 것이 자연스럽다.
- 신고 성공 후에는 별도 상세 결과 화면보다 간단한 완료 토스트가 적합하다.
- 비공개 계정 전환 시 “다른 사용자에게 내 공개 게시글과 프로필이 숨겨진다”는 확인 문구가 필요하다.
- “이 스타일의 코디 추천받기”는 숨겨진 게시글에 대해 백엔드가 거부하므로, API 에러를 일반 접근 제한 메시지로 처리하면 된다.

## 검증된 백엔드 동작

- 차단/해제 idempotent 동작
- 차단 후 공개 프로필 접근 제한
- 차단 후 피드/상세/북마크 목록에서 게시글 숨김
- 비공개 계정 작성자의 public 게시글 숨김
- 신고 idempotent 저장
- 자기 게시글 신고 거부
- 비공개 계정 public post로 `generateRecommendationFromPost` 호출 시 접근 거부

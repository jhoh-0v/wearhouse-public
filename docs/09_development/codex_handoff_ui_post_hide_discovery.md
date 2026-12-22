# UI Handoff: Post Hide and Cold-Start Discovery

작성일: 2026-06-02

대상: UI/UX 및 모바일 프론트 담당자

## 목적

커뮤니티 첫 사용자가 팔로잉/팔로워가 없어도 빈 화면을 보지 않도록 추천 게시글과 추천 사용자를 노출한다.
또한 사용자가 보기 싫은 게시글 하나를 차단보다 가볍게 숨길 수 있게 한다.

이 문서는 UI 구현 인수인계용이며, canonical 스펙의 원문은 아래 문서가 기준이다.

- `docs/canonical/api_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/07_features/community_feature.md`

## 새 모바일 API 함수

`mobile/src/services/api.ts`에 아래 함수가 추가됐다.

```ts
getDiscoverPosts(accessToken, { page, page_size })
getSuggestedUsers(accessToken, { page, page_size })
hidePost(accessToken, postId)
unhidePost(accessToken, postId)
```

관련 타입은 `mobile/src/services/types.ts`에 추가됐다.

```ts
type SuggestedUser = {
  id: string;
  display_name: string;
  profile_image_url: string | null;
  public_post_count: number;
  received_like_count: number;
};

type PostHideResponseData = {
  post_id: string;
  hidden_by_me: boolean;
};
```

## 추천 게시글

백엔드 API:

```http
GET /posts/discover?page=1&page_size=20
```

응답은 기존 `Post` 리스트와 같은 `PaginatedResponse<Post>`다.
따라서 기존 커뮤니티 게시글 카드 렌더링을 재사용할 수 있다.

노출 규칙:

- 공개 계정의 공개/활성 게시글만 노출
- 내 게시글 제외
- 차단 관계 사용자 게시글 제외
- 내가 숨긴 게시글 제외
- 좋아요 수, 댓글 수, 최신순 기반으로 우선 노출

권장 UI 적용:

- 커뮤니티 홈이 비어 있을 때 “추천 게시글” 섹션으로 사용
- 별도 탐색 탭이 있다면 탐색 피드로 사용
- 기존 `getPosts` 일반 피드와 혼합해도 되지만, 숨김 처리 후에는 해당 카드가 즉시 목록에서 사라져야 함

## 추천 사용자

백엔드 API:

```http
GET /users/suggestions?page=1&page_size=20
```

응답은 추천 사용자 요약 리스트다.

노출 규칙:

- 공개 계정만 노출
- 내 계정 제외
- 차단 관계 사용자 제외
- 활성 공개 게시글이 최소 1개 있는 사용자 우선
- `public_post_count`, `received_like_count`는 표시용 집계값

권장 UI 적용:

- 커뮤니티 홈 상단 또는 빈 상태에서 “추천 사용자” 가로 리스트로 노출
- 프로필 이미지는 `profile_image_url`이 없으면 기본 아바타 사용
- 팔로우 기능은 아직 canonical에 없으므로 팔로우 버튼을 만들면 안 됨
- 가능한 액션은 프로필 보기 정도로 제한

## 게시글 숨기기

백엔드 API:

```http
POST /posts/{post_id}/hide
DELETE /posts/{post_id}/hide
```

응답:

```json
{
  "data": {
    "post_id": "UUID",
    "hidden_by_me": true
  }
}
```

숨김 동작:

- 숨긴 게시글은 일반 피드 `GET /posts`와 추천 피드 `GET /posts/discover`에서 제외됨
- 게시글 상세 조회는 막지 않음
- 북마크한 게시글 목록에서는 계속 보일 수 있음
- 좋아요, 북마크, 댓글, 신고 상태는 삭제되지 않음
- 작성자 차단이 아님

권장 UI 적용:

- 다른 사람 게시글의 `...` 메뉴에 `게시글 숨기기` 액션 추가
- 숨김 성공 후 현재 리스트에서 해당 게시글 카드를 즉시 제거
- 스낵바 문구 예시: `게시글을 숨겼어요`
- 되돌리기 UI를 넣는다면 `unhidePost` 호출
- `차단`과 `게시글 숨기기`는 메뉴에서 분리해서 표현

## 숨기기와 차단 차이

게시글 숨기기:

- 게시글 1개만 내 피드/탐색에서 제외
- 작성자 프로필과 다른 게시글은 그대로 볼 수 있음
- 상세 URL이나 북마크 목록 접근은 유지될 수 있음

사용자 차단:

- 사용자 단위 관계 차단
- 프로필, 피드, 상세, 북마크, 추천 흐름에서 상대 콘텐츠가 사라짐
- `blockUser` / `unblockUser` API 사용

## 구현 주의사항

- 모바일 클라이언트가 AI 서비스를 직접 호출하면 안 됨
- 추천 게시글/추천 사용자는 AI 추천이 아니라 백엔드 계산형 discovery 결과임
- `SuggestedUser`를 canonical `User`로 취급하거나 저장하면 안 됨
- `hidden_by_me`는 `Post` 응답 필드가 아니므로 카드 상태에 영구 저장하지 말고 API 응답 처리용으로만 사용
- 숨긴 게시글이 리스트에 다시 보이면 안 되므로, 캐시/로컬 상태에서도 해당 `post_id`를 제거해야 함

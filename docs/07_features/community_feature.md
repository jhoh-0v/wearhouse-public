# Community Feature

## Document Purpose

This document describes the community functionality of the WearHouse platform.

The community feature allows users to share outfit-related posts and explore content created by other users.

This document explains feature behavior, user workflows, and system responsibilities.

This document **does not define authoritative schemas, APIs, or entity structures**.

Authoritative specifications are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md

If conflicts occur, canonical specifications always take precedence.

---

# Feature Overview

The community feature enables users to publish fashion-related posts and interact with content created by other users.

The system allows users to share outfits, styling ideas, and clothing combinations.

Key capabilities include:

- creating posts
- attaching media to posts
- browsing community feed content
- viewing post details
- commenting on posts
- liking and unliking posts
- browsing latest or popular community feeds
- editing or deleting the authenticated user's own comments
- deleting the authenticated user's own posts through documented lifecycle rules

All community content is stored and validated by backend services.

---

# Feature Scope

The community feature includes the following capabilities:

- creating posts
- attaching images to posts
- browsing community feed
- viewing post details
- creating comments on posts
- liking and unliking posts
- bookmarking and unbookmarking posts
- blocking and unblocking other users from community context
- reporting visible posts
- browsing the authenticated user's bookmarked posts
- browsing the authenticated user's own post feed
- rendering hashtags attached to posts
- sorting the feed by latest or popular order

The following capabilities are **outside the scope** of this feature:

- reactions
- repost systems
- moderation workflows
- notification systems

Post reports are limited to creating canonical report records. Broader moderation review workflows
remain outside the scope of this feature until separately defined in the canonical layer.

---

# Canonical Entities

The community feature uses the following canonical entities:

Post  
Comment  
PostLike
PostBookmark
PostReport
MediaAsset  
User

Entity definitions are located in:

docs/canonical/canonical_data_schema.md

This document must not redefine entity schemas.

---

# Post Structure Constraint

Posts represent user-generated content.

Each post is associated with:

- an author (User)
- optional media assets (MediaAsset)

The relationship structure is:

```text
User
  ->
Post
  ->
MediaAsset
```

Posts may optionally reference clothing items or outfits, but the post entity does not modify clothing ownership.
When a user shares an outfit or manually composed look, referenced `outfit_id` and `clothing_item_ids`
must belong to the authenticated author. Community Service stores only those canonical IDs.

---

# Post Lifecycle

Posts follow a lifecycle managed by backend services.

Typical lifecycle states include:

```text
active
archived
deleted
```

### Active

The post is visible to users according to visibility rules.

For the current canonical community scope, visibility is limited to:

- `public`
- `private`

`public` posts are visible to authenticated users.

`private` posts are visible only to the post author.

### Archived

The post is no longer intended for active feed presentation but remains a canonical Post record.

### Deleted

The post remains represented through the canonical `deleted` lifecycle state when backend-controlled deletion behavior is applied.

Lifecycle state transitions are controlled by backend services.

Public API behavior for archival or deletion must follow the canonical API contract and must not be inferred from this feature document alone.

---

# User Workflows

## Create Post

Typical workflow:

1. The user writes post content.
2. The user may upload images.
3. The mobile client sends the post creation request.
4. Backend services validate the request.
5. Media assets are stored if included.
6. A Post entity is created.

The post becomes visible according to its visibility settings.
Posts may include hashtags. Hashtags are stored as canonical strings without the leading `#` character.

---

## Browse Community Feed

Users may browse posts created by other users.

Typical workflow:

1. The mobile client requests feed data.
2. Backend services retrieve posts.
3. Posts are returned to the client.
4. The mobile client displays feed content.

Feed ordering and filtering logic are handled by backend services.
The feed supports `latest` ordering by creation time and `popular` ordering by like count followed by creation time.
Feed and detail responses may display backend-derived comment counts, like counts, and authenticated-user like state.

Only posts visible to the authenticated user may be returned.

---

## View Post Details

Users may open individual posts.

The post detail view may display:

- post content
- post images
- author information
- associated comments

All information originates from backend APIs.

Private posts are visible only to the post author.
Public posts authored by private accounts are visible only to the author.
Posts authored by users in a block relationship with the authenticated user are hidden from feed,
detail, comment, bookmark, and post-based recommendation workflows.

---

## Create Comment

Users may comment on posts.

Typical workflow:

1. The user writes a comment.
2. The mobile client sends the comment request.
3. Backend services validate the request.
4. A Comment entity is created.
5. The comment becomes visible in the post discussion.

Comments are associated with both the post and the user.
Post summary comment counts are derived from Comment records and are not stored on the Post entity.

## Like Post

Typical workflow:

1. The user taps the like action on a visible post.
2. The mobile client sends a like request for that post.
3. Backend services validate post visibility and authenticated user identity.
4. Community Service creates a `PostLike` if one does not already exist.
5. The mobile client receives the updated like count and current user's like state.

Unlike follows the same validation path and removes only the authenticated user's own `PostLike`.
Like and unlike operations are idempotent.

## Bookmark Post

Typical workflow:

1. The user taps the save action on a visible post.
2. The mobile client sends a bookmark request for that post.
3. Backend services validate post visibility and authenticated user identity.
4. Community Service creates a `PostBookmark` if one does not already exist.
5. The mobile client receives the updated bookmark count and current user's bookmark state.

Unbookmark follows the same validation path and removes only the authenticated user's own `PostBookmark`.
Bookmark and unbookmark operations are idempotent.

## Hide Post

Users may hide an individual visible post from their own ordinary feed and discovery surfaces.

Typical workflow:

1. The user opens the overflow menu for a visible post.
2. The user selects the hide action.
3. The mobile client sends the hide request for that post.
4. Community Service creates a `PostHide` if one does not already exist.
5. Ordinary feed and discovery reads for that user stop returning the hidden post.

Unhide follows the documented Community API and removes only the authenticated user's own `PostHide`.
Hide and unhide operations are idempotent.

Hiding a post does not block the author, delete the post, remove interaction state, or prevent direct detail/bookmarked reads when the post remains otherwise visible.

## Hidden Posts

Users may view posts they previously hid from ordinary feed and discovery surfaces.

Hidden-post listing uses the authenticated user's own `PostHide` records and exists so users can review or undo hidden content.

## My Feed

The authenticated user's feed is retrieved through the canonical post list API by filtering with
`author_user_id` equal to the authenticated user's `User.id`.

## Bookmarked Feed

Saved posts are retrieved through the documented bookmarked-post list API.
Only posts still visible to the authenticated user may be returned.

## Discovery Feed

The discovery feed provides public community posts for cold-start and exploration experiences,
especially before follow/follower relationships exist.

Discovery uses the documented post discovery API.
It returns active public posts from public accounts, excludes the authenticated user's own posts,
excludes users in a block relationship with the authenticated user, and excludes posts hidden by
the authenticated user.

Discovery ranking may use derived engagement signals such as like count, comment count, and recency.
Discovery must not create persistent recommendation entities and must not call AI directly.

## Suggested Users

Suggested users provide a cold-start path to discover public accounts before follow/follower
relationships exist.

Suggested users use the documented user suggestions API.
They are transport-only summaries derived from public users, active public posts, and received
post likes.

Suggested users must exclude the authenticated user, private accounts, and users in a block
relationship with the authenticated user.

## Block User

Typical workflow:

1. The user opens the overflow menu for another user's post.
2. The mobile client sends a block request using the post author's `User.id`.
3. User Service creates a `UserBlock` if one does not already exist.
4. Community feeds and detail reads stop returning content hidden by that block relationship.

Unblock follows the documented User API and removes only the authenticated user's own block state.

Users may view their own blocked-user list through the documented User API.

## Report Post

Typical workflow:

1. The user opens the overflow menu for another user's visible post.
2. The user selects a report reason.
3. The mobile client sends the report request for that post.
4. Community Service stores a canonical `PostReport` if one does not already exist.

Report creation does not modify the post and does not imply an automatic moderation action.

---

# Media Handling

Posts may include images.

Images are represented by canonical MediaAsset entities.

Typical workflow:

User uploads image  
-> backend processing  
-> MediaAsset creation  
-> association with Post

Media storage and ownership rules follow canonical specifications.

Posts reference media using MediaAsset identifiers.
When a post is `public` and `active`, authenticated viewers of that post may
request the referenced MediaAsset records through the documented Media API so
the post images can be rendered. This does not grant write access to MediaAsset
metadata and does not add non-canonical media fields to Post responses.

Author display for other users must come from a documented public profile or
author summary contract. Mobile must not infer another user's nickname or
profile image from `author_user_id` alone.

Post deletion must follow the canonical `DELETE /posts/{post_id}` contract and
use logical removal by setting `Post.status = deleted`. Comment editing and
deletion must be limited to the comment author and must use the documented
comment endpoints. Mobile may expose these actions through presentation-specific
gestures such as a long press, but backend authorization remains authoritative.
Deleted posts must be excluded from deletion-blocking reference checks that use
`Post.clothing_item_ids`.

---

# Backend Responsibilities

Backend services are responsible for:

- validating post creation requests
- storing posts
- storing comments
- associating media assets with posts
- retrieving community feed data
- enforcing access rules

Backend services remain the authoritative source of community content.

---

# API Interaction

All community operations must follow:

docs/canonical/api_contract.md

Important API endpoints include:

POST /posts  
GET /posts  
GET /posts/{post_id}  
PATCH /posts/{post_id}  
POST /posts/{post_id}/like
DELETE /posts/{post_id}/like
POST /posts/{post_id}/bookmark
DELETE /posts/{post_id}/bookmark
GET /posts/bookmarks
POST /posts/{post_id}/report
POST /posts/{post_id}/comments  
GET /posts/{post_id}/comments
PATCH /posts/{post_id}/comments/{comment_id}
DELETE /posts/{post_id}/comments/{comment_id}
POST /users/me/blocks/{blocked_user_id}
DELETE /users/me/blocks/{blocked_user_id}

API request and response payloads must conform to canonical entity schemas.

---

# Relationship with Other Features

The community feature interacts with several system features.

## Closet System

Users may reference clothing items from their closet when sharing outfit content.

Closet management is defined in:

docs/07_features/closet_system.md

---

## Outfit System

Posts may optionally reference saved outfits.

Outfit workflows are defined in:

docs/07_features/outfit_feature.md

---

## Media System

Post images are managed by the media system.

Media assets follow canonical MediaAsset definitions.

---

## User Accounts

Community content is authored by authenticated users.

User identity and authentication are managed by backend services.

---

# Data Ownership Rules

Posts belong to the user who created them.

Ownership rules include:

- users may update their own posts
- other users may only view public posts

Comments belong to the user who created them but remain associated with the original post.

---

# Scope Constraints

The community feature must not introduce new domain entities outside canonical specifications.

Entities such as the following must not be defined in this document unless added to the canonical schema:

Reaction  
Share  
Follow

All schema changes must occur in the canonical layer.

---

# Summary

The community feature enables users to share outfit-related content and explore posts created by other users.

Key principles include:

- posts are represented by the canonical Post entity
- comments are represented by the canonical Comment entity
- images are represented by MediaAsset entities
- backend services validate and store community content
- canonical schemas define entity structures
- the mobile client interacts only through backend APIs

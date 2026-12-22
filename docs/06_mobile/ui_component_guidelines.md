# UI Component Guidelines

## Purpose

This document defines guidelines for designing UI components used in the WearHouse mobile application.

It explains how components should be structured, reused, and connected to application screens.

This document is **explanatory** and does not define authoritative schemas, APIs, or domain entities.

Authoritative system definitions are located in:

- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md

If conflicts occur, canonical specifications always take precedence.

---

# Component Design Principles

UI components should follow these principles:

- components must be reusable
- components should represent UI behavior only
- components must not contain backend business logic
- components must not redefine canonical entities
- components should remain independent from backend service implementations

Components exist only for presentation and interaction purposes.

## User-Facing Copy

User-facing copy should use concise, product-language Korean aligned with a commercial fashion app experience.

- Use a consistent polite `-요` tone for messages, hints, and empty states.
- Keep button labels action-first and short, such as `저장`, `업로드`, `구매하기`, or `전체 보기`.
- Avoid implementation terms in visible text, including backend, canonical, fallback, sync, WebSocket, UUID, null, undefined, pending, or processing.
- Avoid long explanatory sentences when a short recovery path is enough.
- Error and empty-state copy should state the problem first, then the next safe action when needed.
- English may appear only for brand, product names, or established feature labels already used by the app theme.

---

# Component Categories

UI components can be categorized based on their role in the user interface.

---

# Layout Components

Layout components define how content is arranged on the screen.

Examples include:

- screen containers
- list layouts
- grid layouts
- section headers

These components control visual structure but do not represent domain data.

---

# Display Components

Display components present domain data to the user.

Examples include:

ClothingItemCard  
OutfitCard  
RecommendationCard  
PostCard  
MarketplaceItemCard  
ChatRoomCard
MessageBubble
MessageInput

These components display information returned from backend APIs.

Display components must not redefine entity structures.

---

# Input Components

Input components collect user input.

Examples include:

- text input fields
- selection controls
- image upload selectors
- form inputs

These components capture user data before it is submitted to backend services.

Input validation performed in UI components should remain limited to basic UI constraints.

Backend services remain responsible for domain validation.

Search inputs should include a local clear affordance when text is present. Clearing search text is presentation-only and must not create saved searches, server-side search records, or new API semantics.

Amount preset buttons may use short press animations such as scale, opacity, border emphasis, or subtle surface contrast feedback to make repeated taps legible. These animations are presentation-only and must not change submitted API fields or backend validation behavior.

Won-denominated amount inputs may show thousands separators while keeping the underlying value normalized before API submission. Formatting commas are presentation-only and must not be submitted as part of numeric API fields.

Payment PIN input components may accept optional presentation context such as item name, payment amount, or projected balance when used inside WH Pay flows. This context must be passed as display content only. The component must not own payment verification rules, infer PIN validity, or submit undocumented API fields.

---

# List Components

List components display collections of items.

Examples include:

ClothingItemList  
OutfitList  
RecommendationList  
PostList  
MarketplaceItemList  

List components should support:

- scrolling
- pagination
- loading indicators
- empty state messaging

List data originates from backend API responses.

Empty state components should be action-oriented when the screen has a documented safe next step. The visual hierarchy should show the empty reason first, a short recovery hint second, and a single clear primary action when applicable. Empty state actions must route only to already documented screens or clear presentation-only filters/search state.

---

# Media Components

Media components display images associated with system entities.

Examples include:

ClothingImage  
OutfitPreview  
PostImage  
MarketplaceItemImage  

Media files correspond to canonical MediaAsset entities.

Media components display media returned from backend APIs.

The mobile client does not manage media storage directly.

---

# Form Components

Form components are used to submit user-generated content.

Examples include:

ClothingItemForm  
OutfitCreationForm  
PostCreationForm  
MarketplaceListingForm  
ProfileEditForm  

Forms collect input data and submit requests to backend APIs.

Domain validation must be performed by backend services.

---

# Loading Components

Loading components indicate background operations.

Examples include:

- loading spinners
- skeleton placeholders
- progress indicators

These components improve user experience while data is being retrieved from backend APIs.

Loading components should distinguish first load from refresh.

- skeleton placeholders are appropriate when no usable content has been loaded yet
- pull-to-refresh indicators or compact activity indicators are appropriate when existing content remains visible
- list, grid, and profile surfaces should not replace valid previously loaded content with a full skeleton during background refresh
- error components may appear with stale visible content when the latest refresh fails

This behavior is presentation-only and does not change backend API contracts or canonical data ownership.

---

# Error Display Components

Error components display errors returned from backend services.

Examples include:

- error banners
- retry prompts
- validation error messages

Error messages must reflect backend API responses.

Error response formats must follow:

docs/canonical/api_contract.md

---

# Confirmation Dialog Components

Confirmation dialogs are reusable presentation components for confirming high-impact user intent.
They must not contain backend business logic and must not replace backend validation.

Use a confirmation dialog before:

- destructive actions such as deleting clothing items, outfits, posts, comments, recommendation history, chat rooms, marketplace listings, or account access
- irreversible or difficult-to-recover actions such as blocking a user, reporting content, leaving a chat room, or discarding unsaved edits
- permission preflight choices where the user must choose whether to continue to an operating-system permission request

Do not use a confirmation dialog for:

- reversible lightweight toggles such as liking, unliking, saving, unsaving, filtering, sorting, or opening a non-destructive sheet
- success acknowledgement after an operation already completed
- ordinary navigation where no user-entered state would be lost

Dialog text must be concise and action-oriented:

- the title asks or states the decision in user language
- the body states the specific consequence
- the safe cancel action must be labeled with the non-destructive outcome, such as `취소` or `계속 수정`
- destructive confirmation actions must use the destructive label, such as `삭제`, `나가기`, `차단`, `신고`, or `탈퇴`

Button layout must follow the WearHouse mobile pattern:

- for two-action dialogs, the safe cancel action is on the left and the confirming action is on the right
- destructive confirming actions use the danger visual treatment
- when three outcomes are required, such as saving, discarding, or continuing to edit, the primary safe completion action is visually primary, the discard action is visually destructive, and the continue-editing action is the cancel outcome

Dismiss behavior must be predictable:

- Android hardware back and modal request-close must resolve to the cancel outcome
- tapping outside may cancel informational permission preflight dialogs but must not accidentally confirm destructive actions
- choosing cancel must not start the protected operation
- choosing confirm must start exactly one protected operation

---

# Domain Data Usage

UI components may display data related to canonical entities.

Examples include:

User  
ClothingItem  
Outfit  
Recommendation  
RecommendationFeedback  
Post  
MarketplaceItem  
ChatRoom
Message
MediaAsset  

These entities are defined in:

docs/canonical/canonical_data_schema.md

Components must not redefine canonical entity structures.

If UI-specific models are required, they must remain presentation-only models.

---

# Component Responsibility Boundaries

UI components must not perform responsibilities belonging to backend services.

Components must not:

- implement recommendation logic
- validate domain ownership
- enforce domain rules
- access databases
- invoke AI services directly

All domain logic must remain within backend services.

---

# Accessibility Considerations

UI components should follow accessibility best practices.

Examples include:

- readable text sizes
- color contrast compliance
- support for assistive technologies
- accessible navigation structures

Accessibility ensures the application is usable by a wide range of users.

---

# Reusability Guidelines

Components should be designed to maximize reuse across screens.

Reusable components reduce duplication and simplify maintenance.

Reusable components include:

- cards
- list elements
- form inputs
- buttons
- modal dialogs

Reusable components should avoid embedding screen-specific logic.

---

# Relationship to Other Mobile Documents

This document describes UI component design guidelines.

Related documents include:

- app_architecture.md
- navigation_structure.md
- screen_spec.md
- state_management.md

These documents describe other aspects of the mobile application.

---

# Summary

UI components in the WearHouse mobile application are responsible for presentation and interaction.

Key principles include:

- components should remain reusable
- components must not contain backend logic
- components must not redefine canonical entities
- backend APIs remain the authoritative source of data

These rules support maintainable and consistent mobile UI development.

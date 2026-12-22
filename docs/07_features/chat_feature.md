# Chat Feature

## Document Purpose

This document describes the messaging functionality used in the WearHouse platform.

The chat feature allows users to communicate directly in the context of a marketplace listing.

This document explains feature behavior, user workflows, and system responsibilities.

This document **does not define authoritative schemas, APIs, or entity structures**.

Authoritative specifications are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md

If conflicts occur, canonical specifications always take precedence.

---

# Feature Overview

The chat feature enables communication between buyers and sellers regarding a marketplace listing.

Chat interactions occur within chat rooms associated with specific marketplace items.

Key capabilities include:

- creating chat rooms for marketplace listings
- exchanging messages between participants
- viewing conversation history
- receiving realtime delivery for newly created messages

The chat feature exists solely to support marketplace communication.

Chat rooms are **always associated with a MarketplaceItem**.

---

# Feature Scope

The chat feature includes the following capabilities:

- creating chat rooms
- sending messages
- retrieving message history
- viewing chat conversations
- deleting a chat room by an authenticated participant

The following capabilities are **outside the scope** of this feature:

- group messaging
- message reactions
- read receipts
- message editing
- individual message deletion
- file attachments
- push notification payload definitions

If these capabilities are introduced in the future, they must first be defined in the canonical layer.

---

# Canonical Entities

The chat feature uses the following canonical entities:

ChatRoom  
Message  
MarketplaceItem  
User  

Entity definitions are located in:

docs/canonical/canonical_data_schema.md

This document must not redefine entity schemas.

---

# Chat Context Constraint

Chat rooms exist only within the context of marketplace listings.

Each chat room represents communication between:

- a buyer
- a seller

regarding a specific marketplace item.

The relationship structure is:

```
MarketplaceItem
     ↓
ChatRoom
     ↓
Messages
```

A chat room must always reference exactly one MarketplaceItem.

---

# User Workflows

## Contact Seller

Typical workflow:

1. A buyer opens a marketplace listing.
2. The buyer chooses to contact the seller.
3. The mobile client sends a request to create a chat room.
4. Backend services verify the marketplace item.
5. A ChatRoom entity is created or an existing one is returned.
6. The chat interface opens.

Chat rooms may be reused if the same buyer and seller already have a conversation about the same listing.

---

## Send Message

Typical workflow:

1. The user opens a chat room.
2. The user enters a message.
3. The mobile client sends the message to backend APIs.
4. Backend services validate the request.
5. A Message entity is created.
6. The message becomes part of the chat history.

Messages are stored with timestamps and sender identifiers.

---

## View Conversation History

Users may view previous messages within a chat room.

Typical flow:

1. The mobile client requests chat messages.
2. Backend services retrieve message records.
3. Messages are returned in chronological order.
4. The client displays the conversation history.

Pagination may be used for long conversations.

---

## Delete Chat Room

Typical flow:

1. A participant opens a chat room.
2. The participant chooses to delete the chat room.
3. The mobile client sends the documented chat room delete request.
4. Backend services verify participant access.
5. The backend deletes the chat room and its messages without modifying the referenced MarketplaceItem.

---

# Backend Responsibilities

Backend services are responsible for:

- validating marketplace item references
- creating chat rooms
- storing messages
- retrieving message history
- enforcing chat participant access rules
- deleting chat rooms and their messages when requested by a participant
- validating user permissions

The backend remains the authoritative source of chat data.

---

# API Interaction

All chat operations must follow:

docs/canonical/api_contract.md

Important API endpoints include:

POST /chat/rooms  
GET /chat/rooms  
GET /chat/rooms/{chat_room_id}  
GET /chat/rooms/{chat_room_id}/messages  
POST /chat/messages  
WebSocket /ws/chat

API request and response payloads must conform to canonical entity schemas.

Realtime WebSocket event formats are defined only in the canonical API contract.
The chat feature must not use WebSocket delivery to create messages directly.

---

# Authorization Rules

Chat access must follow strict authorization rules.

Backend services must enforce:

- only authenticated users may access chat APIs
- only chat participants may access chat rooms
- only chat participants may read messages
- only chat participants may send messages

Unauthorized access attempts must be rejected.

---

# Relationship with Other Features

The chat feature interacts with several system features.

## Marketplace Feature

Chat rooms are created in relation to marketplace listings.

Marketplace listings are defined in:

docs/07_features/marketplace_feature.md

Each chat room references a MarketplaceItem.

---

## User Accounts

Chat participants are represented by canonical User entities.

User authentication and identity verification are handled by backend services.

---

# Data Ownership Rules

Chat messages are owned by the system and associated with chat participants.

Users may view messages they participate in, but they do not directly control message storage.

Chat data must remain consistent with canonical entity definitions.

---

# Scope Constraints

The chat feature must not introduce new domain entities outside canonical specifications.

The feature must remain aligned with:

docs/canonical/service_spec.md

Any schema modifications must occur in the canonical layer.

---

# Summary

The chat feature enables communication between buyers and sellers in the context of marketplace listings.

Key principles include:

- chat rooms exist only within marketplace item contexts
- chat communication occurs between buyers and sellers
- backend services manage chat room creation and message storage
- canonical schemas define entity structures
- chat participants must be authenticated users
- authorization rules restrict chat access to participants

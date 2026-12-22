# Infrastructure Architecture

## Purpose

This document describes the infrastructure architecture of the WearHouse platform.

It explains how system components are deployed, how compute resources are organized, and how infrastructure services support the platform.

This document is **explanatory** and does not define authoritative specifications.

Authoritative definitions are located in:

- docs/canonical/service_spec.md
- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md

If conflicts occur, canonical specifications always take precedence.

---

# Infrastructure Overview

The WearHouse platform is deployed as a distributed system consisting of multiple infrastructure components.

These components include:

- mobile client devices
- backend application services
- AI processing services
- persistent storage systems
- monitoring and operational infrastructure

Each component has clearly defined responsibilities and access boundaries.

---

# Infrastructure Components

## Mobile Clients

Mobile applications run on user devices.

Responsibilities include:

- rendering user interfaces
- capturing images
- sending requests to backend APIs
- displaying responses from backend services

Mobile devices do not have direct access to backend infrastructure resources such as databases or storage systems.

---

## Backend Application Infrastructure

Backend services run on server infrastructure.

Responsibilities include:

- handling API requests
- executing business logic
- orchestrating AI processing
- validating AI outputs
- managing persistent data

Backend services are the central coordination layer of the system.

All interactions between mobile clients, AI services, and storage systems are coordinated through backend services.

---

## Realtime Chat Infrastructure

Realtime chat uses the backend Chat Service as the authoritative source for
chat room authorization and message persistence.

AWS production-like realtime chat infrastructure should use:

- Application Load Balancer for HTTPS and WebSocket ingress
- ECS Fargate backend tasks for the Spring backend runtime
- Amazon ElastiCache Redis pub/sub as a realtime backplane between backend tasks

Redis is not a canonical data store. It must not own or persist `ChatRoom` or
`Message` data. It only distributes already-persisted message-created events to
backend tasks that hold active WebSocket sessions.

---

## AI Processing Infrastructure

AI services run on dedicated compute infrastructure.

These services perform machine learning tasks such as:

- clothing image analysis
- outfit recommendation generation
- virtual try-on image synthesis

AI services operate as processing components and must remain isolated from application databases.

AI services receive structured input from backend services and return structured output.

They do not manage persistent application data.

---

## Data Storage Infrastructure

Persistent data is stored in infrastructure storage systems.

These systems may include:

- relational databases
- object storage for media assets

Examples of stored data include:

- user accounts
- clothing items
- outfits
- recommendations
- posts
- marketplace listings
- media assets

The authoritative schema for all stored entities is defined in:

docs/canonical/canonical_data_schema.md

---

# Infrastructure Access Rules

Infrastructure access must follow strict boundaries.

Mobile clients may access backend APIs only.

Backend services may access:

- databases
- object storage
- AI services

AI services must not directly access application databases.

All persistent data operations must occur through backend services.

---

# Media Storage

Media assets such as clothing images and try-on images are stored in object storage systems.

Media storage is managed by backend services.

The mobile application uploads media through backend APIs.

Backend services manage media storage and retrieval.

Media assets are represented in the system as MediaAsset entities.

---

# AI Infrastructure Integration

Backend services invoke AI processing services when needed.

Examples include:

Closet Service invoking clothing analysis AI.

Recommendation Service invoking recommendation AI.

Backend services must validate all AI-generated results before storing them.

AI services must remain stateless and independent from application storage systems.

---

# Reliability and Observability

Infrastructure should support operational visibility and reliability.

Operational capabilities include:

- request logging
- service metrics
- error monitoring
- AI processing monitoring

Operational procedures are described in:

docs/08_operations/

---

# Security Considerations

Infrastructure must ensure secure communication between components.

Security considerations include:

- authenticated API access
- secure data storage
- protection of user credentials
- restricted infrastructure access

Sensitive operations must always be validated by backend services.

---

# Relationship to Other Architecture Documents

This document describes the infrastructure layer of the system.

Related architecture documents include:

system_architecture.md  
service_architecture.md  
ai_architecture.md  
mobile_app_architecture.md

These documents describe other parts of the system architecture.

---

# Summary

The WearHouse infrastructure architecture follows these principles:

- backend services coordinate system operations
- AI services operate as isolated processing components
- persistent storage is accessed only through backend services
- mobile clients interact only with backend APIs
- canonical specifications define all data structures

These principles ensure stable and secure system infrastructure.

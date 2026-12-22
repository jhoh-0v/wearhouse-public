# Development Rules

## Document Purpose

This document defines the development rules for the WearHouse project.

These rules ensure that all developers and AI-generated code follow the same architectural and engineering standards.

The purpose of this document is to maintain consistency, prevent architectural violations, and improve long-term maintainability.

---

## 1. Architecture Compliance

All code must follow the system architecture defined in the documentation.

Relevant documents include:

- docs/02_architecture/system_architecture.md
- docs/03_backend/backend_architecture.md
- docs/03_backend/backend_bootstrap.md
- docs/06_mobile/app_architecture.md

Developers must not introduce architectural changes without updating the documentation.

---

## 2. Backend Authority

The backend server is the single source of truth for the system.

Rules:

- All business logic must exist in the backend server.
- The mobile application must not implement business logic.
- The AI service must not modify persistent data.

---

## 3. Data Schema Consistency

All data models must follow the canonical schema defined in:

```
docs/canonical/canonical_data_schema.md
```

Rules:

- No new entities may be introduced without updating the schema documentation.
- Attribute names must remain consistent across the backend, API responses, and AI inputs.

---

## 4. API Communication Rules

All client communication must follow this structure.

```text
Mobile App → Backend API → AI Service
```

Rules:

- The mobile application must never communicate directly with the AI service.
- The AI service must not communicate directly with the database.

---

## 5. Backend Layer Rules

The backend must follow a layered architecture.

```text
Controller
    │
    ▼
Service
    │
    ▼
Repository
    │
    ▼
Database
```

Rules:

Controllers

- must handle request and response logic only

Services

- must contain business logic

Repositories

- must handle database access

Controllers must never access repositories directly.

---

## 6. AI Usage Rules

AI services must be used only for specific tasks.

Allowed AI tasks:

- outfit recommendation
- clothing analysis
- virtual try-on generation

AI must not be used for:

- authentication
- authorization
- financial calculations
- security decisions

---

## 7. Code Organization

All code should follow a clear modular structure.

Backend modules:

```text
auth
user
closet
recommendation
community
marketplace
chat
```

Each module must have a clearly defined responsibility.

Executable backend bootstrap choices including Java 21, Spring Boot, Gradle, the backend source layout, the backend test layout, the local database target, and the migration tool are defined in:

```
docs/03_backend/backend_bootstrap.md
```

Backend integration-test execution rules for Testcontainers-backed tests also follow `docs/03_backend/backend_bootstrap.md`.

Windows local development is allowed for implementation work, but the canonical backend integration-test environments are `WSL2` and `CI/Linux`.

---

## 8. Naming Conventions

Consistent naming improves readability.

Examples:

Classes

- PascalCase

Variables

- camelCase

API endpoints

- lowercase with hyphens

Database tables

- snake_case

---

## 9. Error Handling

All API errors must follow a consistent structure.

Example:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "description"
  }
}
```

Consistent error structures simplify client-side handling.

---

## 10. Documentation Requirements

Documentation must be updated when the following changes occur:

- architecture changes
- new features are introduced
- data schema changes
- API modifications

Documentation must remain aligned with the actual system implementation.

---

## 11. AI-Generated Code Rules

AI-generated code must follow the same standards as human-written code.

Rules:

- follow architecture documentation
- respect data schema definitions
- avoid introducing undocumented entities
- maintain modular structure

If AI-generated code conflicts with documentation, documentation takes priority.

# Backend Bootstrap Specification

## Purpose

This document defines the minimum backend bootstrap specification required to begin safe executable backend implementation for WearHouse.

This document is authoritative for backend bootstrap choices including:

- backend language
- backend framework
- build tool
- source and test layout
- test stack
- local database target
- migration tool
- repository and persistence approach
- minimal configuration file layout

This document is intentionally limited to bootstrap concerns needed for executable backend implementation.

It does not redefine:

- canonical entities
- API contracts
- service ownership
- feature behavior

Those remain authoritative in the canonical and higher-precedence documents.

If lower-precedence documents provide examples or alternatives for backend bootstrap, this document takes precedence for backend implementation bootstrap.

---

## Scope

This specification defines the executable backend foundation for Phase 1 implementation work.

Phase 1 currently targets the Community Post Core endpoints defined in the canonical API contract.

This document does not authorize additional features, endpoints, entities, fields, enums, or error codes.

---

## Backend Bootstrap Baseline

The WearHouse backend bootstrap baseline is:

- Language: `Java 21`
- Framework: `Spring Boot`
- Build tool: `Gradle`
- Local relational database target: `PostgreSQL 16`
- Migration tool: `Flyway`
- Persistence approach: `Spring Data JPA` over PostgreSQL with repository-layer persistence access

These choices are the required backend bootstrap baseline for executable implementation unless this document is updated first.

---

## Canonical Commands

The canonical backend commands are:

### Build

```bash
./gradlew build
```

### Run

```bash
./gradlew bootRun
```

### Test

```bash
./gradlew test
```

These commands are the canonical backend bootstrap commands for backend development and validation.

For backend tests that rely on `Testcontainers`, the canonical execution environments are:

- `WSL2` Linux environment on developer machines
- `CI/Linux` runners

Windows local machines remain valid for coding, static work, and basic Gradle build or application startup work, but Windows local Docker Desktop is not the canonical backend integration-test execution environment.

No alternative backend build or run command is authoritative unless documentation is updated first.

---

## Backend Source Layout

The canonical backend implementation root is:

```text
backend/
```

The canonical executable backend layout is:

```text
backend/
├── build.gradle
├── settings.gradle
├── src/
│   ├── config/
│   └── modules/
│       └── community/
│           ├── controller/
│           ├── service/
│           ├── repository/
│           ├── validator/
│           ├── mapper/
│           ├── dto/
│           └── entity/
└── test/
    └── modules/
        └── community/
```

Rules:

- executable backend code must live under `backend/src/`
- backend tests must live under `backend/test/`
- module code must be grouped under `backend/src/modules/<module>/`
- each module may contain only the layers required by the documented feature scope
- controllers must not access repositories directly
- services contain business logic and orchestration
- repositories contain persistence access only

For Phase 1, only the `community` module layout is required.

No unrelated module scaffolding is required for bootstrap.

---

## Test Stack

The canonical backend test stack is:

- `JUnit 5` for unit and integration test execution
- `Spring Boot Test` for backend application test support
- `MockMvc` for API-level endpoint tests
- `Testcontainers` with PostgreSQL for repository and database integration tests when database behavior must be validated

Rules:

- unit tests must not require external services
- API tests must validate canonical request, response, authentication, pagination, and error behavior
- integration tests that exercise persistence must use PostgreSQL-compatible behavior
- backend integration tests that rely on `Testcontainers` are canonical on `WSL2` or `CI/Linux`
- Windows local development may run basic backend commands, but Windows local Docker Desktop is not the authoritative backend integration-test target

The canonical backend test location is:

```text
backend/test/
```

---

## Local Database Target

The canonical local relational database target is:

`PostgreSQL 16`

Rules:

- local executable backend development must target PostgreSQL behavior
- schema and query behavior must be written for PostgreSQL compatibility
- alternative local relational database targets are not authoritative for backend bootstrap

Object storage remains a separate concern and is not redefined by this document.

---

## Migration Tool And Location

The canonical migration tool is:

`Flyway`

The canonical migration location is:

```text
database/migrations/
```

Rules:

- relational schema changes must be authored as Flyway migrations
- migration files must live under `database/migrations/`
- backend implementation must not introduce an alternative migration directory without documentation updates
- migration naming and execution order must remain Flyway-compatible

This document defines only the tool and location needed for bootstrap.

Migration content must still follow canonical schema and service ownership rules.

---

## Repository And Persistence Approach

The canonical repository and persistence approach is:

- the backend repository layer uses `Spring Data JPA`
- persistence targets PostgreSQL
- persistence entities must align exactly with canonical entity fields and types
- repositories perform storage access only
- services enforce business rules, authorization, ownership validation, and reference validation
- mappers transform between persistence-layer entities and API-facing DTOs where separation is required

Rules:

- persistence models must not introduce undocumented fields
- repositories must not contain business logic
- module boundaries must remain aligned with canonical service ownership
- backend services must not bypass another service's ownership boundary

This bootstrap choice does not authorize schema drift or transport-only field invention.

---

## Minimal Configuration File Layout

The minimal backend configuration file layout is:

```text
backend/
├── build.gradle
├── settings.gradle
└── src/
    └── config/
        ├── application.yml
        ├── application-local.yml
        └── application-test.yml
```

Configuration rules:

- `application.yml` defines shared backend bootstrap configuration
- `application-local.yml` defines local development overrides
- `application-test.yml` defines test configuration
- secrets must not be hardcoded in configuration files
- sensitive values must be provided through environment variables

This document does not redefine deployment or production secret-management policies.

---

## Phase 1 Bootstrap Boundary

This bootstrap specification is sufficient to begin executable backend implementation for:

- `POST /posts`
- `GET /posts`
- `GET /posts/{post_id}`

This document does not authorize implementation of:

- comments
- post updates
- post deletion
- lifecycle expansion
- non-canonical summaries
- AI integration

---

## Consistency Notes

The following existing documents contain example-level or ambiguous bootstrap guidance that should be aligned to this document in a later consistency pass:

- `docs/MASTER_INDEX.md`
- `docs/09_development/repository_structure.md`
- `docs/09_development/testing_strategy.md`
- `docs/09_development/coding_convention.md`
- `docs/09_development/development_rules.md`
- `docs/08_operations/environment_setup.md`

Until those documents are updated, this document is the authoritative backend bootstrap reference for executable backend implementation.

---

## Summary

WearHouse backend bootstrap for executable implementation is defined as:

- Java 21
- Spring Boot
- Gradle
- backend source under `backend/src/`
- backend tests under `backend/test/`
- JUnit 5, Spring Boot Test, MockMvc, and PostgreSQL Testcontainers for tests
- PostgreSQL 16 for local relational development
- Flyway migrations under `database/migrations/`
- Spring Data JPA repository persistence
- minimal configuration under `backend/src/config/`
- WSL2 or CI/Linux as the canonical execution environments for Testcontainers-backed backend integration tests

Implementation must still follow canonical schema, canonical API contracts, service ownership rules, and documented feature scope.

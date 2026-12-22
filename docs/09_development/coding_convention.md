# Coding Convention

## Document Purpose

This document defines coding conventions used in the WearHouse project.

The purpose of this document is to ensure that all code written by developers and AI systems follows consistent engineering standards.

Consistent coding practices improve:

- readability
- maintainability
- architectural integrity
- code review efficiency

These conventions apply to:

- backend services
- AI service implementations
- supporting infrastructure code

Mobile UI-specific conventions may define additional rules.

This document complements:

docs/09_development/development_rules.md

Development rules define **architectural constraints**, while this document defines **coding standards and implementation conventions**.

---

# Core Principles

All code in the WearHouse project must follow these principles.

- clarity over cleverness
- explicit structure over implicit behavior
- maintainability over premature optimization
- predictable architecture across modules

Code should be easy to understand by both humans and AI-assisted tools.

---

# Naming Conventions

Consistent naming improves readability and discoverability.

## Class Names

Class names must use **PascalCase**.

Examples:

```
UserService
ClosetController
RecommendationEngine
MarketplaceItemRepository
```

Class names must describe the responsibility of the class.

Avoid generic names such as:

```
Manager
Helper
Processor
```

---

## Variable Names

Variables must use **camelCase**.

Examples:

```
userId
clothingItems
recommendationResult
```

Variable names must clearly describe the stored value.

Avoid abbreviations unless widely understood.

---

## Constants

Constants must use **UPPER_SNAKE_CASE**.

Examples:

```
MAX_RECOMMENDATIONS
DEFAULT_PAGE_SIZE
JWT_EXPIRATION_SECONDS
```

Constants should represent immutable configuration values.

---

## Database Naming

Database objects must use **snake_case**.

Examples:

```
users
closet_items
recommendations
marketplace_items
chat_messages
```

Column names must also use snake_case.

Example:

```
created_at
updated_at
user_id
```

---

# Backend Architecture Conventions

The backend follows a layered architecture.

```
Controller
    ↓
Service
    ↓
Repository
    ↓
Database
```

Each layer has strict responsibilities.

Executable backend bootstrap choices such as language, framework, build tool, test stack, and backend source layout are defined in:

```
docs/03_backend/backend_bootstrap.md
```

---

## Controller Layer

Controllers handle HTTP request and response processing.

Responsibilities:

- request validation
- authentication context extraction
- response serialization

Controllers must **not contain business logic**.

Controllers must not directly access repositories.

Example responsibility:

```
HTTP request → DTO → Service call → Response
```

---

## Service Layer

Services contain business logic.

Responsibilities:

- implementing domain rules
- coordinating multiple repositories
- invoking AI services when required
- enforcing validation rules

Services must remain independent of HTTP frameworks.

---

## Repository Layer

Repositories manage database access.

Responsibilities:

- entity persistence
- database queries
- transaction interaction

Repositories must not contain business logic.

Repositories must only operate on database entities.

---

# DTO and Entity Separation

Transport objects must be separated from persistence entities.

## DTO Objects

DTOs represent data transferred through APIs.

Examples:

```
UserResponseDto
RecommendationRequestDto
ClosetItemCreateDto
```

DTOs must not contain persistence logic.

---

## Entities

Entities represent database records.

Examples:

```
User
ClothingItem
Recommendation
MarketplaceItem
```

Entities must follow the canonical schema defined in:

```
docs/canonical/canonical_data_schema.md
```

Entities must not expose transport-specific fields.

---

# Function Guidelines

Functions must be small and focused.

Recommended constraints:

```
maximum length: 30 lines
maximum nesting depth: 3 levels
```

Functions should perform a single task.

Large functions must be split into smaller helper functions.

---

# Code Formatting

Consistent formatting improves readability.

Formatting rules:

```
indentation: 4 spaces
maximum line length: 100 characters
```

Blank lines should be used to separate logical blocks.

---

# Error Handling

Errors must be handled consistently across the codebase.

Backend APIs must return errors using the canonical API format.

Example:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "description"
  }
}
```

Exceptions should be meaningful and descriptive.

Avoid catching generic exceptions unless necessary.

---

# Logging Usage

All services must use structured logging.

Logs must include contextual information such as:

```
trace_id
request_id
user_id
```

Logs should follow the logging strategy defined in:

```
docs/08_operations/logging_strategy.md
```

Sensitive data must never appear in logs.

Examples of forbidden log data:

- passwords
- tokens
- private user content

---

# Testing Conventions

Tests are required for critical business logic.

Recommended test types:

- unit tests
- integration tests
- API endpoint tests

Tests should follow the naming pattern:

```
ClassNameTest
```

Example:

```
RecommendationServiceTest
ClosetControllerTest
```

Tests must be deterministic and isolated.

---

# Code Comments

Comments should explain **why**, not **what**.

Avoid redundant comments such as:

```
increment counter by one
```

Useful comments include:

- explaining complex logic
- describing algorithm intent
- documenting architectural constraints

---

# Dependency Usage

Dependencies must be explicitly defined.

Backend dependency management examples:

```
Gradle
```

The executable backend baseline uses Java 21, Spring Boot, and Gradle as defined in:

```
docs/03_backend/backend_bootstrap.md
```

AI service dependency management:

```
requirements.txt
```

Dependencies must use fixed versions to ensure reproducible builds.

---

# AI-Generated Code Rules

AI-generated code must follow the same conventions as human-written code.

Rules include:

- follow architecture documentation
- respect canonical schema definitions
- avoid introducing undocumented entities
- maintain modular structure

AI-generated code must always be reviewed before merging.

If AI-generated code conflicts with documentation, **documentation takes priority**.

---

# Code Review Requirements

All code must pass code review before merging.

Code reviews verify:

- architecture compliance
- naming conventions
- readability
- security concerns
- schema consistency

Code reviews ensure that system integrity is maintained.

---

# Summary

Coding conventions ensure consistent and maintainable implementation across the WearHouse platform.

Key principles include:

- clear naming conventions
- strict architectural layer separation
- DTO and entity separation
- structured logging and error handling
- consistent formatting and testing practices
- safe integration of AI-generated code

These conventions improve long-term maintainability and enable effective collaboration between developers and AI systems.

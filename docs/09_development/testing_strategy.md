# Testing Strategy

## Document Purpose

This document defines the testing strategy used in the WearHouse platform.

Testing ensures that the system remains reliable, stable, and consistent with the canonical specifications.

The testing strategy covers:

- backend services
- mobile application
- AI service
- API behavior
- data schema compliance

All system components must follow the testing principles defined in this document.

---

# Testing Objectives

The primary objectives of testing include:

- verifying system correctness
- preventing regressions
- validating API behavior
- ensuring canonical schema compliance
- validating AI system outputs

Testing must ensure that system behavior remains aligned with documentation.

For executable backend implementation, the authoritative backend test stack is defined in:

```
docs/03_backend/backend_bootstrap.md
```

---

# Testing Levels

The WearHouse platform uses multiple levels of testing.

```
Unit Tests
Integration Tests
API Tests
End-to-End Tests
AI Validation Tests
```

Each level verifies a different part of the system.

---

# Unit Tests

Unit tests validate small isolated components.

Typical targets include:

- service logic
- validation functions
- utility methods
- business rules

Unit tests must not depend on external services.

Example unit test targets:

```
RecommendationService
ClosetValidation
UserProfileService
```

Unit tests should run quickly and frequently.

---

# Integration Tests

Integration tests verify interactions between components.

Examples include:

- service and repository interaction
- database queries
- transaction handling

For the executable backend baseline:

- backend integration tests use PostgreSQL-compatible behavior
- backend persistence integration tests use Testcontainers with PostgreSQL
- in-memory database substitutes are not the authoritative backend integration target
- the canonical execution environments for Testcontainers-backed backend integration tests are `WSL2` and `CI/Linux`
- Windows local development remains valid for coding and basic Gradle execution, but Windows local Docker Desktop is not the canonical backend integration-test execution environment

Integration tests ensure that components work correctly together.

---

# API Tests

API tests verify the behavior of public endpoints.

Examples include:

- request validation
- response structure
- authentication behavior
- pagination behavior

API responses must match the structures defined in:

```
docs/canonical/api_contract.md
```

Tests must validate:

- response fields
- response status codes
- error responses

For the executable backend baseline, backend API endpoint tests use Spring Boot Test with MockMvc as defined in:

```
docs/03_backend/backend_bootstrap.md
```

When backend API tests depend on Testcontainers-backed persistence, the canonical execution environments are `WSL2` and `CI/Linux`.

---

# End-to-End Tests

End-to-end tests simulate full user workflows.

Examples include:

```
user signup
closet item upload
outfit creation
recommendation generation
community post creation
```

End-to-end tests verify that multiple system components work together.

These tests typically run in staging environments.

---

# AI Validation Tests

AI functionality requires additional validation.

AI tests verify:

- output schema compliance
- hallucination prevention
- entity reference validation

Example validations include:

```
recommended_item_ids must exist
recommended_item_ids must belong to the user
AI output must match canonical schema
```

AI validation rules are defined in:

```
docs/04_ai/recommendation_contract.md
docs/10_ai_safety/hallucination_prevention.md
```

AI systems must never produce outputs that violate canonical schema definitions.

---

# Canonical Schema Tests

Canonical schema definitions are the source of truth.

Tests must verify that:

- API responses match canonical schemas
- database entities match canonical definitions
- AI outputs match canonical entity structures

Relevant schema documentation:

```
docs/canonical/canonical_data_schema.md
docs/canonical/entity_index.md
```

Schema tests prevent data model drift.

---

# Test Data Management

Test environments must use controlled test data.

Rules:

- production data must not be used in tests
- test data must be isolated
- test data must be reproducible

Test fixtures may be used to create deterministic test scenarios.

---

# Continuous Integration Testing

Automated tests must run in continuous integration pipelines.

Typical CI workflow:

```
code pushed
      ↓
build pipeline starts
      ↓
unit tests executed
      ↓
integration tests executed
      ↓
API tests executed
      ↓
build approved
```

Pull requests must pass all required tests before merging.

---

# Test Coverage

Test coverage measures the percentage of code executed by tests.

Recommended coverage targets:

```
service layer: 80%+
critical business logic: 90%+
```

Coverage metrics help identify untested code.

However, coverage alone does not guarantee correctness.

---

# Performance Testing

Performance testing verifies system scalability.

Examples include:

- API load testing
- database query performance
- AI inference latency

Performance tests help detect bottlenecks before production deployment.

---

# Regression Testing

Regression testing ensures that new changes do not break existing features.

Regression tests should cover:

- critical user flows
- API contracts
- recommendation functionality
- authentication behavior

Regression tests must run regularly.

---

# Testing Responsibilities

Testing responsibilities are shared across the development team.

Developers must:

- write unit tests for new code
- update tests when behavior changes
- ensure tests pass before merging

CI systems enforce testing rules automatically.

---

# Testing Best Practices

Recommended testing practices include:

- keep tests deterministic
- isolate test cases
- avoid fragile tests
- test behavior rather than implementation details

Tests must be reliable and easy to maintain.

---

# Summary

The WearHouse testing strategy ensures that system behavior remains stable and compliant with canonical specifications.

Key principles include:

- multi-level testing approach
- canonical schema validation
- AI output verification
- automated CI testing
- strong test coverage
- backend executable tests aligned with the backend bootstrap specification
- WSL2 or CI/Linux as the canonical execution environments for Testcontainers-backed backend integration tests

These practices ensure that the platform remains reliable as it evolves.

# Contribution Guide

## Document Purpose

This document defines how contributors should participate in the WearHouse project.

The contribution guide ensures that all changes:

- follow the system architecture
- respect canonical specifications
- maintain repository consistency
- integrate safely with existing features

These rules apply to:

- internal developers
- external contributors
- AI-assisted code generation

All contributions must follow the procedures defined in this document.

---

# Contribution Principles

The WearHouse project follows several core development principles.

Key principles include:

- documentation-first development
- canonical schema consistency
- architectural integrity
- reproducible development workflows

Contributors must prioritize system stability and maintainability.

---

# Documentation-First Development

All architectural or behavioral changes must begin with documentation updates.

Required process:

```
documentation update
        ↓
design review
        ↓
implementation
```

Documentation must be updated before implementation.

Relevant documentation includes:

- canonical data schema
- API contracts
- system architecture
- feature specifications

This rule ensures that documentation remains the source of truth.

---

# Contribution Workflow

Typical contribution workflow:

```
fork or clone repository
        ↓
create feature branch
        ↓
implement changes
        ↓
write or update tests
        ↓
create pull request
        ↓
code review
        ↓
merge into develop
```

This workflow ensures safe collaboration.

---

# Pull Request Requirements

All changes must be submitted through pull requests.

Pull requests must include:

- clear description of the change
- explanation of the motivation
- testing notes
- related issue references

Example pull request description:

```
Feature: Add outfit recommendation endpoint

Changes:
- implemented recommendation generation service
- added API endpoint
- added integration tests

Related issue:
#42
```

Clear pull requests simplify the review process.

---

# Code Review Process

All pull requests must be reviewed before merging.

Review criteria include:

- architecture compliance
- canonical schema consistency
- coding conventions
- test coverage
- security considerations

Reviewers may request modifications before approval.

Pull requests must not be merged without approval.

---

# Documentation Updates

Documentation must be updated whenever system behavior changes.

Documentation updates are required for:

- architecture changes
- API changes
- data schema changes
- new features
- AI system changes

Relevant documentation locations include:

```
docs/canonical
docs/system
docs/architecture
docs/backend
docs/mobile
docs/features
docs/ai
```

Documentation must remain synchronized with the implementation.

---

# Canonical Schema Changes

Changes to canonical schemas require special review.

Relevant documents include:

```
docs/canonical/canonical_data_schema.md
docs/canonical/api_contract.md
docs/canonical/entity_index.md
```

Schema changes may affect:

- backend services
- API responses
- AI pipelines
- database structures

Therefore schema changes require careful review.

---

# AI-Assisted Development

AI-assisted development is allowed but must follow strict rules.

AI-generated code must:

- follow repository coding conventions
- respect architecture documentation
- follow canonical schema definitions
- avoid introducing undocumented entities

AI-generated code must always be reviewed by human contributors.

Documentation always takes priority over AI-generated suggestions.

---

# Testing Requirements

New features must include tests.

Required tests may include:

- unit tests
- integration tests
- API tests

Tests must follow the testing strategy defined in:

```
docs/09_development/testing_strategy.md
```

Pull requests must pass all automated tests before merging.

---

# Branching Rules

All contributions must follow the branching strategy defined in:

```
docs/09_development/branching_strategy.md
```

Typical development flow:

```
feature branch
      ↓
pull request
      ↓
review
      ↓
merge into develop
```

Direct commits to protected branches are not allowed.

---

# Commit Message Guidelines

Commit messages must be clear and descriptive.

Recommended format:

```
type: short description

details (optional)
```

Examples:

```
feat: add outfit recommendation endpoint

fix: correct closet item validation logic

docs: update API contract documentation
```

Clear commit messages improve repository history.

---

# Security Responsibility

Contributors must consider security implications when modifying code.

Security-sensitive areas include:

- authentication
- authorization
- media uploads
- marketplace transactions
- chat messaging

Security vulnerabilities must be reported immediately.

---

# Reporting Issues

Issues should be reported through the repository issue tracker.

Issue reports should include:

- description of the problem
- reproduction steps
- expected behavior
- environment information

Clear issue reports help maintainers resolve problems quickly.

---

# Maintaining System Integrity

All contributors share responsibility for maintaining system integrity.

Contributors must ensure that changes do not violate:

- canonical schema definitions
- architecture rules
- API contract specifications
- AI safety guidelines

Maintaining consistency across the system is essential for long-term stability.

---

# Summary

The WearHouse contribution guide defines how contributors safely participate in the project.

Key principles include:

- documentation-first development
- structured pull request workflow
- mandatory code review
- canonical schema consistency
- safe AI-assisted development

Following these rules ensures that the project remains stable, maintainable, and aligned with its architectural goals.
# Branching Strategy

## Document Purpose

This document defines the Git branching strategy used in the WearHouse project.

A clear branching strategy ensures:

- predictable development workflow
- stable production releases
- safe collaboration between developers
- controlled integration of AI-generated code

All contributors must follow the branching rules defined in this document.

---

# Branch Model Overview

WearHouse uses a **trunk-based development model with controlled release branches**.

Primary branches:

```
main
develop
```

Temporary branches:

```
feature/*
bugfix/*
hotfix/*
release/*
```

Each branch type has a specific purpose.

---

# Main Branch

The `main` branch represents the **production-ready state of the system**.

Rules:

- must always remain stable
- must always pass all tests
- must be deployable at any time

Direct commits to `main` are **not allowed**.

All changes must be merged through pull requests.

---

# Develop Branch

The `develop` branch is the **primary integration branch**.

Rules:

- new features are merged into `develop`
- integration testing occurs on this branch
- unstable code must not be merged

`develop` represents the next upcoming release.

---

# Feature Branches

Feature branches are used to develop new features.

Branch naming convention:

```
feature/<feature-name>
```

Examples:

```
feature/closet-upload
feature/recommendation-engine
feature/community-posts
```

Feature branches must be created from:

```
develop
```

Development workflow:

```
develop
   ↓
feature branch created
   ↓
feature development
   ↓
pull request to develop
```

Feature branches should be short-lived.

---

# Bugfix Branches

Bugfix branches address issues discovered during development.

Branch naming convention:

```
bugfix/<issue-description>
```

Examples:

```
bugfix/closet-upload-validation
bugfix/chat-message-order
```

Bugfix branches must also originate from:

```
develop
```

---

# Release Branches

Release branches prepare the system for production deployment.

Branch naming convention:

```
release/<version>
```

Examples:

```
release/v1.0
release/v1.1
```

Release workflow:

```
develop
   ↓
release branch created
   ↓
release stabilization
   ↓
merge into main
   ↓
tag release
```

During release stabilization:

- bug fixes are allowed
- new features are not allowed

---

# Hotfix Branches

Hotfix branches fix critical issues in production.

Branch naming convention:

```
hotfix/<issue>
```

Examples:

```
hotfix/payment-validation
hotfix/authentication-error
```

Hotfix branches must originate from:

```
main
```

Hotfix workflow:

```
main
   ↓
hotfix branch created
   ↓
fix implemented
   ↓
merge into main
   ↓
merge into develop
```

This ensures that production fixes remain consistent with future development.

---

# Pull Request Workflow

All code must be merged using pull requests.

Pull request workflow:

```
feature branch
      ↓
create pull request
      ↓
automated checks
      ↓
code review
      ↓
merge into develop
```

Pull requests must include:

- description of changes
- related issue references
- testing notes

---

# Code Review Requirements

Every pull request must be reviewed.

Review criteria include:

- architecture compliance
- canonical schema compliance
- coding conventions
- security concerns
- test coverage

AI-generated code must also pass review.

No code may be merged without approval.

---

# Branch Protection Rules

Critical branches must be protected.

Protected branches:

```
main
develop
```

Protection rules include:

- pull request required for merge
- code review approval required
- automated tests must pass
- direct pushes are not allowed

These protections prevent accidental instability.

---

# Version Tagging

Production releases must be tagged.

Tag format:

```
v<major>.<minor>.<patch>
```

Examples:

```
v1.0.0
v1.1.0
v1.1.1
```

Tags allow easy identification of deployed versions.

---

# AI-Generated Code Integration

AI-generated code must follow the same branching rules.

Rules:

- AI-generated changes must be committed in feature branches
- AI-generated code must pass code review
- AI-generated code must not bypass architectural rules

AI-generated changes must remain traceable.

---

# Branch Lifecycle

Typical branch lifecycle:

```
feature branch created
        ↓
feature development
        ↓
pull request
        ↓
merge into develop
        ↓
release branch created
        ↓
merge into main
```

Branches should be deleted after merging.

Short-lived branches reduce merge conflicts.

---

# Branching Best Practices

Recommended practices include:

- keep branches short-lived
- commit frequently
- write clear commit messages
- avoid large pull requests
- rebase frequently with develop

These practices improve collaboration.

---

# Summary

The WearHouse branching strategy ensures stable development and reliable production releases.

Key principles include:

- trunk-based development with controlled releases
- protected main and develop branches
- structured feature and hotfix workflows
- mandatory code review
- safe integration of AI-generated code

Following these rules keeps the repository stable and maintainable.
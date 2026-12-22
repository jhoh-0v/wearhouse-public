# Repository Structure

## Document Purpose

This document defines the repository structure used in the WearHouse project.

A well-defined repository structure ensures:

- consistent project organization
- predictable module placement
- easier navigation for developers
- reliable AI-assisted code generation

All source code must follow the repository structure defined in this document.

New modules must not be introduced outside the defined structure.

---

# Repository Overview

The WearHouse repository contains multiple major components.

These include:

- mobile application
- backend API service
- AI service
- documentation
- infrastructure configuration

Example high-level repository structure:

```
wearhouse/
│
├── docs
│
├── backend
│
├── mobile
│
├── ai
│
├── infrastructure
│
└── scripts
```

Each directory has a specific responsibility.

---

# Documentation Directory

All system documentation is stored under:

```
docs/
```

Documentation includes:

```
canonical
system
architecture
backend
mobile
features
ai
operations
development
ai_safety
```

Documentation must remain synchronized with implementation.

Any architectural change requires documentation updates.

---

# Backend Directory

Backend services are located in:

```
backend/
```

For executable backend implementation, the authoritative backend bootstrap baseline is defined in:

```
docs/03_backend/backend_bootstrap.md
```

Example structure:

```
backend/
│
├── src
│   ├── controller
│   ├── service
│   ├── repository
│   ├── domain
│   ├── dto
│   ├── config
│   └── util
│
├── test
│
└── build.gradle
```

Backend modules follow the layered architecture defined in:

```
docs/03_backend/backend_architecture.md
```

Executable backend stack, commands, layout, and persistence bootstrap are defined in:

```
docs/03_backend/backend_bootstrap.md
```

For the executable backend baseline, relational schema migrations are authored under:

```text
database/migrations/
```

---

# Backend Module Structure

The backend organizes business logic into feature modules.

Example modules:

```
auth
user
closet
recommendation
community
marketplace
chat
media
```

Canonical executable module structure:

```
src/modules/community/controller
src/modules/community/service
src/modules/community/repository
src/modules/community/validator
src/modules/community/mapper
src/modules/community/dto
src/modules/community/entity
```

Each module must contain its own:

- service logic
- DTO definitions
- validation logic
- repository logic
- mappers when transport or persistence separation is required

Only the module structure required by the documented feature scope should be created.

---

# Mobile Directory

The mobile application is located in:

```
mobile/
```

Example structure:

```
mobile/
│
├── src
│   ├── screens
│   ├── components
│   ├── navigation
│   ├── services
│   ├── hooks
│   └── state
│
└── package.json
```

Mobile architecture rules are defined in:

```
docs/06_mobile/app_architecture.md
```

Mobile applications must not implement backend business logic.

All business logic must reside in the backend.

---

# AI Service Directory

AI service implementations are located in:

```
ai/
```

Example structure:

```
ai/
│
├── models
│
├── inference
│
├── pipelines
│
├── prompts
│
├── validation
│
└── server
```

Typical responsibilities:

models

- model loading and configuration

inference

- model inference execution

pipelines

- AI processing pipelines

prompts

- prompt templates

validation

- output validation logic

server

- API interface for backend communication

AI service rules are defined in:

```
docs/04_ai
```

AI services must not modify persistent data.

---

# Infrastructure Directory

Infrastructure configuration is located in:

```
infrastructure/
```

Example contents:

```
docker
kubernetes
terraform
deployment scripts
```

Infrastructure definitions may include:

- container configuration
- cloud deployment templates
- scaling configuration
- environment setup scripts

Infrastructure must support:

- staging environment
- production environment

---

# Scripts Directory

Operational scripts are stored under:

```
scripts/
```

Examples include:

- database migration scripts
- environment initialization scripts
- deployment helpers

Scripts must remain environment-safe and reproducible.

---

# Test Directory

Tests must exist alongside implementation.

Backend tests:

```
backend/test
```

Mobile tests:

```
mobile/tests
```

AI service tests:

```
ai/tests
```

Tests must verify system correctness and prevent regressions.

---

# Module Ownership

Each module should have clear ownership.

Example ownership model:

```
auth
user
closet
recommendation
community
marketplace
chat
media
```

Modules must not depend on each other in ways that violate architecture rules.

Cross-module interactions must occur through services.

---

# Repository Principles

The repository must follow several principles.

- predictable file locations
- clear module boundaries
- minimal cross-module coupling
- documentation aligned with implementation
- compatibility with AI-assisted development

Developers must follow this structure when introducing new code.

---

# Future Improvements

Future repository improvements may include:

- monorepo build tooling
- automated dependency graph validation
- module ownership metadata
- AI-assisted code generation templates

These improvements can further improve developer productivity.

---

# Summary

The repository structure defines how the WearHouse codebase is organized.

Key principles include:

- clear separation between backend, mobile, and AI services
- modular backend architecture
- predictable file locations
- structured documentation hierarchy
- compatibility with AI-assisted development workflows

Following this structure ensures that the system remains scalable and maintainable.

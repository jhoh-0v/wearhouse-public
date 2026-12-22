# Deployment

## Document Purpose

This document defines the deployment architecture and release process used by the WearHouse platform.

Deployment describes how system services are built, packaged, released, and operated in production environments.

The deployment process must ensure:

- reliable releases
- safe infrastructure changes
- minimal service disruption
- reproducible build environments
- controlled rollback capability

This document defines **deployment procedures and operational rules**.

Authoritative system architecture definitions remain in:

- docs/02_architecture/system_architecture.md
- docs/02_architecture/infrastructure_architecture.md
- docs/02_architecture/service_architecture.md

Operational monitoring and logging are defined in:

- docs/08_operations/monitoring.md
- docs/08_operations/logging_strategy.md

---

# Deployment Architecture

The WearHouse platform follows a **service-oriented deployment architecture**.

Core deployable components include:

- Mobile Application
- Backend API Service
- AI Service
- Database Infrastructure
- Object Storage Infrastructure

High-level deployment topology:

```
Mobile Client
      ↓
API Gateway / Load Balancer
      ↓
Backend API Instances
      ↓
Database Cluster

Backend API Instances
      ↓
AI Service Cluster

Backend API Instances
      ↓
Object Storage
```

Backend services coordinate interactions between other platform components.

---

# Deployment Environments

WearHouse uses multiple deployment environments.

## Development Environment

Used by developers for local development and testing.

Characteristics:

- local or containerized services
- development database
- mock external services
- relaxed scaling constraints

---

## Staging Environment

Used for pre-production testing.

Characteristics:

- infrastructure similar to production
- production-like service configuration
- integration testing
- release candidate validation

Staging deployments must validate:

- database migrations
- API compatibility
- AI service integration
- media storage workflows

---

## Production Environment

Serves real users.

Characteristics:

- highly available infrastructure
- monitored services
- autoscaling enabled
- strict security controls
- full operational observability

Production deployments must prioritize stability and data integrity.

---

# Containerization Strategy

Backend and AI services should be deployed using containerized infrastructure.

Containerization ensures:

- reproducible builds
- consistent runtime environments
- simplified deployment
- scalable infrastructure orchestration

Typical container workflow:

```
source code
      ↓
build container image
      ↓
push image to container registry
      ↓
deploy container image to cluster
```

Container images must be immutable once published.

---

# Backend Deployment

The backend API service contains core application logic.

Deployment characteristics:

- stateless service design
- horizontally scalable instances
- load-balanced traffic distribution

Deployment process:

```
build backend artifact
      ↓
build container image
      ↓
push container image to registry
      ↓
deploy image to API cluster
      ↓
verify service health
```

Backend instances must not store session state locally.

Session and persistent data must remain externalized.

---

# Realtime Chat Deployment

The Chat API includes the canonical WebSocket endpoint:

```
/ws/chat
```

Production-like realtime chat deployment must use an AWS ingress and backend
runtime that support long-lived WebSocket connections.

For the Spring backend runtime, the approved AWS realtime chat topology is:

```
Mobile Client
      ↓ HTTPS / WSS
Application Load Balancer
      ↓
ECS Fargate Backend Tasks
      ↓
Amazon RDS PostgreSQL

ECS Fargate Backend Tasks
      ↓
Amazon ElastiCache Redis pub/sub
```

Rules:

- AWS App Runner must not be used as the authoritative realtime chat runtime.
- Application Load Balancer must terminate HTTPS and forward WebSocket upgrade traffic to the backend task port.
- Mobile clients must use an `EXPO_PUBLIC_API_BASE_URL` whose host resolves to the WebSocket-ready backend runtime.
- Multiple backend tasks must use the Redis realtime backplane so messages created on one task can be delivered to WebSocket sessions connected to another task.
- Redis is an infrastructure backplane only; it must not persist canonical `Message` or `ChatRoom` entities.
- Canonical message creation must remain `POST /chat/messages`; WebSocket delivery must only broadcast messages already accepted by Chat Service.

The repository contains the staging AWS deployment assets for this topology:

```
infrastructure/aws/cloudformation/realtime-chat-ecs-staging.yml
scripts/deploy_tokyo_staging_realtime_ecs.ps1
scripts/smoke_realtime_chat_websocket.ps1
```

Deployment verification must include:

- backend test suite
- mobile typecheck/lint
- HTTPS API smoke against the deployed backend
- WebSocket smoke using two authenticated users in the same chat room

---

# AI Service Deployment

AI services host machine learning models used by the platform.

Examples include:

- clothing analysis models
- recommendation reasoning models
- virtual try-on generation models

AI services typically require specialized infrastructure.

Common deployment characteristics:

- GPU-enabled compute nodes
- containerized model servers
- inference worker pools

Example deployment flow:

```
build AI service image
      ↓
deploy inference workers
      ↓
load model weights
      ↓
start inference endpoints
```

AI services must remain stateless and must not access application databases directly.

All interactions must occur through backend services.

---

# Database Deployment

The database is a critical stateful component.

Database deployment responsibilities include:

- database instance provisioning
- schema migrations
- replication configuration
- backup management

Deployment sequence:

```
provision database instance
      ↓
configure access credentials
      ↓
run migration scripts
      ↓
verify schema integrity
```

Database migrations must be executed before deploying application code that depends on new schema changes.

Migration scripts must be version-controlled.

---

# Object Storage Deployment

Object storage is used to store media assets.

Examples include:

- clothing images
- user-uploaded photos
- community post media
- virtual try-on generated images

Deployment steps include:

```
provision storage bucket
      ↓
configure access permissions
      ↓
connect backend storage client
      ↓
verify upload and retrieval workflows
```

Object storage must be externally accessible by backend services.

Direct mobile client access should be avoided unless using secure upload mechanisms.

---

# Continuous Integration (CI)

Continuous integration pipelines ensure code quality before deployment.

CI pipelines must perform:

- automated test execution
- dependency verification
- build integrity validation
- static analysis checks

CI pipelines should run automatically when code changes are pushed.

CI failures must block deployment.

---

# Continuous Deployment (CD)

Continuous deployment pipelines automate the release process.

Typical pipeline flow:

```
source code commit
      ↓
CI pipeline validation
      ↓
build container images
      ↓
push images to registry
      ↓
deploy to staging
      ↓
run integration tests
      ↓
deploy to production
```

Production deployments must be controlled and observable.

---

# Release Strategies

Safe release strategies minimize service disruption.

Common release strategies include:

## Rolling Deployment

Instances are replaced gradually.

Benefits:

- minimal downtime
- continuous service availability

---

## Blue-Green Deployment

Two production environments exist:

- active environment
- standby environment

Deployment occurs on the standby environment before switching traffic.

Benefits:

- safer releases
- fast rollback capability

---

## Canary Deployment

A small portion of traffic is routed to the new version.

Benefits:

- early detection of issues
- reduced deployment risk

Release strategy selection may vary depending on service type.

---

# Database Migration Rules

Database migrations must follow strict rules.

Migration rules include:

- migrations must be backward compatible
- schema changes must not break running services
- destructive changes must occur in multiple phases
- migrations must be tested in staging

Example safe migration pattern:

```
add new column
      ↓
deploy application update
      ↓
migrate data
      ↓
remove deprecated column
```

---

# Rollback Strategy

Rollback procedures must exist for failed deployments.

Rollback may include:

- redeploying the previous service version
- restoring previous container images
- reverting configuration changes
- disabling unstable features

Database rollback must be handled carefully to avoid data corruption.

Rollback procedures must be documented and tested.

---

# Deployment Verification

After deployment, system health must be verified.

Verification steps include:

- API health checks
- service readiness checks
- monitoring metrics validation
- AI inference request verification
- storage upload tests

Monitoring dashboards must confirm that key metrics remain stable.

Deployment should be considered successful only after verification completes.

---

# Deployment Safety Principles

Deployment procedures must follow several safety principles.

- deployments must be reproducible
- deployments must be observable
- deployments must support rollback
- migrations must protect data integrity
- deployments must avoid downtime when possible

Operational safety must take precedence over release speed.

---

# Relationship with Other Operational Documents

Deployment procedures interact with several operational documents.

Relevant documents include:

- docs/08_operations/monitoring.md
- docs/08_operations/logging_strategy.md
- docs/08_operations/scaling_strategy.md
- docs/08_operations/incident_response.md

These documents define how the system is monitored, scaled, and operated after deployment.

---

# Summary

The WearHouse deployment strategy ensures that services are released safely, reproducibly, and with minimal operational risk.

Key principles include:

- containerized service deployment
- controlled CI/CD pipelines
- safe release strategies
- strict database migration rules
- rollback capability
- deployment verification through monitoring

These practices ensure stable operation of the WearHouse platform in production environments.

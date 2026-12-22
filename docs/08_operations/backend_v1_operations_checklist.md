# Backend V1 Operations Checklist

## Document Purpose

This document provides an operations and run checklist for the current backend v1 repository state.

This checklist is derived from:

- the current repository state
- the authoritative backend bootstrap and testing documents
- the current operations documents
- the latest green backend CI result

This checklist does not redefine:

- deployment architecture
- canonical APIs
- entity schemas
- service ownership

Authoritative sources remain:

- `docs/03_backend/backend_bootstrap.md`
- `docs/08_operations/environment_setup.md`
- `docs/08_operations/deployment.md`
- `docs/08_operations/monitoring.md`
- `docs/08_operations/logging_strategy.md`
- `docs/08_operations/incident_response.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`

---

# Current Release Evidence

Use the following backend v1 release evidence for handoff reference:

- repository commit: `f06c43e5668891acb4a194dc27345a7d7fc7384d`
- GitHub Actions workflow: `Backend Tests`
- workflow run: `23302733197`
- workflow result: `success`
- workflow completion time: `2026-03-19T15:33:11Z`

This CI result is the authoritative validation signal for the current backend v1 handoff.

---

# Pre-Run Checklist

Before running or validating the backend, confirm:

- repository checkout is at the intended release commit
- canonical docs under `docs/canonical/` are the reference for behavior questions
- Java 21 is available
- Gradle wrapper is available
- PostgreSQL behavior is the target persistence baseline
- environment-specific secrets are provided through environment variables
- no undocumented schema or API changes are pending

For persistence-backed integration tests, prefer:

- `WSL2`
- `CI/Linux`

This is required by:

- `docs/03_backend/backend_bootstrap.md`
- `docs/09_development/testing_strategy.md`
- `docs/08_operations/environment_setup.md`

---

# Backend Run Checklist

Use only the canonical backend bootstrap commands:

## Build

```bash
./gradlew build
```

## Run

```bash
./gradlew bootRun
```

## Test

```bash
./gradlew test
```

Before considering a backend run acceptable, confirm:

- the application starts without configuration errors
- database connectivity is established
- Flyway migrations complete successfully
- no undocumented endpoints or fields were introduced
- backend behavior remains within canonical API and service-boundary rules

---

# CI Validation Checklist

Before handoff or release, confirm:

- the target commit is pushed
- GitHub Actions `Backend Tests` completed successfully for the target commit
- failures are inspected from CI artifacts, not guessed locally
- any fix applied during the CI loop is committed separately and traceably
- final release notes reference the exact green commit and run

For the current backend v1 handoff, these checks are satisfied by:

- commit `f06c43e5668891acb4a194dc27345a7d7fc7384d`
- run `23302733197`

---

# Canonical Safety Checklist

Before approving backend changes or operating the current baseline, confirm:

- persistent entities still match `docs/canonical/canonical_data_schema.md`
- API payloads still match `docs/canonical/api_contract.md`
- error responses still match `docs/canonical/api_error_codes.md`
- service ownership still matches `docs/canonical/service_spec.md`
- AI remains a stateless computation component and does not persist directly
- mobile clients are still treated as API consumers only

If any one of these checks fails, the backend baseline must not be treated as safely aligned.

---

# Database And Migration Checklist

Before running the backend against a fresh environment, confirm:

- Flyway migrations exist only under `database/migrations/`
- migration ordering remains intact
- no undocumented schema columns or relationships were introduced
- PostgreSQL remains the target relational behavior baseline

For the current repository state, the known migration set is:

- `V1__phase1_community_post_core.sql`
- `V2__phase2_community_comments.sql`
- `V3__chat_core.sql`
- `V4__recommendation_core.sql`
- `V5__media_core_v1.sql`
- `V6__auth_v1_password_hash.sql`

---

# Monitoring Checklist

During runtime operation, confirm monitoring coverage for the backend API service includes:

- request rate
- response latency
- error rate
- service health checks
- successful request ratio

These requirements come from `docs/08_operations/monitoring.md`.

If monitoring signals show abnormal behavior:

- triage using current logs and request traces
- classify severity using `docs/08_operations/incident_response.md`
- verify whether data integrity is at risk before making changes

---

# Logging Checklist

During runtime operation, confirm backend logs remain structured and centrally accessible.

Required log fields from `docs/08_operations/logging_strategy.md` include:

- `timestamp`
- `service`
- `log_level`
- `message`
- `trace_id`
- `request_id`

Useful optional backend context includes:

- `user_id`
- `endpoint`
- `status_code`
- `latency_ms`
- `error_code`
- `component`

Operationally confirm:

- request tracing is present
- validation failures are visible in logs
- backend exceptions are captured as structured events
- logs are sufficient for incident triage

---

# Incident Response Checklist

If the backend shows correctness, availability, or latency issues:

1. Record the detection time and source.
2. Identify affected endpoint or module area.
3. Check whether users are impacted.
4. Check whether data integrity is at risk.
5. Classify severity using `docs/08_operations/incident_response.md`.
6. Use logs and metrics before applying mitigation.
7. Prefer safe recovery over speculative runtime changes.
8. Verify recovery before closing the incident.

Examples of backend incident triggers already contemplated by the operations docs include:

- backend API unavailability
- elevated error rates
- migration failures
- database connection failures
- marketplace or community workflow failures

---

# Known Operational Constraints

The following constraints are relevant to the current backend v1 baseline.

## 1. Local Windows Testcontainers Validation Is Not The Authoritative Target

When persistence-backed backend tests rely on Testcontainers, the canonical validation environments are:

- `WSL2`
- `CI/Linux`

Use CI/Linux as the final source of truth when local Windows Docker behavior differs.

## 2. This Checklist Does Not Replace Deployment Or Production Runbooks

Deployment procedures remain defined in:

- `docs/08_operations/deployment.md`

This checklist is a backend v1 handoff aid, not a replacement for environment-specific deployment automation.


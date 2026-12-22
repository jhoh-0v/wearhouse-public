# GitHub Notion Sync

## Purpose

This document defines the development-operations sync path between GitHub issues / pull
requests and the WearHouse Notion Tasks database.

This document does not define product behavior, canonical entities, API contracts, service
ownership, deployment readiness, or runtime infrastructure behavior.

Authoritative implementation and system behavior still comes from:

- `docs/MASTER_INDEX.md`
- `docs/governance/*`
- `docs/canonical/*`
- `docs/09_development/branching_strategy.md`
- `docs/09_development/contribution_guide.md`

---

## Scope

The sync is limited to development operations metadata.

In scope:

- GitHub issue title, URL, number, labels, state, and assignees
- GitHub pull request title, URL, number, labels, state, draft state, merge state, and head branch
- Notion Tasks database fields used for issue / PR tracking

Out of scope:

- modifying GitHub issues or pull requests
- changing repository code based on Notion state
- syncing secrets
- syncing canonical product data
- creating product features, entities, API behavior, or infrastructure behavior

---

## Notion Tasks Database

The current WearHouse Dev Portal Tasks database is:

- database URL: `https://www.notion.so/00000000000000000000000000000003`
- database id: `00000000000000000000000000000003`

Required properties:

- `Task`
- `Status`
- `Priority`
- `Area`
- `Owner Role`
- `GitHub Issue URL`
- `GitHub PR URL`
- `GitHub Issue Number`
- `GitHub PR Number`
- `Branch`
- `Source Docs`
- `Last Sync`
- `Notes`

---

## GitHub To Notion Mapping

### Issues

GitHub issues are synced to Tasks rows by `GitHub Issue URL`.

Status mapping:

- closed issue -> `Done`
- open issue with `blocked` label -> `Blocked`
- open issue with `in progress` or `in-progress` label -> `In Progress`
- open issue with `ready` label -> `Planned`
- otherwise -> `Planned`

### Pull Requests

GitHub pull requests are synced to Tasks rows by `GitHub PR URL`.

Status mapping:

- merged pull request -> `Done`
- closed unmerged pull request -> `Done`, with closure noted in `Notes`
- open pull request -> `In Progress`
- draft pull request -> `In Progress`, with draft state noted in `Notes`

### Labels

The sync reads labels case-insensitively.

Priority labels:

- `P0`, `priority:P0`, `priority/p0` -> `P0`
- `P1`, `priority:P1`, `priority/p1` -> `P1`
- `P2`, `priority:P2`, `priority/p2` -> `P2`
- `P3`, `priority:P3`, `priority/p3` -> `P3`

Area labels:

- `backend` -> `Backend`
- `mobile` -> `Mobile`
- `frontend` -> `Frontend`
- `ai` -> `AI`
- `database`, `db` -> `Database`
- `infra`, `infrastructure` -> `Infrastructure`
- `docs`, `documentation` -> `Docs`
- `ops`, `operations` -> `Operations`
- `qa`, `test`, `testing` -> `QA`

If no matching label exists, the sync leaves the default area as `Docs` for issues and
`Operations` for pull requests.

---

## Required GitHub Configuration

Repository secrets:

- `NOTION_TOKEN`: Notion integration token. Do not store this in the repository.

Repository variables:

- `NOTION_TASKS_DATABASE_ID`: optional override for the Tasks database id.

If the variable is not set, the workflow uses the current WearHouse Dev Portal Tasks database id
listed above.

The Notion integration must be granted access to the `WearHouse Dev Portal` page or the Tasks
database.

---

## Workflow

The sync workflow is:

- `.github/workflows/github-notion-sync.yml`

It runs:

- manually through `workflow_dispatch`
- on a schedule
- after issue events
- after pull request events

The workflow only reads GitHub metadata and writes Notion task rows.

---

## Local Dry Run

Dry-run mode validates GitHub data collection without writing to Notion:

```bash
python scripts/sync_github_to_notion.py --repo jhoh-0v/wearhouse --dry-run
```

Live sync requires:

```bash
export GITHUB_TOKEN=<token>
export NOTION_TOKEN=<notion_integration_token>
export NOTION_TASKS_DATABASE_ID=00000000000000000000000000000003
python scripts/sync_github_to_notion.py --repo jhoh-0v/wearhouse
```

On PowerShell:

```powershell
$env:GITHUB_TOKEN = "<token>"
$env:NOTION_TOKEN = "<notion_integration_token>"
$env:NOTION_TASKS_DATABASE_ID = "00000000000000000000000000000003"
python scripts/sync_github_to_notion.py --repo jhoh-0v/wearhouse
```

---

## Safety Rules

- The sync must not delete Notion rows.
- The sync must not write secrets to Notion.
- The sync must not modify GitHub issues or pull requests.
- The sync must not create or modify canonical product entities.
- Sync failures must fail the workflow rather than silently reporting success.

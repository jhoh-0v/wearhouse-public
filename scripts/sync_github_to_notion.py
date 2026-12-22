#!/usr/bin/env python3
"""Sync GitHub issue and pull request metadata into the Notion Tasks database."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any


DEFAULT_NOTION_TASKS_DATABASE_ID = "00000000000000000000000000000003"
NOTION_VERSION = "2022-06-28"

STATUS_PLANNED = "Planned"
STATUS_IN_PROGRESS = "In Progress"
STATUS_BLOCKED = "Blocked"
STATUS_DONE = "Done"

VALID_STATUS = {STATUS_PLANNED, STATUS_IN_PROGRESS, STATUS_BLOCKED, STATUS_DONE}
VALID_PRIORITY = {"P0", "P1", "P2", "P3"}
VALID_AREA = {
    "Backend",
    "Mobile",
    "Frontend",
    "AI",
    "Database",
    "Infrastructure",
    "Docs",
    "Operations",
    "QA",
}
VALID_OWNER_ROLE = {
    "Project Manager",
    "Backend Developer",
    "Mobile App Developer",
    "AI Engineer",
    "System Designer",
    "QA and Testing",
    "Infra 담당자",
}

AREA_BY_LABEL = {
    "backend": "Backend",
    "mobile": "Mobile",
    "frontend": "Frontend",
    "front": "Frontend",
    "ai": "AI",
    "database": "Database",
    "db": "Database",
    "infrastructure": "Infrastructure",
    "infra": "Infrastructure",
    "docs": "Docs",
    "documentation": "Docs",
    "ops": "Operations",
    "operations": "Operations",
    "qa": "QA",
    "test": "QA",
    "testing": "QA",
}

OWNER_BY_AREA = {
    "Backend": "Backend Developer",
    "Mobile": "Mobile App Developer",
    "Frontend": "Mobile App Developer",
    "AI": "AI Engineer",
    "Database": "Backend Developer",
    "Infrastructure": "Infra 담당자",
    "Docs": "Project Manager",
    "Operations": "Infra 담당자",
    "QA": "QA and Testing",
}


class SyncError(RuntimeError):
    """Raised when GitHub or Notion returns an unrecoverable sync error."""


@dataclass(frozen=True)
class TaskRecord:
    title: str
    status: str
    priority: str
    area: str
    owner_role: str
    source_docs: str
    notes: str
    github_issue_url: str | None = None
    github_issue_number: int | None = None
    github_pr_url: str | None = None
    github_pr_number: int | None = None
    branch: str | None = None


def main() -> int:
    args = parse_args()
    github_token = os.environ.get("GITHUB_TOKEN")
    notion_token = os.environ.get("NOTION_TOKEN")
    notion_database_id = os.environ.get(
        "NOTION_TASKS_DATABASE_ID",
        DEFAULT_NOTION_TASKS_DATABASE_ID,
    )

    if not github_token:
        raise SyncError("GITHUB_TOKEN is required.")
    if not args.dry_run and not notion_token:
        raise SyncError("NOTION_TOKEN is required unless --dry-run is used.")

    github = GitHubClient(args.repo, github_token)
    notion = NotionClient(notion_database_id, notion_token) if notion_token else None

    records = build_task_records(github, args.limit)
    print(f"Prepared {len(records)} GitHub record(s) for Notion sync.")

    if args.dry_run:
        for record in records:
            target = record.github_pr_url or record.github_issue_url
            print(f"[dry-run] {record.status}: {record.title} ({target})")
        return 0

    assert notion is not None
    for record in records:
        notion.upsert_task(record)

    print("GitHub to Notion sync completed.")
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Sync GitHub issues and pull requests to the Notion Tasks database.",
    )
    parser.add_argument(
        "--repo",
        default=os.environ.get("GITHUB_REPOSITORY", "jhoh-0v/wearhouse"),
        help="GitHub repository in owner/name form. Defaults to GITHUB_REPOSITORY.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=int(os.environ.get("GITHUB_NOTION_SYNC_LIMIT", "100")),
        help="Maximum number of issues and PRs to sync from each collection.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Read GitHub metadata and print planned changes without writing to Notion.",
    )
    return parser.parse_args()


def build_task_records(github: "GitHubClient", limit: int) -> list[TaskRecord]:
    issues = github.list_issues(limit)
    pull_requests = github.list_pull_requests(limit)

    records = [issue_to_task(issue) for issue in issues]
    records.extend(pull_request_to_task(pr) for pr in pull_requests)
    return records


def issue_to_task(issue: dict[str, Any]) -> TaskRecord:
    labels = label_names(issue)
    area = area_from_labels(labels, default="Docs")
    status = issue_status(issue, labels)
    priority = priority_from_labels(labels)
    number = int(issue["number"])
    notes = compact_notes(
        [
            "GitHub issue sync",
            f"state={issue.get('state')}",
            f"labels={', '.join(labels) if labels else 'none'}",
            f"assignees={assignee_names(issue) or 'none'}",
        ],
    )

    return TaskRecord(
        title=f"#{number} {issue.get('title', '').strip()}",
        status=status,
        priority=priority,
        area=area,
        owner_role=owner_for_area(area),
        github_issue_url=issue.get("html_url"),
        github_issue_number=number,
        source_docs=source_docs_for_area(area),
        notes=notes,
    )


def pull_request_to_task(pr: dict[str, Any]) -> TaskRecord:
    labels = label_names(pr)
    area = area_from_labels(labels, default="Operations")
    status = pull_request_status(pr)
    priority = priority_from_labels(labels)
    number = int(pr["number"])
    branch = pr.get("head", {}).get("ref")
    merged_at = pr.get("merged_at")
    notes = compact_notes(
        [
            "GitHub pull request sync",
            f"state={pr.get('state')}",
            f"draft={bool(pr.get('draft'))}",
            f"merged={bool(merged_at)}",
            f"labels={', '.join(labels) if labels else 'none'}",
            f"assignees={assignee_names(pr) or 'none'}",
        ],
    )

    return TaskRecord(
        title=f"PR #{number} {pr.get('title', '').strip()}",
        status=status,
        priority=priority,
        area=area,
        owner_role=owner_for_area(area),
        github_pr_url=pr.get("html_url"),
        github_pr_number=number,
        branch=branch,
        source_docs=source_docs_for_area(area),
        notes=notes,
    )


def issue_status(issue: dict[str, Any], labels: list[str]) -> str:
    normalized = {normalize_label(label) for label in labels}
    if issue.get("state") == "closed":
        return STATUS_DONE
    if "blocked" in normalized:
        return STATUS_BLOCKED
    if "in progress" in normalized or "in-progress" in normalized:
        return STATUS_IN_PROGRESS
    if "ready" in normalized:
        return STATUS_PLANNED
    return STATUS_PLANNED


def pull_request_status(pr: dict[str, Any]) -> str:
    if pr.get("merged_at"):
        return STATUS_DONE
    if pr.get("state") == "closed":
        return STATUS_DONE
    return STATUS_IN_PROGRESS


def label_names(item: dict[str, Any]) -> list[str]:
    return [label.get("name", "") for label in item.get("labels", []) if label.get("name")]


def assignee_names(item: dict[str, Any]) -> str:
    assignees = item.get("assignees") or []
    return ", ".join(assignee.get("login", "") for assignee in assignees if assignee.get("login"))


def area_from_labels(labels: list[str], default: str) -> str:
    for label in labels:
        normalized = normalize_label(label)
        if normalized in AREA_BY_LABEL:
            return AREA_BY_LABEL[normalized]
        for token in split_label_tokens(normalized):
            if token in AREA_BY_LABEL:
                return AREA_BY_LABEL[token]
    return default


def priority_from_labels(labels: list[str]) -> str:
    for label in labels:
        normalized = normalize_label(label)
        tokens = split_label_tokens(normalized)
        if normalized.upper() in VALID_PRIORITY:
            return normalized.upper()
        for token in tokens:
            if token.upper() in VALID_PRIORITY:
                return token.upper()
    return "P2"


def owner_for_area(area: str) -> str:
    return OWNER_BY_AREA.get(area, "Project Manager")


def source_docs_for_area(area: str) -> str:
    common = "docs/MASTER_INDEX.md; docs/governance/*"
    by_area = {
        "Backend": "docs/03_backend/*; docs/canonical/*",
        "Mobile": "docs/06_mobile/*; docs/canonical/api_contract.md",
        "Frontend": "docs/06_mobile/*; docs/canonical/api_contract.md",
        "AI": "docs/04_ai/*; docs/canonical/ai_contract.md",
        "Database": "docs/05_data/*; docs/canonical/canonical_data_schema.md",
        "Infrastructure": "docs/08_operations/*",
        "Docs": "docs/09_development/*",
        "Operations": "docs/08_operations/*",
        "QA": "docs/09_development/testing_strategy.md",
    }
    return f"{common}; {by_area.get(area, 'docs/09_development/*')}"


def normalize_label(label: str) -> str:
    return label.strip().lower()


def split_label_tokens(label: str) -> list[str]:
    return [token for token in label.replace(":", "/").replace("-", "/").split("/") if token]


def compact_notes(parts: list[str]) -> str:
    return " | ".join(part for part in parts if part)


class GitHubClient:
    def __init__(self, repo: str, token: str) -> None:
        if "/" not in repo:
            raise SyncError("--repo must use owner/name format.")
        self.repo = repo
        self.token = token

    def list_issues(self, limit: int) -> list[dict[str, Any]]:
        issues = self._get_paginated(
            f"https://api.github.com/repos/{self.repo}/issues",
            {
                "state": "all",
                "sort": "updated",
                "direction": "desc",
                "per_page": "100",
            },
            limit,
        )
        return [issue for issue in issues if "pull_request" not in issue]

    def list_pull_requests(self, limit: int) -> list[dict[str, Any]]:
        return self._get_paginated(
            f"https://api.github.com/repos/{self.repo}/pulls",
            {
                "state": "all",
                "sort": "updated",
                "direction": "desc",
                "per_page": "100",
            },
            limit,
        )

    def _get_paginated(
        self,
        url: str,
        params: dict[str, str],
        limit: int,
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        page = 1
        while len(results) < limit:
            params_with_page = dict(params)
            params_with_page["page"] = str(page)
            response = self._request("GET", url, query=params_with_page)
            if not isinstance(response, list):
                raise SyncError(f"Expected a list response from GitHub: {url}")
            if not response:
                break
            results.extend(response)
            if len(response) < int(params.get("per_page", "100")):
                break
            page += 1
        return results[:limit]

    def _request(
        self,
        method: str,
        url: str,
        query: dict[str, str] | None = None,
    ) -> Any:
        if query:
            url = f"{url}?{urllib.parse.urlencode(query)}"
        headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {self.token}",
            "User-Agent": "wearhouse-github-notion-sync",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        return request_json(method, url, headers=headers)


class NotionClient:
    def __init__(self, database_id: str, token: str) -> None:
        self.database_id = database_id
        self.token = token

    def upsert_task(self, record: TaskRecord) -> None:
        page_id = self.find_existing_page(record)
        properties = notion_properties(record)
        if page_id:
            self._request("PATCH", f"https://api.notion.com/v1/pages/{page_id}", {"properties": properties})
            print(f"Updated Notion task: {record.title}")
        else:
            payload = {
                "parent": {"database_id": self.database_id},
                "properties": properties,
            }
            self._request("POST", "https://api.notion.com/v1/pages", payload)
            print(f"Created Notion task: {record.title}")

    def find_existing_page(self, record: TaskRecord) -> str | None:
        filters: list[dict[str, Any]] = []
        if record.github_issue_url:
            filters.append(
                {
                    "property": "GitHub Issue URL",
                    "url": {"equals": record.github_issue_url},
                },
            )
        if record.github_pr_url:
            filters.append(
                {
                    "property": "GitHub PR URL",
                    "url": {"equals": record.github_pr_url},
                },
            )
        if not filters:
            return None

        query_filter = filters[0] if len(filters) == 1 else {"or": filters}
        payload = {"filter": query_filter, "page_size": 1}
        response = self._request(
            "POST",
            f"https://api.notion.com/v1/databases/{self.database_id}/query",
            payload,
        )
        results = response.get("results", [])
        if not results:
            return None
        return results[0]["id"]

    def _request(self, method: str, url: str, payload: dict[str, Any] | None = None) -> Any:
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
            "Notion-Version": NOTION_VERSION,
            "User-Agent": "wearhouse-github-notion-sync",
        }
        return request_json(method, url, headers=headers, payload=payload, retry_on_rate_limit=True)


def notion_properties(record: TaskRecord) -> dict[str, Any]:
    today = dt.date.today().isoformat()
    properties: dict[str, Any] = {
        "Task": {"title": [{"text": {"content": truncate(record.title, 2000)}}]},
        "Status": select_property(record.status, VALID_STATUS),
        "Priority": select_property(record.priority, VALID_PRIORITY),
        "Area": select_property(record.area, VALID_AREA),
        "Owner Role": select_property(record.owner_role, VALID_OWNER_ROLE),
        "Source Docs": rich_text_property(record.source_docs),
        "Last Sync": {"date": {"start": today}},
        "Notes": rich_text_property(record.notes),
    }
    if record.github_issue_url:
        properties["GitHub Issue URL"] = {"url": record.github_issue_url}
    if record.github_issue_number is not None:
        properties["GitHub Issue Number"] = {"number": record.github_issue_number}
    if record.github_pr_url:
        properties["GitHub PR URL"] = {"url": record.github_pr_url}
    if record.github_pr_number is not None:
        properties["GitHub PR Number"] = {"number": record.github_pr_number}
    if record.branch:
        properties["Branch"] = rich_text_property(record.branch)
    return properties


def select_property(value: str, allowed_values: set[str]) -> dict[str, Any]:
    if value not in allowed_values:
        raise SyncError(f"Invalid select value: {value}")
    return {"select": {"name": value}}


def rich_text_property(value: str) -> dict[str, Any]:
    return {"rich_text": [{"text": {"content": truncate(value, 2000)}}]} if value else {"rich_text": []}


def truncate(value: str, limit: int) -> str:
    return value if len(value) <= limit else value[: limit - 3] + "..."


def request_json(
    method: str,
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any] | None = None,
    retry_on_rate_limit: bool = False,
) -> Any:
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            response_body = response.read().decode("utf-8")
            return json.loads(response_body) if response_body else {}
    except urllib.error.HTTPError as error:
        response_body = error.read().decode("utf-8", errors="replace")
        if retry_on_rate_limit and error.code == 429:
            retry_after = int(error.headers.get("Retry-After", "1"))
            time.sleep(min(retry_after, 30))
            return request_json(method, url, headers, payload, retry_on_rate_limit=False)
        raise SyncError(f"{method} {url} failed with HTTP {error.code}: {response_body}") from error
    except urllib.error.URLError as error:
        raise SyncError(f"{method} {url} failed: {error.reason}") from error


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SyncError as exc:
        print(f"error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc

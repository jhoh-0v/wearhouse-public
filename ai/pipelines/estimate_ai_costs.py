from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class OperationCostInput:
    name: str
    active_users: int
    days: int
    calls_per_user_per_day: float
    input_tokens_per_call: int
    output_tokens_per_call: int
    input_usd_per_million_tokens: float
    output_usd_per_million_tokens: float
    retry_rate: float = 0.0


def estimate_operation_cost(operation: OperationCostInput) -> dict:
    base_calls = operation.active_users * operation.days * operation.calls_per_user_per_day
    billable_calls = base_calls * (1.0 + operation.retry_rate)
    input_cost = billable_calls * operation.input_tokens_per_call * operation.input_usd_per_million_tokens / 1_000_000
    output_cost = billable_calls * operation.output_tokens_per_call * operation.output_usd_per_million_tokens / 1_000_000
    total_cost = input_cost + output_cost

    return {
        "name": operation.name,
        "base_calls": round(base_calls, 3),
        "billable_calls": round(billable_calls, 3),
        "input_cost_usd": round(input_cost, 6),
        "output_cost_usd": round(output_cost, 6),
        "total_cost_usd": round(total_cost, 6),
    }


def estimate_costs(operations: list[OperationCostInput]) -> dict:
    rows = [estimate_operation_cost(operation) for operation in operations]
    total = round(sum(row["total_cost_usd"] for row in rows), 6)
    return {
        "operations": rows,
        "total_cost_usd": total,
    }


def load_operations(path: Path) -> list[OperationCostInput]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    defaults = payload.get("defaults", {})
    operations = []
    for item in payload.get("operations", []):
        operations.append(OperationCostInput(**{**defaults, **item}))
    return operations


def main() -> int:
    parser = argparse.ArgumentParser(description="Estimate AI token costs from local usage assumptions.")
    parser.add_argument("path", type=Path, help="JSON file containing operation usage and token price assumptions.")
    args = parser.parse_args()

    report = estimate_costs(load_operations(args.path))
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())


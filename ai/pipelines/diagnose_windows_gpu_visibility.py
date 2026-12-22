from __future__ import annotations

import argparse
import json
import os
import subprocess
from pathlib import Path
from typing import Any, Callable, Sequence


DEFAULT_EXPECTED_GPU_TERMS = ("9070",)
DEVICE_PROBLEM_HINTS = {
    "45": "device_is_not_currently_connected_or_started",
    "CM_PROB_PHANTOM": "device_is_not_currently_connected_or_started",
    "0": "device_started_normally",
    "CM_PROB_NONE": "device_started_normally",
}


def diagnose_windows_gpu_visibility(
    expected_gpu_terms: Sequence[str] = DEFAULT_EXPECTED_GPU_TERMS,
    training_runtime_report: dict[str, Any] | None = None,
    require_expected_gpu: bool = False,
    timeout_seconds: int = 30,
    runner: Callable[[Sequence[str], int], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    command_runner = runner or run_command
    active_adapters = collect_windows_video_controllers(timeout_seconds, command_runner)
    pnp_devices = collect_pnp_display_devices(timeout_seconds, command_runner)
    findings: list[dict[str, Any]] = []
    active_expected = matching_video_controllers(active_adapters, expected_gpu_terms)
    pnp_expected = matching_pnp_devices(pnp_devices, expected_gpu_terms)
    inactive_expected = [
        device for device in pnp_expected
        if not pnp_device_started(device)
    ]

    if expected_gpu_terms and not active_expected:
        finding = error if require_expected_gpu else warning
        findings.append(finding(
            "expected_gpu_not_in_active_video_controllers",
            f"Expected GPU terms {list(expected_gpu_terms)} were not found among active video controllers.",
        ))
    if expected_gpu_terms and not pnp_expected:
        finding = error if require_expected_gpu else warning
        findings.append(finding(
            "expected_gpu_not_in_pnp_display_devices",
            f"Expected GPU terms {list(expected_gpu_terms)} were not found among PnP display devices.",
        ))
    if inactive_expected:
        findings.append(error(
            "expected_gpu_present_but_not_started",
            f"Expected GPU is present in PnP but not started: {summarize_pnp_devices(inactive_expected)}",
        ))

    directml = summarize_directml(training_runtime_report)
    if directml["available"] and not directml_expected_device(directml, expected_gpu_terms):
        findings.append(warning(
            "directml_is_using_non_expected_gpu",
            f"DirectML is using {directml['device_name']!r}, not expected terms {list(expected_gpu_terms)}.",
        ))
    if directml["imported"] is False:
        findings.append(warning(
            "directml_runtime_not_importable",
            str(directml.get("import_error") or "torch-directml could not be imported."),
        ))

    low_vram_active = [
        adapter for adapter in active_adapters
        if adapter_ram(adapter) > 0 and adapter_ram(adapter) < 4 * 1024 * 1024 * 1024
    ]
    if low_vram_active and not active_expected:
        findings.append(warning(
            "only_low_vram_active_adapter_detected",
            f"Only low-VRAM active display adapters were detected: {summarize_video_controllers(low_vram_active)}",
        ))

    passed = not any(finding["severity"] == "error" for finding in findings)
    return {
        "passed": passed,
        "findings": findings,
        "expected_gpu_terms": list(expected_gpu_terms),
        "require_expected_gpu": require_expected_gpu,
        "active_video_controllers": active_adapters,
        "pnp_display_devices": pnp_devices,
        "matching_active_video_controllers": active_expected,
        "matching_pnp_display_devices": pnp_expected,
        "inactive_matching_pnp_display_devices": inactive_expected,
        "directml": directml,
        "next_actions": next_actions(findings),
    }


def collect_windows_video_controllers(
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> list[dict[str, Any]]:
    if os.name != "nt":
        return []
    command = (
        "Get-CimInstance Win32_VideoController | "
        "Select-Object Name,AdapterRAM,DriverVersion,DriverDate,PNPDeviceID,Status | "
        "ConvertTo-Json -Depth 4"
    )
    return json_rows(runner(["powershell", "-NoProfile", "-Command", command], timeout_seconds))


def collect_pnp_display_devices(
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> list[dict[str, Any]]:
    if os.name != "nt":
        return []
    command = (
        "$devices = Get-PnpDevice -Class Display -ErrorAction SilentlyContinue; "
        "$devices | ForEach-Object { "
        "$device = $_; "
        "$props = @{}; "
        "Get-PnpDeviceProperty -InstanceId $device.InstanceId -ErrorAction SilentlyContinue | "
        "ForEach-Object { $props[$_.KeyName] = $_.Data }; "
        "[pscustomobject]@{ "
        "Status = $device.Status; "
        "Class = $device.Class; "
        "FriendlyName = $device.FriendlyName; "
        "InstanceId = $device.InstanceId; "
        "Problem = $device.Problem; "
        "IsPresent = $props['DEVPKEY_Device_IsPresent']; "
        "HasProblem = $props['DEVPKEY_Device_HasProblem']; "
        "DevNodeStatus = $props['DEVPKEY_Device_DevNodeStatus']; "
        "ProblemCode = $props['DEVPKEY_Device_ProblemCode']; "
        "ProblemStatus = $props['DEVPKEY_Device_ProblemStatus']; "
        "DriverVersion = $props['DEVPKEY_Device_DriverVersion']; "
        "DriverDate = $props['DEVPKEY_Device_DriverDate'] "
        "} "
        "} | "
        "ConvertTo-Json -Depth 4"
    )
    return json_rows(runner(["powershell", "-NoProfile", "-Command", command], timeout_seconds))


def json_rows(result: dict[str, Any]) -> list[dict[str, Any]]:
    stdout = str(result.get("stdout") or "").strip()
    if not stdout:
        return []
    try:
        payload = json.loads(stdout)
    except json.JSONDecodeError:
        return []
    if isinstance(payload, list):
        return [dict(item) for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        return [payload]
    return []


def matching_video_controllers(
    adapters: Sequence[dict[str, Any]],
    expected_gpu_terms: Sequence[str],
) -> list[dict[str, Any]]:
    return [
        adapter for adapter in adapters
        if text_matches_terms(str(adapter.get("Name") or ""), expected_gpu_terms)
    ]


def matching_pnp_devices(
    devices: Sequence[dict[str, Any]],
    expected_gpu_terms: Sequence[str],
) -> list[dict[str, Any]]:
    return [
        device for device in devices
        if text_matches_terms(str(device.get("FriendlyName") or device.get("Name") or ""), expected_gpu_terms)
    ]


def text_matches_terms(value: str, expected_gpu_terms: Sequence[str]) -> bool:
    lowered = value.lower()
    return any(str(term).lower() in lowered for term in expected_gpu_terms)


def pnp_device_started(device: dict[str, Any]) -> bool:
    if device.get("IsPresent") is False:
        return False
    status = str(device.get("Status") or "").strip().lower()
    problem = str(device.get("Problem") or "").strip()
    return status == "ok" and problem in {"", "0", "CM_PROB_NONE"}


def summarize_directml(training_runtime_report: dict[str, Any] | None) -> dict[str, Any]:
    report = training_runtime_report or {}
    return {
        "available": report.get("directml_available") is True,
        "imported": report.get("directml_imported"),
        "import_error": report.get("directml_import_error"),
        "backend_used": report.get("backend_used"),
        "device_name": clean_device_name(report.get("device_name") or report.get("directml_device_name")),
        "gpu_available": report.get("gpu_available") is True,
    }


def directml_expected_device(directml: dict[str, Any], expected_gpu_terms: Sequence[str]) -> bool:
    device_name = str(directml.get("device_name") or "")
    return not expected_gpu_terms or text_matches_terms(device_name, expected_gpu_terms)


def clean_device_name(value: Any) -> str | None:
    if value is None:
        return None
    cleaned = str(value).replace("\x00", "").strip()
    return cleaned or None


def adapter_ram(adapter: dict[str, Any]) -> int:
    try:
        return int(adapter.get("AdapterRAM") or 0)
    except (TypeError, ValueError):
        return 0


def summarize_pnp_devices(devices: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "name": device.get("FriendlyName") or device.get("Name"),
            "status": device.get("Status"),
            "problem": device.get("Problem"),
            "problem_hint": DEVICE_PROBLEM_HINTS.get(str(device.get("Problem") or "")),
            "is_present": device.get("IsPresent"),
            "has_problem": device.get("HasProblem"),
            "problem_code": device.get("ProblemCode"),
            "problem_status": device.get("ProblemStatus"),
            "dev_node_status": device.get("DevNodeStatus"),
            "driver_version": device.get("DriverVersion"),
            "driver_date": device.get("DriverDate"),
            "instance_id": device.get("InstanceId"),
        }
        for device in devices
    ]


def summarize_video_controllers(adapters: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "name": adapter.get("Name"),
            "adapter_ram": adapter.get("AdapterRAM"),
            "driver_version": adapter.get("DriverVersion"),
            "status": adapter.get("Status"),
        }
        for adapter in adapters
    ]


def next_actions(findings: Sequence[dict[str, Any]]) -> list[str]:
    codes = {str(finding.get("code")) for finding in findings}
    actions: set[str] = set()
    if "expected_gpu_present_but_not_started" in codes:
        actions.add("fix_windows_device_manager_or_driver_until_expected_gpu_status_is_ok")
        actions.add("rerun_directml_probe_after_9070xt_is_active")
    if "expected_gpu_not_in_active_video_controllers" in codes:
        actions.add("verify_monitor_cable_pcie_power_bios_and_driver_visibility")
    if "directml_runtime_not_importable" in codes:
        actions.add("run_setup_ai_directml_runtime")
    if "directml_is_using_non_expected_gpu" in codes:
        actions.add("make_9070xt_the_visible_directml_adapter_before_training_claim")
    if not actions:
        actions.add("gpu_visibility_evidence_is_current")
    return sorted(actions)


def run_command(args: Sequence[str], timeout_seconds: int) -> dict[str, Any]:
    try:
        completed = subprocess.run(
            list(args),
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
        return {
            "exit_code": completed.returncode,
            "stdout": completed.stdout,
            "stderr": completed.stderr,
        }
    except subprocess.TimeoutExpired as exception:
        return {
            "exit_code": None,
            "stdout": exception.stdout or "",
            "stderr": (exception.stderr or "") + f"\nTimed out after {timeout_seconds}s",
        }


def error(code: str, message: str) -> dict[str, str]:
    return {"severity": "error", "code": code, "message": message}


def warning(code: str, message: str) -> dict[str, str]:
    return {"severity": "warning", "code": code, "message": message}


def load_optional_json(path: Path | None) -> dict[str, Any] | None:
    if path is None or not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Diagnose Windows GPU visibility for local AI training readiness.")
    parser.add_argument("--expected-gpu-term", action="append")
    parser.add_argument("--training-runtime-report", type=Path)
    parser.add_argument("--require-expected-gpu", action="store_true")
    parser.add_argument("--timeout-seconds", type=int, default=30)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report = diagnose_windows_gpu_visibility(
        expected_gpu_terms=tuple(args.expected_gpu_term or DEFAULT_EXPECTED_GPU_TERMS),
        training_runtime_report=load_optional_json(args.training_runtime_report),
        require_expected_gpu=args.require_expected_gpu,
        timeout_seconds=args.timeout_seconds,
    )
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["passed"] or args.allow_fail else 1


if __name__ == "__main__":
    raise SystemExit(main())

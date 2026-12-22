from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Iterable, Sequence


DEFAULT_PACKAGES = (
    "torch",
    "torchvision",
    "torchaudio",
    "rocm",
    "rocm-sdk-core",
    "rocm-sdk-devel",
    "rocm-sdk-libraries-custom",
)
DEFAULT_EXPECTED_GPU_TERMS = ("9070",)


def diagnose_rocm_runtime(
    python_path: Path,
    expected_gpu_terms: Sequence[str] = DEFAULT_EXPECTED_GPU_TERMS,
    require_expected_gpu: bool = False,
    timeout_seconds: int = 30,
    runner: Callable[[Sequence[str], int], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    command_runner = runner or run_command
    findings: list[dict[str, Any]] = []
    python_info = collect_python_info(python_path, timeout_seconds, command_runner)
    packages = collect_packages(python_path, timeout_seconds, command_runner)
    site_packages = collect_site_packages(python_path, timeout_seconds, command_runner)
    dlls = scan_rocm_dlls(site_packages)
    gpus = collect_windows_gpus(timeout_seconds, command_runner)
    display_devices = collect_pnp_display_devices(timeout_seconds, command_runner)
    probe = collect_training_probe(python_path, timeout_seconds, command_runner)
    path_hints = path_entries_with(("amd", "rocm", "hip"))

    summarize_findings(
        findings=findings,
        python_info=python_info,
        packages=packages,
        dlls=dlls,
        gpus=gpus,
        display_devices=display_devices,
        probe=probe,
        expected_gpu_terms=expected_gpu_terms,
        require_expected_gpu=require_expected_gpu,
    )

    return {
        "passed": not any(finding["severity"] == "error" for finding in findings),
        "findings": findings,
        "python_path": str(python_path),
        "python": python_info,
        "packages": packages,
        "site_packages": [str(path) for path in site_packages],
        "rocm_dlls": dlls,
        "system_gpus": gpus,
        "pnp_display_devices": display_devices,
        "training_probe": probe,
        "path_hints": path_hints,
        "expected_gpu_terms": list(expected_gpu_terms),
        "require_expected_gpu": require_expected_gpu,
    }


def collect_python_info(
    python_path: Path,
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> dict[str, Any]:
    script = (
        "import json,platform,sys;"
        "print(json.dumps({"
        "'executable':sys.executable,"
        "'version':sys.version,"
        "'prefix':sys.prefix,"
        "'base_prefix':sys.base_prefix,"
        "'platform':platform.platform()"
        "}, sort_keys=True))"
    )
    result = runner([str(python_path), "-c", script], timeout_seconds)
    return parse_json_stdout(result)


def collect_packages(
    python_path: Path,
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> dict[str, Any]:
    result = runner([str(python_path), "-m", "pip", "show", *DEFAULT_PACKAGES], timeout_seconds)
    return parse_pip_show(result.get("stdout", ""))


def collect_site_packages(
    python_path: Path,
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> list[Path]:
    script = "import json,site; print(json.dumps(site.getsitepackages(), sort_keys=True))"
    result = runner([str(python_path), "-c", script], timeout_seconds)
    payload = parse_json_stdout(result)
    if isinstance(payload, list):
        return dedupe_paths(Path(str(item)) for item in payload)
    return []


def scan_rocm_dlls(site_packages: Sequence[Path]) -> dict[str, Any]:
    targets = {
        "amdhip": "*amdhip*.dll",
        "hiprtc": "*hiprtc*.dll",
        "torch_hip": "torch_hip.dll",
        "c10_hip": "c10_hip.dll",
        "hipblas": "hipblas*.dll",
    }
    found: dict[str, list[dict[str, Any]]] = {}
    for label, pattern in targets.items():
        seen: set[Path] = set()
        rows: list[dict[str, Any]] = []
        for root in site_packages:
            if not root.exists():
                continue
            for path in root.rglob(pattern):
                resolved = path.resolve()
                if resolved in seen:
                    continue
                seen.add(resolved)
                rows.append({"path": str(path), "size_bytes": path.stat().st_size})
        found[label] = rows[:20]
    return found


def collect_windows_gpus(
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> list[dict[str, Any]]:
    if os.name != "nt":
        return []

    command = (
        "Get-CimInstance Win32_VideoController | "
        "Select-Object Name,AdapterRAM,DriverVersion,DriverDate,PNPDeviceID | "
        "ConvertTo-Json -Depth 4"
    )
    result = runner(["powershell", "-NoProfile", "-Command", command], timeout_seconds)
    payload = parse_json_stdout(result)
    if isinstance(payload, list):
        return [dict(item) for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        return [payload]
    return []


def collect_pnp_display_devices(
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> list[dict[str, Any]]:
    if os.name != "nt":
        return []

    command = (
        "Get-PnpDevice -Class Display -ErrorAction SilentlyContinue | "
        "Select-Object Status,Class,FriendlyName,InstanceId,Problem | "
        "ConvertTo-Json -Depth 4"
    )
    result = runner(["powershell", "-NoProfile", "-Command", command], timeout_seconds)
    payload = parse_json_stdout(result)
    if isinstance(payload, list):
        return [dict(item) for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        return [payload]
    return []


def collect_training_probe(
    python_path: Path,
    timeout_seconds: int,
    runner: Callable[[Sequence[str], int], dict[str, Any]],
) -> dict[str, Any]:
    result = runner(
        [str(python_path), "-m", "ai.pipelines.check_training_device"],
        timeout_seconds,
    )
    parsed = parse_json_stdout(result)
    return {
        "exit_code": result.get("exit_code"),
        "stdout": result.get("stdout", "")[:2000],
        "stderr": result.get("stderr", "")[:2000],
        "parsed": parsed if isinstance(parsed, dict) else None,
    }


def summarize_findings(
    findings: list[dict[str, Any]],
    python_info: dict[str, Any],
    packages: dict[str, Any],
    dlls: dict[str, Any],
    gpus: list[dict[str, Any]],
    display_devices: list[dict[str, Any]],
    probe: dict[str, Any],
    expected_gpu_terms: Sequence[str],
    require_expected_gpu: bool,
) -> None:
    if not python_info:
        findings.append(error("rocm_python_unavailable", "ROCm Python did not return basic interpreter information."))

    torch_package = packages.get("torch")
    if torch_package is None:
        findings.append(error("rocm_torch_not_installed", "torch is not installed in the ROCm Python environment."))
    elif "+rocm" not in str(torch_package.get("Version", "")).lower():
        findings.append(warning("torch_is_not_rocm_build", f"torch version is {torch_package.get('Version')}"))

    if not dlls.get("amdhip"):
        findings.append(error("rocm_amdhip_dll_missing", "ROCm amdhip DLL was not found under site-packages."))
    if not dlls.get("torch_hip"):
        findings.append(error("torch_hip_dll_missing", "torch_hip.dll was not found under site-packages."))

    probe_exit = int(probe.get("exit_code") if probe.get("exit_code") is not None else -9999)
    probe_parsed = probe.get("parsed")
    if probe_exit != 0 and not probe_parsed:
        findings.append(error(
            "rocm_torch_probe_process_failed",
            f"torch probe process exited before JSON output. exit_code={probe_exit}",
        ))
    elif isinstance(probe_parsed, dict) and not probe_parsed.get("torch_available"):
        findings.append(error(
            "rocm_torch_import_failed",
            str(probe_parsed.get("error") or "torch import failed"),
        ))

    gpu_names = [str(gpu.get("Name") or gpu.get("name") or "") for gpu in gpus]
    pnp_names = [str(device.get("FriendlyName") or device.get("Name") or "") for device in display_devices]
    active_expected = matching_active_devices(display_devices, expected_gpu_terms)
    inactive_expected = matching_inactive_devices(display_devices, expected_gpu_terms)
    if expected_gpu_terms and not active_expected:
        severity_fn = error if require_expected_gpu else warning
        findings.append(severity_fn(
            "expected_discrete_gpu_not_visible",
            f"expected GPU terms {list(expected_gpu_terms)} were not found in active adapters: {gpu_names}",
        ))
    if inactive_expected:
        findings.append(error(
            "expected_discrete_gpu_disconnected",
            f"expected GPU appears in PnP but is not started: {inactive_expected}",
        ))

    low_vram_gpus = [
        gpu for gpu in gpus
        if int(gpu.get("AdapterRAM") or 0) > 0 and int(gpu.get("AdapterRAM") or 0) < 4 * 1024 * 1024 * 1024
    ]
    if low_vram_gpus and not active_expected:
        findings.append(warning(
            "only_low_vram_display_adapter_active",
            f"active display adapters look too small for local training: {gpu_names or pnp_names}",
        ))


def path_entries_with(terms: Sequence[str]) -> list[str]:
    entries = os.environ.get("PATH", "").split(os.pathsep)
    return [
        entry
        for entry in entries
        if any(term.lower() in entry.lower() for term in terms)
    ]


def matching_active_devices(devices: Sequence[dict[str, Any]], terms: Sequence[str]) -> list[dict[str, Any]]:
    matches = []
    for device in devices:
        name = str(device.get("FriendlyName") or device.get("Name") or "")
        status = str(device.get("Status") or "")
        problem = str(device.get("Problem") or "")
        if any(term.lower() in name.lower() for term in terms) and status.lower() == "ok" and problem in {"", "CM_PROB_NONE"}:
            matches.append({
                "name": name,
                "status": status,
                "problem": problem,
                "instance_id": device.get("InstanceId"),
            })
    return matches


def matching_inactive_devices(devices: Sequence[dict[str, Any]], terms: Sequence[str]) -> list[dict[str, Any]]:
    matches = []
    for device in devices:
        name = str(device.get("FriendlyName") or device.get("Name") or "")
        status = str(device.get("Status") or "")
        problem = str(device.get("Problem") or "")
        if any(term.lower() in name.lower() for term in terms) and not (
            status.lower() == "ok" and problem in {"", "CM_PROB_NONE"}
        ):
            matches.append({
                "name": name,
                "status": status,
                "problem": problem,
                "instance_id": device.get("InstanceId"),
            })
    return matches


def dedupe_paths(paths: Iterable[Path]) -> list[Path]:
    selected: list[Path] = []
    seen: set[Path] = set()
    for path in paths:
        key = path.resolve() if path.exists() else path
        if key in seen:
            continue
        seen.add(key)
        selected.append(path)
    return selected


def parse_json_stdout(result: dict[str, Any]) -> Any:
    stdout = str(result.get("stdout") or "").strip()
    if not stdout:
        return {}
    try:
        return json.loads(stdout)
    except json.JSONDecodeError:
        return {}


def parse_pip_show(stdout: str) -> dict[str, dict[str, str]]:
    packages: dict[str, dict[str, str]] = {}
    current: dict[str, str] = {}
    for line in stdout.splitlines():
        if line.strip() == "---":
            if current.get("Name"):
                packages[current["Name"]] = current
            current = {}
            continue
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        current[key.strip()] = value.strip()
    if current.get("Name"):
        packages[current["Name"]] = current
    return packages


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


def main() -> int:
    parser = argparse.ArgumentParser(description="Diagnose a Windows ROCm/PyTorch runtime without importing torch in-process.")
    parser.add_argument("--python-path", required=True, type=Path)
    parser.add_argument("--expected-gpu-term", action="append")
    parser.add_argument("--require-expected-gpu", action="store_true")
    parser.add_argument("--timeout-seconds", type=int, default=30)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report = diagnose_rocm_runtime(
        python_path=args.python_path,
        expected_gpu_terms=tuple(args.expected_gpu_term or DEFAULT_EXPECTED_GPU_TERMS),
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

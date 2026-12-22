from __future__ import annotations

import argparse
import importlib
import json
import time
from pathlib import Path
from typing import Any


def check_device(
    matrix_size: int = 128,
    run_matmul: bool = False,
    max_matrix_size: int = 512,
    max_gpu_memory_fraction: float | None = None,
    backend: str = "cpu",
    directml_device_index: int | None = None,
    directml_device_name_contains: str | None = None,
) -> dict[str, Any]:
    try:
        import torch
    except ImportError as exception:
        return {
            "torch_available": False,
            "error": f"torch import failed: {exception}",
        }
    except Exception as exception:
        return {
            "torch_available": False,
            "error": f"torch import failed: {exception.__class__.__name__}: {exception}",
        }

    directml, directml_import = import_optional_directml()
    backend_requested = normalize_backend(backend)
    cuda_available = bool(torch.cuda.is_available())
    directml_available = directml_is_available(directml)
    backend_used = select_backend(backend_requested, cuda_available, directml_available)
    selected_directml_index = (
        select_directml_device_index(directml, directml_device_index, directml_device_name_contains)
        if directml_available
        else None
    )
    selected_directml_name = (
        clean_device_name(directml_device_name(directml, selected_directml_index))
        if directml_available and selected_directml_index is not None
        else None
    )
    info: dict[str, Any] = {
        "torch_available": True,
        "torch_version": getattr(torch, "__version__", None),
        "hip_version": getattr(getattr(torch, "version", None), "hip", None),
        "backend_requested": backend_requested,
        "backend_used": backend_used,
        "gpu_available": backend_used in {"cuda", "directml"},
        "cuda_available": cuda_available,
        "directml_available": directml_available,
        "directml_device_count": directml_device_count(directml) if directml_available else 0,
        "directml_device_index": selected_directml_index,
        "directml_device_name": selected_directml_name,
        "directml_device_names": directml_device_names(directml) if directml_available else [],
        "directml_device_name_contains": directml_device_name_contains,
        "directml_imported": directml is not None,
        "directml_import_error": directml_import.get("error"),
        "device_count": int(torch.cuda.device_count()) if cuda_available else 0,
        "device_name": None,
        "matrix_size": matrix_size,
        "matmul_requested": run_matmul,
        "matmul_elapsed_seconds": None,
        "max_matrix_size": max_matrix_size,
        "max_gpu_memory_fraction": max_gpu_memory_fraction,
        "memory_fraction_applied": None,
        "memory_total_bytes": None,
        "memory_allocated_bytes": None,
        "memory_reserved_bytes": None,
    }
    info["backend_unavailable_reason"] = backend_unavailable_reason(
        backend_requested,
        backend_used,
        cuda_available,
        directml_available,
        directml_import,
    )

    if backend_used == "cpu":
        return info

    if backend_used == "cuda":
        device = torch.device("cuda")
        info["device_name"] = clean_device_name(torch.cuda.get_device_name(0))
        info.update(cuda_memory_info(torch))

        if max_gpu_memory_fraction is not None:
            clamped_fraction = max(0.01, min(float(max_gpu_memory_fraction), 1.0))
            if hasattr(torch.cuda, "set_per_process_memory_fraction"):
                torch.cuda.set_per_process_memory_fraction(clamped_fraction, device=0)
                info["memory_fraction_applied"] = clamped_fraction
    else:
        device_index = selected_directml_index if selected_directml_index is not None else 0
        device = directml.device(device_index) if hasattr(directml, "device") else f"privateuseone:{device_index}"
        info["device_name"] = info["directml_device_name"]

    if not run_matmul:
        info["mode"] = "probe_only"
        return info

    if matrix_size > max_matrix_size:
        info["mode"] = "blocked"
        info["error"] = f"matrix_size {matrix_size} exceeds max_matrix_size {max_matrix_size}"
        return info

    info["mode"] = "matmul"
    started = time.perf_counter()
    left = torch.randn((matrix_size, matrix_size), device=device)
    right = torch.randn((matrix_size, matrix_size), device=device)
    result = left @ right
    if backend_used == "cuda" and hasattr(torch.cuda, "synchronize"):
        torch.cuda.synchronize()
    info["matmul_elapsed_seconds"] = round(time.perf_counter() - started, 4)
    info["result_checksum"] = round(float(result[0, 0].detach().cpu()), 6)
    if backend_used == "cuda":
        info.update(cuda_memory_info(torch))
    return info


def normalize_backend(value: str | None) -> str:
    normalized = (value or "auto").strip().lower()
    if normalized in {"gpu", "rocm"}:
        return "cuda"
    if normalized not in {"auto", "cpu", "cuda", "directml"}:
        return "auto"
    return normalized


def select_backend(requested: str, cuda_available: bool, directml_available: bool) -> str:
    if requested == "cpu":
        return "cpu"
    if requested == "cuda":
        return "cuda" if cuda_available else "cpu"
    if requested == "directml":
        return "directml" if directml_available else "cpu"
    if cuda_available:
        return "cuda"
    if directml_available:
        return "directml"
    return "cpu"


def backend_unavailable_reason(
    requested: str,
    used: str,
    cuda_available: bool,
    directml_available: bool,
    directml_import: dict[str, Any],
) -> str | None:
    if used != "cpu":
        return None
    if requested == "cuda" and not cuda_available:
        return "cuda_backend_unavailable"
    if requested == "directml":
        if not directml_import.get("imported"):
            return "torch_directml_not_importable"
        if not directml_available:
            return "directml_backend_unavailable"
    if requested == "auto" and not cuda_available and not directml_available:
        if not directml_import.get("imported"):
            return "no_gpu_backend_available_torch_directml_not_importable"
        return "no_gpu_backend_available"
    return None


def import_optional_directml() -> tuple[Any | None, dict[str, Any]]:
    try:
        torch_directml = importlib.import_module("torch_directml")
    except Exception as exception:
        return None, {
            "imported": False,
            "error": f"{exception.__class__.__name__}: {exception}",
        }
    return torch_directml, {"imported": True, "error": None}


def directml_is_available(directml: Any | None) -> bool:
    if directml is None:
        return False
    try:
        if hasattr(directml, "is_available"):
            return bool(directml.is_available())
        return True
    except Exception:
        return False


def directml_device_count(directml: Any | None) -> int:
    if directml is None:
        return 0
    try:
        if hasattr(directml, "device_count"):
            return int(directml.device_count())
    except Exception:
        return 0
    return 1


def directml_device_name(directml: Any | None, index: int | None = 0) -> str | None:
    if directml is None:
        return None
    for fn_name in ("device_name", "get_device_name"):
        try:
            fn = getattr(directml, fn_name)
        except Exception:
            continue
        try:
            return str(fn(index or 0))
        except TypeError:
            try:
                return str(fn())
            except Exception:
                continue
        except Exception:
            continue
    return "DirectML device"


def directml_device_names(directml: Any | None) -> list[str]:
    if directml is None:
        return []
    return [
        clean_device_name(directml_device_name(directml, index)) or f"DirectML device {index}"
        for index in range(directml_device_count(directml))
    ]


def select_directml_device_index(
    directml: Any | None,
    requested_index: int | None,
    name_contains: str | None,
) -> int | None:
    count = directml_device_count(directml)
    if count <= 0:
        return None
    if requested_index is not None:
        return max(0, min(count - 1, int(requested_index)))

    terms = [
        term.strip().lower()
        for term in str(name_contains or "").replace(",", " ").split()
        if term.strip()
    ]
    if terms:
        for index, name in enumerate(directml_device_names(directml)):
            lowered = name.lower()
            if all(term in lowered for term in terms):
                return index
        for index, name in enumerate(directml_device_names(directml)):
            lowered = name.lower()
            if any(term in lowered for term in terms):
                return index
    return 0


def clean_device_name(value: Any) -> str | None:
    if value is None:
        return None
    cleaned = str(value).replace("\x00", "").strip()
    return cleaned or None


def cuda_memory_info(torch: Any) -> dict[str, Any]:
    info: dict[str, Any] = {}
    try:
        properties = torch.cuda.get_device_properties(0)
        info["memory_total_bytes"] = int(getattr(properties, "total_memory", 0) or 0)
    except Exception:
        info["memory_total_bytes"] = None

    for key, fn_name in (
        ("memory_allocated_bytes", "memory_allocated"),
        ("memory_reserved_bytes", "memory_reserved"),
    ):
        try:
            fn = getattr(torch.cuda, fn_name)
            info[key] = int(fn(0))
        except Exception:
            info[key] = None
    return info


def main() -> int:
    parser = argparse.ArgumentParser(description="Check the local AI training runtime and GPU device.")
    parser.add_argument("--matrix-size", type=int, default=128)
    parser.add_argument("--max-matrix-size", type=int, default=512)
    parser.add_argument("--run-matmul", action="store_true")
    parser.add_argument("--max-gpu-memory-fraction", type=float)
    parser.add_argument("--backend", choices=["auto", "cpu", "cuda", "directml"], default="cpu")
    parser.add_argument("--directml-device-index", type=int)
    parser.add_argument("--directml-device-name-contains")
    parser.add_argument("--require-gpu", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    report = check_device(
        matrix_size=args.matrix_size,
        run_matmul=args.run_matmul,
        max_matrix_size=args.max_matrix_size,
        max_gpu_memory_fraction=args.max_gpu_memory_fraction,
        backend=args.backend,
        directml_device_index=args.directml_device_index,
        directml_device_name_contains=args.directml_device_name_contains,
    )
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    if args.require_gpu and not report.get("gpu_available"):
        return 1
    if report.get("mode") == "blocked":
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

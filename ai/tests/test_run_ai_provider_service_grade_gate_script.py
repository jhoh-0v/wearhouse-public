from __future__ import annotations

from pathlib import Path


def test_provider_service_grade_gate_defaults_to_dry_run_and_requires_paid_flag() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    script = (repo_root / "scripts" / "run_ai_provider_service_grade_gate.ps1").read_text(encoding="utf-8")

    assert '[switch]$AllowPaidProviderCalls' in script
    assert '$smokeOutput = if ($AllowPaidProviderCalls) { $providerSmokeReport } else { $providerSmokeDryRunReport }' in script
    assert 'if ($AllowPaidProviderCalls) {' in script
    assert '$smokeArgs += "-AllowPaidProviderCalls"' in script
    assert '"paid_provider_smoke" } else { "dry_run"' in script
    assert 'fresh_provider_ai_smoke_dry_run_report.json' in script
    assert 'fresh_provider_ai_smoke_report.json' in script
    assert 'ai_service_grade_readiness_report.json' in script
    assert 'if ($AllowPaidProviderCalls -and -not [bool]$serviceGrade.passed)' in script


def test_provider_service_grade_gate_uses_cpu_only_runtime_environment() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    script = (repo_root / "scripts" / "run_ai_provider_service_grade_gate.ps1").read_text(encoding="utf-8")

    assert '$env:WEARHOUSE_AI_DEVICE = "cpu"' in script
    assert '$env:OMP_NUM_THREADS = "1"' in script
    assert '$env:MKL_NUM_THREADS = "1"' in script
    assert '$env:OPENBLAS_NUM_THREADS = "1"' in script
    assert '$env:TOKENIZERS_PARALLELISM = "false"' in script

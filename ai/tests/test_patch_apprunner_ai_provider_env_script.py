from __future__ import annotations

from pathlib import Path


def test_patch_apprunner_ai_provider_env_script_preserves_secrets_and_defaults_to_dry_run() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    script = (repo_root / "scripts" / "patch_apprunner_ai_provider_env.ps1").read_text(encoding="utf-8")

    assert '[switch]$Apply' in script
    assert 'mode = $(if ($Apply) { "apply" } else { "dry_run" })' in script
    assert 'Dry run only. Re-run with -Apply to update App Runner.' in script
    assert '$runtimeSecrets = Convert-ToHashtable -Value $imageConfiguration.RuntimeEnvironmentSecrets' in script
    assert 'RuntimeEnvironmentSecrets = Convert-ToOrderedMap -Map $runtimeSecrets' in script
    assert 'preserved_secret_keys = @($runtimeSecrets.Keys | Sort-Object)' in script
    assert '$runtimeVariables["CLOTHING_ANALYSIS_PROVIDER"] = $ClothingAnalysisProvider' in script
    assert '$runtimeVariables["CLOTHING_ANALYSIS_OPENAI_MODEL"] = $ClothingAnalysisModel' in script
    assert '$runtimeVariables["RECOMMENDATION_AI_PROVIDER"] = $RecommendationProvider' in script
    assert '$runtimeVariables["VIRTUAL_TRY_ON_GENERATION_PROVIDER"] = $VirtualTryOnProvider' in script
    assert '"update-service", "--service-arn", $ServiceArn' in script


def test_patch_apprunner_ai_provider_env_script_does_not_print_secret_values() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    script = (repo_root / "scripts" / "patch_apprunner_ai_provider_env.ps1").read_text(encoding="utf-8")

    assert 'ConvertTo-Json -Depth 10' in script
    assert 'OPENAI_API_KEY =' not in script
    assert 'DATABASE_URL =' not in script
    assert 'DB_PASSWORD =' not in script
    assert 'JWT_SECRET =' not in script
    assert 'SecretString' not in script

param(
    [string]$Output = "ai/artifacts/recommendation_preference_weights.json",
    [string]$FeedbackData = "",
    [string]$DatabaseUrl = "",
    [int]$Examples = 1600,
    [int]$Epochs = 220,
    [int]$FeedbackRepeat = 6,
    [switch]$NoSyntheticPrior
)

$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Push-Location $repoRoot
try {
    $arguments = @(
        "-m",
        "ai.pipelines.train_preference_weights",
        "--output",
        $Output,
        "--examples",
        $Examples,
        "--epochs",
        $Epochs,
        "--feedback-repeat",
        $FeedbackRepeat
    )

    if ($FeedbackData) {
        $arguments += @("--feedback-data", $FeedbackData)
    }

    if ($DatabaseUrl) {
        $arguments += @("--database-url", $DatabaseUrl)
    }

    if ($NoSyntheticPrior) {
        $arguments += "--no-synthetic-prior"
    }

    python @arguments
}
finally {
    Pop-Location
}

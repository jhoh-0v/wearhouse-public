param(
  [string]$PythonPath = ".\ai\.local_data\rocm312\Scripts\python.exe",
  [string]$ManifestPath = ".\ai\.local_data\fashionpedia\fashionpedia_recognition_tiny_manifest.json",
  [string]$OutputPath = ".\ai\.local_data\fashionpedia\fashionpedia_recognition_low_load_report.json",
  [string]$CheckpointPath = ".\ai\.local_data\fashionpedia\fashionpedia_recognition_low_load_progress.jsonl",
  [ValidateSet("auto", "cpu", "cuda")]
  [string]$Device = "cpu",
  [int]$MaxExamplesPerCategory = 1,
  [int]$MaxNewExamples = 1,
  [double]$CooldownSeconds = 1.0,
  [ValidateRange(1, 8)]
  [int]$CpuThreads = 2,
  [string]$CategoryClassifierPath = "",
  [switch]$NoResume
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $PythonPath)) {
  throw "Python runtime not found: $PythonPath"
}
if (-not (Test-Path $ManifestPath)) {
  throw "Recognition manifest not found: $ManifestPath"
}

$env:WEARHOUSE_AI_DEVICE = $Device
$env:OMP_NUM_THREADS = [string]$CpuThreads
$env:MKL_NUM_THREADS = [string]$CpuThreads
$env:OPENBLAS_NUM_THREADS = [string]$CpuThreads
$env:NUMEXPR_NUM_THREADS = [string]$CpuThreads
$env:TOKENIZERS_PARALLELISM = "false"

$argsList = @(
  "-m", "ai.pipelines.evaluate_clothing_recognition_quality",
  $ManifestPath,
  "--input-mode", "cropped",
  "--max-examples-per-category", $MaxExamplesPerCategory,
  "--max-new-examples", $MaxNewExamples,
  "--cooldown-seconds", $CooldownSeconds,
  "--min-samples-per-category", 0,
  "--min-accuracy", 0,
  "--min-category-accuracy", 0,
  "--min-subtype-accuracy", 0,
  "--min-tryon-slot-accuracy", 0,
  "--allow-partial",
  "--checkpoint-output", $CheckpointPath,
  "--output", $OutputPath
)

if ($CategoryClassifierPath -ne "") {
  if (-not (Test-Path $CategoryClassifierPath)) {
    throw "Category classifier artifact not found: $CategoryClassifierPath"
  }
  $argsList += @("--category-classifier-path", $CategoryClassifierPath)
}

if (-not $NoResume) {
  $argsList += "--resume-from-checkpoint"
}

& $PythonPath @argsList

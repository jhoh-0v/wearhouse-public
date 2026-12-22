# AI Model Usage Policy

This document defines the policies governing the use of AI models in the WearHouse platform.

The policy ensures that AI models are used safely and consistently within the system architecture.

It defines:

- where AI models may be used
- how AI outputs must be validated
- how models interact with backend services
- restrictions on AI-generated outputs

All AI systems must comply with the policies defined in this document.

---

# Purpose

The purpose of this policy is to ensure safe integration of AI models within the WearHouse system.

AI models provide powerful capabilities but must operate within controlled system boundaries.

This policy prevents:

unvalidated AI outputs  
direct database writes by AI systems  
schema violations  
hallucinated entities  

---

# Model Invocation Rules

AI models must be invoked only by backend services.

Client applications must never communicate directly with AI models.

The correct interaction pattern is:

Mobile Application  
→ Backend API  
→ Backend Service  
→ AI Model  
→ Backend Validation  
→ Database Storage

All AI interactions must follow this pattern.

---

# Backend Validation Requirement

All AI-generated outputs must be validated by backend services before they are accepted by the system.

Backend validation ensures that:

canonical schemas are respected  
referenced entity IDs exist  
user ownership rules are enforced  
unexpected fields are rejected

AI outputs must never bypass backend validation.

---

# Model Output Constraints

AI models must produce outputs that conform to the constraints defined in AI system specifications.

AI models must not:

generate entities that do not exist  
introduce fields outside defined schemas  
modify canonical entity structures  
bypass backend validation  

If invalid outputs are generated, the backend must reject them.

---

# Model Independence

The WearHouse platform does not require a specific AI model implementation.

Different models may be used for different AI capabilities, including:

image analysis  
recommendation generation  
virtual try-on generation  

Regardless of the model used, the output must conform to system contracts.

---

# External Model Usage

External AI models may be used when necessary.

When external models are used, the following rules apply:

user data must be protected  
sensitive data must not be exposed  
outputs must still pass backend validation  

External models must follow the same output constraints as internal models.

---

# External Provider Smoke Checks

Fresh provider smoke checks may call paid external AI providers for clothing analysis, recommendation generation, or
virtual try-on generation.

These checks must be opt-in only.
Local scripts that can trigger paid provider calls must default to dry-run or blocked mode unless the caller passes an
explicit paid-call acknowledgement flag.

Fresh provider smoke reports must not print API keys, bearer tokens, provider credentials, or raw sensitive user data.
They may record redacted request metadata, canonical entity IDs, provider-facing feature names, status codes, latency,
and validation outcomes.
When a smoke input includes local QA expectations such as an actual-photo expected category, the paid-call smoke report
must record the validation result and must fail release evidence if provider analysis returns a mismatched canonical
category.
Those local QA expectations must not be sent to the provider as upload titles, category override fields, prompt hints, or
other request metadata used for clothing analysis. Upload titles used for this smoke should also avoid source filenames
when filenames may contain category or style hints. Multipart upload filenames should likewise use neutral generated
filenames instead of source filenames.
Recommendation smoke checks should record whether the returned `recommended_item_ids` include at least one clothing item
created by the same fresh smoke run. This ensures the smoke run exercises the newly analyzed actual-photo items instead
of only proving that an older closet item can be recommended.
When the smoke account already has closet data, the smoke check may send pre-existing authenticated-user clothing IDs as
canonical `excluded_item_ids` so the recommendation gate evaluates the fresh smoke uploads.
For virtual try-on smoke checks, reports should validate the returned canonical `MediaAsset` shape without storing the
generated image or signed `storage_url` itself. They may record whether a storage URL was returned, whether the MIME type
is an image type, the media asset ID, dimensions, and validation error codes.
Fresh provider smoke reports must also avoid storing signed closet upload image URLs such as `image_url`; they may record
only whether such a URL was returned.
Paid virtual try-on smoke checks may fetch the returned image in memory for a bounded visual-quality check, but they must
not persist the generated image, signed URL, provider response body, or raw image bytes in the report. They may record
only non-sensitive aggregate metrics such as byte length, dimensions, average channel standard deviation, thumbnail
unique-color count, and whether the generated image appears nonblank and sufficiently detailed for smoke evidence.

No-cost actual-photo smoke checks that build local recognition upload results must keep local QA expectations separate
from analyzer inputs.
Expected categories, source dataset labels, product titles, and source filenames may be preserved as validation metadata,
but the analyzer that predicts clothing metadata must receive only the image path or pixels.
The resulting report should explicitly state that category hints were not used.

Service-grade AI readiness reports may aggregate provider smoke outcomes with offline quality gates and local runtime
diagnostics.
Such reports are evidence summaries only.
They must not store secrets, raw user photos, generated images, request bearer tokens, or provider response bodies.
A provider smoke dry-run may document the planned paid call sites, but it must be labeled as dry-run evidence and must
not be used to claim that the active provider configuration is healthy.
Low-load AI quality gates may regenerate this dry-run plan from a local actual-photo manifest to keep the planned image
coverage current without spending provider budget.
Dry-run smoke reports may also include advisory local script-environment preflight metadata, such as whether the current
shell has provider keys available and whether virtual try-on image quality knobs match the documented high-quality local
configuration. This metadata must be boolean or non-secret configuration only, must not print secret values, and must be
labeled as advisory because a running backend or staging environment may use a different secret source than the local
script process. Preflight metadata may also warn when the locally configured provider names do not match the provider
configuration expected for a paid release smoke.
When virtual try-on is included, the plan should prefer at least one top+bottom or dress skeleton and footwear coverage
when those categories are available in the provided inputs.
For paid release evidence, missing top+bottom or dress coverage must fail the smoke report.
When virtual try-on is required, missing footwear coverage must also fail the paid smoke report.
The regenerated dry-run plan is still not a substitute for an explicit paid provider smoke run before a release claim.
When a local gate summarizes provider evidence from existing reports, it should use the newest available provider smoke
report so a stale paid result does not hide a more recent dry-run preflight warning, and a newer paid result can still
supersede an older dry-run.

---

# Model Responsibility Boundaries

AI models are responsible for generating candidate results.

Backend services are responsible for:

data validation  
schema enforcement  
database operations  
system integrity  

AI models must not perform database operations.

---

# Failure Handling

AI model failures must not compromise system stability.

If an AI model fails to generate valid output, the backend may:

retry generation  
fallback to alternative logic  
return no recommendation  

AI errors must never corrupt system data.

---

# Version Management

AI models may evolve over time.

Model upgrades must follow the documentation-first development process.

When model behavior changes:

relevant documentation must be updated  
validation rules must be reviewed  
system compatibility must be verified  

---

# Local Training Runtime Checks

Local GPU runtime checks, including ROCm or Windows DirectML probes, are AI development tools only.
They must not change canonical schemas, API contracts, backend request handling, or persisted data.

Runtime probes should default to metadata-only checks.
GPU compute, memory allocation, or training-load checks must be explicitly requested by the developer and should use
small bounded workloads first.
Windows DirectML probes should prefer the ignored local `ai/.local_data/directml312` runtime when it exists, so readiness
evidence does not depend on the developer's global Python environment. Low-load gate scripts should default to CPU
runtime probes when CPU-only local work is selected. DirectML metadata probes and DirectML matrix multiplication or other
GPU compute must remain behind an explicit developer flag.

If a machine has shown instability under GPU load, agents should prefer CPU checks and probe-only GPU metadata checks
until the developer deliberately opts into a low-load GPU smoke run.
On Windows Radeon systems, readiness evidence may include either a working ROCm PyTorch runtime or a working DirectML
runtime, but both must still be reported separately from offline AI quality and paid-provider smoke results.
Training-runtime reports should distinguish package/runtime availability from hardware availability. For example,
DirectML probes should record whether `torch-directml` could be imported, whether a DirectML device was available, and
why a requested GPU backend fell back to CPU. ROCm diagnostics should record whether the expected discrete Radeon GPU is
active in the operating system separately from Python package or PyTorch import failures.
Service-readiness capability sections should keep their own `passed` value tied to that capability's actual state.
If GPU training is optional for a release claim, the overall service-readiness result may still pass with GPU warnings,
but the GPU capability itself must not report `passed: true` unless the expected training GPU is actually ready.
If the developer explicitly selects CPU-only local training or evaluation and GPU training is not required, missing GPU
runtime diagnostics should be recorded as an intentionally skipped optional capability rather than as a warning.
When a discrete GPU is required for local evidence, a Windows GPU visibility report may be generated from operating
system display-controller and PnP display-device metadata. This report is diagnostic evidence only and must remain
separate from user-facing AI quality claims, provider smoke results, and canonical platform behavior.

---

# AI Safety Enforcement

All AI model usage must follow the hallucination prevention rules defined in:

docs/governance/ai_hallucination_prevention.md

These rules ensure that AI models operate within safe system boundaries.

---

# Summary

The AI model usage policy ensures safe and controlled integration of AI capabilities within the WearHouse platform.

The policy guarantees that:

AI models operate within backend-controlled workflows  
AI outputs are validated before use  
system schemas remain consistent  
AI hallucination risks are minimized  

All AI systems must follow this policy.

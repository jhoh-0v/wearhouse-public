# Draft PR: Recommendation, Virtual Try-On, Weather, and Local ML Readiness

## PR Target

Recommended PR:

- base: `main`
- compare: `codex/recommendation-virtual-tryon`
- status: draft

Note:

- `docs/09_development/branching_strategy.md` describes `develop` as the primary integration branch.
- The current remote branch list does not include `origin/develop`.
- If the team creates `develop` later, retarget this PR from `main` to `develop`.

## Title

```text
feat: add recommendation virtual try-on weather and local ML readiness
```

## Summary

This PR prepares WearHouse recommendation and virtual try-on for cross-team integration.

It adds backend, mobile, AI, and documentation work for:

- closet-based outfit recommendation
- weather-aware recommendation context
- controlled preferred-style prior
- excluded clothing items in recommendation requests
- recommendation feedback handling
- OpenAI recommendation provider support
- OpenAI virtual try-on provider support
- marketplace listing virtual try-on support
- transient mannequin preset selection from canonical profile fields
- local preference-learning and outfit-compatibility artifacts
- offline recommendation quality scorecard
- metadata robustness evaluation
- configurable AI cost estimation
- cross-team handoff and integration smoke documentation

## Scope

In scope:

- Recommendation Service behavior and validation aligned with canonical contracts
- Virtual try-on backend orchestration aligned with canonical contracts
- Weather Context API usage for recommendation context
- Mobile API integration updates for recommendation and virtual try-on flows
- AI local pipeline helpers and derived artifacts
- Development-layer handoff, smoke, cost, and demo planning docs

Out of scope:

- New canonical entities
- New persistent user preference profile fields
- New body/avatar/mannequin entities
- Mobile direct calls to OpenAI or weather providers
- Production traffic/load testing
- Actual AWS external resource creation
- Clothing recognition/crop/FashionCLIP implementation
- UI/UX final polish on branches owned by the UI developer

## Specification Alignment

Relevant documents:

- `docs/MASTER_INDEX.md`
- `docs/governance/ai_development_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/entity_index.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/api_error_codes.md`
- `docs/04_ai/recommendation_pipeline.md`
- `docs/04_ai/recommendation_contract.md`
- `docs/04_ai/preference_learning.md`
- `docs/04_ai/virtual_tryon_system.md`
- `docs/07_features/recommendation_feature.md`
- `docs/07_features/virtual_tryon_feature.md`
- `docs/08_operations/environment_setup.md`
- `docs/08_operations/backend_required_secret_inventory.md`
- `docs/09_development/recommendation_virtual_tryon_integration_smoke_plan.md`
- `docs/09_development/recommendation_quality_cost_operations_plan.md`
- `docs/09_development/codex_cross_team_remaining_work_handoff.md`

## Service and Entity Ownership

Ownership remains unchanged:

- User Service owns `User`.
- Closet Service owns `ClothingItem`.
- Recommendation Service owns `Recommendation` and `RecommendationFeedback`.
- Marketplace Service owns `MarketplaceItem`.
- Media Service owns `MediaAsset`.

Virtual try-on remains a backend orchestration workflow.
It does not become a new canonical owning service.

AI remains stateless.
AI providers do not persist entities directly.
Backend validation happens before persistence.

## API Contract Notes

Recommendation:

- `GET /weather/current`
- `GET /weather/locations`
- `POST /recommendations/generate`
- `POST /recommendations/{recommendation_id}/feedback`

Virtual try-on:

- `POST /virtual-tryon/previews`
- `GET /media/{media_asset_id}`

Important request fields:

- `preferred_style`
- `excluded_item_ids`
- `weather_condition`
- `temperature_celsius`
- `marketplace_item_id`
- `source_outfit_id`

No new undocumented request or response fields should be introduced by reviewers while resolving conflicts.

## Cross-Team Dependencies

UI/UX:

- Add signup/onboarding preferred-style selection UI.
- Use controlled style chips, not free text, for the primary preferred-style UX.
- Keep the signup API body canonical.
- Preserve weather current-location and other-region flow.
- Preserve excluded-item selection.
- Add marketplace active listing virtual try-on entry.
- Update `VirtualTryOnPreviewRequest` to allow optional `marketplace_item_id`.

Infrastructure:

- Add OpenAI, weather, mannequin, and ML artifact runtime env/secret handling.
- Do not rely on local developer desktop paths.
- Prepare actual RDS, ECR, App Runner, S3, and Secrets Manager resources.
- Run AWS external rehearsal and smoke when resources exist.

Clothing Recognition AI:

- Use final v1 vocabulary for category, color, season, and style tags.
- Keep material and pattern auto-save out of v1.
- Improve color extraction through crop/mask-based dominant color.
- Do not persist bbox, mask, confidence, or review flags unless canonical schema changes.

## Validation Performed

Commands run locally:

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat --no-daemon test

cd C:\WearHouse-Project\mobile
npm run lint
npx tsc --noEmit

cd C:\WearHouse-Project
python -m unittest discover -s ai/tests
python -m ai.pipelines.evaluate_recommendation_scenarios ai/tests/fixtures/recommendation_scorecard_cases.json
python -m ai.pipelines.evaluate_recommendation_robustness ai/tests/fixtures/recommendation_scorecard_cases.json
python -m ai.pipelines.estimate_ai_costs ai/tests/fixtures/ai_cost_profile.example.json
```

Latest local result summary:

- backend tests passed
- mobile lint passed
- mobile typecheck passed
- AI unit tests passed
- scorecard fixture passed
- robustness report generated
- AI cost estimate generated from configurable assumptions

## Risk Notes

Known integration risks:

- `origin/mobile` contains WH Pay/payment backend and canonical document changes outside this PR scope.
- `origin/mobile` likely conflicts with recommendation, signup, virtual-fitting, marketplace detail, service API, and mobile types files.
- `origin/infra` likely conflicts with environment setup, media storage, WebConfig, and operations documents.
- Clothing recognition output quality strongly affects recommendation quality.
- `style_tags` drops and severe category misclassification cause the largest offline quality degradation.
- AI cost estimates depend on current provider pricing and must be updated before production planning.

## Reviewer Checklist

- Confirm no canonical entity drift.
- Confirm no undocumented API fields.
- Confirm mobile does not call OpenAI or weather providers directly.
- Confirm AI outputs are backend validated before persistence.
- Confirm recommendation results reference existing user closet items only.
- Confirm marketplace try-on requires active listing.
- Confirm generated preview output is canonical `MediaAsset`.
- Confirm secret values are not committed.
- Confirm local mannequin paths are not required in deployment.
- Confirm UI, infra, and clothing recognition follow the handoff docs before final merge.

## Suggested PR Body

```markdown
## Summary

Adds the recommendation, weather, feedback, virtual try-on, OpenAI provider, local ML readiness, and integration documentation work for the WearHouse recommendation/virtual try-on stream.

This PR is a draft because UI/UX, infra, and clothing-recognition branches still need to align with the documented contracts before final integration.

## Validation

- `backend`: `.\gradlew.bat --no-daemon test`
- `mobile`: `npm run lint`
- `mobile`: `npx tsc --noEmit`
- `ai`: `python -m unittest discover -s ai/tests`
- `ai scorecard`: `python -m ai.pipelines.evaluate_recommendation_scenarios ai/tests/fixtures/recommendation_scorecard_cases.json`
- `ai robustness`: `python -m ai.pipelines.evaluate_recommendation_robustness ai/tests/fixtures/recommendation_scorecard_cases.json`
- `ai cost`: `python -m ai.pipelines.estimate_ai_costs ai/tests/fixtures/ai_cost_profile.example.json`

## Cross-Team Notes

- UI must port signup preferred-style chips, weather flow, excluded items, and marketplace try-on into the final UI branch.
- Infra must wire OpenAI/weather/mannequin/ML artifact env and actual AWS resources.
- Clothing recognition must output only the final v1 vocabulary and improve color extraction quality.

## Merge Caution

Do not merge blindly with `origin/mobile`; that branch includes WH Pay/payment canonical changes outside this PR scope.
```


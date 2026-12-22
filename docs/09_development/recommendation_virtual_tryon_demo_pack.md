# Recommendation and Virtual Try-On Demo Pack

## Purpose

이 문서는 캡스톤 발표 또는 내부 시연에서 추천, 날씨, 선호 스타일, 피드백, 가상피팅 기능을 안정적으로 보여주기 위한 demo pack이다.

이 문서는 development-layer 시연 준비 문서다.
새 product behavior나 API contract를 승인하지 않는다.

## Demo Goal

시연에서 보여줄 메시지:

- WearHouse는 사용자의 실제 옷장에 있는 옷만 사용해 코디를 추천한다.
- 상황, 날씨, 선호 스타일, 제외할 옷을 추천 context로 반영한다.
- AI 추천 결과는 backend validation을 거친다.
- 마음에 들거나 들지 않는 추천은 피드백으로 남길 수 있다.
- 추천 결과나 중고장터 active listing은 가상피팅으로 이어질 수 있다.
- 가상피팅 결과는 canonical `MediaAsset`으로 저장되고 signed URL로 제공된다.
- 사용자 사진, 생성 이미지, API key는 클라이언트에 직접 노출하지 않는 구조다.

## Demo Environment Checklist

Before demo:

- backend is running
- mobile points to backend base URL
- test account can log in
- closet seed items exist
- OpenAI provider is configured only if live try-on will be shown
- weather provider keys are configured only if live weather will be shown
- mannequin image root is available to backend runtime
- generated media storage path is accessible
- fallback screenshots or pre-generated preview images are ready

## Demo Account

Use a dedicated demo account.

Recommended fields:

- email: project-owned demo email
- username: `demo_user`
- display name: `데모 사용자`
- gender: set through profile
- height_cm: set through profile
- weight_kg: set through profile

Do not use a personal production account for presentation.

## Demo Closet

Seed or upload enough items to cover these roles:

| Demo role | Category | Season | Style tags | Use |
| --- | --- | --- | --- | --- |
| Minimal top | `top` | `all_season` | `minimal`, `classic` | work/minimal |
| Business bottom | `bottom` | `all_season` | `business`, `minimal` | work/minimal |
| Classic shoes | `shoes` | `all_season` | `classic` | complete outfits |
| Winter outerwear | `outerwear` | `winter` | `outdoor`, `casual` | cold/rain |
| Casual top | `top` | `summer` | `casual` | warm casual |
| Casual bottom | `bottom` | `summer` | `casual`, `minimal` | warm casual |
| Sporty top | `top` | `summer` | `sporty` | exercise |
| Sporty bottom | `bottom` | `summer` | `sporty` | exercise |
| Date dress | `dress` | `spring` | `date`, `classic` | date |
| Street top | `top` | `all_season` | `street` | style contrast |
| Travel bag | `bag` | `all_season` | `outdoor`, `casual` | travel |

If the clothing recognition branch is not integrated yet, create items through the structured closet item path or seed script using canonical fields.

## Demo Scenario 1: Signup Style Prior

Goal:

- Show that preferred style is user-friendly but not a canonical signup field.

Steps:

1. Sign up or log in as the demo user.
2. Select a preferred style chip such as `미니멀`.
3. Explain that the selection is a recommendation prior.
4. Confirm it is sent later as `preferred_style`.

Talk track:

```text
회원가입 단계에서 선호 스타일을 고를 수 있지만, 이 값은 User 테이블에 새 필드로 저장하지 않습니다.
추천 요청의 context인 preferred_style로만 사용해서 스키마 변경 없이 콜드스타트 추천에 반영합니다.
```

## Demo Scenario 2: Weather-Aware Work Recommendation

Goal:

- Show occasion and weather context.

Inputs:

- occasion: `work`
- preferred style: `minimal`
- weather: rain or cold weather

Expected:

- top + bottom skeleton
- minimal/business/classic style tags
- outerwear or weather-suitable support item when cold/rainy

Talk track:

```text
위치나 검색어 자체는 추천 기록에 저장하지 않고, 날씨 API로 해석된 weather_condition과 temperature_celsius만 추천 context로 넘깁니다.
```

## Demo Scenario 3: Excluded Item

Goal:

- Show user control.

Steps:

1. Select one closet item to exclude.
2. Generate recommendation.
3. Confirm excluded item does not appear in result.

Talk track:

```text
제외할 옷은 이번 추천 요청에서만 사용됩니다.
백엔드는 excluded_item_ids가 실제 사용자 옷장에 있는지 검증하고, 추천 결과에 섞이면 거절합니다.
```

## Demo Scenario 4: Feedback

Goal:

- Show quality feedback loop.

Steps:

1. Generate a recommendation.
2. Press like.
3. Change to dislike or neutral.
4. Explain idempotent update.

Talk track:

```text
피드백은 like, dislike, neutral 세 가지로 제한했습니다.
같은 추천에 다시 피드백하면 새 레코드를 무한히 만들지 않고 기존 피드백을 갱신합니다.
```

## Demo Scenario 5: Recommendation to Virtual Try-On

Goal:

- Show recommendation-to-try-on path.

Steps:

1. Generate recommendation.
2. Start virtual try-on with recommended item IDs.
3. Show generated preview or fallback preview.

Expected:

- request uses one or more existing unique clothing item IDs
- generated output is canonical `MediaAsset`

Fallback:

- If provider fails, show the failure message and explain that no partial `MediaAsset` is persisted.

## Demo Scenario 6: Marketplace Try-On

Goal:

- Show active marketplace listing try-on.

Steps:

1. Open active marketplace item.
2. Start virtual try-on with `marketplace_item_id`.
3. Show generated preview or fallback preview.

Expected:

- active listing succeeds when provider/storage are available
- inactive listing is blocked

Talk track:

```text
중고장터 가상피팅은 상품 자체를 수정하지 않습니다.
active listing의 marketplace_item_id만 보내고, 백엔드가 해당 listing의 ClothingItem을 해석해서 렌더링에 사용합니다.
```

## Demo Scenario 7: Cost and Quality Readiness

Goal:

- Show that quality/cost are measurable.

Commands:

```powershell
python -m ai.pipelines.evaluate_recommendation_scenarios ai/tests/fixtures/recommendation_scorecard_cases.json
python -m ai.pipelines.evaluate_recommendation_robustness ai/tests/fixtures/recommendation_scorecard_cases.json
python -m ai.pipelines.estimate_ai_costs ai/tests/fixtures/ai_cost_profile.example.json
```

Expected message:

- scorecard passes
- tag errors can be measured
- estimated cost is configurable by token assumptions

## Demo Failure Playbook

If weather API fails:

- Use recommendation without weather.
- Explain weather context is optional and transient.

If OpenAI image generation fails:

- Show graceful failure message.
- Explain no `MediaAsset` is persisted on failed generation.

If generated image is low quality:

- Show that the try-on result is a preview, not a size/fit guarantee.
- Confirm the runtime is using high-quality image generation and retry with cleaner clothing or mannequin references if needed.

If clothing recognition is not integrated:

- Use structured closet seed items.
- Explain recognition/crop/tagging is a separate branch and final tags are already fixed.

## Demo Closing Points

- The system is not just a GPT wrapper.
- Backend owns validation and persistence.
- AI cannot invent clothing IDs.
- Mobile never sees provider API keys.
- Recommendation quality is measured with offline scorecards.
- Cost is estimated before opening expensive image generation.
- Remaining work is mostly UI integration, infra deployment, and clothing recognition quality.

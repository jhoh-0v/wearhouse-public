# Codex Handoff: Clothing Recognition, Crop, Tagging

## Purpose

이 문서는 사진에서 옷을 인식하고, 옷 단위로 크롭한 뒤, WearHouse 옷장에 저장 가능한 태그를 생성하는 담당자가 본인 Codex 세션에 첨부해서 작업하기 위한 인수 문서다.

목표는 빠른 MVP 구현이다.
자동 태깅은 넓고 세밀한 패션 분류보다 추천 기능에 안정적으로 쓰일 수 있는 작은 v1 vocabulary를 우선한다.

현재 추가 작업 목표는 외부 옷 이미지 데이터셋을 사용해서 인식, 크롭, 색상 추출, 태그 정규화 품질을 개선하는 것이다.
이 작업은 추천 조합 ML이 아니라 옷 인식/메타데이터 품질 개선 작업이다.

## Required Reading

작업 시작 전 Codex에게 다음 문서를 먼저 읽게 한다.

- `docs/MASTER_INDEX.md`
- `docs/governance/ai_development_contract.md`
- `docs/governance/ai_hallucination_prevention.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`
- `docs/04_ai/clothing_analysis.md`
- `docs/04_ai/clothing_metadata_schema.md`
- `docs/07_features/closet_system.md`
- `docs/09_development/codex_handoff_clothing_recognition_tagging.md`

## Owning Layer

인식, 크롭, 태깅 파이프라인은 AI layer 작업이다.

영속 저장은 Closet Service와 Media Service를 통해서만 처리한다.
AI는 `ClothingItem`이나 `MediaAsset`을 직접 생성하거나 수정하면 안 된다.

Mobile은 AI를 직접 호출하지 않는다.
Mobile은 백엔드 API를 호출하고, 백엔드가 AI 분석 결과를 검증한 뒤 canonical entity를 저장한다.

## Canonical Entities

이 작업에서 관련 있는 canonical entity는 다음뿐이다.

- `ClothingItem`
- `MediaAsset`
- `User`

새 entity를 만들지 않는다.
새 persistent field를 만들지 않는다.
confidence, candidate labels, bounding boxes, masks, review flags는 필요하면 내부 처리 값으로만 사용한다.
이 값들은 canonical schema가 바뀌기 전까지 저장하면 안 된다.

## Dataset-Based Recognition Quality Task

이 작업의 범위는 외부 데이터셋을 사용해 Recognition Core v1의 품질을 올리는 것이다.

해야 할 일:

- 외부 데이터셋 라이선스와 사용 제한 확인
- 데이터셋 category/attribute/mask/bbox를 WearHouse v1 vocabulary로 매핑
- 옷 detection 또는 segmentation 결과를 crop 단위 메타데이터 추출에 사용
- crop 또는 mask 기반 색상 추출 품질 개선
- FashionCLIP 또는 CLIP 계열 모델을 closed candidate scorer로 사용
- 자동 태깅 결과를 `category`, `color`, `season`, `style_tags`로 정규화
- validation/evaluation report 작성

하지 않을 일:

- 추천 조합 compatibility 모델 학습
- Polyvore outfit compatibility 학습
- 추천 API 변경
- 새로운 canonical entity나 DB column 추가
- `material`, `pattern` 자동 인식 저장

## External Dataset Candidates

우선순위는 다음과 같다.

1. Fashionpedia
   - detection, segmentation, mask 기반 crop 품질 개선에 적합하다.
   - 공식 라이선스 문서를 확인한 뒤 사용한다.
   - segmentation mask가 있으므로 색상 추출 품질 평가에 특히 유용하다.

2. DeepFashion
   - category와 attribute prediction 기준 데이터로 유용하다.
   - 논문 기준으로 category, attribute, landmark 정보를 포함한다.
   - 사용 전 데이터셋 라이선스와 재배포 제한을 반드시 확인한다.

3. 자체 수집/수동 검수 소량 샘플
   - 실제 WearHouse 업로드 환경과 가장 가깝다.
   - raw 이미지와 라벨은 repository에 직접 commit하지 않는다.
   - 수동 검수 결과도 canonical schema 밖의 새 persistent field로 만들지 않는다.

외부 데이터셋 raw image, 원본 annotation, 대용량 다운로드 파일은 repository에 commit하지 않는다.
필요하면 `ai/.local_data/` 같은 ignored local path나 repository 밖의 경로를 사용한다.

## Dataset Label Mapping Rules

외부 데이터셋 label은 그대로 저장하지 않는다.
반드시 WearHouse v1 vocabulary로 매핑한 뒤 사용한다.

### Category Mapping

외부 category는 아래 기준으로 canonical category에 매핑한다.

| External examples | WearHouse category |
| --- | --- |
| shirt, tee, blouse, sweater, hoodie, tank, top | `top` |
| pants, jeans, shorts, skirt, leggings | `bottom` |
| coat, jacket, blazer, cardigan, waistcoat, vest, outerwear | `outerwear` |
| dress, one-piece, romper, jumpsuit | `dress` |
| sneaker, sandal, heel, loafer, shoe | `shoes` |
| bootie, ankle boot, heeled boot, lace-up boot, combat boot, calf boot, boot | `boots` |
| handbag, tote, backpack, clutch, bag | `bag` |
| hat, scarf, belt, jewelry, sunglasses, watch | `accessory` |

매핑이 애매한 category는 학습/평가 sample에서 제외하거나 manual review 대상으로 분리한다.
새 category를 만들지 않는다.
부츠는 별도 style tag로 만들지 않는다. 발목 이상을 덮는 신발류는 `boots` category로 저장하고,
일반 단화, 로퍼, 운동화, 샌들은 `shoes`로 저장한다.
단, `boots`는 인식/추천/가상피팅 품질을 위한 내부 category 구분이다.
사용자-facing UI에서는 `boots`를 별도 태그나 선택지로 보여주지 않고 `shoes`와 함께 `신발`로 표시한다.

### Attribute to Style Tag Mapping

외부 attribute 또는 모델 label은 아래 v1 style tag로만 정규화한다.

| External examples | WearHouse style tag |
| --- | --- |
| everyday, basic, relaxed, simple | `casual` |
| clean, simple, plain, understated | `minimal` |
| suit, dressy, elegant, ceremonial | `formal` |
| office, work, workwear, professional | `business` |
| neat, polished, timeless, preppy | `classic` |
| urban, hiphop, skater, oversized street cue | `street` |
| athletic, gym, active, performance | `sporty` |
| hiking, utility, waterproof cue, technical outdoor cue | `outdoor` |
| retro, old-school, heritage | `vintage` |
| romantic, party, evening date cue | `date` |

정규화할 수 없는 attribute는 버린다.
세부 fit, 소재, 패턴, 꾸밈 정도 label은 Recognition Core v1에서 저장하지 않는다.

### Season Mapping

외부 데이터셋이 season label을 직접 제공하지 않으면 보수적으로 추정한다.

- coat, heavy outerwear, winter cue가 명확하면 `winter`
- thin top, shorts, sandals, sleeveless cue가 명확하면 `summer`
- light outerwear, cardigan, trench cue가 명확하면 `spring` 또는 `fall`
- 확신이 낮으면 `all_season`

season 추정에 사용한 subcategory나 attribute는 내부 판단 근거일 뿐이다.
새 field로 저장하지 않는다.

### Color Mapping

외부 dataset color label이 있더라도 최종 색상은 crop 또는 mask 기반 dominant color extraction으로 다시 계산한다.
외부 label은 검증 보조 신호로만 사용한다.

최종 `color`는 반드시 v1 palette 중 하나여야 한다.

## Recognition Pipeline Expectations

권장 pipeline:

1. 데이터셋 manifest를 읽는다.
2. external label을 WearHouse category/style vocabulary로 normalize한다.
3. bbox 또는 mask가 있으면 item-level crop을 만든다.
4. mask가 있으면 mask pixels를 우선 사용해 dominant color를 추출한다.
5. mask가 없으면 bounding box crop에서 background/skin/shadow/highlight를 최대한 제거한다.
6. FashionCLIP/CLIP score는 category/style/season 후보를 ranking하는 보조 신호로 사용한다.
7. 최종 output은 `category`, `color`, `season`, `style_tags`만 남긴다.
8. backend validation이 거절할 값은 만들지 않는다.

권장 local artifact:

- dataset mapping table
- normalized sample manifest
- color extraction evaluation output
- category/style/season evaluation report
- small checked-in fixture only if license and size allow it

대용량 이미지, 원본 데이터셋, 라이선스가 불명확한 파일은 commit하지 않는다.

## Evaluation Requirements

최소 평가 기준:

- category mapping accuracy 또는 agreement
- crop/mask 성공률
- color palette accuracy 또는 manual review agreement
- style tag precision@3
- season agreement
- invalid output rate

평가 report에는 다음을 적는다.

- 사용한 dataset 이름과 version/source
- license 확인 결과
- raw data 저장 위치가 repository 밖이거나 ignored path인지 여부
- WearHouse category mapping coverage
- WearHouse style tag mapping coverage
- 색상 추출 실패 사례
- backend validation에서 거절될 수 있는 output 비율

MVP 목표:

- category는 canonical enum 밖으로 절대 나가지 않는다.
- color는 v1 palette 밖으로 절대 나가지 않는다.
- style tag는 v1 style vocabulary 밖으로 절대 나가지 않는다.
- uncertain sample은 억지로 학습에 넣지 않는다.

## Suggested Implementation Files

실제 코드 작업 시 repository 구조를 지킨다.
예상 위치:

- `ai/pipelines/`
  dataset ingest, mapping, training/evaluation helper
- `ai/tests/`
  mapping, color normalization, output schema validation tests
- `ai/artifacts/`
  commit 가능한 작은 derived artifact만 저장
- `docs/04_ai/`
  AI behavior 변경 시 spec 업데이트

raw dataset은 `ai/artifacts/`에 넣지 않는다.
대용량 또는 라이선스가 제한된 산출물은 commit하지 않는다.

## External References

작업 전 최신 다운로드 가능 여부와 라이선스를 직접 확인한다.

- Fashionpedia project/license: `https://fashionpedia.github.io/home/data_license.html`
- Fashionpedia GitHub: `https://github.com/cvdfoundation/fashionpedia`
- DeepFashion paper: `https://www.cv-foundation.org/openaccess/content_cvpr_2016/papers/Liu_DeepFashion_Powering_Robust_CVPR_2016_paper.pdf`

외부 링크는 참고 자료다.
WearHouse runtime output contract는 이 문서와 `docs/04_ai/clothing_metadata_schema.md`가 우선한다.

## Recognition Core v1 Output

자동 인식 v1은 다음 필드만 생성 대상으로 본다.

- `category`
- `color`
- `season`
- `style_tags`

다음 필드는 자동 이미지 인식 v1에서 추론하거나 저장하지 않는다.

- `material`
- `pattern`

`brand`는 로고 또는 OCR처럼 명확한 근거가 있을 때만 제안할 수 있다.
불확실하면 `null`로 둔다.

## Final Tag Vocabulary

아래 값이 최종 v1 vocabulary다.
저장 값은 영어 소문자로 유지한다.
앱 화면에서만 한국어 라벨로 변환한다.

### Category

`category`는 canonical enum만 사용한다.

- `top`
- `bottom`
- `outerwear`
- `dress`
- `shoes`
- `boots`
- `bag`
- `accessory`

### Color

`color`는 canonical schema상 string이지만, 자동 인식 결과는 아래 palette 중 하나로 normalize한다.

- `black`
- `white`
- `ivory`
- `gray`
- `charcoal`
- `light_pink`
- `pink`
- `rose`
- `mauve`
- `peach`
- `coral`
- `light_blue`
- `navy`
- `blue`
- `brown`
- `beige`
- `mint`
- `green`
- `khaki`
- `red`
- `burgundy`
- `purple`
- `yellow`
- `orange`
- `silver`
- `gold`

색상은 줄이는 것이 아니라 인식 품질을 올리는 방향으로 간다.
위 목록 밖의 색상명은 자동 태깅 결과로 저장하지 않는다.
의미 있는 색상이 여러 개면 별도 `multicolor` 값을 만들지 않고, `red,blue`처럼 서로 다른 palette 값을 쉼표로 이어 저장한다.

### Season

`season`은 canonical enum만 사용한다.

- `spring`
- `summer`
- `fall`
- `winter`
- `all_season`

판단이 애매하면 `all_season`을 사용한다.

### Style Tags

`style_tags`는 아래 vocabulary만 자동 생성한다.
아이템 하나당 최대 3개까지만 붙인다.
불확실하면 빈 배열 `[]`도 허용한다.

- `casual`
- `minimal`
- `formal`
- `business`
- `classic`
- `street`
- `sporty`
- `outdoor`
- `vintage`
- `date`

`travel`, `trip`, `school`, `interview`, `wedding`, `exercise` 같은 값은 옷 자체의 태그가 아니라 추천 상황 입력에 가깝다.
자동 태깅 결과의 `style_tags`로 저장하지 않는다.

## Alias Normalization

모델이나 중간 로직이 유사한 표현을 만들면 저장 전에 아래처럼 정규화한다.

| Raw label examples | Persisted value |
| --- | --- |
| `office`, `work`, `workwear` | `business` |
| `simple`, `basic` | `minimal` |
| `daily`, `everyday` | `casual` |
| `athletic`, `active`, `gym` | `sporty` |
| `retro` | `vintage` |
| `neat`, `polished` | `classic` |
| `party`, `romantic` | `date` |

정규화할 수 없는 label은 버린다.
새로운 style tag를 임의로 추가하지 않는다.

## Color Recognition Quality Rules

색상 인식은 FashionCLIP label에만 맡기면 안 된다.
사진 배경, 피부, 그림자, 조명 때문에 색상이 흔들리므로 crop 또는 mask 기반 이미지 처리를 먼저 한다.

권장 처리 순서:

1. 옷 객체를 detection한다.
2. 객체별 bounding box를 만든다.
3. segmentation mask가 가능하면 mask를 우선 사용한다.
4. crop 내부에서 배경, 피부, 강한 그림자, 하이라이트 픽셀을 최대한 제외한다.
5. 남은 옷 픽셀을 HSV 또는 Lab 색공간으로 변환한다.
6. K-means, median cut, histogram clustering 같은 deterministic 방식으로 dominant color를 뽑는다.
7. dominant color를 v1 color palette에 매핑한다.
8. FashionCLIP 색상 후보는 보조 신호로만 사용한다.
9. 최종 저장 색상은 반드시 v1 color palette 값 하나 또는 쉼표로 이어진 여러 v1 color palette 값으로 만든다.
10. 다색 의류는 최대 3개 dominant palette value를 중복 없이 저장한다.

confidence가 낮은 경우:

- confidence 자체를 새 필드로 저장하지 않는다.
- 내부적으로 manual review가 필요하다고 표시할 수는 있지만, 그 표시도 persistent field로 저장하지 않는다.
- 저장 API에 보내기 전 사용자 확인 UI가 있으면 사용자가 색상을 수정하게 한다.
- 사용자 확인 UI가 없다면 가장 가능성 높은 v1 color를 선택하되, 값은 반드시 palette 안에 있어야 한다.

## FashionCLIP Usage

FashionCLIP은 자유 태그 생성기가 아니라 closed candidate scorer로 사용한다.

권장 방식:

- category, season, style tag 후보를 미리 고정한다.
- 후보별 prompt를 만들어 이미지 crop과 비교한다.
- top-k 결과를 vocabulary에 맞게 normalize한다.
- threshold 이하 결과는 버린다.
- `style_tags`는 최대 3개만 남긴다.

예시 prompt 방향:

- `a photo of a casual clothing item`
- `a photo of a minimal clothing item`
- `a photo of a business clothing item`
- `a photo of a sporty clothing item`

FashionCLIP raw label을 그대로 저장하지 않는다.
항상 v1 vocabulary로 정규화한다.

## Backend OpenAI Vision Provider

빠른 MVP 검증과 실제 사진 품질 보강을 위해 backend upload workflow는 OpenAI vision provider를 사용할 수 있다.

환경 변수:

- `CLOTHING_ANALYSIS_PROVIDER=openai`
- `CLOTHING_ANALYSIS_OPENAI_API_KEY` 또는 공유 `OPENAI_API_KEY`
- `CLOTHING_ANALYSIS_OPENAI_MODEL`
- `CLOTHING_ANALYSIS_TIMEOUT`

동작 규칙:

- Mobile은 OpenAI를 직접 호출하지 않는다.
- Backend가 `POST /closet/items/upload` 처리 중 OpenAI를 호출한다.
- OpenAI output은 `category`, `color`, `season`, `style_tags`, `brand`만 포함한다.
- `material`과 `pattern`은 자동 인식 결과로 저장하지 않는다.
- `brand`는 명확한 근거가 없으면 `null`로 둔다.
- backend validator가 output을 canonical vocabulary에 맞춰 검증한 뒤에만 `ClothingItem`을 저장한다.
- OpenAI provider는 실제 옷 사진 기준의 품질 보강 수단이며, dataset 기반 crop/segmentation 개선 작업을 대체하지 않는다.

## Crop and Save Flow

사진 한 장에 옷이 여러 개 있을 수 있다.
인식 파이프라인은 가능한 한 옷 단위 crop candidate를 만든다.

권장 흐름:

1. 사용자가 사진을 업로드한다.
2. Backend가 Media Service 저장을 처리한다.
3. AI pipeline이 이미지에서 clothing region을 찾는다.
4. 각 region을 crop한다.
5. 각 crop마다 `category`, `color`, `season`, `style_tags`를 생성한다.
6. Backend가 AI output을 검증한다.
7. 유효한 값만 Closet Service를 통해 `ClothingItem`으로 저장한다.

`ClothingItem.image_url`은 안정적으로 재사용 가능한 이미지 경로여야 한다.
signed URL이나 만료되는 임시 URL을 저장하면 안 된다.

## Validation Rules

저장 전 반드시 검증한다.

- `category`는 canonical category enum이어야 한다.
- `color`는 v1 color palette 중 하나여야 한다.
- `season`은 canonical season enum이어야 한다.
- `style_tags`는 v1 style vocabulary 안의 값만 포함해야 한다.
- `style_tags`는 최대 3개를 권장한다.
- `material`과 `pattern`은 자동 인식 결과로 채우지 않는다.
- canonical schema에 없는 필드는 저장하지 않는다.

검증 실패 시 AI가 임의로 수리해서 저장하면 안 된다.
백엔드 validator가 거절하거나, 사용자 확인 단계로 넘긴다.

## Do Not

- 새 category를 만들지 않는다.
- 새 color palette 값을 만들지 않는다.
- 새 style tag를 만들지 않는다.
- `material`을 자동 추론해서 저장하지 않는다.
- `pattern`을 자동 추론해서 저장하지 않는다.
- FashionCLIP raw output을 그대로 저장하지 않는다.
- confidence, bbox, mask, crop metadata를 canonical entity에 추가하지 않는다.
- AI가 `ClothingItem`이나 `MediaAsset`을 직접 저장하지 않는다.
- Mobile에서 AI API를 직접 호출하지 않는다.

## Suggested Codex Starting Prompt

아래 프롬프트를 새 Codex 세션에 그대로 붙여서 시작한다.

```text
WearHouse clothing recognition/crop/tagging 작업을 진행해줘.

반드시 먼저 AGENTS.md와 다음 문서를 읽고, spec-first 순서로 진행해:
- docs/MASTER_INDEX.md
- docs/governance/ai_development_contract.md
- docs/governance/ai_hallucination_prevention.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md
- docs/04_ai/clothing_analysis.md
- docs/04_ai/clothing_metadata_schema.md
- docs/07_features/closet_system.md
- docs/09_development/codex_handoff_clothing_recognition_tagging.md

목표:
사진에서 옷을 인식하고, 옷 단위 crop을 만들고, 최종 v1 vocabulary에 맞춰 category/color/season/style_tags를 생성해.
색상은 full image가 아니라 crop 또는 mask 기반 이미지 처리로 dominant color를 뽑고, FashionCLIP은 보조 신호로만 사용해.
material/pattern은 자동 인식 결과로 저장하지 마.
AI는 영속 저장을 직접 하지 말고 backend validation과 Closet/Media Service 경계를 지켜.

추가 목표:
외부 옷 이미지 데이터셋을 사용해 인식/크롭/태깅 품질을 개선해.
Fashionpedia나 DeepFashion 같은 데이터셋을 후보로 검토하되, 먼저 license와 재배포 제한을 확인해.
외부 dataset label은 그대로 저장하지 말고 WearHouse v1 vocabulary로 mapping해.
raw dataset과 대용량 이미지는 repository에 commit하지 마.
평가 report에는 dataset source, license 확인, mapping coverage, color/crop/style tag 평가 결과를 남겨.

먼저 현재 코드 구조와 테스트 명령을 확인한 뒤, 필요한 최소 변경만 진행하고 검증 결과를 보고해.
```

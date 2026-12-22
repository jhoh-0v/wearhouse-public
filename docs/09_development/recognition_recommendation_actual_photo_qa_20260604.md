# Recognition and Recommendation Actual Photo QA - 2026-06-04

## Purpose

실제 옷 사진 기준으로 WearHouse의 옷 인식, 추천, 가상피팅 연결 품질을 점검한 기록이다.

원본 외부 이미지는 repository에 commit하지 않는다.
QA 산출물은 로컬 임시 경로에만 둔다.

## Environment

- Backend: local profile, `http://localhost:8080/api`
- Mobile web: `http://localhost:8081`
- Test account: `ppp`
- Clothing analysis provider: OpenAI vision provider
- Recommendation provider: runtime configured provider with backend validation and deterministic fallback
- Virtual try-on provider: runtime configured OpenAI image edit provider

## Source Images

테스트 이미지는 파일명 힌트를 제거한 실제 상품/의류 사진으로 구성했다.

- Hugging Face dataset: `ashraq/fashion-product-images-small`
- Wikimedia Commons boot images

로컬 산출물:

- Manifest: `C:\Users\example\AppData\Local\Temp\wearhouse-REALQA-20260604-031915\actual-clothing-manifest.json`
- Contact sheet: `C:\Users\example\AppData\Local\Temp\wearhouse-REALQA-20260604-031915\actual-clothing-contact-sheet.jpg`

## Clothing Recognition Result

부위별 5장씩 총 40장 업로드 QA를 수행했다.

| Category | Count | Correct | Notes |
| --- | ---: | ---: | --- |
| top | 5 | 5 | 정상 |
| bottom | 5 | 5 | 정상 |
| outerwear | 5 | 4 | 1건은 데이터셋 라벨은 jacket이지만 실제 이미지는 상의형 레이어드로 보여 애매함 |
| dress | 5 | 5 | 정상 |
| shoes | 5 | 5 | 정상 |
| boots | 5 | 4 | 1건은 낮은 힐/옥스퍼드형 이미지라 shoes 판정도 허용 가능 |
| bag | 5 | 5 | 정상 |
| accessory | 5 | 5 | 정상 |

최종 결과:

- Upload success: 40 / 40
- Category agreement: 38 / 40
- Before OpenAI provider baseline: category agreement 3 / 40, 대부분 `top`으로 쏠림
- After provider + prompt tuning: category agreement 38 / 40

최종 QA 산출물:

- `C:\Users\example\AppData\Local\Temp\wearhouse-OPENAIQA-PATCH-20260604-040423\openai-upload-results.json`

## Recommendation Result

최종 업로드 run의 40개 옷만 candidate로 남기고, 나머지 옷장 아이템 153개는 `excluded_item_ids`로 제외했다.

검증한 상황:

- `면접 / business / 맑음 / 22도`
  - 결과: `dress + shoes`
  - 비즈니스/포멀 태그가 붙은 아이템이 선택되어 반팔/반바지 문제는 재현되지 않음

- `비즈니스 미팅 / business / 비 / 12도`
  - 결과: `dress + boots`
  - 포멀/비즈니스 조합은 적절하나, 추운 비 상황의 outerwear 보정 필요성을 확인함

- `주말 산책 / casual / 맑음 / 31도`
  - 결과: `top + bottom`
  - 여름/캐주얼 조합으로 적절함

- `데이트 / date / 맑음 / 20도`
  - 결과: `dress`
  - date/formal/minimal 태그 기반으로 적절함

- `야외 활동 / outdoor / 비 / 8도`
  - 최초 결과: `top + bottom + boots`
  - 보정 후 결과: `outerwear + top + bottom + boots`

적용한 보정:

- OpenAI recommendation prompt에 추운/비/눈 상황에서 compatible `outerwear` 후보를 포함하도록 명시
- Backend validation에서 15도 이하 또는 18도 이하의 비/눈 상황에 `outerwear` 후보가 있는데 AI가 누락하면 deterministic fallback으로 보정
- 기존 잘못된 AI item id, duplicate id, incompatible skeleton 검증은 그대로 reject 유지

## Virtual Try-On Result

보정된 `outerwear + top + bottom + boots` 추천 조합으로 가상피팅 preview를 생성했다.

- Result: success
- Elapsed: 약 22초
- Media asset: `/media/local/62d60952-1159-4446-9021-662366af8b6b.jpg`
- 로컬 파일: `C:\WearHouse-Project\backend\uploads\local-media\62d60952-1159-4446-9021-662366af8b6b.jpg`

생성 이미지에서 부츠가 단화로 바뀌지 않고 부츠 실루엣으로 표현되는 것을 확인했다.

## Remaining Notes

- 실제 서비스 수준의 색상 품질은 여전히 crop/segmentation 품질에 의존한다.
- Recognition 담당자는 FashionCLIP 단독 색상 판정보다 crop 또는 mask 기반 색상 추출을 우선해야 한다.
- 원본 외부 이미지는 license 확인 전 repository에 commit하지 않는다.
- UI 브라우저 세션은 로그인 상태가 아니면 추천 화면에서 옷장 아이템이 없다고 표시된다. API 검증은 테스트 계정 인증 토큰으로 수행했다.

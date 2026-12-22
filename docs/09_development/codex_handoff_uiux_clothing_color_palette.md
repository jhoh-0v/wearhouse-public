# Codex Handoff: UI/UX Clothing Color Palette

## Purpose

이 문서는 UI/UX 담당자가 WearHouse 옷장 색상 선택 UX를 이어서 다듬을 때 본인 Codex 세션에 첨부하기 위한 인수인계서다.

이번 변경의 목표는 색상 입력을 자유 텍스트에서 패션 커머스형 스와치 선택 UI로 바꾸는 것이다.
DB 필드나 API 필드는 새로 만들지 않는다.

## Required Reading

작업 시작 전 확인할 문서:

- `docs/MASTER_INDEX.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`
- `docs/04_ai/clothing_metadata_schema.md`
- `docs/06_mobile/screen_spec.md`
- `docs/07_features/closet_system.md`
- `docs/09_development/codex_handoff_frontend_marketplace_community_recommendation.md`

## Scope

담당 범위:

- 옷장 수동 추가 화면의 색상 선택 UX
- 옷 상세 수정 화면의 색상 correction UX
- 옷장/추천/가상피팅/마켓 등록 등 의류 라벨 표시에서 색상 한글 라벨 적용
- iPhone 13 mini 폭에서 칩 줄바꿈, 터치 영역, 텍스트 잘림 확인

범위 밖:

- `ClothingItem`에 새 색상 표시 필드 추가
- `color_hex`, `color_label`, `display_color` API 추가
- 모바일에서 AI나 FashionCLIP 직접 호출
- 자유 텍스트 색상 입력 복구

## Contract

`ClothingItem.color`는 canonical schema상 string이다.
하지만 v1 UI/AI 흐름에서는 아래 controlled palette 값을 사용한다.

프론트 표시는 한국어 라벨과 스와치로 한다.
백엔드에 보내는 값은 반드시 API value를 그대로 보낸다.

| API value | UI label |
| --- | --- |
| `white` | 화이트 |
| `ivory` | 아이보리 |
| `gray` | 그레이 |
| `charcoal` | 차콜 |
| `black` | 블랙 |
| `light_pink` | 라이트 핑크 |
| `pink` | 핑크 |
| `rose` | 로즈 |
| `mauve` | 모브 |
| `peach` | 피치 |
| `coral` | 코랄 |
| `light_blue` | 라이트 블루 |
| `blue` | 블루 |
| `navy` | 네이비 |
| `beige` | 베이지 |
| `brown` | 브라운 |
| `mint` | 민트 |
| `green` | 그린 |
| `khaki` | 카키 |
| `red` | 레드 |
| `burgundy` | 버건디 |
| `yellow` | 옐로우 |
| `purple` | 퍼플 |
| `orange` | 오렌지 |
| `silver` | 실버 |
| `gold` | 골드 |

## Current Implementation

현재 브랜치에서 추가된 파일:

- `mobile/src/services/clothing-colors.ts`
- `mobile/src/components/clothing-color-picker.tsx`

현재 반영된 화면:

- `mobile/app/closet-create.tsx`
- `mobile/app/closet/[id].tsx`
- `mobile/app/(tabs)/closet.tsx`
- `mobile/app/recommend.tsx`
- `mobile/app/virtual-fitting.tsx`
- `mobile/app/marketplace-create.tsx`
- `mobile/app/outfit-create.tsx`

## UX Direction

색상 선택은 지그재그/패션 커머스 필터처럼 작고 촘촘한 chip grid가 적합하다.

권장 형태:

- 왼쪽에 원형 swatch
- 오른쪽에 한글 색상명
- 선택 상태는 테두리 또는 배경으로 표시
- 44px 안팎의 안정적인 터치 영역 유지
- 긴 라벨인 `라이트 핑크`, `라이트 블루`가 작은 화면에서 깨지지 않도록 확인
- 한 옷에 의미 있는 색상이 여러 개 있으면 별도 `multicolor` 태그를 쓰지 않고 여러 swatch를 중복 선택한다.

주의:

- 색상 selector를 큰 설명 카드나 별도 랜딩처럼 만들지 않는다.
- 기존 WearHouse의 밝은 배경, 검정 주요 액션, 얇은 border 톤을 유지한다.
- 한 화면에 너무 많은 문구를 추가하지 않는다.

## Validation

최소 검증:

```powershell
cd C:\WearHouse-Project\mobile
npx tsc --noEmit
npm run lint
```

수동 확인:

- iPhone 13 mini 폭에서 옷 수동 추가 화면의 전체 색상 chip이 정상 줄바꿈된다.
- 색상 미선택 상태에서 저장하면 한국어 오류가 보인다.
- 색상 선택 후 `POST /closet/items` 또는 `PATCH /closet/items/{id}`에 영어 API value가 전송된다.
- 옷장 카드와 추천/가상피팅 선택 목록에는 한글 색상 라벨이 보인다.
- 기존 판매 상태 배지, 추천 제외 UI, 마켓 등록 UI와 시각적으로 충돌하지 않는다.

## Codex Start Prompt

```text
WearHouse UI/UX 색상 선택 작업을 이어간다. 첨부한 `codex_handoff_uiux_clothing_color_palette.md`를 기준으로 기존 UI 컨셉을 유지하면서 옷장 색상 selector를 다듬어라.

중요 원칙:
- `ClothingItem.color` 외 새 API field나 DB field를 만들지 않는다.
- 화면에는 한글 라벨과 스와치를 표시한다.
- API에는 controlled palette의 lowercase English value만 보낸다.
- 모바일은 AI provider를 직접 호출하지 않는다.
- iPhone 13 mini 폭에서 텍스트 겹침과 chip 줄바꿈을 반드시 확인한다.

작업 후 `npx tsc --noEmit`과 `npm run lint`를 실행하고 결과를 보고하라.
```

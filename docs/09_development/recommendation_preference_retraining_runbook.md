# Recommendation Preference Retraining Runbook

작성일: 2026-06-02

이 문서는 추천 피드백 기반 ML Core v1 재학습 절차를 정리한다.

---

# 목적

WearHouse 추천 시스템은 두 단계로 개인화된다.

1. 최근 피드백은 백엔드 추천 랭킹에 즉시 반영된다.
2. 누적 피드백은 오프라인 재학습으로 preference weight artifact에 반영된다.

이 문서의 범위는 2번 오프라인 재학습이다.

---

# 입력 데이터

재학습은 다음 canonical 데이터만 사용한다.

- `Recommendation.recommended_item_ids`
- `Recommendation.context`
- `RecommendationFeedback.feedback_type`
- referenced `ClothingItem.category`
- referenced `ClothingItem.color`
- referenced `ClothingItem.season`
- referenced `ClothingItem.style_tags`

사용하지 않는 데이터:

- 사용자 이메일, 이름, 프로필
- 체형/키/몸무게
- 이미지 URL
- 게시글/댓글 본문
- raw media
- 비canonical 필드

---

# Artifact

출력 파일:

```text
ai/artifacts/recommendation_preference_weights.json
```

이 파일은 backend의 `RecommendationPreferenceModel`이 읽는 내부 ranking artifact다.

포함 가능:

- `feature_weights`
- aggregate training counts
- validation metric
- artifact version

포함 금지:

- raw user IDs
- raw recommendation records
- raw clothing item records
- raw feedback rows
- media URLs
- 개인정보

---

# 로컬 재학습

## 1. Synthetic prior만 사용

피드백 데이터가 거의 없을 때 cold-start용으로 사용한다.

```powershell
python -m ai.pipelines.train_preference_weights `
  --output ai/artifacts/recommendation_preference_weights.json
```

## 2. JSON export로 재학습

canonical feedback snapshot이 JSON 파일로 있을 때 사용한다.

```powershell
python -m ai.pipelines.train_preference_weights `
  --feedback-data ai/.local_data/recommendation_feedback_training_data.json `
  --output ai/artifacts/recommendation_preference_weights.json
```

PowerShell wrapper:

```powershell
.\scripts\train_recommendation_preference_weights.ps1 `
  -FeedbackData ai/.local_data/recommendation_feedback_training_data.json `
  -Output ai/artifacts/recommendation_preference_weights.json
```

## 3. PostgreSQL DB에서 직접 재학습

로컬 또는 배포 DB의 읽기 전용 URL을 사용할 수 있다.

```powershell
$env:DATABASE_URL="postgresql://wearhouse:wearhouse@localhost:5432/wearhouse"

python -m ai.pipelines.train_preference_weights `
  --database-url $env:DATABASE_URL `
  --output ai/artifacts/recommendation_preference_weights.json
```

PowerShell wrapper:

```powershell
.\scripts\train_recommendation_preference_weights.ps1 `
  -DatabaseUrl $env:DATABASE_URL `
  -Output ai/artifacts/recommendation_preference_weights.json
```

DB 연결을 사용하려면 AI Python 환경에 `psycopg[binary]` 의존성이 설치되어 있어야 한다.

---

# Backend 적용

생성된 artifact를 backend에 적용하려면 다음 환경변수를 설정한다.

```powershell
$env:RECOMMENDATION_PREFERENCE_LEARNING_ENABLED="true"
$env:RECOMMENDATION_PREFERENCE_WEIGHTS_PATH="C:\WearHouse-Project\ai\artifacts\recommendation_preference_weights.json"
$env:RECOMMENDATION_PREFERENCE_SCORE_MULTIPLIER="1.0"
```

적용을 끄려면:

```powershell
$env:RECOMMENDATION_PREFERENCE_LEARNING_ENABLED="false"
```

---

# 운영 자동화 기준

자동화는 인프라 담당자가 cron, CI job, 또는 배포 파이프라인에서 구성할 수 있다.

권장 주기:

- 개발/시연: 수동 실행
- 초기 운영: 하루 1회 또는 관리자 수동 실행
- 데이터가 적을 때: synthetic prior와 real feedback을 mixed mode로 사용

금지:

- 추천 요청이 들어올 때마다 학습 실행
- 모바일 앱에서 직접 학습 실행
- AI가 직접 DB에 write
- raw feedback export를 repository에 commit

---

# 검증

재학습 후 다음을 확인한다.

```powershell
python -m unittest ai.tests.test_train_preference_weights
```

백엔드가 artifact를 읽는지 확인한다.

```powershell
cd backend
.\gradlew.bat test --tests modules.recommendation.service.RecommendationPreferenceModelTest
```

전체 검증이 필요하면:

```powershell
cd backend
.\gradlew.bat test

cd ..\mobile
npx.cmd tsc --noEmit
npm.cmd run lint
```

---

# UI 영향

UI 변경은 필요 없다.

사용자는 기존 추천 피드백 버튼으로 `like`, `dislike`, `neutral`만 제출한다.
재학습은 백엔드/AI 운영 파이프라인에서 처리한다.

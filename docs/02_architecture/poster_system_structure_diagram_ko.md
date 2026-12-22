# WearHouse 시스템 구조도 - 포스터용

이 문서는 포스터 제출용으로 단순화한 WearHouse 시스템 구조도이다.
세부 API, 스키마, 서비스 소유권의 기준은 `docs/canonical/` 문서를 따른다.

## 한 줄 요약

WearHouse는 모바일/웹 클라이언트가 백엔드 API를 통해 기능을 요청하고, 백엔드가 도메인 서비스, AI 처리, 데이터 저장소, 외부 제공자를 안전하게 조율하는 구조이다.

## 포스터용 구조도

```mermaid
flowchart LR
  subgraph Client["클라이언트"]
    Mobile["모바일 앱\nReact Native / Expo"]
    Web["웹 데모 클라이언트\nReact / Vite"]
  end

  subgraph Backend["백엔드 서버\nSpring Boot"]
    Api["API / 인증 / 오류 처리"]
    Domain["도메인 서비스\n사용자 · 옷장 · 코디 · 추천\n커뮤니티 · 마켓 · 결제 · 미디어 · 채팅"]
    Orchestration["AI 오케스트레이션\n의류 분석 · 추천 · 가상 피팅"]
    Weather["날씨 컨텍스트\n추천 조건 보조"]
  end

  subgraph AI["AI 처리 컴포넌트"]
    ClothingAI["의류 속성 분석"]
    RecommendAI["코디 추천"]
    TryOnAI["가상 피팅 이미지 생성"]
  end

  subgraph Storage["데이터 저장소"]
    DB["PostgreSQL\n사용자, 의류, 코디, 게시글,\n마켓, 결제, 채팅, 미디어 메타데이터"]
    Object["S3 호환 오브젝트 스토리지\n이미지 파일"]
  end

  subgraph External["외부 제공자"]
    AiProviders["OpenAI / Gemini / Replicate"]
    WeatherProviders["기상청 / OpenWeather"]
  end

  Mobile --> Api
  Web --> Api
  Api --> Domain
  Domain --> DB
  Domain --> Object
  Domain --> Orchestration
  Orchestration --> AI
  AI --> AiProviders
  Weather --> WeatherProviders
  Weather --> Domain
```

## 핵심 메시지

- 클라이언트는 백엔드 API만 호출한다.
- 백엔드가 인증, 검증, 비즈니스 로직, 저장을 담당한다.
- AI는 분석과 생성만 수행하며 데이터를 직접 저장하지 않는다.
- AI 결과는 백엔드 검증 후에만 저장되거나 응답된다.
- PostgreSQL은 핵심 서비스 데이터를 저장한다.
- 이미지 파일은 S3 호환 오브젝트 스토리지에 저장하고, 미디어 메타데이터는 백엔드가 관리한다.

## 발표용 설명

WearHouse의 중심은 백엔드 서버이다. 사용자가 모바일 앱 또는 웹 클라이언트에서 의류 등록, 코디 추천, 커뮤니티, 마켓, 채팅 같은 기능을 요청하면 백엔드 API가 요청을 받는다. 백엔드는 각 도메인 서비스에서 권한과 데이터 유효성을 검증하고, 필요한 경우 AI 컴포넌트를 호출한다. AI는 의류 이미지 분석, 추천 생성, 가상 피팅 이미지 생성을 담당하지만 직접 데이터베이스에 저장하지 않는다. 최종 저장은 백엔드 검증을 통과한 결과만 PostgreSQL과 오브젝트 스토리지에 반영된다.

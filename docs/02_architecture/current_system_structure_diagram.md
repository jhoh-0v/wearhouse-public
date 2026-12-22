# Current System Structure Diagram

## Purpose

This document records an implementation-aware system structure diagram for the current WearHouse repository state.

This document is explanatory only. It does not define new services, entities, endpoints, schemas, or runtime behavior.
Authoritative behavior remains in:

- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/entity_index.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/ai_contract.md`

If this document conflicts with canonical or governance documentation, the higher-precedence document takes priority.

## Review Basis

Relevant documents reviewed:

- `docs/MASTER_INDEX.md`
- `docs/governance/ai_development_contract.md`
- `docs/governance/ai_code_generation_rules.md`
- `docs/governance/ai_spec_validation_rules.md`
- `docs/governance/ai_hallucination_prevention.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/entity_index.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/ai_contract.md`
- `docs/02_architecture/system_architecture.md`
- `docs/02_architecture/service_architecture.md`
- `docs/02_architecture/ai_architecture.md`
- `docs/02_architecture/infrastructure_architecture.md`
- `docs/03_backend/service_modules.md`
- `docs/05_data/storage_architecture.md`
- `docs/06_mobile/app_architecture.md`
- `docs/09_development/repository_structure.md`

Repository evidence reviewed:

- `backend/src/modules/*`
- `mobile/app/*`
- `mobile/src/services/*`
- `frontend/src/*`
- `ai/pipelines/*`
- `ai/inference/*`
- `ai/server/*`
- `database/migrations/*`
- `infrastructure/*`
- `docker-compose.yml`

## Scope Confirmation

- Owning layer: architecture documentation.
- Owning service: none. This is a cross-system explanatory artifact.
- Canonical entities involved: `User`, `ClothingItem`, `Outfit`, `Recommendation`, `RecommendationFeedback`, `Post`, `Comment`, `PostLike`, `MarketplaceItem`, `Order`, `PaymentTransaction`, `MediaAsset`, `ChatRoom`, `Message`.
- API endpoints involved: documented backend APIs under `/auth`, `/users`, `/closet/items`, `/outfits`, `/recommendations`, `/posts`, `/marketplace/items`, `/payment`, `/media`, `/virtual-tryon`, `/chat`, and `/weather`.
- Persistence affected: no. This document does not change persistence.
- AI validation required: no runtime validation is introduced. The diagram reflects that backend services must validate AI outputs before persistence.

## Current High-Level Structure

```mermaid
flowchart LR
  subgraph Clients["Client Layer"]
    Mobile["mobile/\nExpo React Native\napp screens, src/services, src/state"]
    Frontend["frontend/\nVite React local demo client\nsrc/api, src/components, session"]
  end

  subgraph Backend["Backend API\nSpring Boot 3 / Java 21"]
    Config["Config and Security\nJWT, auth filter, exception handler"]

    subgraph Modules["Domain Modules\nbackend/src/modules"]
      User["User/Auth Module\nUser Service boundary\nUser"]
      Closet["Closet Module\nCloset Service boundary\nClothingItem"]
      Outfit["Outfit Module\nOutfit Service boundary\nOutfit"]
      Rec["Recommendation Module\nRecommendation Service boundary\nRecommendation,\nRecommendationFeedback"]
      Community["Community Module\nCommunity Service boundary\nPost, Comment, PostLike"]
      Market["Marketplace Module\nMarketplace Service boundary\nMarketplaceItem"]
      Payment["Payment Module\nPayment Service boundary\nOrder, PaymentTransaction"]
      Media["Media Module\nMedia Service boundary\nMediaAsset"]
      Chat["Chat Module\nChat Service boundary\nChatRoom, Message"]
      Weather["Weather Context Module\ntransient context only\nno canonical entity"]
      VTON["Virtual Try-On Module\nbackend orchestration only\npersists generated MediaAsset through Media"]
      Reference["Reference Validation\ncontrolled entity-reference checks"]
    end
  end

  subgraph AI["AI Processing Components\nstateless, no persistence ownership"]
    ClothingAI["Clothing analysis helpers\nai/inference, ai/pipelines"]
    RecAI["Recommendation AI clients and local models\nOpenAI / Gemini / Local artifacts"]
    VtonAI["Virtual try-on generation clients\nOpenAI / Gemini / Replicate / Local"]
  end

  subgraph Storage["Storage Layer"]
    Postgres["PostgreSQL\ncanonical relational entities\nFlyway migrations"]
    ObjectStorage["S3-compatible object storage\nmedia binaries"]
    LocalMedia["Local media files\nlocal profile only\n/media/local"]
  end

  subgraph External["External Providers"]
    OpenAI["OpenAI"]
    Gemini["Gemini"]
    Replicate["Replicate"]
    KMA["KMA weather"]
    OpenWeather["OpenWeather"]
  end

  Mobile -->|"canonical JSON and multipart APIs"| Backend
  Frontend -->|"canonical JSON and multipart APIs"| Backend

  Config --> Modules

  User --> Postgres
  Closet --> Postgres
  Outfit --> Postgres
  Rec --> Postgres
  Community --> Postgres
  Market --> Postgres
  Payment --> Postgres
  Media --> Postgres
  Chat --> Postgres

  Closet -->|"store uploaded clothing image first"| Media
  User -->|"profile image upload coordination"| Media
  Community -->|"post media references"| Media
  Market -->|"listing image derived through ClothingItem / Media flows"| Media
  VTON -->|"persist generated preview"| Media

  Media --> ObjectStorage
  Media --> LocalMedia

  Closet -->|"validated clothing attribute suggestions"| ClothingAI
  Rec -->|"validated recommendation generation"| RecAI
  VTON -->|"generated preview image"| VtonAI

  RecAI --> OpenAI
  RecAI --> Gemini
  VtonAI --> OpenAI
  VtonAI --> Gemini
  VtonAI --> Replicate
  Weather --> KMA
  Weather --> OpenWeather

  Weather -->|"weather_condition, temperature_celsius"| Rec
```

## Backend Module Surface

The current backend implementation exposes controllers matching the documented API surface:

- `/auth`: signup, login, refresh
- `/users`: authenticated profile, dashboard, public profile, profile update, profile image upload, payment PIN
- `/closet/items`: clothing item create, upload, list, detail, update, delete
- `/outfits`: outfit create and list
- `/recommendations`: generation and feedback
- `/posts` and `/posts/{postId}/comments`: community posts, comments, likes
- `/marketplace/items`: marketplace listing create, upload, list, detail, update, logical remove
- `/payment`: WH Pay order, verification, recharge, cancel flows
- `/media`: upload, list, detail, local media serving
- `/virtual-tryon`: preview generation
- `/chat`: chat rooms and messages
- `/weather`: transient weather context lookup

## Service Ownership Map

| Service boundary | Current backend module | Canonical owned entities |
| --- | --- | --- |
| User Service | `modules/user` | `User` |
| Closet Service | `modules/closet` | `ClothingItem` |
| Outfit Service | `modules/outfit` | `Outfit` |
| Recommendation Service | `modules/recommendation` | `Recommendation`, `RecommendationFeedback` |
| Community Service | `modules/community` | `Post`, `Comment`, `PostLike` |
| Marketplace Service | `modules/marketplace` | `MarketplaceItem` |
| Payment Service | `modules/payment` | `Order`, `PaymentTransaction` |
| Media Service | `modules/media` | `MediaAsset` |
| Chat Service | `modules/chat` | `ChatRoom`, `Message` |
| Weather context | `modules/weather` | none; transient context only |
| Virtual try-on orchestration | `modules/virtualtryon` | none; generated previews persist as `MediaAsset` |

## Key Updates From the Older Diagram

- The system now includes a documented Payment Service boundary for WH Pay order and transaction flows.
- Media is a first-class backend service boundary with canonical `MediaAsset` ownership and S3-compatible object storage support.
- Virtual try-on is not an owning service. It is a backend orchestration module that persists successful generated previews through Media Service.
- AI is not a persistence layer and not a canonical backend service. It is stateless computation invoked by backend modules.
- Recommendation generation includes backend validation, optional local ranking artifacts, and provider-backed AI clients.
- Weather context exists as transient recommendation context support, not as a canonical persistent entity.
- The repository contains both `mobile/` and `frontend/`. Documentation currently includes historical and current notes for both surfaces, so diagrams should show both until the active client baseline is clarified.
- External providers currently include AI providers, weather providers, and S3-compatible storage rather than only a generic external API and push provider.

## Known Documentation Alignment Notes

- `docs/09_development/repository_structure.md` describes the expected top-level areas and does not list `frontend/`, while multiple current frontend status and operations documents treat `frontend/` as a runnable local demo/client surface.
- Some operations documents describe `frontend/` as historical or not part of current release gating, while other mobile/frontend documents describe it as v1-complete local runtime evidence.
- The safest architecture interpretation is to treat `mobile/` as the mobile client implementation and `frontend/` as an additional documented local/demo frontend surface until the project baseline is explicitly reconciled.

## Non-Goals

This diagram does not:

- add endpoints
- add entities
- add services
- change canonical ownership
- approve direct client-to-AI calls
- approve direct AI-to-storage calls
- redefine API payloads
- redefine persistence schemas

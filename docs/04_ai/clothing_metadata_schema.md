# Clothing Metadata Schema

This document defines the metadata schema used for clothing analysis in the WearHouse platform.

The schema specifies the structured attributes that may be extracted from clothing images and associated with clothing items.

These attributes are used for:

- clothing analysis
- recommendation generation
- closet organization
- preference learning

---

# Authoritative Relationship

The canonical clothing entity is defined in:

docs/canonical/canonical_data_schema.md

The `ClothingItem` entity stores clothing records in the system.

This document defines the **AI-generated metadata attributes** that may be proposed for a ClothingItem.

This document does not redefine the canonical ClothingItem entity.

Only canonical `ClothingItem` fields may be persisted.

Any AI-generated attribute that is not part of the canonical ClothingItem schema must remain transient internal model output until it is added through canonical schema review.

---

# Metadata Generation

Clothing metadata may be generated through:

- AI clothing analysis
- user input
- manual editing

AI-generated metadata must always follow the schema defined in this document.

---

# Core Metadata Fields

The following metadata fields represent the canonical ClothingItem attributes that may be proposed by the WearHouse AI system for persistence after backend validation.

| Field | Type | Required | Description |
|------|------|------|------|
| category | enum | yes | High-level clothing category |
| color | string | yes | Primary clothing color |
| material | string | no | Material description when detectable |
| pattern | string | no | Normalized pattern text stored in the canonical ClothingItem field |
| style_tags | string[] | no | Style descriptors used for recommendation |
| season | enum | no | Seasonal suitability of the clothing item |
| brand | string | no | Brand text when detectable from the image or user-provided context |

These attributes provide the primary feature set used by the recommendation system.

For Closet Upload Core v1 persistence:

- `category` and `color` remain required for successful canonical `ClothingItem` creation
- `season` defaults to `all_season` if it is not provided by optional request input or validated AI output
- `style_tags` defaults to `[]` if validated AI output does not provide it

Recognition Core v1 must treat the following metadata as the stable automatic tagging target:

- `category`
- `color`
- `season`
- `style_tags`

Recognition Core v1 must not automatically infer or persist `material` or `pattern` from image analysis.
Those fields remain canonical nullable fields, but automatic image-based population is out of scope until a later
specification explicitly reintroduces them.

---

# Category Enumeration

The following categories are supported.

- top
- bottom
- outerwear
- dress
- shoes
- boots
- bag
- accessory

These categories define the primary clothing classification.
`boots` is a canonical internal category used for recognition, recommendation ranking, and virtual try-on rendering.
User-facing clients may display and filter `boots` together with `shoes` as shoes.
Clients must not expose `boots` as a separate user-facing style tag or manual category unless a later specification explicitly changes this rule.

---

# Color Vocabulary

The canonical `color` field is a string, not a canonical enum.
For Recognition Core v1, automatic color recognition must normalize output into the following controlled palette:

- black
- white
- ivory
- gray
- charcoal
- light_pink
- pink
- rose
- mauve
- peach
- coral
- light_blue
- navy
- blue
- brown
- beige
- mint
- green
- khaki
- red
- burgundy
- purple
- yellow
- orange
- silver
- gold

Automatic recognition must store one or more of these lowercase English values.
When multiple non-background palette colors are visually significant and no single color dominates, the stored value must be a comma-separated list of distinct palette values, such as `red,blue`.
User-facing labels may be localized by the client and displayed with swatches, but persisted values must remain normalized.
For example, a client may display `아이보리` while storing `ivory`, or `라이트 블루` while storing `light_blue`.

Color recognition quality is more important than reducing the palette.
Recognition Core v1 must use the detected clothing crop or segmentation mask as the primary color source instead of
the full original image.

Recommended color recognition process:

1. Detect the clothing item region before color extraction.
2. Prefer segmentation-mask pixels over raw bounding-box pixels when available.
3. Exclude obvious background, skin, shadows, highlights, and near-transparent pixels from color statistics.
4. Extract dominant colors using a deterministic image-processing method such as Lab or HSV clustering.
5. Map the dominant garment color to the controlled palette.
6. Store up to three dominant palette values joined by commas when multiple non-background colors are visually significant.
7. Use FashionCLIP or another vision model only as auxiliary evidence for color, not as the sole color source.

Any confidence score, color candidate list, or review flag produced during this process is transient internal output.
It must not be persisted unless the canonical schema is updated first.

---

# Pattern Normalization

Pattern values are stored in the canonical ClothingItem schema as normalized text.

Common normalized values may include:

- solid
- striped
- plaid
- floral
- graphic

These values are implementation guidance for normalization and validation.

Because the canonical schema stores `pattern` as `string (nullable)`, persistence must not assume a closed canonical enum unless the canonical schema is updated first.

For Recognition Core v1, automatic image-based pattern recognition is disabled.
The backend may persist `pattern` only when the value comes from validated user input, manual correction, or a later
documented recognition specification.

---

# Season Enumeration

Season suitability may include:

- spring
- summer
- fall
- winter
- all_season

Season metadata may be inferred from clothing category, visual structure, and validated user input.

---

# Style Tags

Style tags provide flexible descriptors used by the recommendation system.

The canonical `style_tags` field is a `string[]`, not a canonical enum.
For Recognition Core v1 and Recommendation Core v1, automatic tagging must use the following controlled vocabulary:

- casual
- minimal
- formal
- business
- classic
- street
- sporty
- outdoor
- vintage
- date

Automatic recognition should assign at most three style tags to a single clothing item.
If the model is uncertain, `style_tags` may be an empty array.

These tags do not change the canonical `style_tags` type from `string[]` into a closed enum.
They define the allowed automatic AI tagging vocabulary for the current v1 implementation.

Alias handling must normalize to this vocabulary before persistence.
Examples:

- `office`, `work`, and `workwear` normalize to `business`
- `simple`, `basic`, and `daily` normalize to either `minimal` or `casual`
- `athletic`, `active`, and `gym` normalize to `sporty`
- `retro` normalizes to `vintage`

User-facing occasions such as `travel`, `trip`, `wedding`, `interview`, or `school` are recommendation context inputs.
They must not be persisted as clothing `style_tags` unless this document is updated.

Tags that describe detailed fit, color mood, styling intensity, or body-specific suitability remain out of scope for
Recommendation Core v1 unless the canonical schema is updated first.

---

# Transient Internal Attributes

AI models may generate richer intermediate classifications for internal ranking or normalization.

Examples may include:

- subcategory
- fit cues
- styling confidence metadata

These values are not canonical ClothingItem fields.

They must not be persisted or exposed through canonical APIs unless they are first added to the canonical schema and API contract.

---

# Optional Future Attributes

The following attributes may be introduced in future schema revisions.

These attributes are not currently required by the system.

Possible future fields:

- fit_type
- formality
- temperature_rating

These attributes must not be introduced without updating this schema.

---

# Metadata Validation Rules

Before metadata is stored in the system, the backend must validate:

1. Category values are valid enumerations.
2. Color values are normalized text values from the Recognition Core v1 palette when generated automatically.
3. Pattern values are not generated automatically in Recognition Core v1 and, when provided manually, are normalized text compatible with the canonical ClothingItem field.
4. Style tags follow system tagging rules.
5. Only canonical ClothingItem fields are persisted.
6. `season` defaults to `all_season` if it is absent at persistence time.
7. `style_tags` defaults to `[]` if it is absent at persistence time.
8. Missing required canonical fields such as `category` or `color` must cause validation failure.

Invalid metadata must be rejected or corrected through a validated backend or user-confirmation workflow before storage.

---

# Relationship with Recommendation System

The recommendation system relies on clothing metadata to generate outfit combinations.

Metadata attributes such as:

- category
- color
- style_tags
- season

are used as features for recommendation generation.

Incorrect metadata may reduce recommendation quality.

Recommendation ranking and compatibility validation may normalize tag aliases internally.
For example, a user-facing occasion such as `trip` may be treated as travel context during transient ranking.
Alias handling must remain internal to recommendation processing and must not create new persisted fields.

---

# AI Safety Constraints

AI clothing analysis models must follow these constraints.

AI must not generate metadata fields that are not defined in this schema.

AI must not persist transient internal attributes as canonical ClothingItem fields.

AI must not introduce new categories outside canonical ClothingItem enumerations.

AI must not modify canonical clothing item fields.

All generated metadata must pass backend validation before storage.

---

# Summary

Clothing metadata provides structured attributes used by the WearHouse AI system.

This schema ensures:

- consistent clothing analysis results
- reliable recommendation inputs
- stable AI feature representation

All clothing metadata must conform to the schema defined in this document.

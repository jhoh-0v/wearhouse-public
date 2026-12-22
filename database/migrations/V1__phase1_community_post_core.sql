CREATE TABLE users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    profile_image_url TEXT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
    age_group TEXT NOT NULL CHECK (age_group IN ('teen', 'twenties', 'thirties', 'forties', 'fifties_plus')),
    height_cm INTEGER NULL,
    weight_kg INTEGER NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE clothing_items (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id),
    image_url TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('top', 'bottom', 'outerwear', 'dress', 'shoes', 'bag', 'accessory')),
    color TEXT NOT NULL,
    material TEXT NULL,
    pattern TEXT NULL,
    season TEXT NOT NULL CHECK (season IN ('spring', 'summer', 'fall', 'winter', 'all_season')),
    style_tags TEXT[] NOT NULL,
    brand TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE outfits (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id),
    name TEXT NULL,
    description TEXT NULL,
    clothing_item_ids UUID[] NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE media_assets (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES users(id),
    media_type TEXT NOT NULL CHECK (media_type IN ('image')),
    storage_url TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    width INTEGER NULL,
    height INTEGER NULL,
    created_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'processing', 'deleted'))
);

CREATE TABLE posts (
    id UUID PRIMARY KEY,
    author_user_id UUID NOT NULL REFERENCES users(id),
    title TEXT NULL,
    content TEXT NOT NULL,
    outfit_id UUID NULL REFERENCES outfits(id),
    clothing_item_ids UUID[] NULL,
    media_asset_ids UUID[] NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'archived', 'deleted'))
);

CREATE INDEX idx_posts_author_user_id ON posts (author_user_id);
CREATE INDEX idx_posts_visibility ON posts (visibility);
CREATE INDEX idx_posts_status ON posts (status);
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

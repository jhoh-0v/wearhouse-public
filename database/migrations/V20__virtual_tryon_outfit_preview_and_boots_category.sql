ALTER TABLE clothing_items
    DROP CONSTRAINT clothing_items_category_check;

ALTER TABLE clothing_items
    ADD CONSTRAINT clothing_items_category_check
    CHECK (category IN ('top', 'bottom', 'outerwear', 'dress', 'shoes', 'boots', 'bag', 'accessory'));

ALTER TABLE outfits
    ADD COLUMN preview_media_asset_id UUID NULL REFERENCES media_assets(id);

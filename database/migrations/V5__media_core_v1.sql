ALTER TABLE media_assets
    DROP CONSTRAINT media_assets_status_check;

ALTER TABLE media_assets
    ADD CONSTRAINT media_assets_status_check
    CHECK (status IN ('active', 'processing', 'deleted', 'failed'));

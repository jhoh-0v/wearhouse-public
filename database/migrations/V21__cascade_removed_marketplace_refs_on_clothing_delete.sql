ALTER TABLE marketplace_items
    DROP CONSTRAINT IF EXISTS marketplace_items_clothing_item_id_fkey;

ALTER TABLE marketplace_items
    ADD CONSTRAINT marketplace_items_clothing_item_id_fkey
    FOREIGN KEY (clothing_item_id)
    REFERENCES clothing_items(id)
    ON DELETE CASCADE;

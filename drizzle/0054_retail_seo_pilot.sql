ALTER TABLE "dealers" ADD COLUMN "seo_enrolled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dealers" ADD COLUMN "public_location" jsonb;--> statement-breakpoint
ALTER TABLE "menu_categories" ADD COLUMN "public_slug" text;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "published" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX "menu_items_public_id_idx" ON "menu_items" USING btree ("dealer_id","published","id");--> statement-breakpoint
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_public_slug_uq" UNIQUE("dealer_id","public_slug");
--> statement-breakpoint
-- Enrollment is explicit. Lock the tenant's catalogue while snapshotting its existing URLs.
-- Colliding legacy URLs fail the unique constraint; an operator must resolve the ambiguity.
CREATE FUNCTION freeze_retail_category_slugs(target uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM id FROM dealers WHERE id = target AND industry = 'retail' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'A retail tenant is required'; END IF;
  WITH bases AS (
    SELECT id, sort_order, coalesce(nullif(trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), ''), 'category') AS base
    FROM menu_categories WHERE dealer_id = target
  ), ranked AS (
    SELECT id, base, row_number() OVER (PARTITION BY base ORDER BY sort_order, id) AS position FROM bases
  )
  UPDATE menu_categories c SET public_slug = CASE WHEN r.position = 1 THEN r.base ELSE r.base || '-' || r.position END
  FROM ranked r WHERE c.id = r.id AND c.dealer_id = target AND c.public_slug IS NULL;
  UPDATE dealers SET seo_enrolled = true WHERE id = target;
END $$;
--> statement-breakpoint
CREATE FUNCTION retail_category_slug_on_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE enabled boolean; base text;
BEGIN
  SELECT seo_enrolled INTO enabled FROM dealers WHERE id = NEW.dealer_id FOR SHARE;
  IF enabled THEN
    base := coalesce(nullif(trim(both '-' from regexp_replace(lower(NEW.name), '[^a-z0-9]+', '-', 'g')), ''), 'category');
    NEW.public_slug := base || '-' || NEW.id;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER retail_category_slug_on_insert BEFORE INSERT ON menu_categories FOR EACH ROW EXECUTE FUNCTION retail_category_slug_on_insert();

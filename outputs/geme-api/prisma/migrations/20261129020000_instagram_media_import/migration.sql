CREATE TABLE "social_imported_media_assets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "target_id" UUID NOT NULL,
  "media_asset_id" UUID NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "instagram_media_id" VARCHAR(140),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "social_imported_media_assets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "social_imported_media_assets_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "social_post_targets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "social_imported_media_assets_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "social_imported_media_assets_target_id_sort_order_key" ON "social_imported_media_assets"("target_id", "sort_order");
CREATE UNIQUE INDEX "social_imported_media_assets_target_id_media_asset_id_key" ON "social_imported_media_assets"("target_id", "media_asset_id");

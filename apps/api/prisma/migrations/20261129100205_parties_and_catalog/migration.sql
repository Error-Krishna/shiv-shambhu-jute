-- CreateEnum
CREATE TYPE "PartyType" AS ENUM ('SUPPLIER', 'CUSTOMER', 'BOTH');

-- CreateEnum
CREATE TYPE "CatalogItemKind" AS ENUM ('RAW_MATERIAL', 'FINISHED_GOOD', 'SERVICE', 'OTHER');

-- CreateTable
CREATE TABLE "parties" (
    "id" UUID NOT NULL,
    "party_type" "PartyType" NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "normalized_name" VARCHAR(200) NOT NULL,
    "phone" VARCHAR(20),
    "normalized_phone" VARCHAR(20),
    "email" VARCHAR(320),
    "gstin" VARCHAR(15),
    "billing_address" VARCHAR(500),
    "shipping_address" VARCHAR(500),
    "state" VARCHAR(100),
    "notes" VARCHAR(1000),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_items" (
    "id" UUID NOT NULL,
    "kind" "CatalogItemKind" NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "normalized_name" VARCHAR(200) NOT NULL,
    "sku_code" VARCHAR(64),
    "unit_id" UUID NOT NULL,
    "hsn_sac_code" VARCHAR(16),
    "reference_rate" DECIMAL(14,2),
    "is_purchasable" BOOLEAN NOT NULL DEFAULT true,
    "is_salable" BOOLEAN NOT NULL DEFAULT true,
    "notes" VARCHAR(1000),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parties_party_type_is_active_idx" ON "parties"("party_type", "is_active");

-- CreateIndex
CREATE INDEX "parties_normalized_name_idx" ON "parties"("normalized_name");

-- CreateIndex
CREATE INDEX "parties_normalized_phone_idx" ON "parties"("normalized_phone");

-- CreateIndex
CREATE INDEX "parties_gstin_idx" ON "parties"("gstin");

-- CreateIndex
CREATE UNIQUE INDEX "units_code_key" ON "units"("code");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_items_sku_code_key" ON "catalog_items"("sku_code");

-- CreateIndex
CREATE INDEX "catalog_items_kind_is_active_idx" ON "catalog_items"("kind", "is_active");

-- CreateIndex
CREATE INDEX "catalog_items_normalized_name_idx" ON "catalog_items"("normalized_name");

-- CreateIndex
CREATE INDEX "catalog_items_unit_id_idx" ON "catalog_items"("unit_id");

-- AddForeignKey
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraints
ALTER TABLE "parties" ADD CONSTRAINT "parties_version_positive" CHECK ("version" >= 1);
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_version_positive" CHECK ("version" >= 1);
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_reference_rate_non_negative" CHECK ("reference_rate" IS NULL OR "reference_rate" >= 0);
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_usage_required" CHECK ("is_purchasable" = true OR "is_salable" = true);

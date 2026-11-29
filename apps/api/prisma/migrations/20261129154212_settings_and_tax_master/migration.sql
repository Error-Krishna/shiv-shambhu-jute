-- CreateEnum
CREATE TYPE "PricingMode" AS ENUM ('EXCLUSIVE', 'INCLUSIVE');

-- CreateTable
CREATE TABLE "business_settings" (
    "id" UUID NOT NULL,
    "singleton_key" VARCHAR(16) NOT NULL DEFAULT 'DEFAULT',
    "legal_name" VARCHAR(200),
    "trade_name" VARCHAR(200),
    "gstin" VARCHAR(15),
    "registered_state" VARCHAR(100),
    "address" VARCHAR(500),
    "phone" VARCHAR(30),
    "email" VARCHAR(320),
    "logo_data_url" TEXT,
    "invoice_prefix" VARCHAR(16) NOT NULL DEFAULT 'INV',
    "financial_year_start_month" INTEGER NOT NULL DEFAULT 4,
    "invoice_terms" VARCHAR(1000),
    "bank_details_text" VARCHAR(500),
    "default_pricing_mode" "PricingMode" NOT NULL DEFAULT 'EXCLUSIVE',
    "gst_config_approved" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "business_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rates" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "hsn_sac_code" VARCHAR(16),
    "rate_percent" DECIMAL(5,2) NOT NULL,
    "is_approved_by_accountant" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_sequences" (
    "id" UUID NOT NULL,
    "series_key" VARCHAR(32) NOT NULL,
    "financial_year" VARCHAR(16) NOT NULL,
    "last_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "invoice_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_settings_singleton_key_key" ON "business_settings"("singleton_key");

-- CreateIndex
CREATE UNIQUE INDEX "tax_rates_name_rate_percent_key" ON "tax_rates"("name", "rate_percent");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_sequences_series_key_financial_year_key" ON "invoice_sequences"("series_key", "financial_year");

-- AddCheckConstraints
ALTER TABLE "business_settings" ADD CONSTRAINT "business_settings_fy_month_range" CHECK ("financial_year_start_month" BETWEEN 1 AND 12);
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_rate_percent_range" CHECK ("rate_percent" >= 0 AND "rate_percent" <= 100);
ALTER TABLE "invoice_sequences" ADD CONSTRAINT "invoice_sequences_last_number_non_negative" CHECK ("last_number" >= 0);

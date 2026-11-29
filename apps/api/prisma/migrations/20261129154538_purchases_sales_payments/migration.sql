-- CreateEnum
CREATE TYPE "SupplyType" AS ENUM ('INTRA_STATE', 'INTER_STATE', 'NO_GST');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EntryMode" AS ENUM ('APP_ENTRY', 'EXTERNAL_RECORD');

-- CreateEnum
CREATE TYPE "PaymentDirection" AS ENUM ('OUTBOUND', 'INBOUND');

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentVerificationStatus" AS ENUM ('VERIFIED', 'PENDING_CLEARING', 'BOUNCED', 'REVERSED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('ACTIVE', 'REVERSED');

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "scope" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "status_code" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "entry_mode" "EntryMode" NOT NULL DEFAULT 'APP_ENTRY',
    "supplier_invoice_no" VARCHAR(80) NOT NULL,
    "invoice_date" DATE NOT NULL,
    "due_date" DATE,
    "pricing_mode" "PricingMode" NOT NULL DEFAULT 'EXCLUSIVE',
    "supply_type" "SupplyType" NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "taxable_subtotal" DECIMAL(14,2) NOT NULL,
    "cgst_total" DECIMAL(14,2) NOT NULL,
    "sgst_total" DECIMAL(14,2) NOT NULL,
    "igst_total" DECIMAL(14,2) NOT NULL,
    "freight_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "other_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "round_off" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "notes" VARCHAR(1000),
    "cancellation_reason" VARCHAR(500),
    "posted_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_lines" (
    "id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "line_order" INTEGER NOT NULL,
    "catalog_item_id" UUID,
    "description" VARCHAR(300) NOT NULL,
    "hsn_sac_code" VARCHAR(16),
    "unit_code" VARCHAR(24) NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_rate" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax_rate_id" UUID,
    "tax_rate_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxable_value" DECIMAL(14,2) NOT NULL,
    "cgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "purchase_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "entry_mode" "EntryMode" NOT NULL DEFAULT 'APP_ENTRY',
    "invoice_number" VARCHAR(64),
    "external_reference" VARCHAR(80),
    "invoice_date" DATE NOT NULL,
    "due_date" DATE,
    "pricing_mode" "PricingMode" NOT NULL DEFAULT 'EXCLUSIVE',
    "supply_type" "SupplyType" NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "taxable_subtotal" DECIMAL(14,2) NOT NULL,
    "cgst_total" DECIMAL(14,2) NOT NULL,
    "sgst_total" DECIMAL(14,2) NOT NULL,
    "igst_total" DECIMAL(14,2) NOT NULL,
    "freight_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "other_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "round_off" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "notes" VARCHAR(1000),
    "cancellation_reason" VARCHAR(500),
    "posted_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_lines" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "line_order" INTEGER NOT NULL,
    "catalog_item_id" UUID,
    "description" VARCHAR(300) NOT NULL,
    "hsn_sac_code" VARCHAR(16),
    "unit_code" VARCHAR(24) NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_rate" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax_rate_id" UUID,
    "tax_rate_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxable_value" DECIMAL(14,2) NOT NULL,
    "cgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "sale_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "direction" "PaymentDirection" NOT NULL,
    "party_id" UUID NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "refunded_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "mode" "PaymentMode" NOT NULL,
    "reference_no" VARCHAR(100),
    "account_label" VARCHAR(120),
    "notes" VARCHAR(1000),
    "verification_status" "PaymentVerificationStatus" NOT NULL DEFAULT 'VERIFIED',
    "cleared_at" TIMESTAMPTZ(6),
    "reversed_at" TIMESTAMPTZ(6),
    "reversal_reason" VARCHAR(500),
    "linked_bank_transaction_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "purchase_id" UUID,
    "sale_id" UUID,
    "allocated_amount" DECIMAL(14,2) NOT NULL,
    "status" "AllocationStatus" NOT NULL DEFAULT 'ACTIVE',
    "reversed_at" TIMESTAMPTZ(6),
    "reversal_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_idempotency_key_scope_key" ON "idempotency_records"("idempotency_key", "scope");

-- CreateIndex
CREATE INDEX "purchases_supplier_id_invoice_date_idx" ON "purchases"("supplier_id", "invoice_date" DESC);

-- CreateIndex
CREATE INDEX "purchases_status_invoice_date_idx" ON "purchases"("status", "invoice_date" DESC);

-- CreateIndex
CREATE INDEX "purchase_lines_purchase_id_line_order_idx" ON "purchase_lines"("purchase_id", "line_order");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoice_number_key" ON "sales"("invoice_number");

-- CreateIndex
CREATE INDEX "sales_customer_id_invoice_date_idx" ON "sales"("customer_id", "invoice_date" DESC);

-- CreateIndex
CREATE INDEX "sales_status_invoice_date_idx" ON "sales"("status", "invoice_date" DESC);

-- CreateIndex
CREATE INDEX "sale_lines_sale_id_line_order_idx" ON "sale_lines"("sale_id", "line_order");

-- CreateIndex
CREATE INDEX "payments_direction_payment_date_idx" ON "payments"("direction", "payment_date" DESC);

-- CreateIndex
CREATE INDEX "payments_party_id_verification_status_idx" ON "payments"("party_id", "verification_status");

-- CreateIndex
CREATE INDEX "payment_allocations_payment_id_status_idx" ON "payment_allocations"("payment_id", "status");

-- CreateIndex
CREATE INDEX "payment_allocations_purchase_id_status_idx" ON "payment_allocations"("purchase_id", "status");

-- CreateIndex
CREATE INDEX "payment_allocations_sale_id_status_idx" ON "payment_allocations"("sale_id", "status");

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Financial Integrity Constraints
CREATE UNIQUE INDEX "purchases_supplier_invoice_active_key" ON "purchases"("supplier_id", "supplier_invoice_no") WHERE "status" <> 'CANCELLED';

ALTER TABLE "purchases" ADD CONSTRAINT "purchases_total_positive" CHECK ("total_amount" > 0);
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_version_positive" CHECK ("version" >= 1);
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_qty_positive" CHECK ("quantity" > 0);
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_line_total_non_negative" CHECK ("line_total" >= 0);

ALTER TABLE "sales" ADD CONSTRAINT "sales_total_positive" CHECK ("total_amount" > 0);
ALTER TABLE "sales" ADD CONSTRAINT "sales_version_positive" CHECK ("version" >= 1);
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_qty_positive" CHECK ("quantity" > 0);
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_line_total_non_negative" CHECK ("line_total" >= 0);

ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "payments" ADD CONSTRAINT "payments_refunded_range" CHECK ("refunded_amount" >= 0 AND "refunded_amount" <= "amount");
ALTER TABLE "payments" ADD CONSTRAINT "payments_version_positive" CHECK ("version" >= 1);

ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_amount_positive" CHECK ("allocated_amount" > 0);
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_target_xor" CHECK (("purchase_id" IS NOT NULL AND "sale_id" IS NULL) OR ("purchase_id" IS NULL AND "sale_id" IS NOT NULL));

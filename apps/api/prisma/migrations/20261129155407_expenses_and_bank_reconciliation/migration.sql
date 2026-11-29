-- CreateEnum
CREATE TYPE "BankTxDirection" AS ENUM ('CREDIT', 'DEBIT');

-- CreateEnum
CREATE TYPE "BankImportState" AS ENUM ('IMPORTED', 'MATCH_SUGGESTED', 'CONFIRMED', 'REJECTED', 'DUPLICATE', 'NEEDS_REVIEW');

-- CreateEnum
CREATE TYPE "BankMatchTargetType" AS ENUM ('PAYMENT', 'EXPENSE');

-- CreateEnum
CREATE TYPE "BankMatchDecision" AS ENUM ('SUGGESTED', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "BankConsentStatus" AS ENUM ('PENDING_CONSENT', 'ACTIVE', 'REVOKED', 'EXPIRED');

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(300),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "party_id" UUID,
    "payee_name" VARCHAR(200) NOT NULL,
    "expense_date" DATE NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "payment_mode" "PaymentMode" NOT NULL,
    "reference_no" VARCHAR(100),
    "account_label" VARCHAR(120),
    "attachment_name" VARCHAR(255),
    "attachment_storage_key" VARCHAR(255),
    "attachment_mime_type" VARCHAR(100),
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "linked_bank_transaction_id" UUID,
    "posted_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancellation_reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_payments" (
    "id" UUID NOT NULL,
    "expense_id" UUID NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference_no" VARCHAR(100),
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" UUID NOT NULL,
    "account_label" VARCHAR(120) NOT NULL,
    "bank_name" VARCHAR(120) NOT NULL,
    "masked_account_number" VARCHAR(32) NOT NULL,
    "ifsc_code" VARCHAR(16),
    "account_type" VARCHAR(40) NOT NULL DEFAULT 'CURRENT',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_statement_imports" (
    "id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_sha256" CHAR(64) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "parser_version" VARCHAR(32) NOT NULL,
    "total_rows" INTEGER NOT NULL,
    "imported_rows" INTEGER NOT NULL,
    "duplicate_rows" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_statement_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_transactions" (
    "id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "import_id" UUID,
    "source_row_number" INTEGER,
    "transaction_date" DATE NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "reference_no" VARCHAR(120),
    "direction" "BankTxDirection" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "provider_tx_id" VARCHAR(128),
    "dedupe_fingerprint" CHAR(64) NOT NULL,
    "import_state" "BankImportState" NOT NULL DEFAULT 'IMPORTED',
    "linked_payment_id" UUID,
    "linked_expense_id" UUID,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bank_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_matches" (
    "id" UUID NOT NULL,
    "bank_transaction_id" UUID NOT NULL,
    "target_type" "BankMatchTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "confidence_score" INTEGER NOT NULL,
    "match_reasons" JSONB NOT NULL DEFAULT '[]',
    "decision" "BankMatchDecision" NOT NULL DEFAULT 'SUGGESTED',
    "decision_reason" VARCHAR(500),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_connections" (
    "id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "provider_code" VARCHAR(64) NOT NULL,
    "consent_handle" VARCHAR(128) NOT NULL,
    "consent_status" "BankConsentStatus" NOT NULL DEFAULT 'PENDING_CONSENT',
    "live_mode" BOOLEAN NOT NULL DEFAULT false,
    "last_synced_at" TIMESTAMPTZ(6),
    "last_sync_status" VARCHAR(64),
    "last_error_message" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bank_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_sync_runs" (
    "id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "fetched_count" INTEGER NOT NULL DEFAULT 0,
    "imported_count" INTEGER NOT NULL DEFAULT 0,
    "duplicate_count" INTEGER NOT NULL DEFAULT 0,
    "error_message" VARCHAR(500),
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "bank_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_name_key" ON "expense_categories"("name");

-- CreateIndex
CREATE INDEX "expenses_category_id_expense_date_idx" ON "expenses"("category_id", "expense_date" DESC);

-- CreateIndex
CREATE INDEX "expenses_status_expense_date_idx" ON "expenses"("status", "expense_date" DESC);

-- CreateIndex
CREATE INDEX "expense_payments_expense_id_idx" ON "expense_payments"("expense_id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_accounts_bank_name_masked_account_number_key" ON "bank_accounts"("bank_name", "masked_account_number");

-- CreateIndex
CREATE UNIQUE INDEX "bank_statement_imports_bank_account_id_file_sha256_key" ON "bank_statement_imports"("bank_account_id", "file_sha256");

-- CreateIndex
CREATE INDEX "bank_transactions_bank_account_id_transaction_date_idx" ON "bank_transactions"("bank_account_id", "transaction_date" DESC);

-- CreateIndex
CREATE INDEX "bank_transactions_bank_account_id_provider_tx_id_idx" ON "bank_transactions"("bank_account_id", "provider_tx_id");

-- CreateIndex
CREATE INDEX "bank_transactions_bank_account_id_dedupe_fingerprint_idx" ON "bank_transactions"("bank_account_id", "dedupe_fingerprint");

-- CreateIndex
CREATE INDEX "bank_transactions_import_state_idx" ON "bank_transactions"("import_state");

-- CreateIndex
CREATE INDEX "bank_matches_bank_transaction_id_decision_idx" ON "bank_matches"("bank_transaction_id", "decision");

-- CreateIndex
CREATE INDEX "bank_connections_bank_account_id_idx" ON "bank_connections"("bank_account_id");

-- CreateIndex
CREATE INDEX "bank_sync_runs_connection_id_started_at_idx" ON "bank_sync_runs"("connection_id", "started_at" DESC);

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statement_imports" ADD CONSTRAINT "bank_statement_imports_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "bank_statement_imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_matches" ADD CONSTRAINT "bank_matches_bank_transaction_id_fkey" FOREIGN KEY ("bank_transaction_id") REFERENCES "bank_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_connections" ADD CONSTRAINT "bank_connections_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_sync_runs" ADD CONSTRAINT "bank_sync_runs_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "bank_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Integrity Constraints
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_version_positive" CHECK ("version" >= 1);
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "bank_matches" ADD CONSTRAINT "bank_matches_confidence_range" CHECK ("confidence_score" BETWEEN 0 AND 100);

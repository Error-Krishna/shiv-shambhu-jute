export const PERMISSIONS = {
  OWNER_PROFILE_READ: 'owner.profile.read',
  OWNER_PROFILE_UPDATE: 'owner.profile.update',
  AUDIT_READ: 'audit.read',
  SESSIONS_REVOKE: 'auth.sessions.revoke',
  PARTIES_READ: 'parties.read',
  PARTIES_WRITE: 'parties.write',
  CATALOG_READ: 'catalog.read',
  CATALOG_WRITE: 'catalog.write',
  SETTINGS_READ: 'settings.read',
  SETTINGS_WRITE: 'settings.write',
  PURCHASES_READ: 'purchases.read',
  PURCHASES_WRITE: 'purchases.write',
  PURCHASES_POST: 'purchases.post',
  SALES_READ: 'sales.read',
  SALES_WRITE: 'sales.write',
  SALES_POST: 'sales.post',
  PAYMENTS_READ: 'payments.read',
  PAYMENTS_WRITE: 'payments.write',
  EXPENSES_READ: 'expenses.read',
  EXPENSES_WRITE: 'expenses.write',
  REPORTS_READ: 'reports.read',
  BANK_READ: 'bank.reconciliation.read',
  BANK_WRITE: 'bank.reconciliation.write',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface ApiErrorEnvelope {
  statusCode: number;
  code: string;
  message: string;
  requestId: string;
  timestamp: string;
  details?: string[];
}

export interface PaginatedMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginatedMeta;
}

export interface HealthStatusResponse {
  status: 'ok' | 'error';
  service: string;
  timestamp: string;
  checks?: {
    database: 'up' | 'down';
  };
}

export interface OwnerProfileDto {
  id: string;
  email: string;
  fullName: string;
  businessName: string | null;
  isOwner: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthSessionSummaryDto {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface AuditEventDto {
  id: string;
  actorId: string | null;
  actorType: string;
  action: string;
  entityType: string;
  entityId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  reason: string | null;
  createdAt: string;
}

export const PARTY_TYPES = ['SUPPLIER', 'CUSTOMER', 'BOTH'] as const;
export type PartyType = (typeof PARTY_TYPES)[number];

export interface PartyDto {
  id: string;
  partyType: PartyType;
  name: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  state: string | null;
  notes: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type DuplicateMatchReason = 'EXACT_GSTIN' | 'MATCHING_PHONE' | 'SIMILAR_NAME';

export interface PartyDuplicateMatchDto {
  party: PartyDto;
  reasons: DuplicateMatchReason[];
}

export interface UnitDto {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CATALOG_ITEM_KINDS = ['RAW_MATERIAL', 'FINISHED_GOOD', 'SERVICE', 'OTHER'] as const;
export type CatalogItemKind = (typeof CATALOG_ITEM_KINDS)[number];

export interface CatalogItemDto {
  id: string;
  kind: CatalogItemKind;
  name: string;
  skuCode: string | null;
  unitId: string;
  unit: {
    id: string;
    code: string;
    name: string;
  };
  hsnSacCode: string | null;
  referenceRate: string | null;
  isPurchasable: boolean;
  isSalable: boolean;
  notes: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export const PRICING_MODES = ['EXCLUSIVE', 'INCLUSIVE'] as const;
export type PricingMode = (typeof PRICING_MODES)[number];

export const SUPPLY_TYPES = ['INTRA_STATE', 'INTER_STATE', 'NO_GST'] as const;
export type SupplyType = (typeof SUPPLY_TYPES)[number];

export interface BusinessSettingsDto {
  id: string;
  legalName: string | null;
  tradeName: string | null;
  gstin: string | null;
  registeredState: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  logoDataUrl: string | null;
  invoicePrefix: string;
  financialYearStartMonth: number;
  invoiceTerms: string | null;
  bankDetailsText: string | null;
  defaultPricingMode: PricingMode;
  gstConfigApproved: boolean;
  updatedAt: string;
}

export interface TaxRateDto {
  id: string;
  name: string;
  hsnSacCode: string | null;
  ratePercent: string;
  isApprovedByAccountant: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const DOCUMENT_STATUSES = ['DRAFT', 'POSTED', 'CANCELLED'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const ENTRY_MODES = ['APP_ENTRY', 'EXTERNAL_RECORD'] as const;
export type EntryMode = (typeof ENTRY_MODES)[number];

export const DERIVED_PAYMENT_STATUSES = ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'] as const;
export type DerivedPaymentStatus = (typeof DERIVED_PAYMENT_STATUSES)[number];

export interface InvoiceLineDto {
  id: string;
  lineOrder: number;
  catalogItemId: string | null;
  description: string;
  hsnSacCode: string | null;
  unitCode: string;
  quantity: string;
  unitRate: string;
  discountAmount: string;
  taxRateId: string | null;
  taxRatePercent: string;
  taxableValue: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  lineTotal: string;
}

export interface InvoiceTotalsPreviewDto {
  pricingMode: PricingMode;
  supplyType: SupplyType;
  taxableSubtotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freightCharges: string;
  otherCharges: string;
  roundOff: string;
  totalAmount: string;
  lines: Array<Omit<InvoiceLineDto, 'id'>>;
}

export interface PurchaseDto {
  id: string;
  supplierId: string;
  supplierName: string;
  entryMode: EntryMode;
  supplierInvoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  pricingMode: PricingMode;
  supplyType: SupplyType;
  status: DocumentStatus;
  taxableSubtotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freightCharges: string;
  otherCharges: string;
  roundOff: string;
  totalAmount: string;
  settledPaidAmount: string;
  pendingClearingAmount: string;
  outstandingAmount: string;
  derivedPaymentStatus: DerivedPaymentStatus;
  isOverdue: boolean;
  notes: string | null;
  cancellationReason: string | null;
  postedAt: string | null;
  cancelledAt: string | null;
  version: number;
  lines: InvoiceLineDto[];
  createdAt: string;
  updatedAt: string;
}

export interface SaleDto {
  id: string;
  customerId: string;
  customerName: string;
  entryMode: EntryMode;
  invoiceNumber: string | null;
  externalReference: string | null;
  invoiceDate: string;
  dueDate: string | null;
  pricingMode: PricingMode;
  supplyType: SupplyType;
  status: DocumentStatus;
  taxableSubtotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freightCharges: string;
  otherCharges: string;
  roundOff: string;
  totalAmount: string;
  settledReceivedAmount: string;
  pendingClearingAmount: string;
  outstandingAmount: string;
  derivedPaymentStatus: DerivedPaymentStatus;
  isOverdue: boolean;
  notes: string | null;
  cancellationReason: string | null;
  postedAt: string | null;
  cancelledAt: string | null;
  version: number;
  lines: InvoiceLineDto[];
  createdAt: string;
  updatedAt: string;
}

export const PAYMENT_DIRECTIONS = ['OUTBOUND', 'INBOUND'] as const;
export type PaymentDirection = (typeof PAYMENT_DIRECTIONS)[number];

export const PAYMENT_MODES = ['CASH', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'OTHER'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PAYMENT_VERIFICATION_STATUSES = [
  'VERIFIED',
  'PENDING_CLEARING',
  'BOUNCED',
  'REVERSED',
] as const;
export type PaymentVerificationStatus = (typeof PAYMENT_VERIFICATION_STATUSES)[number];

export interface PaymentAllocationDto {
  id: string;
  paymentId: string;
  purchaseId: string | null;
  saleId: string | null;
  invoiceReference: string | null;
  allocatedAmount: string;
  status: 'ACTIVE' | 'REVERSED';
  reversalReason: string | null;
  createdAt: string;
}

export interface PaymentDto {
  id: string;
  direction: PaymentDirection;
  partyId: string;
  partyName: string;
  paymentDate: string;
  amount: string;
  allocatedAmount: string;
  refundedAmount: string;
  unallocatedBalance: string;
  mode: PaymentMode;
  referenceNo: string | null;
  accountLabel: string | null;
  notes: string | null;
  verificationStatus: PaymentVerificationStatus;
  clearedAt: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  linkedBankTransactionId: string | null;
  allocations: PaymentAllocationDto[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseCategoryDto {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface ExpenseDto {
  id: string;
  categoryId: string;
  categoryName: string;
  partyId: string | null;
  payeeName: string;
  expenseDate: string;
  description: string;
  amount: string;
  paidAmount: string;
  outstandingAmount: string;
  derivedPaymentStatus: DerivedPaymentStatus;
  paymentMode: PaymentMode;
  referenceNo: string | null;
  accountLabel: string | null;
  attachmentName: string | null;
  hasAttachment: boolean;
  status: DocumentStatus;
  linkedBankTransactionId: string | null;
  postedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardReportDto {
  fromDate: string;
  toDate: string;
  sales: {
    postedTotal: string;
    invoiceCount: number;
    settledCollected: string;
    outstandingReceivables: string;
    overdueCount: number;
  };
  purchases: {
    postedTotal: string;
    invoiceCount: number;
    settledPaid: string;
    outstandingPayables: string;
    overdueCount: number;
  };
  cashAndBankMovement: {
    inboundVerifiedTotal: string;
    outboundVerifiedTotal: string;
    pendingChequeTotal: string;
    unallocatedCustomerCredits: string;
    unallocatedSupplierAdvances: string;
    byMode: Array<{ mode: PaymentMode; inbound: string; outbound: string }>;
  };
  expenses: {
    postedTotal: string;
    paidTotal: string;
    outstandingTotal: string;
    byCategory: Array<{ categoryId: string; categoryName: string; total: string }>;
  };
  bankReconciliation: {
    importedCount: number;
    suggestedCount: number;
    confirmedCount: number;
    needsReviewCount: number;
  };
  netProfit: {
    status: 'UNAVAILABLE';
    reason: string;
  };
}

export const BANK_TX_DIRECTIONS = ['CREDIT', 'DEBIT'] as const;
export type BankTxDirection = (typeof BANK_TX_DIRECTIONS)[number];

export const BANK_IMPORT_STATES = [
  'IMPORTED',
  'MATCH_SUGGESTED',
  'CONFIRMED',
  'REJECTED',
  'DUPLICATE',
  'NEEDS_REVIEW',
] as const;
export type BankImportState = (typeof BANK_IMPORT_STATES)[number];

export interface BankAccountDto {
  id: string;
  accountLabel: string;
  bankName: string;
  maskedAccountNumber: string;
  ifscCode: string | null;
  accountType: string;
  isActive: boolean;
  createdAt: string;
}

export interface BankMatchSuggestionDto {
  id: string;
  bankTransactionId: string;
  targetType: 'PAYMENT' | 'EXPENSE';
  targetId: string;
  targetSummary: string;
  confidenceScore: number;
  matchReasons: string[];
  decision: 'SUGGESTED' | 'CONFIRMED' | 'REJECTED';
  decisionReason: string | null;
  decidedAt: string | null;
}

export interface BankTransactionDto {
  id: string;
  bankAccountId: string;
  importId: string | null;
  transactionDate: string;
  description: string;
  referenceNo: string | null;
  direction: BankTxDirection;
  amount: string;
  importState: BankImportState;
  providerTxId: string | null;
  linkedPaymentId: string | null;
  linkedExpenseId: string | null;
  matches: BankMatchSuggestionDto[];
  createdAt: string;
}

export interface BankStatementPreviewDto {
  fileName: string;
  fileSha256: string;
  parserVersion: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: Array<{ rowNumber: number; error: string }>;
  previewTransactions: Array<{
    rowNumber: number;
    transactionDate: string;
    description: string;
    referenceNo: string | null;
    direction: BankTxDirection;
    amount: string;
    isDuplicate: boolean;
  }>;
}

export interface BankConnectionDto {
  id: string;
  bankAccountId: string;
  providerCode: string;
  consentStatus: 'PENDING_CONSENT' | 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  liveMode: boolean;
  lastSyncedAt: string | null;
  lastSyncStatus: string | null;
  lastErrorMessage: string | null;
  createdAt: string;
}

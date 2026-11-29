export const PERMISSIONS = {
  OWNER_PROFILE_READ: 'owner.profile.read',
  OWNER_PROFILE_UPDATE: 'owner.profile.update',
  AUDIT_READ: 'audit.read',
  SESSIONS_REVOKE: 'auth.sessions.revoke',
  PARTIES_READ: 'parties.read',
  PARTIES_WRITE: 'parties.write',
  CATALOG_READ: 'catalog.read',
  CATALOG_WRITE: 'catalog.write',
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

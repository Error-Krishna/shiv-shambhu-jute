export const PERMISSIONS = {
  OWNER_PROFILE_READ: 'owner.profile.read',
  OWNER_PROFILE_UPDATE: 'owner.profile.update',
  AUDIT_READ: 'audit.read',
  SESSIONS_REVOKE: 'auth.sessions.revoke',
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

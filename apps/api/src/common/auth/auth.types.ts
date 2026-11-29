import type { Permission } from '@jute/contracts';
import type { RequestWithId } from '../middleware/request-id.middleware';

export interface AuthenticatedPrincipal {
  accountId: string;
  email: string;
  fullName: string;
  businessName: string | null;
  isOwner: boolean;
  sessionId: string;
  permissions: Permission[];
  authTransport: 'cookie' | 'bearer';
}

export interface RequestWithAuth extends RequestWithId {
  auth?: AuthenticatedPrincipal;
}

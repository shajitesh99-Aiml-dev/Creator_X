export type IntegrationId =
  | 'google_signin'
  | 'gmail'
  | 'google_calendar';

export type VerificationTier = 'non_sensitive' | 'sensitive' | 'restricted';

export interface IntegrationDefinition {
  id: IntegrationId;
  name: string;
  provider: 'google';
  category: 'identity' | 'workspace';
  description: string;
  scopes: readonly string[];
  verificationTier: VerificationTier;
  enabled: boolean;
  optional: boolean;
  disconnectSupported: boolean;
  tokenLifetimeHint: string;
  notes: string;
}

/**
 * Centralized integration registry for Creator_X.
 * Keeps identity sign-in completely decoupled from sensitive or restricted
 * Workspace scopes so future integrations never block basic public sign-in.
 */
export const INTEGRATION_REGISTRY: Record<IntegrationId, IntegrationDefinition> = {
  google_signin: {
    id: 'google_signin',
    name: 'Google Sign-In',
    provider: 'google',
    category: 'identity',
    description: 'Verifies user identity and creates a private Creator_X account.',
    scopes: ['openid', 'email', 'profile'],
    verificationTier: 'non_sensitive',
    enabled: true,
    optional: false,
    disconnectSupported: true,
    tokenLifetimeHint: 'Persistent Firebase ID session (auto-refreshed by SDK).',
    notes: 'Requires OAuth consent screen set to External and In production.',
  },
  gmail: {
    id: 'gmail',
    name: 'Gmail (Read-Only)',
    provider: 'google',
    category: 'workspace',
    description: 'Scans latest message headers and snippets inside Smart Inbox to detect brand deals.',
    scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    verificationTier: 'restricted',
    enabled: true,
    optional: true,
    disconnectSupported: true,
    tokenLifetimeHint: 'In-memory OAuth access token (~1 hour; cleared on refresh or sign-out).',
    notes:
      'Restricted Google scope. Requires Google OAuth verification and CASA security assessment for >100 public users. Never attached to initial login.',
  },
  google_calendar: {
    id: 'google_calendar',
    name: 'Google Calendar',
    provider: 'google',
    category: 'workspace',
    description: 'Reserved for future two-way sync of campaign deliverables and reminders.',
    scopes: ['https://www.googleapis.com/auth/calendar.events'],
    verificationTier: 'sensitive',
    enabled: false,
    optional: true,
    disconnectSupported: true,
    tokenLifetimeHint: 'In-memory OAuth access token (~1 hour).',
    notes: 'Not enabled yet. Must be authorized incrementally and reviewed separately before launch.',
  },
};

export function getIntegrationScopes(id: IntegrationId): string[] {
  return [...INTEGRATION_REGISTRY[id].scopes];
}

export function getEnabledIntegrations(): IntegrationDefinition[] {
  return Object.values(INTEGRATION_REGISTRY).filter((i) => i.enabled);
}

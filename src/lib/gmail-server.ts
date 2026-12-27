export interface GmailHeaderMessage {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  isUnread: boolean;
}

export interface ParsedGmailError {
  httpStatus: number;
  errorCode:
    | 'app_not_configured_for_public_access'
    | 'access_denied'
    | 'gmail_api_disabled'
    | 'insufficient_scope'
    | 'token_expired'
    | 'token_revoked'
    | 'rate_limited'
    | 'gmail_api_error';
  errorTitle: string;
  message: string;
  googleReason: string;
}

export class GmailApiFailureError extends Error {
  readonly parsed: ParsedGmailError;

  constructor(parsed: ParsedGmailError) {
    super(parsed.message);
    this.name = 'GmailApiFailureError';
    this.parsed = parsed;
  }
}

interface GoogleErrorBody {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
    details?: Array<{ reason?: string; '@type'?: string }>;
  };
}

export function parseGoogleApiError(status: number, bodyText: string): ParsedGmailError {
  let payload: GoogleErrorBody | null = null;
  try {
    payload = JSON.parse(bodyText) as GoogleErrorBody;
  } catch {
    payload = null;
  }

  const googleStatus = String(payload?.error?.status ?? '').trim();
  const googleMessage = String(payload?.error?.message ?? '').trim().slice(0, 320);
  const firstReason = String(payload?.error?.errors?.[0]?.reason ?? '').trim();
  const detailReason = String(payload?.error?.details?.[0]?.reason ?? '').trim();
  const combinedReason = [firstReason, detailReason, googleStatus].filter(Boolean).join(' / ');
  const lowered = `${combinedReason} ${googleMessage}`.toLowerCase();

  if (
    lowered.includes('currently being tested') ||
    lowered.includes('developer-approved testers') ||
    lowered.includes('has not completed the google verification')
  ) {
    return {
      httpStatus: 403,
      errorCode: 'app_not_configured_for_public_access',
      errorTitle: 'Google OAuth restricted to test users',
      message:
        'Google blocked Gmail access (403: access_denied) because the OAuth consent screen for spiritual-tranquility-qlhpf.firebaseapp.com is still in Testing mode or awaiting Google verification.',
      googleReason: combinedReason || 'access_denied',
    };
  }

  if (
    lowered.includes('accessnotconfigured') ||
    lowered.includes('service_disabled') ||
    lowered.includes('gmail api has not been used') ||
    lowered.includes('gmail api is disabled')
  ) {
    return {
      httpStatus: 403,
      errorCode: 'gmail_api_disabled',
      errorTitle: 'Gmail API not enabled',
      message:
        'The Gmail API is disabled for Google Cloud project spiritual-tranquility-qlhpf (1083465695963). Enable Gmail API in Google Cloud Console and retry.',
      googleReason: combinedReason || 'accessNotConfigured',
    };
  }

  if (
    lowered.includes('insufficientpermissions') ||
    lowered.includes('access_token_scope_insufficient') ||
    lowered.includes('insufficient authentication scopes') ||
    lowered.includes('insufficient_scope')
  ) {
    return {
      httpStatus: 403,
      errorCode: 'insufficient_scope',
      errorTitle: 'Missing Gmail read-only permission',
      message:
        'The connected token does not include https://www.googleapis.com/auth/gmail.readonly. Reconnect Gmail and approve the read-only permission checkbox.',
      googleReason: combinedReason || 'insufficientPermissions',
    };
  }

  if (status === 401 || lowered.includes('unauthenticated') || lowered.includes('invalid credentials')) {
    return {
      httpStatus: 401,
      errorCode: 'token_expired',
      errorTitle: 'Gmail authorization expired',
      message:
        'Your temporary Gmail access token has expired or is no longer valid. Click Connect Gmail & Scan to authorize a fresh session.',
      googleReason: combinedReason || 'UNAUTHENTICATED',
    };
  }

  if (
    status === 429 ||
    lowered.includes('ratelimitexceeded') ||
    lowered.includes('userratelimitexceeded') ||
    lowered.includes('quotaexceeded')
  ) {
    return {
      httpStatus: 429,
      errorCode: 'rate_limited',
      errorTitle: 'Gmail API rate limit reached',
      message: 'Google temporarily throttled inbox requests. Wait a moment and scan again.',
      googleReason: combinedReason || 'rateLimitExceeded',
    };
  }

  if (status === 403) {
    return {
      httpStatus: 403,
      errorCode: 'access_denied',
      errorTitle: 'Google denied Gmail access (403)',
      message: googleMessage
        ? `Google denied access (${combinedReason || '403'}): ${googleMessage}`
        : 'Google denied Gmail API access. Confirm the OAuth app is published for public access, Gmail API is enabled, and read-only permission was approved.',
      googleReason: combinedReason || 'access_denied',
    };
  }

  return {
    httpStatus: status >= 400 && status < 600 ? status : 502,
    errorCode: 'gmail_api_error',
    errorTitle: 'Gmail API error',
    message: googleMessage || `Gmail API returned HTTP ${status}.`,
    googleReason: combinedReason || `HTTP_${status}`,
  };
}

export async function fetchGmailInboxSnapshot(accessToken: string): Promise<{
  connectedEmail: string;
  messages: GmailHeaderMessage[];
}> {
  const authHeaders = { Authorization: `Bearer ${accessToken}` };

  // 1. Verify actual authorized Gmail mailbox address
  const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: authHeaders,
  });
  if (!profileRes.ok) {
    const errText = await profileRes.text().catch(() => '');
    throw new GmailApiFailureError(parseGoogleApiError(profileRes.status, errText));
  }
  const profileData = (await profileRes.json()) as { emailAddress?: string };
  const connectedEmail = String(profileData.emailAddress ?? '').slice(0, 200);

  // 2. Fetch latest 15 inbox message IDs
  const listRes = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15&q=in%3Ainbox',
    { headers: authHeaders },
  );
  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => '');
    throw new GmailApiFailureError(parseGoogleApiError(listRes.status, errText));
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = (listData.messages ?? []).slice(0, 15).map((m) => m.id).filter(Boolean);
  if (ids.length === 0) {
    return { connectedEmail, messages: [] };
  }

  // 3. Retrieve headers + snippet for each eligible message
  const fetched = await Promise.all(
    ids.map(async (id): Promise<GmailHeaderMessage | null> => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: authHeaders },
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as {
        id: string;
        threadId?: string;
        labelIds?: string[];
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const headers = msg.payload?.headers ?? [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

      return {
        id: msg.id,
        threadId: String(msg.threadId ?? ''),
        from: getHeader('From').slice(0, 240),
        subject: getHeader('Subject').slice(0, 300) || '(No subject)',
        date: getHeader('Date').slice(0, 100),
        snippet: String(msg.snippet ?? '').slice(0, 2000),
        isUnread: Array.isArray(msg.labelIds) && msg.labelIds.includes('UNREAD'),
      };
    }),
  );

  return {
    connectedEmail,
    messages: fetched.filter((m): m is GmailHeaderMessage => m !== null),
  };
}

export async function revokeGoogleAccessToken(accessToken: string): Promise<boolean> {
  try {
    const res = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: accessToken }).toString(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

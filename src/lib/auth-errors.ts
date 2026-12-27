export type AuthErrorCode =
  | 'access_denied'
  | 'app_not_configured_for_public_access'
  | 'redirect_uri_mismatch'
  | 'invalid_client'
  | 'invalid_grant'
  | 'insufficient_scope'
  | 'gmail_api_disabled'
  | 'user_cancelled'
  | 'auth_blocked_or_closed'
  | 'popup_blocked'
  | 'token_expired'
  | 'token_revoked'
  | 'rate_limited'
  | 'user_mismatch'
  | 'unauthorized_domain'
  | 'operation_not_allowed'
  | 'network_error'
  | 'user_disabled'
  | 'account_exists_different_credential'
  | 'gmail_api_error'
  | 'unknown';

export interface StructuredAuthError {
  code: AuthErrorCode;
  title: string;
  message: string;
  recoverable: boolean;
  actionLabel: string;
  ownerActionRequired?: boolean;
}

export function classifyAuthError(
  err: unknown,
  context: 'signin' | 'gmail' = 'signin',
): StructuredAuthError {
  const sdkCode =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const combined = `${sdkCode} ${rawMessage}`.toLowerCase();

  // Check explicit server/Google error codes first before generic popup fallback
  if (
    combined.includes('developer-approved testers') ||
    combined.includes('currently being tested') ||
    combined.includes('app_not_configured_for_public_access') ||
    combined.includes('has not completed the google verification')
  ) {
    return {
      code: 'app_not_configured_for_public_access',
      title: 'Google OAuth restricted to test users',
      message:
        context === 'gmail'
          ? 'Google blocked Gmail authorization (403: access_denied) because the OAuth consent screen for spiritual-tranquility-qlhpf.firebaseapp.com is still in Testing mode or awaiting Google verification. Move the OAuth app to In production in Google Cloud Console for public access.'
          : 'Google blocked sign-in (403: access_denied) because the OAuth consent screen for spiritual-tranquility-qlhpf.firebaseapp.com is still in Testing mode. Move the OAuth app to In production in Google Cloud Console for public access.',
      recoverable: false,
      actionLabel: context === 'gmail' ? 'Retry Gmail' : 'Retry sign-in',
      ownerActionRequired: true,
    };
  }

  if (
    combined.includes('access_denied') ||
    sdkCode === 'auth/access-denied'
  ) {
    return {
      code: 'access_denied',
      title: 'Google rejected authorization (access_denied)',
      message:
        context === 'gmail'
          ? 'Google denied Gmail access. This typically means permission was declined on the consent screen, or the OAuth app is restricted to approved test users.'
          : 'Google denied access to sign in. Confirm the OAuth app is published for External public users.',
      recoverable: true,
      actionLabel: context === 'gmail' ? 'Retry Gmail' : 'Retry sign-in',
    };
  }

  if (
    sdkCode === 'auth/user-mismatch' ||
    combined.includes('user-mismatch') ||
    combined.includes('user_mismatch')
  ) {
    return {
      code: 'user_mismatch',
      title: 'Different Google account selected',
      message:
        'Please select the same Google account you are currently signed in with to protect your private workspace, or sign out and sign in with that other account first.',
      recoverable: true,
      actionLabel: 'Select matching account',
    };
  }

  if (
    combined.includes('redirect_uri_mismatch') ||
    combined.includes('redirect uri')
  ) {
    return {
      code: 'redirect_uri_mismatch',
      title: 'Redirect URI mismatch',
      message:
        'The OAuth redirect URI registered in Google Cloud Console does not match the authorized callback URL (https://spiritual-tranquility-qlhpf.firebaseapp.com/__/auth/handler).',
      recoverable: false,
      actionLabel: 'Retry',
      ownerActionRequired: true,
    };
  }

  if (
    combined.includes('invalid_client') ||
    combined.includes('deleted_client') ||
    combined.includes('invalid_client_secret')
  ) {
    return {
      code: 'invalid_client',
      title: 'Invalid OAuth client configuration',
      message:
        'The configured Google OAuth client ID could not be validated. Confirm your Google Cloud OAuth client settings match project spiritual-tranquility-qlhpf.',
      recoverable: false,
      actionLabel: 'Retry',
      ownerActionRequired: true,
    };
  }

  if (
    combined.includes('invalid_grant') ||
    combined.includes('code has expired') ||
    combined.includes('malformed auth code')
  ) {
    return {
      code: 'invalid_grant',
      title: 'Authorization expired or invalid (invalid_grant)',
      message:
        'The authorization code or temporary session is no longer valid. Start a fresh Gmail connection.',
      recoverable: true,
      actionLabel: 'Reconnect Gmail',
    };
  }

  if (
    sdkCode === 'auth/unauthorized-domain' ||
    combined.includes('unauthorized-domain')
  ) {
    return {
      code: 'unauthorized_domain',
      title: 'Domain not authorized',
      message:
        'This domain must be added under Firebase Console → Authentication → Settings → Authorized domains (for example: by-tri-xstudios.ai.studio).',
      recoverable: false,
      actionLabel: 'Retry',
      ownerActionRequired: true,
    };
  }

  if (
    sdkCode === 'auth/operation-not-allowed' ||
    combined.includes('operation-not-allowed')
  ) {
    return {
      code: 'operation_not_allowed',
      title: 'Google provider disabled',
      message:
        'Enable the Google sign-in provider in Firebase Console → Authentication → Sign-in method.',
      recoverable: false,
      actionLabel: 'Retry',
      ownerActionRequired: true,
    };
  }

  if (
    combined.includes('accessnotconfigured') ||
    combined.includes('service_disabled') ||
    combined.includes('gmail api has not been used')
  ) {
    return {
      code: 'gmail_api_disabled',
      title: 'Gmail API not enabled',
      message:
        'Enable the Gmail API in Google Cloud Console for project spiritual-tranquility-qlhpf (1083465695963), wait a minute, and try again.',
      recoverable: false,
      actionLabel: 'Retry',
      ownerActionRequired: true,
    };
  }

  if (
    combined.includes('insufficient_scope') ||
    combined.includes('insufficientpermissions') ||
    combined.includes('access_token_scope_insufficient') ||
    combined.includes('insufficient authentication scopes')
  ) {
    return {
      code: 'insufficient_scope',
      title: 'Missing Gmail permission (insufficient_scope)',
      message:
        'Read-only Gmail access was not granted on the consent screen. Reconnect Gmail and check the permission box to allow Smart Inbox scanning.',
      recoverable: true,
      actionLabel: 'Reconnect Gmail',
    };
  }

  if (
    combined.includes('ratelimitexceeded') ||
    combined.includes('quotaexceeded') ||
    combined.includes('userratelimitexceeded') ||
    combined.includes('429')
  ) {
    return {
      code: 'rate_limited',
      title: 'Gmail API rate limit reached',
      message:
        'Google temporarily throttled inbox requests. Wait a moment and run the scan again.',
      recoverable: true,
      actionLabel: 'Retry scan',
    };
  }

  if (
    combined.includes('invalid_token') ||
    combined.includes('token has been expired') ||
    combined.includes('unauthenticated') ||
    combined.includes('401')
  ) {
    return {
      code: 'token_expired',
      title: 'Gmail session expired',
      message:
        context === 'gmail'
          ? 'Your temporary in-memory Gmail authorization expired. Reconnect your Gmail account to continue scanning.'
          : 'Your session expired. Sign in again to continue.',
      recoverable: true,
      actionLabel: context === 'gmail' ? 'Reconnect Gmail' : 'Sign in again',
    };
  }

  if (combined.includes('revoked')) {
    return {
      code: 'token_revoked',
      title: 'Gmail permission revoked',
      message:
        'Access to this Gmail account was revoked in Google Account settings. Reconnect Gmail to restore Smart Inbox scanning.',
      recoverable: true,
      actionLabel: 'Reconnect Gmail',
    };
  }

  // IMPORTANT: Firebase emits auth/popup-closed-by-user whenever the user closes
  // the popup — including after Google displays "Error 403: access_denied" inside it.
  // Do NOT misreport every popup close as a simple user cancellation.
  if (
    sdkCode === 'auth/popup-closed-by-user' ||
    sdkCode === 'auth/cancelled-popup-request' ||
    combined.includes('popup-closed')
  ) {
    return {
      code: context === 'gmail' ? 'auth_blocked_or_closed' : 'user_cancelled',
      title:
        context === 'gmail'
          ? 'Gmail authorization blocked or closed'
          : 'Sign-in window closed',
      message:
        context === 'gmail'
          ? 'Google closed or blocked the popup without returning permission. On this project, Google shows "Access blocked · Error 403: access_denied" for accounts not on the Testing list because spiritual-tranquility-qlhpf is still in Testing mode. You can analyze any brand email immediately below without waiting for Google OAuth publishing.'
          : 'The Google window closed before completing sign-in. If you saw "Error 403: access_denied", the OAuth app is still in Testing mode. Otherwise, click Continue with Google to retry.',
      recoverable: true,
      actionLabel: context === 'gmail' ? 'Connect Gmail & Scan' : 'Try again',
      ownerActionRequired: context === 'gmail',
    };
  }

  if (sdkCode === 'auth/popup-blocked' || combined.includes('popup-blocked')) {
    return {
      code: 'popup_blocked',
      title: 'Browser blocked authorization popup',
      message:
        'Your browser blocked the Google authorization window. Allow popups for this site and click Connect Gmail & Scan again.',
      recoverable: true,
      actionLabel: 'Retry',
    };
  }

  if (sdkCode === 'auth/network-request-failed' || combined.includes('network')) {
    return {
      code: 'network_error',
      title: 'Network error',
      message:
        'Could not reach Google authentication servers. Check your internet connection and try again.',
      recoverable: true,
      actionLabel: 'Retry',
    };
  }

  if (sdkCode === 'auth/user-disabled') {
    return {
      code: 'user_disabled',
      title: 'Account disabled',
      message: 'This account has been disabled. Contact Creator_X support for assistance.',
      recoverable: false,
      actionLabel: 'Back',
    };
  }

  if (sdkCode === 'auth/account-exists-with-different-credential') {
    return {
      code: 'account_exists_different_credential',
      title: 'Account linked differently',
      message: 'An account already exists for this email using a different sign-in method.',
      recoverable: false,
      actionLabel: 'Try another account',
    };
  }

  if (combined.includes('403')) {
    return {
      code: 'access_denied',
      title: 'Gmail API returned 403 access_denied',
      message:
        'Google denied access to Gmail. Confirm the Gmail API is enabled, the OAuth app is published for public access, and read-only permission was approved.',
      recoverable: true,
      actionLabel: 'Reconnect Gmail',
      ownerActionRequired: true,
    };
  }

  if (context === 'gmail') {
    return {
      code: 'gmail_api_error',
      title: 'Gmail connection error',
      message: rawMessage || 'Could not complete the Gmail request. Please try again.',
      recoverable: true,
      actionLabel: 'Reconnect Gmail',
    };
  }

  return {
    code: 'unknown',
    title: 'Sign-in could not be completed',
    message: 'Could not complete Google sign-in. Allow popups and try again.',
    recoverable: true,
    actionLabel: 'Try again',
  };
}

export function classifyServerOAuthPayload(
  payload: {
    errorCode?: string;
    errorTitle?: string;
    error?: string;
  },
  fallbackMessage: string,
): StructuredAuthError {
  const code = (payload.errorCode ?? '') as AuthErrorCode;
  const knownCodes: AuthErrorCode[] = [
    'access_denied',
    'app_not_configured_for_public_access',
    'redirect_uri_mismatch',
    'invalid_client',
    'invalid_grant',
    'insufficient_scope',
    'gmail_api_disabled',
    'user_cancelled',
    'auth_blocked_or_closed',
    'popup_blocked',
    'token_expired',
    'token_revoked',
    'rate_limited',
    'user_mismatch',
    'unauthorized_domain',
    'operation_not_allowed',
    'network_error',
    'user_disabled',
    'account_exists_different_credential',
    'gmail_api_error',
  ];
  if (knownCodes.includes(code)) {
    const ownerRequired = [
      'app_not_configured_for_public_access',
      'redirect_uri_mismatch',
      'invalid_client',
      'gmail_api_disabled',
      'unauthorized_domain',
      'operation_not_allowed',
    ].includes(code);
    return {
      code,
      title: payload.errorTitle || 'Gmail authorization error',
      message: payload.error || fallbackMessage,
      recoverable: !ownerRequired,
      actionLabel: 'Reconnect Gmail',
      ownerActionRequired: ownerRequired,
    };
  }
  return classifyAuthError(new Error(payload.error || fallbackMessage), 'gmail');
}

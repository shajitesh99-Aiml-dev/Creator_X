# Creator_X — Reusable OAuth & Workspace Integration Architecture

**Product:** Creator_X (A Tri_X Studios Product)  
**Google Cloud / Firebase Project ID:** `spiritual-tranquility-qlhpf`  
**Google Cloud Project Number:** `1083465695963`  
**Firebase Auth Domain:** `spiritual-tranquility-qlhpf.firebaseapp.com`  
**Primary Web OAuth Client ID:** `1083465695963-3pd6jc6b3dqgarkjlgsf6ar5jshd14ga.apps.googleusercontent.com`  
**Expected Firebase Redirect URI:** `https://spiritual-tranquility-qlhpf.firebaseapp.com/__/auth/handler`

---

## 1. Current Hosted Domains Requiring Authorization

Every environment domain must be registered under **Firebase Console → Authentication → Settings → Authorized domains** and in Google Cloud Console branding/origins:

- `spiritual-tranquility-qlhpf.firebaseapp.com`
- `by-tri-xstudios.ai.studio`
- `ais-dev-3wsp7h7jjcfucxhp4mta54-1057741440663.asia-east1.run.app`
- `ais-pre-3wsp7h7jjcfucxhp4mta54-1057741440663.asia-east1.run.app`

---

## 2. Permission Separation & Least-Privilege Policy

All integrations are declared in `src/lib/integrations.ts`.

| Integration | Scope(s) | Google Tier | Attached to Login? | Status |
| --- | --- | --- | --- | --- |
| **Google Sign-In** | `openid`, `email`, `profile` | Non-sensitive | Yes | Active |
| **Gmail Smart Inbox** | `https://www.googleapis.com/auth/gmail.readonly` | **Restricted** | **No** (incremental opt-in only) | Active in code; requires Google OAuth **In production** + verification |
| **Google Calendar** | `https://www.googleapis.com/auth/calendar.events` | Sensitive | **No** | Planned (disabled) |

### Why `gmail.readonly` (and NOT `gmail.metadata`)?
- `gmail.metadata` blocks both the `q=in:inbox` search parameter and message `snippet` retrieval (`403 Forbidden: Metadata scope does not support 'q' parameter`).
- `gmail.readonly` is the **minimum scope** capable of listing inbox threads, reading headers (`From`, `Subject`, `Date`), reading snippets, and classifying brand deals — with **zero** ability to send, delete, archive, or modify emails.
- Never request `gmail.modify`, `gmail.send`, or `mail.google.com`.

---

## 3. Multi-User Security & Account Isolation Model

1. **Identity Auth (`Firebase Auth`)**
   - Public Google Sign-In requests ONLY `openid`, `email`, and `profile`.
   - Every backend route (except `/api/health`) enforces `requireAuth` (`adminAuth.verifyIdToken`).
   - All PostgreSQL queries (`brands`, `campaigns`, `deliverables`, `outreach_messages`, `reminders`, `intelligence_reports`, `ai_action_logs`, etc.) strictly filter by `userId` derived from the verified Firebase UID.
2. **Incremental Gmail Authorization (`reauthenticateWithPopup`)**
   - Uses `reauthenticateWithPopup(auth.currentUser, provider)` instead of `signInWithPopup` so authorizing Gmail can **never silently replace** `auth.currentUser` with a different Google account.
   - If a user picks a different Google account in the popup, Firebase rejects with `auth/user-mismatch` and Creator_X displays a clear account-mismatch message.
3. **Token Lifecycle (AI Studio Preview Mode)**
   - In the AI Studio preview runtime, Google Workspace OAuth must remain client-side (no OAuth client secret or server-side redirect callback URLs on ephemeral preview hosts).
   - Gmail access tokens are stored **strictly in browser memory** (~55-minute conservative TTL) — never in `localStorage`, `sessionStorage`, cookies, PostgreSQL, or logs.
   - Scans execute server-side via `POST /api/ai/inbox-scan`, passing the transient token in `X-Gmail-Access-Token` alongside `Authorization: Bearer <firebase_id_token>`.
   - Disconnect calls `POST /api/ai/inbox-revoke` to revoke the token at `https://oauth2.googleapis.com/revoke` and clear memory state.
   - Per-user **scan history** (classified deal metadata, never raw tokens) is stored in PostgreSQL `intelligence_reports` (`reportType = 'smart_inbox_scan'`), isolated by `userId`.

---

## 4. Standardized Error Classification

All OAuth errors are normalized through `src/lib/auth-errors.ts` and `src/lib/gmail-server.ts`:

- `app_not_configured_for_public_access`: OAuth consent screen still in **Testing** mode or pending verification (`403: access_denied`).
- `access_denied`: Google denied permission.
- `gmail_api_disabled`: Gmail API not enabled in project `spiritual-tranquility-qlhpf`.
- `insufficient_scope`: User did not approve `gmail.readonly`.
- `redirect_uri_mismatch`: Callback URL mismatch on OAuth client.
- `invalid_client`: Client ID / credential misconfiguration.
- `invalid_grant`: Expired or invalid authorization grant.
- `token_expired` / `token_revoked`: Temporary session expired or revoked in Google Account settings.
- `rate_limited`: Gmail API quota/rate limit exceeded (`429`).
- `user_mismatch`: Popup selected a different Google account than the active Creator_X user.
- `user_cancelled`: Popup closed before returning a token — displays guidance explaining that closing a Google `403: access_denied` Testing-mode screen also produces `auth/popup-closed-by-user`.

---

## 5. Checklist for Adding Any Future Integration

1. Register the provider/service in `src/lib/integrations.ts` with exact minimum scopes, Google verification tier (`non_sensitive` | `sensitive` | `restricted`), and `enabled: false` until verified.
2. Never attach sensitive/restricted scopes to the primary sign-in provider.
3. Obtain authorization incrementally via user click using `reauthenticateWithPopup` (for same-account Google scopes) or dedicated third-party OAuth with browser-bound CSRF `state`.
4. Add server-side API route verifying Firebase ID token (`requireAuth`) and parsing upstream error JSON bodies into structured error codes.
5. Enforce strict per-user `userId` scoping on every database read/write and disconnect/revocation path.
6. Update `/privacy` and `/terms` disclosures before enabling public access.
7. Confirm OAuth Audience = **External**, Publishing Status = **In production**, and Google verification status = **Approved** before announcing public availability.

---

## 6. Standalone Production Migration Path (Offline Refresh Tokens)

When deploying Creator_X outside the AI Studio preview environment on a permanent fixed domain (with full control over environment secrets):

1. Provision a server-side OAuth redirect URI (e.g., `https://<your-domain>/api/oauth/google/callback`) on your Web OAuth Client.
2. Store `GOOGLE_OAUTH_CLIENT_SECRET` and an AES-256-GCM encryption key (`TOKEN_ENCRYPTION_KEY`) in a secure secret manager (Cloud Secret Manager).
3. Implement `GET /api/oauth/google/start` (generates cryptographically random `state` bound to an `HttpOnly; Secure; SameSite=Lax` cookie, requests `access_type=offline`, `prompt=consent`).
4. Implement `GET /api/oauth/google/callback` (verifies `state`, exchanges `code` for tokens server-side, encrypts and stores the refresh token in a per-user `oauth_connections` table keyed by `user_id` + `provider`).
5. Add automatic token refresh on `invalid_grant`/`401`, marking the connection as `needs_reconnect` if revoked.

---

## 7. Required Google Cloud & Firebase Owner Actions

1. **Google Cloud Console → Google Auth Platform / OAuth consent screen (`spiritual-tranquility-qlhpf`)**
   - Set **Audience** to **External**.
   - Click **Publish app** (move from **Testing** → **In production**).
   - Set **App name**: `Creator_X`, upload official black-and-white logo, add support email.
   - Add **Application home page**, **Privacy policy URL** (`https://by-tri-xstudios.ai.studio/privacy`), and **Terms of service URL** (`https://by-tri-xstudios.ai.studio/terms`).
   - Add authorized domains (`firebaseapp.com`, `by-tri-xstudios.ai.studio`, `run.app` as permitted by Console).
   - Submit **Google OAuth Verification** for `https://www.googleapis.com/auth/gmail.readonly` (and complete CASA security assessment if serving >100 public users).
2. **Google Cloud Console → APIs & Services → Library**
   - Ensure **Gmail API** is **Enabled** in project `spiritual-tranquility-qlhpf` (`1083465695963`).
3. **Google Cloud Console → Credentials**
   - On OAuth client `1083465695963-3pd6jc6b3dqgarkjlgsf6ar5jshd14ga.apps.googleusercontent.com`:
     - Verify authorized redirect URI: `https://spiritual-tranquility-qlhpf.firebaseapp.com/__/auth/handler`.
     - Verify authorized JavaScript origins include `https://by-tri-xstudios.ai.studio`, `https://ais-dev-3wsp7h7jjcfucxhp4mta54-1057741440663.asia-east1.run.app`, and `https://ais-pre-3wsp7h7jjcfucxhp4mta54-1057741440663.asia-east1.run.app`.
4. **Firebase Console → Authentication**
   - Confirm **Google** provider is **Enabled**.
   - Add `by-tri-xstudios.ai.studio` and both `ais-dev-*` / `ais-pre-*` hostnames to **Settings → Authorized domains**.

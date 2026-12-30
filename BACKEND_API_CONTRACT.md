# AgentX — Backend API Contract (`BACKEND_API_CONTRACT.md`)

Derived directly from the 27 Supabase Edge Functions under `supabase/functions/`.  
Intended for connecting any React + TypeScript + Vite frontend without creating duplicate AI agents or FastAPI backends.

## Base URL & Authentication
- **Supabase Project URL:** `https://kxkgnyaztqtodqgvfkgz.supabase.co`
- **Edge Functions Base:** `https://kxkgnyaztqtodqgvfkgz.supabase.co/functions/v1`
- **Auth Header (protected endpoints):**
  ```http
  Authorization: Bearer <supabase_session.access_token>
  apikey: <VITE_SUPABASE_PUBLISHABLE_KEY>
  Content-Type: application/json
  ```
- **Standard Error Format:**
  ```json
  { "error": "Human-readable message", "code": "MACHINE_CODE", "details": {} }
  ```
- **Common Status Codes:** `400` invalid input, `401` missing/expired JWT, `403` `ACCOUNT_SUSPENDED` / `FORBIDDEN`, `404` not found, `409` state conflict / replay blocked, `429` rate/quota limit, `503` missing server secret (`*_NOT_CONFIGURED`).
- **CORS:** Echoes `Access-Control-Allow-Origin` **only** for allowlisted origins (`ALLOWED_ORIGINS` / `APP_ORIGIN` + local dev ports `4173`/`5173`).

---

## 1. Authentication (Supabase Auth SDK — Direct)
No custom password backend exists. Use `@supabase/supabase-js`:
- `supabase.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo } })`
- `supabase.auth.signInWithPassword({ email, password })`
- `supabase.auth.signOut({ scope: 'local' | 'others' | 'global' })`
- `supabase.auth.resetPasswordForEmail(email, { redirectTo })`
- `supabase.auth.updateUser({ password })`
- `supabase.auth.mfa.{listFactors, enroll, challengeAndVerify, unenroll}`

---

## 2. Chat, Voice Transcripts, Missions & AI Responses
Reuse **`agent-command`** for both typed and spoken transcripts (no separate voice backend).

### `POST /agent-command` (`verify_jwt = true`, active non-suspended user)
Rate limit: `20 req / 60s`. Max body: `64 KB`.
- **Request:**
  ```json
  {
    "command": "string (1..8000 chars, required)",
    "conversationId": "uuid (optional — creates new conversation if omitted)",
    "selectedProviders": ["gmail", "google_calendar"],
    "idempotencyKey": "string (optional — deduplicates completed & in-flight retries)",
    "inputSource": "text | voice (optional, default: 'text')"
  }
  ```
- **Response (`200`):**
  ```json
  {
    "taskId": "uuid",
    "conversationId": "uuid",
    "status": "completed | waiting_for_approval | waiting_for_credentials | partially_completed | cancelled",
    "summary": "Assistant response markdown",
    "openUrls": [{ "url": "https://...", "domain": "www.youtube.com" }],
    "approvalId": "uuid (present when waiting_for_approval)",
    "model": "gemini-3.5-flash-lite",
    "totalTokens": 420,
    "deduplicated": false
  }
  ```
- **Missing Gemini key (`200`):** returns `status: "waiting_for_credentials"` with honest setup message (never fabricates AI responses).

### `POST /agent-execute` (`verify_jwt = true`, active user)
Executes/retries a task strictly from `queued` or `failed` states (`409 INVALID_TASK_STATE` otherwise).
- **Request:** `{ "taskId": "uuid" }`
- **Response (`200`):** `{ "taskId": "uuid", "status": "...", "summary": "..." }`

### `POST /agent-cancel` (`verify_jwt = true`)
Cancels a single task or triggers Emergency Stop across all active tasks and pending approvals.
- **Request:** `{ "taskId": "uuid" }` OR `{ "cancelAll": true }`
- **Response (`200`):** `{ "status": "cancelled", "taskId": "..." }` OR `{ "status": "cancelled_all" }`

---

## 3. Execution Timeline (Supabase Tables + Realtime)
Read directly using the authenticated Supabase client (RLS enforces `auth.uid() = user_id`):
- **Conversations:** `public.conversations` (`select`, `insert`, `update`, `delete`)
- **Messages:** `public.messages` (`select`, `insert` user role only)
- **Tasks:** `public.tasks` (`select`, `delete`) — Realtime enabled
- **Task Steps:** `public.task_steps` (`select`) — Realtime enabled
- **Approvals:** `public.approvals` (`select`) — Realtime enabled
- **Notifications:** `public.notifications` (`select`, `update read_at`) — Realtime enabled

---

## 4. Approvals & Replay-Protected Execution

### `POST /approval-decision` (`verify_jwt = true`, active user)
Atomic `.eq('status', 'pending')` guard prevents double decisions.
- **Request:**
  ```json
  {
    "approvalId": "uuid",
    "decision": "approve | reject | edit",
    "remember": false,
    "editedPayload": {},
    "note": "optional string (<= 500 chars)"
  }
  ```
  `remember: true` is enforced **only** for Risk Level `1–2` (never `3–4`). `edit` recomputes `payload_hash` and keeps `status: "pending"`.
- **Response (`200`):** `{ "status": "approved | rejected | edited_requires_reapproval", "approvalId": "uuid" }`

### `POST /agent-resume` (`verify_jwt = true`, active user)
Verifies `status === 'approved'`, checks expiration & `executed_at`, recomputes canonical SHA-256 `payload_hash`, and **atomically claims** `tasks.status = 'waiting_for_approval' → 'running'` before executing the tool (prevents replay attacks).
- **Request:** `{ "approvalId": "uuid" }`
- **Response (`200`):** `{ "status": "completed", "output": {} }` (`409 ALREADY_EXECUTED | ALREADY_CLAIMED | PAYLOAD_MISMATCH`)

---

## 5. Connected Applications (OAuth)

### `POST /oauth-start` (`verify_jwt = true`)
PKCE S256 + AES-GCM-encrypted verifier stored in `private.oauth_states` via service-role RPC.
- **Request:** `{ "provider": "gmail | google_calendar | google_drive | google_docs | google_sheets | google_tasks | google_meet", "accountLabel": "Work Gmail" }`
- **Response (`200`):** `{ "authorizationUrl": "https://accounts.google.com/o/oauth2/v2/auth?...", "provider": "gmail", "requestedScopes": ["..."] }`
- **Missing creds (`503`):** `CREDENTIALS_MISSING` / `OAUTH_ENCRYPTION_KEY_MISSING`.

### `GET /oauth-callback` (`verify_jwt = false`)
Browser redirect target from Google; consumes single-use state atomically, encrypts tokens in `private.oauth_credentials`, redirects to `${APP_ORIGIN}/app/integrations?connected=<provider>` or `/error/integration?reason=<code>`.

### `POST /integration-disconnect` (`verify_jwt = true`)
Revokes ONLY explicit Google providers at Google's revoke endpoint, deletes vaulted tokens, revokes scopes/remembered rules, and pauses dependent account-level & provider-level automations.
- **Request:** `{ "connectedAccountId": "uuid" }`
- **Response (`200`):** `{ "status": "disconnected", "providerRevoked": true, "connectedAccountId": "uuid" }`

---

## 6. YouTube Search
### `POST /youtube-search` (`verify_jwt = true`, `15 req / 60s`)
- **Request:** `{ "query": "string", "maxResults": 5, "position": 1, "order": "relevance | date | viewCount", "relevanceLanguage": "en | te | hi" }`
- **Response (`200`):** `{ "query", "selectedVideo", "videos": [...], "searchFallbackUrl", "positionUnavailable", "cached", "rankingDisclaimer" }`
- **Missing key (`503`):** `YOUTUBE_API_KEY_NOT_CONFIGURED` (includes `searchFallbackUrl`).

---

## 7. Memory, Files & Document Analysis
- **Memory:** Direct RLS CRUD on `public.memories` (and AI tools `memory.read`, `memory.save`, `memory.delete` inside `agent-command`).
- **`POST /file-process`** (`verify_jwt = true`): `{ "documentId": "uuid" }` → indexes text/CSV/MD into `public.document_chunks`, marks `ready`.
- **`POST /document-analysis`** (`verify_jwt = true`): `{ "documentIds": ["uuid"], "query": "string", "maxChunks": 8 }` → returns top relevant excerpts with `untrustedDataNotice`.

---

## 8. Automations, Reminders & Notifications
- **`POST /automation-manage`** (`verify_jwt = true`): `action: "create | update | duplicate | pause | resume | delete | run_now | list_runs"` (persists `automationType`, `triggerType`, `frequency`, `executionTime`, `cronExpression`, `timezone`, `providers`, `actionPlan`, `approvalPolicy`, `outputDestination`, `notificationPreference`, `retryPolicy`).
- **`POST /automation-scheduler`** (`verify_jwt = false`, requires `x-cron-secret` matching `AUTOMATION_CRON_SECRET`, constant-time).
- **`POST /automation-run`** (`verify_jwt = false`, requires `x-cron-secret`, checks suspended users & disconnected providers).
- **`POST /reminder-manage`** (`verify_jwt = true`): `action: "create | complete | snooze | cancel | delete"` (rejects past timestamps on create & snooze).
- **`POST /reminder-dispatch`** (`verify_jwt = false`, requires `x-cron-secret`, handles `daily`, `alternate_days`, `weekdays`, `weekly`, `monthly` + safe dedupe).
- **`POST /notification-dispatch`** (`verify_jwt = true`): `action: "mark_read | mark_all | archive | delete"`.

---

## 9. Security, Privacy & Data Controls
- **`GET|POST /security-summary`** (`verify_jwt = true`): connections, active/remembered permissions, recent activity/approvals, memory count, privacy settings, external processors.
- **`GET|POST /data-export`** (`verify_jwt = true`): full user-owned bundle recursively redacted of tokens/IVs/secrets.
- **`POST /account-delete`** (`verify_jwt = true`): `{ "confirmation": "DELETE MY ACCOUNT", "reason": "optional" }` — deletes `user-files` storage objects, vaulted OAuth credentials, and auth user.

---

## 10. Founder Admin & Disabled Free-Access Billing
- **`POST /admin-metrics`** (`verify_jwt = true`, `requireAdmin`): `{ "range": "7d | 30d | 90d" }` — aggregated counts/series only (no private user content; `envHealth.billingEnabled: false`).
- **`GET|POST /admin-users`** (`verify_jwt = true`, `requireAdmin`): list non-private operational metadata; `POST { action: "suspend | reactivate", targetUserId, reason }` (blocks self & last admin).
- **`GET|POST /admin-settings`** (`verify_jwt = true`, `requireAdmin`): read/update validated `platform_settings` (`paidPlansEnabled: true` is rejected with `BILLING_DISABLED`).
- **`GET /billing-summary`** (`verify_jwt = true`): returns `{ "billingEnabled": false, "mode": "disabled_free_access", "allFeaturesUnlocked": true, "requiresSubscription": false, "activePlan": { "plan_code": "free", "status": "active" }, "orders": [] }`. New users require **no** subscription or billing row.
- **`POST /razorpay-create-order`** (`verify_jwt = true`, active user): **Disabled** — always returns `403 { "code": "BILLING_DISABLED", "details": { "freeAccessActive": true, "requiresSubscription": false } }`.
- **`POST /razorpay-verify-payment`** (`verify_jwt = true`, active user): **Disabled** — always returns `403 BILLING_DISABLED`.
- **`POST /razorpay-webhook`** (`verify_jwt = false`): **Disabled** — always returns `403 BILLING_DISABLED`.

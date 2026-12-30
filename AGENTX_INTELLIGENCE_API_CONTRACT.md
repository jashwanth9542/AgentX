# AgentX — Intelligence API Contract (`AGENTX_INTELLIGENCE_API_CONTRACT.md`)

**Base URL:** `https://kxkgnyaztqtodqgvfkgz.supabase.co/functions/v1`
**Repository:** `https://github.com/jashwanth9542/AgentX.git` (`backend` branch)
**Companion Edge Function:** `POST /functions/v1/companion` (`verify_jwt = true`, active non-suspended user, rate limit `60 req / 60s`, max body `64 KB`)

## Required Headers (All Protected Endpoints)
```http
Authorization: Bearer <supabase_session.access_token>
apikey: <VITE_SUPABASE_PUBLISHABLE_KEY>
Content-Type: application/json
```
Optional correlation header: `X-Correlation-Id` (echoed in error `details.correlationId` and JSON response `correlationId`).

## Standard Error Format
```json
{
  "error": "Human-readable safe message",
  "code": "MACHINE_CODE",
  "details": {
    "correlationId": "uuid",
    "errorCategory": "MACHINE_CODE",
    "retryable": false,
    "nextAction": "Safe user/developer guidance",
    "durationMs": 42
  }
}
```
Supported machine codes: `INVALID_INPUT`, `UNSUPPORTED_ACTION`, `AMBIGUOUS_INTENT`, `AUTH_REQUIRED`, `ACCOUNT_SUSPENDED`, `PERMISSION_DENIED`, `APPROVAL_REQUIRED`, `APPROVAL_EXPIRED`, `DEVICE_OFFLINE`, `DEVICE_UNAVAILABLE`, `DEVICE_CAPABILITY_MISSING`, `DEVICE_ACTION_EXPIRED`, `SEARCH_PROVIDER_UNAVAILABLE`, `RESEARCH_UNVERIFIED`, `RATE_LIMITED`, `QUOTA_EXCEEDED`, `NETWORK_ERROR`, `PROVIDER_UNAVAILABLE`, `TASK_CANCELLED`, `PARTIAL_SUCCESS`, `REVISION_CONFLICT`.

---

## 1. Existing Endpoints (Preserved — Backward Compatible)
All 27 existing Edge Functions remain intact (see [BACKEND_API_CONTRACT.md](BACKEND_API_CONTRACT.md)). Enhancements:
- **`POST /agent-command`**: Now also returns structured `intent` (`IntentResult`) and normalizes leading greeting/wake prefixes (`"Hi Mama, open YouTube"` → `open_website`, `url: "https://www.youtube.com/"`, `searchQuery: null`). Existing fields (`taskId`, `conversationId`, `status`, `summary`, `openUrls`, `approvalId`, `model`, `totalTokens`) are unchanged.
- **`POST /agent-cancel`**: Now also cancels `waiting_for_device` tasks and outstanding `device_actions` (`waiting_for_device` / `waiting_for_approval`).

---

## 2. Unified Companion Endpoint (`POST /companion`)
All operations below use `POST /functions/v1/companion` with `{ "op": "<operation>", ... }`.

### `op: "intent"` — Intelligent Intent Understanding (Phase 1)
- **Request:** `{ "op": "intent", "command": "Hi Mama, open YouTube", "conversationId": "optional-uuid" }`
- **Response (`200`):**
  ```json
  {
    "intent": "open_website",
    "normalizedCommand": "open YouTube",
    "originalCommand": "Hi Mama, open YouTube",
    "target": "YouTube",
    "parameters": { "url": "https://www.youtube.com/", "searchQuery": null },
    "confidence": 0.98,
    "requiresClarification": false,
    "clarificationQuestion": null,
    "executionLocation": "browser",
    "requiresApproval": false,
    "proposedSteps": [{ "id": 1, "action": "open_website", "description": "Open YouTube", "handler": "device", "parameters": { "url": "https://www.youtube.com/", "target": "YouTube" }, "afterSuccessOf": null, "requiresApproval": false }],
    "detectedLanguage": "mixed",
    "correlationId": "uuid"
  }
  ```

### `op: "research"` — Verified Web Research (Phase 2)
- **Sources:** Curated trusted directory → Official MDN Search API → Optional external search provider (`WEB_SEARCH_API_URL` + `WEB_SEARCH_API_KEY`) → Honest `provider_unavailable`. Never fabricates URLs.
- **Request:** `{ "op": "research", "query": "official NIAT website", "maxResults": 8, "bypassCache": false }`
- **Response (`200`):**
  ```json
  {
    "query": "official NIAT website",
    "researchStatus": "verified | partial | unverified | provider_unavailable | blocked",
    "cached": false,
    "providerUsed": "curated_directory | mdn_official_api | configured_search_provider | none",
    "results": [{
      "title": "...", "url": "https://...", "domain": "niatindia.com", "description": "...",
      "source": "curated_directory", "retrievedAt": "ISO", "verificationStatus": "verified_official_website",
      "officialWebsiteConfidence": 0.9, "citations": [{ "title": "...", "url": "https://...", "domain": "niatindia.com" }]
    }],
    "note": "...", "untrustedDataNotice": "...", "requiredEnvVars": ["WEB_SEARCH_API_URL", "WEB_SEARCH_API_KEY"],
    "correlationId": "uuid"
  }
  ```

### `op: "memory"` — Advanced Personal Memory (Phase 3)
Reuses `public.memories` (no duplicate memory table). Rejects passwords, OTPs, API keys, tokens, banking info, and cookies with `403 PERMISSION_DENIED`.
- **Actions:** `list` | `search` | `create` | `update` | `delete` | `clear_all`
- **Examples:**
  - `{ "op": "memory", "action": "create", "category": "college", "key": "institute", "value": "NIAT x NSRIT", "overwrite": false }`
  - `{ "op": "memory", "action": "search", "query": "NIAT study" }`
  - `{ "op": "memory", "action": "update", "memoryId": "uuid", "category": "career_goals", "key": "goal", "value": "GenAI Engineer" }`
  - `{ "op": "memory", "action": "delete", "memoryId": "uuid" }`
  - `{ "op": "memory", "action": "clear_all", "confirm": true }` (or `"confirmation": "DELETE ALL MEMORIES"`)

### `op: "preferences"` — Accessibility & Personalization (Phase 9)
Reuses `public.user_preferences` with optimistic `revision` locking (`409 REVISION_CONFLICT` on stale revision).
- **Get:** `{ "op": "preferences", "action": "get" }`
- **Update:**
  ```json
  {
    "op": "preferences", "action": "update", "revision": 1,
    "preferences": {
      "language": "te", "assistantName": "Mama", "speakingSpeed": 0.9,
      "explanationComplexity": "simple", "largeText": true, "highContrast": false,
      "handsFree": true, "screenReader": false, "preferredVoiceId": null,
      "userMode": "student", "communicationStyle": "short and clear"
    }
  }
  ```

### `op: "routines"` — Personal Routines & Voice Shortcuts (Phase 8)
7 built-in templates: `start_study_mode`, `start_my_day`, `start_work_mode`, `focus_mode`, `take_a_break`, `exam_preparation_mode`, `coding_mode`.
- **Actions:** `templates` | `list` | `create` | `update` | `delete` | `enable` | `disable` | `rename` | `duplicate` | `preview` | `execute` | `cancel`
- No scripts or recursive routines allowed. Approval-gated steps pause with `waiting_for_approval`.

### `op: "sync"` — Cross-Device Incremental Synchronization (Phase 4)
- **Request:**
  ```json
  {
    "op": "sync",
    "updatedSince": "2026-12-30T00:00:00Z",
    "limit": 50,
    "conversationId": "optional-uuid",
    "entities": ["conversations", "messages", "tasks", "approvals", "reminders", "notifications", "memories", "preferences", "routines"]
  }
  ```
- **Excluded by policy:** `microphone_recordings`, `raw_screen_captures`, `local_filesystem_contents`, `device_credentials`, `authentication_tokens`, `unconsented_clipboard`.

### `op: "device_*"` — Device Companion API (Phase 6)
Strict allowlist of **23 typed actions** — arbitrary shell/PowerShell/scripts forbidden (`UNSUPPORTED_ACTION` / `PERMISSION_DENIED`).
- **Register:** `{ "op": "device_register", "deviceName": "Laptop", "platform": "desktop_windows", "capabilities": ["open_application", "open_website", "start_timer"] }`
- **List:** `{ "op": "device_list" }`
- **Revoke:** `{ "op": "device_revoke", "deviceId": "uuid" }` (cancels pending actions)
- **Create action:** `{ "op": "device_action_create", "deviceId": "uuid", "actionType": "open_application", "parameters": { "application": "vscode" }, "ttlSeconds": 300 }` → returns `waiting_for_device` (or `waiting_for_approval` for `close_application`)
- **Poll:** `{ "op": "device_action_poll", "deviceId": "uuid" }` (updates `last_active_at`)
- **Report result:** `{ "op": "device_action_result", "deviceId": "uuid", "actionId": "uuid", "outcome": "completed | failed", "result": {}, "errorMessage": "optional" }` (rejects duplicate ack & expired actions)
- **Cancel:** `{ "op": "device_action_cancel", "actionId": "uuid" }`

### `op: "assist"` — Context-Aware Intelligence & Scam Guard (Phase 7)
Requires `consent: true` (`403 PERMISSION_DENIED` otherwise). Treats selected text as untrusted data (`<UNTRUSTED_USER_CONTENT>`). Returns `unsupported_image_ocr_required` when an image is provided without OCR text.
- **Request:**
  ```json
  {
    "op": "assist", "consent": true,
    "contextType": "study | coding | browsing | document | scam_guard",
    "requestedAction": "explain | simplify | revision_notes | practice_questions | step_by_step | explain_code | explain_error | suggest_fix | summarize | extract_actions | extract_deadlines | translate | scam_analysis | read",
    "selectedText": "string (<= 12000 chars)",
    "optionalDocumentId": "uuid",
    "preferredLanguage": "en | te | hi",
    "explanationLevel": "simple | standard | detailed"
  }
  ```

### `op: "plan_*"` — Durable Multi-Step Plans (Phase 5)
- **Create:** `{ "op": "plan_create", "command": "Open YouTube and search Python tutorials and play the first video", "taskId": "optional-uuid" }`
- **Get:** `{ "op": "plan_get", "planId": "uuid" }`
- **Resume:** `{ "op": "plan_resume", "planId": "uuid", "revision": 1 }` (optimistic revision lock; returns `409 REVISION_CONFLICT` on stale revision or `409 TASK_CANCELLED` if cancelled)
- **Cancel:** `{ "op": "plan_cancel", "planId": "uuid" }`

## Required Environment Variable Names (No Values)
- Already configured: `GEMINI_API_KEY`, `APP_ORIGIN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `OAUTH_TOKEN_ENCRYPTION_KEY`, `YOUTUBE_API_KEY`, `AUTOMATION_CRON_SECRET` (plus Supabase-managed `SUPABASE_*`).
- Optional (only if you enable general live web search): `WEB_SEARCH_API_URL`, `WEB_SEARCH_API_KEY`.
- Not required (free access active): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.

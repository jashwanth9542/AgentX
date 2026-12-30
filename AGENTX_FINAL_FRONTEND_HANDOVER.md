# AgentX — Final Frontend Integration Handover (`AGENTX_FINAL_FRONTEND_HANDOVER.md`)

**Repository:** `jashwanth9542/AgentX` (`backend` branch, baseline `cd0e3ce`)  
**Supabase Project:** `kxkgnyaztqtodqgvfkgz` (`https://kxkgnyaztqtodqgvfkgz.supabase.co/functions/v1`)  
**Billing Mode:** Completely free (`billingEnabled: false`, Razorpay disabled).

## 1. Required Headers & Uniform CORS
Every browser-called Edge Function request must include:
```http
Authorization: Bearer <supabase_session.access_token>
apikey: <VITE_SUPABASE_PUBLISHABLE_KEY>
Content-Type: application/json
```
Optional correlation headers supported by `_shared/cors.ts`: `X-Correlation-Id`, `X-Request-Id`, `X-Client-Info`.
- **Already deployed with full uniform CORS (6):** `companion`, `agent-command`, `agent-execute`, `agent-resume`, `agent-cancel`, `approval-decision`.
- **Pending redeploy for uniform `X-Correlation-Id` / `X-Request-Id` CORS (17):** `account-delete`, `admin-metrics`, `admin-settings`, `admin-users`, `automation-manage`, `billing-summary`, `data-export`, `document-analysis`, `file-process`, `integration-disconnect`, `notification-dispatch`, `oauth-start`, `razorpay-create-order`, `razorpay-verify-payment`, `reminder-manage`, `security-summary`, `youtube-search`.
- **Non-browser endpoints (no CORS preflight by design, 5):** `automation-run`, `automation-scheduler`, `reminder-dispatch`, `oauth-callback`, `razorpay-webhook`.

## 2. Emergency Stop & Cancellation (`POST /agent-cancel` & `companion op: "plan_cancel"`)
- **Emergency stop request:** `{ "cancelAll": true }`
- **Single task cancel request:** `{ "taskId": "uuid" }`
- **Success response (`200`):**
  ```json
  {
    "ok": true,
    "status": "cancelled_all | cancelled | already_cancelled",
    "counts": {
      "tasksCancelled": 2,
      "plansCancelled": 1,
      "approvalsCancelled": 1,
      "deviceActionsCancelled": 2
    },
    "inFlightOperations": [
      {
        "taskId": "uuid",
        "previousStatus": "running",
        "note": "This task was already running; an already-dispatched external call may still complete on the provider side, while downstream steps and approvals have been cancelled."
      }
    ],
    "failedOperations": [],
    "alreadyCompletedPreserved": true,
    "correlationId": "uuid"
  }
  ```
- **Partial DB failure response (`500`, `code: "PARTIAL_SUCCESS"`):**
  Inspect `details.failedOperations` (`[{ table, code, message }]`) and `details.counts`. **Never display unconditional "All stopped" if HTTP `500` is returned.**
- Already-`completed` and already-`failed` tasks are preserved intact.

## 3. Execution Plan Lifecycle (`POST /companion`)
### `op: "plan_create"`
- **Request:** `{ "op": "plan_create", "command": "Open YouTube and search Python tutorials and play the first video", "taskId": "optional-uuid" }`
- **Response (`201`):** `{ "status": "queued", "plan": ExecutionPlan, "persisted": true, "intent": IntentResult, "correlationId": "uuid" }`

### `op: "plan_resume"` (with optimistic revision locking)
- **Request:** `{ "op": "plan_resume", "planId": "uuid", "revision": 1 }`
- **Response (`200`):**
  ```json
  {
    "status": "completed | partially_completed | waiting_for_approval | waiting_for_device | failed",
    "plan": { "planId": "uuid", "status": "...", "steps": [], "executionResults": {}, "expiresAt": "ISO" },
    "revision": 2,
    "correlationId": "uuid"
  }
  ```
- **Error codes to handle in UI:**
  - `409 REVISION_CONFLICT`: reload via `plan_get` and reconcile before retrying.
  - `409 TASK_CANCELLED`: plan, `plan_data.status`, or linked task was cancelled; do not retry.
  - `404 INVALID_INPUT`: plan not found or belongs to another user.
  - `409` / `waiting_for_approval`: direct user to `/app/approvals`.
  - `waiting_for_device`: wait for device companion acknowledgement via `device_action_result`.

### `op: "plan_cancel"`
- **Request:** `{ "op": "plan_cancel", "planId": "uuid" }`
- **Response (`200`):** Same `CancellationOutcome` shape as `agent-cancel` (cancels plan, `plan_data.status`, linked task, pending approvals, and queued device actions).

### Device Action Execution & Acknowledgement
- `device_action_create` for sensitive actions (`close_application`) returns **`201`** with `status: "waiting_for_approval"` and a real `approvalId` linked to `/app/approvals`.
- `device_action_poll` and `device_action_result` reject revoked (`409 DEVICE_UNAVAILABLE`) and cross-user (`403 PERMISSION_DENIED`) devices.
- Duplicate acknowledgements return `400 INVALID_INPUT`; expired actions return `409 DEVICE_ACTION_EXPIRED`.

## 4. Web Research Provider Contract (`POST /companion`, `op: "research"`)
Built-in sources (no extra keys required):
1. Curated trusted directory (`YouTube`, `Gmail`, `Drive`, `Calendar`, `Python`, `VS Code`, `GitHub`, `Supabase`, `MDN`, `React`, `TypeScript`, `NIAT`, `NSRIT`, `NSP`).
2. Official MDN Web Docs Search API (`https://developer.mozilla.org/api/v1/search`).

Optional external general web search provider (only when explicitly configured):
- **Env vars:** `WEB_SEARCH_API_URL` (HTTPS public URL), `WEB_SEARCH_API_KEY` (Bearer token).
- **Outgoing HTTP request:**
  ```http
  GET <WEB_SEARCH_API_URL>?q=<url_encoded_query>
  Authorization: Bearer <WEB_SEARCH_API_KEY>
  Accept: application/json
  ```
  (`redirect: 'error'`, timeout `<= 10s`, SSRF-checked.)
- **Expected JSON response:**
  ```json
  {
    "results": [
      {
        "title": "Page Title",
        "url": "https://example.org/page",
        "description": "Short summary (or 'snippet')"
      }
    ]
  }
  ```
- **When unconfigured:** returns `200` with `researchStatus: "provider_unavailable"`, `results: []`, and `requiredEnvVars: ["WEB_SEARCH_API_URL", "WEB_SEARCH_API_KEY"]`. Never fabricates URLs.
- **Free-tier compatible adapter options (none activated; zero paid services enabled):**
  - Self-hosted **SearXNG** instance behind HTTPS (via a tiny JSON adapter matching `{ results: [{ title, url, description }] }`).
  - **Brave Search API** / **Tavily** free tiers (require a thin proxy/adapter translating their native response schema into `{ results: [...] }` if used directly).

## 5. Background Automations (`pg_cron` + `pg_net`)
Prepared SQL (NOT executed): [AGENTX_PG_CRON_SETUP.sql](AGENTX_PG_CRON_SETUP.sql).
- Stores base URL and `AUTOMATION_CRON_SECRET` in **Supabase Vault** (`vault.decrypted_secrets`) — zero hardcoded secrets in SQL.
- Schedules `agentx-automation-scheduler`, `agentx-automation-run` (atomic `claim_due_automation_jobs` RPC with `SKIP LOCKED`), and `agentx-reminder-dispatch` (minute-bucket dedupe).

## 6. Frontend Compatibility Checklist
- Always send `Authorization` + `apikey` headers; refresh session once and retry strictly once on HTTP `401`.
- Handle `agent-cancel` `500 PARTIAL_SUCCESS` and display `inFlightOperations` notices honestly.
- Handle `plan_resume` `409 REVISION_CONFLICT` and `409 TASK_CANCELLED`.
- Handle `companion op: "research"` `researchStatus: "provider_unavailable"` without showing fake results.
- Handle `companion op: "assist"` `status: "unsupported_image_ocr_required"` by offering client-side OCR text submission.
- Handle `BillingSummaryResponse.mode` including `'disabled_free_access'`.
- Keep all approval buttons wired to `approval-decision` → `agent-resume`; never treat conversational `"yes"` as approval.

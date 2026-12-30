# AgentX Advanced Backend API Contract

Authoritative summary of all deployed and upgraded Supabase Edge Functions (`https://kxkgnyaztqtodqgvfkgz.supabase.co/functions/v1`).

## Standard Headers & CORS
Allowed request headers on user-facing functions: `Authorization`, `apikey`, `Content-Type`, `X-Client-Info`, `X-Correlation-Id`, `X-Request-Id`.
Allowed origins are governed by `APP_ORIGIN` (plus localhost/127.0.0.1 dev origins).

## Core Edge Functions (28 Total)
- **AI & Orchestration (JWT required):** `agent-command`, `agent-execute`, `agent-resume`, `agent-cancel`, `approval-decision`, `companion`
- **Google OAuth & Search (JWT required unless noted):** `oauth-start`, `oauth-callback` (`--no-verify-jwt`), `integration-disconnect`, `youtube-search`
- **Automations & Reminders:** `automation-manage` (JWT), `reminder-manage` (JWT), `automation-scheduler` (`--no-verify-jwt`, `x-cron-secret`), `automation-run` (`--no-verify-jwt`, `x-cron-secret`), `reminder-dispatch` (`--no-verify-jwt`, `x-cron-secret`)
- **Files, Notifications, Privacy & Security (JWT required):** `file-process`, `document-analysis`, `notification-dispatch`, `security-summary`, `data-export`, `account-delete`
- **Admin (JWT + admin role):** `admin-metrics`, `admin-settings`, `admin-users`
- **Billing (Free Access Active — Disabled):** `billing-summary`, `razorpay-create-order`, `razorpay-verify-payment`, `razorpay-webhook` (`--no-verify-jwt`, returns `403 BILLING_DISABLED`)

## `POST /companion` Operations (18 Exact `op` Values)
`intent` | `research` | `memory` | `preferences` | `routines` | `sync` | `device_register` | `device_list` | `device_revoke` | `device_action_create` | `device_action_poll` | `device_action_result` | `device_action_cancel` | `assist` | `plan_create` | `plan_get` | `plan_resume` | `plan_cancel`

(See [AGENTX_INTELLIGENCE_API_CONTRACT.md](AGENTX_INTELLIGENCE_API_CONTRACT.md) and [AGENTX_FINAL_FRONTEND_HANDOVER.md](AGENTX_FINAL_FRONTEND_HANDOVER.md) for full payload schemas.)

## Upgraded Endpoints

### `POST /file-process`
- Rejects executables/scripts/macro files with `400 UNSUPPORTED_FORMAT`.
- Supports `.txt`, `.md`, `.csv`, `.json` server-side with `chunkCount`, `indexedChars`, `formatKind`, and `signals` (`deadlines`, `actionItems`, `tableSummary`, `injectionDetected`).
- Returns `requiresClientOrMultimodalExtraction: true` honestly for `.pdf`, `.docx`, `.xlsx`, `.pptx`, and images.

### `POST /document-analysis`
- Returns `{ untrustedDataNotice, excerpts, signals }` scoped strictly to `user.id`.

### New Tool in `TOOL_REGISTRY`: `drive.share`
- `riskLevel: 4`, `requiresApprovalByDefault: true`, `actionType: 'share_external'`.
- Parameters: `{ fileId, recipientEmail, role: 'reader' | 'commenter' | 'writer', sendNotificationEmail?: boolean }`.
- Public (`anyone`), domain, and `owner` roles are strictly rejected. Always requires fresh formal approval in the Human Approval Centre.

### Research Result Schema (`companion op: "research"`)
Each item in `results` includes: `title`, `url`, `domain`, `description`, `source`, `publishedAt`, `retrievedAt`, `verificationStatus`, `officialWebsiteConfidence`, `relevanceScore`, `citations`.
Response may also include `hasConflictingSources`, `conflictNote`, and `requiredEnvVars`.

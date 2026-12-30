# AgentX — Deployment Checklist & Remaining Requirements

## Pre-Deployment Checklist (Do Not Execute Until Authorized)
- [ ] Review `git status` and `git diff --stat` on `backend` branch in `D:\AgentX_GitHub`.
- [ ] Confirm backup in `D:\AgentX_Backups\` is fresh and non-empty (`backup_manifest.json` verified).
- [ ] Run `AGENTX_INTELLIGENCE_UPGRADE_SETUP.sql` in Supabase Dashboard → SQL Editor.
- [ ] Run `AGENTX_INTELLIGENCE_UPGRADE_VERIFY.sql` and confirm **all checks PASS**.
- [ ] Verify existing production secrets (names only): `APP_ORIGIN`, `AUTOMATION_CRON_SECRET`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `OAUTH_TOKEN_ENCRYPTION_KEY`, `YOUTUBE_API_KEY`.
- [ ] Confirm `ALLOWED_ORIGINS` includes your hosted HTTPS frontend URL before going live.
- [ ] Deploy Edge Functions using `--use-api` (server-side bundling, zero Docker):
  ```powershell
  $sb = "C:\Users\Hp\AppData\Local\npm-cache\_npx\aa8e5c70f9d8d161\node_modules\@supabase\cli-windows-x64\bin\supabase.exe"
  & $sb functions deploy --remote=kxkgnyaztqtodqgvfkgz --use-api companion agent-command agent-execute agent-resume agent-cancel approval-decision
  ```
- [ ] Run smoke checks after deployment:
  - `POST /companion` `{ "op": "intent", "command": "Hi Mama, open YouTube" }` → `intent: "open_website"`, `searchQuery: null`
  - `POST /companion` `{ "op": "research", "query": "official NIAT website" }` → `researchStatus: "verified"`
  - `POST /companion` `{ "op": "memory", "action": "create", "category": "custom", "key": "otp", "value": "123456" }` → `403 PERMISSION_DENIED`
  - `POST /companion` `{ "op": "device_action_create", "deviceId": "...", "actionType": "run_powershell" }` → `400 UNSUPPORTED_ACTION`
  - `POST /companion` `{ "op": "assist", "consent": false, "contextType": "study", "requestedAction": "explain", "selectedText": "hi" }` → `403 PERMISSION_DENIED`
  - `POST /companion` `{ "op": "assist", "consent": true, "contextType": "scam_guard", "requestedAction": "scam_analysis", "selectedText": "URGENT share OTP http://bit.ly/x" }` → `riskLevel: "high"`
  - Confirm `razorpay-webhook` still returns `403 BILLING_DISABLED` and `billing-summary` remains free access.
  - Confirm two separate user accounts cannot read each other's devices, routines, plans, or memories.
- [ ] Confirm `pg_cron` + `pg_net` schedules exist if automated background `automation-scheduler` / `reminder-dispatch` execution is required.

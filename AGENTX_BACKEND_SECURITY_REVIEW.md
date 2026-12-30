# AgentX Backend Security Review

## Verified Protections
- **JWT Authentication & RLS:** All user-facing Edge Functions verify JWT via `requireAuth`; RLS enabled on core, intelligence, scheduling, device, memory, and notification tables.
- **Cron Endpoint Isolation:** `automation-scheduler`, `automation-run`, and `reminder-dispatch` validate `x-cron-secret` using constant-time comparison (`timingSafeEqualString`).
- **Human Approval Integrity:** Risk level 3–4 tools (`gmail.send`, `calendar.createEvent`, `calendar.updateEvent`, `calendar.deleteEvent`, `drive.share`, `device.close_application`) bind canonical payload hash, require fresh approval, reject cross-user/expired/replayed approvals, and block conversational `"yes"` bypasses.
- **Sheets Formula Injection Fix:** `sheetsAppend` now neutralizes `=`, `+`, `-`, `@`, `\t`, `\r` prefixes and passes `valueInputOption=RAW`.
- **Drive Share Restrictions:** `drive.share` enforces `type: 'user'` and rejects `anyone`, domain sharing, and `owner` role transfers.
- **Executable & Macro Blocking:** `file-process` rejects `.exe`, `.dll`, `.bat`, `.cmd`, `.ps1`, `.sh`, `.msi`, `.vbs`, `.js`, `.jar`, `.docm`, `.xlsm`, `.pptm`, `.scr`.
- **Image Magic-Byte Validation:** `multimodal.ts` verifies PNG/JPEG/WebP signatures and PNG dimensions.
- **Outbound Search Privacy Guard:** `webResearch.ts` blocks emails, API keys, JWTs, and OTP/password strings before external search requests.
- **SSRF Protection:** All research endpoints, citations, and `browser.openWebsite` URLs require safe public HTTPS (blocking localhost, RFC1918, link-local, and cloud metadata IPs).
- **Device Companion Safety:** Allowlisted applications only (including `whatsapp` and `vscode`); shell/PowerShell/script patterns rejected; offline, revoked, and cross-user devices denied.
- **Free Access Active:** `razorpay-webhook` disabled (`403 BILLING_DISABLED`).
- **No Secrets Exposed:** Zero tokens, keys, or passwords logged or written to docs.

## Residual Risks / Operational Notes
- `pg_cron` executes 3 jobs every minute (~129,600 HTTP invocations / 30 days). Monitor Supabase Edge Function invocation quota and widen intervals (e.g., `*/2` or `*/5`) if staying strictly within tighter free-tier caps.
- Authenticated live end-to-end tests with real signed-in user sessions remain pending (not run in this session).
- Live general web search requires explicit opt-in configuration.

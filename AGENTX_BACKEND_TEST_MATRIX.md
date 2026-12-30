# AgentX Backend Test Matrix

All automated tests executed in `D:\AgentX_GitHub` with Deno caches on `D:\AgentX_Backups\` (`deno check --no-lock` exit `0`, `deno lint` exit `0`, **84 passed, 0 failed**).

| Test Suite | Passed | Failed | Key Coverage |
|---|---|---|---|
| `advanced_backend_test.ts` | 7 | 0 | 44-entry directory, privacy guard, SearXNG/Gemini grounding/429/daily limit/conflict detection, PNG magic bytes/spoof/consent/dims/OCR fallback, executable/macro blocking & chunk refs, `drive.share` riskLevel 4 + Sheets formula neutralization, Scam Guard QR/job/lookalike |
| `intelligence_test.ts` | 23 | 0 | Intent 1–10, WhatsApp Web & native desktop, YouTube `"Python tutorial"` query preservation, Telugu/Hindi mixed, Memory 11–17, Planning 18–25, Device 26–33, Research 34–40, Context 41–48, Routines/Prefs/Sync |
| `audit_regression_test.ts` | 6 | 0 | Parallel planning wave, MDN API filtering/caching, context modes, `close_application` approval, free access & auth guards, Migration `0016` parity |
| `approval_workflow_test.ts` | 7 | 0 | Calendar approval parsing, informational vs actionable, payload hash tamper check, security invariants, CORS |
| `cross_app_regression_test.ts` | 12 | 0 | `googleFetch` no-recursion & GET-only retry, thoughtSignature preservation, Gemini 503/429 retry vs hard quota, partial success, OAuth `invalid_grant` vs `invalid_client` vs generic 401 |
| `automation_executor_test.ts` | 10 | 0 | Authorized read-only execution, `gmail.send` & `write_draft` approval, crash recovery & step replay prevention, mid-run cancel, `invalid_grant` pause, device queue/offline/cross-user/`close_application`, shell block, `action_ready`, cross-user account isolation |
| `cancellation_test.ts` | 5 | 0 | Emergency stop ordering, partial DB failure (no fake success), duplicate cancel idempotency, 6 CORS headers, `plan_resume` cancel block |
| `scheduling_test.ts` | 14 | 0 | TZ/DST recurrence, due-slot idempotency, overdue flood prevention, one-time final run gate vs manual pause, `TOOL_REGISTRY` approval check, atomic RPC rollback simulation, Migration `0017` parity & read-only verify |
| **TOTAL** | **84** | **0** | **Mocked providers only; live DB/authenticated tests marked NOT RUN** |

## NOT RUN (Requires Live Session / Opt-In Config)
- Live authenticated end-to-end tests against production Google OAuth accounts.
- Live `GEMINI_GROUNDING_ENABLED=true` or external SearXNG search calls.
- Live `drive.share` execution against a real Google Drive file.
- Native desktop/Android device acknowledgement loop.

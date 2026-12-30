# AgentX — Backend Test Results (`AGENTX_BACKEND_TEST_RESULTS.md`)

**Environment:** Windows PowerShell 5.1, Deno `2.9.0` (V8 `14.9.207.2`, TypeScript `6.0.3`), `DENO_DIR=D:\AgentX_Backups\deno-cache`
**No real external API calls, emails, calendar events, DB mutations, Docker, or paid services were used.**

## Automated Test Suites Executed
| Suite | Command | Result |
| --- | --- | --- |
| `intelligence_test.ts` (Intent 1–10, Memory 11–17, Planning 18–25, Device 26–33, Research 34–40, Context 41–48, Routines/Prefs/Sync) | `deno test --no-lock --allow-env --allow-read` | **21 passed, 0 failed** |
| `approval_workflow_test.ts` (Calendar approval, intent distinction, payload hash, invariants, CORS) | `deno test --no-lock --allow-env --allow-read` | **7 passed, 0 failed** |
| `cross_app_regression_test.ts` (Gmail/Calendar/Drive, Gemini 503/429 retry, OAuth refresh rules, partial success, history normalization) | `deno test --no-lock --allow-env --allow-read` | **12 passed, 0 failed** |
| **Total Deno Automated Tests** | All 3 suites | **40 passed, 0 failed, 0 skipped** |

## Static Checks
| Check | Scope | Status |
| --- | --- | --- |
| `deno check --no-lock` | `companion`, `agent-command`, `agent-cancel`, `_shared/validation.ts`, `_shared/ai/orchestrator.ts`, all 10 `_shared/intelligence/*.ts` modules | **PASS** (exit code `0`) |
| `deno lint` | `supabase/functions/companion`, `supabase/functions/_shared/intelligence`, `supabase/functions/_shared/validation.ts` | **PASS** (after replacing raw control-char regexes with `hasControlChars()`) |
| Secret exposure scan | `supabase/`, `*.md`, `*.sql` (excluding dummy test fixtures) | **PASS** (`0` real secret hits) |
| Frontend file guard | `src/`, `public/`, `index.html`, `vite.config`, `package.json` | **PASS** (`0` frontend files changed) |

## Tests NOT RUN (Honest Disclosure)
- **Live PostgreSQL runtime migration tests** (`AGENTX_INTELLIGENCE_UPGRADE_SETUP.sql` / `VERIFY.sql` / `ROLLBACK.sql`): **NOT RUN** — no local PostgreSQL instance is running and production SQL execution is prohibited without approval.
- **Live authenticated multi-user Supabase RLS integration tests**: **NOT RUN** — requires two live authenticated JWTs against deployed staging/production.
- **Live third-party OAuth / Gemini / MDN / external search network calls**: **NOT RUN** — strictly mocked in automated tests.
- **Frontend Vitest suite**: **NOT RUN** in `D:\AgentX_GitHub` (this repository branch contains backend files only).

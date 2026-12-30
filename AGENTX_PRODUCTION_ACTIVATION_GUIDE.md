# AgentX Production Activation Guide

## Database Status
- Migrations `0001`–`0017` are **already applied and verified**.
- **No additional SQL migration is required** for this update.
- All 3 `pg_cron` jobs are active and returning HTTP 200. Do **not** rerun Migration `0016`, Migration `0017`, or `AGENTX_PG_CRON_SETUP.sql`.

## Edge Functions Requiring Redeployment (NOT Executed)

Deploy these functions to publish the latest backend upgrades (`drive.share`, Sheets formula injection fix, upgraded `webResearch.ts`, WhatsApp intent & YouTube query fix, `file-process` executable blocking & chunk refs, `document-analysis` signals, enhanced Scam Guard):

```powershell
$sb = "C:\Users\Hp\AppData\Local\npm-cache\_npx\aa8e5c70f9d8d161\node_modules\@supabase\cli-windows-x64\bin\supabase.exe"
Set-Location "D:\AgentX_GitHub"

# User-facing functions (JWT verification enabled by default)
& $sb functions deploy companion --use-api --project-ref kxkgnyaztqtodqgvfkgz
& $sb functions deploy agent-command --use-api --project-ref kxkgnyaztqtodqgvfkgz
& $sb functions deploy agent-execute --use-api --project-ref kxkgnyaztqtodqgvfkgz
& $sb functions deploy agent-resume --use-api --project-ref kxkgnyaztqtodqgvfkgz
& $sb functions deploy file-process --use-api --project-ref kxkgnyaztqtodqgvfkgz
& $sb functions deploy document-analysis --use-api --project-ref kxkgnyaztqtodqgvfkgz

# Background worker (keeps --no-verify-jwt; authenticated via x-cron-secret)
& $sb functions deploy automation-run --no-verify-jwt --use-api --project-ref kxkgnyaztqtodqgvfkgz
```

## Cost & Quota Optimization Note
- Three `* * * * *` cron schedules generate ~129,600 invocations per 30-day month.
- If needed to stay comfortably inside free-tier limits, consider adjusting `agentx-automation-scheduler` / `agentx-automation-run` / `agentx-reminder-dispatch` to `*/2` or `*/5` minutes during low-traffic periods (not changed automatically).

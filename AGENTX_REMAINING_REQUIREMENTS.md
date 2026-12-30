# AgentX — Remaining Requirements (`AGENTX_REMAINING_REQUIREMENTS.md`)

## 1. Required Environment Variable Names (Values Never Stored in Repo)
- **Already configured in Supabase (`kxkgnyaztqtodqgvfkgz`):**
  - `APP_ORIGIN`
  - `AUTOMATION_CRON_SECRET`
  - `GEMINI_API_KEY`
  - `GOOGLE_CLIENT_ID`
  - `GOOGLE_CLIENT_SECRET`
  - `GOOGLE_REDIRECT_URI`
  - `OAUTH_TOKEN_ENCRYPTION_KEY`
  - `YOUTUBE_API_KEY`
  - Supabase-managed: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`
- **Optional (only if enabling general live web search beyond directory & MDN):**
  - `WEB_SEARCH_API_URL` (HTTPS endpoint returning `{ results: [{ title, url, description }] }`)
  - `WEB_SEARCH_API_KEY`
- **Optional (recommended for hosted production web app):**
  - `ALLOWED_ORIGINS` (comma-separated allowed HTTPS frontend origins)
  - `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`)
- **Not required (free access enforced):**
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Optional future Phase 8 messaging bots:**
  - `TELEGRAM_BOT_TOKEN`, `DISCORD_BOT_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`

## 2. Features Requiring Frontend Implementation
- Calling `POST /functions/v1/companion` (`intent`, `research`, `memory`, `preferences`, `routines`, `sync`, `device_*`, `assist`, `plan_*`)
- Floating interactive robot, animations/expressions, drag-and-drop positioning, double-click expand, right-click quick actions, waveform, Emergency Stop button
- Client-side wake word, STT, TTS playback, font scaling, high-contrast CSS, voice scrolling
- Sending both `Authorization` and `apikey` headers with single `401` refresh retry

## 3. Features Requiring a Native Desktop Companion Application
- Local application discovery and launching/closing allowlisted OS apps
- OS focus mode / distraction hiding / nonessential notification pausing
- Local timers, media pause/resume, screen capture/OCR with explicit consent, selected-text capture

## 4. Features Requiring Android / Mobile Integration
- Mobile background microphone consent & foreground service handling
- Android camera & on-device OCR extraction (feeding text to `companion op: "assist"`)
- Mobile deep links and notification channels

## 5. Remaining Backend Gaps / Third-Party Dependencies
- `drive.share` tool (document sharing) is **not implemented** in `registry.ts`.
- Direct server-side image vision in `assist` returns honest `unsupported_image_ocr_required` (OCR text path is supported).
- `pg_cron` + `pg_net` jobs invoking `automation-scheduler` and `reminder-dispatch` are not defined in SQL migrations and must be configured in Supabase Dashboard if scheduled background execution is desired.
- Misnamed duplicate secret `AgentX GEMINI_API_KEY` can be removed in Supabase Dashboard during maintenance.

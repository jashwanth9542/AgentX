# AgentX Remaining Configuration (Secret Names Only)

## Already Configured (Do Not Change)
- `GEMINI_API_KEY`
- `APP_ORIGIN`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `OAUTH_TOKEN_ENCRYPTION_KEY`
- `YOUTUBE_API_KEY`
- `AUTOMATION_CRON_SECRET`
- Vault secrets: `agentx_functions_base_url`, `agentx_automation_cron_secret`
- Supabase-managed: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

## Optional Configuration (Leave Unset to Keep Free / Disabled)
- `WEB_SEARCH_PROVIDER` (`auto` | `searxng` | `configured` | `gemini_grounding`)
- `WEB_SEARCH_API_URL` (HTTPS endpoint for SearXNG or external search API)
- `WEB_SEARCH_API_KEY` (required for generic `configured` search API; optional for self-hosted SearXNG)
- `GEMINI_GROUNDING_ENABLED` (`true` only after verifying quota/pricing)
- `WEB_SEARCH_MAX_RESULTS` (default `8`)
- `WEB_SEARCH_DAILY_LIMIT` (default `200`)
- `GEMINI_MODEL` (optional override; default `gemini-3.5-flash-lite`)
- `MAX_IMAGE_BYTES` (default `4194304`)
- `MAX_IMAGE_DIMENSION` (default `4096`)

## Disabled (Free Access Enforced)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (do not activate)

## Supabase Auth Provider Check
- `/auth/v1/settings` reported `external.google = false` and `external.email = true`. Enable Google OAuth provider in Supabase Dashboard only if you want Google Sign-In on the frontend WelcomeScreen.

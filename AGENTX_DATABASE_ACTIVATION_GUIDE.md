# AgentX — Database Activation Guide (`AGENTX_DATABASE_ACTIVATION_GUIDE.md`)

**Supabase Project:** `kxkgnyaztqtodqgvfkgz` (PostgreSQL `17.12`)
**CRITICAL:** Do **NOT** run `supabase db push` because historical migrations (0001–0015) may have been applied manually via SQL Editor.

## Exact SQL Activation Order (When Authorized)
1. **Take a fresh Docker-free backup first** (stores under `D:\AgentX_Backups`, zero `C:` drive usage):
   ```powershell
   powershell -ExecutionPolicy Bypass -File D:\AgentX_Backups\backup_agentx_db.ps1
   ```
2. *(Only if Phases 7–15 were not already verified)* Run [AGENTX_FINAL_BACKEND_VERIFY.sql](AGENTX_FINAL_BACKEND_VERIFY.sql) (read-only) — confirm all rows return `PASS`.
3. **Apply additive Migration 0016** in **Supabase Dashboard → SQL Editor**:
   - Run [AGENTX_INTELLIGENCE_UPGRADE_SETUP.sql](AGENTX_INTELLIGENCE_UPGRADE_SETUP.sql) (identical mirror of [supabase/migrations/202612300016_intelligence_upgrade.sql](supabase/migrations/202612300016_intelligence_upgrade.sql)).
   - Transactional, additive, idempotent, zero `DROP ... CASCADE`, preserves all existing data, RLS policies, OAuth vault, and billing state.
4. **Verify Migration 0016 (read-only):**
   - Run [AGENTX_INTELLIGENCE_UPGRADE_VERIFY.sql](AGENTX_INTELLIGENCE_UPGRADE_VERIFY.sql) in SQL Editor.
   - Confirm every row returns `PASS` (`table_rls:*`, `column:user_preferences.*`, `tasks_status_constraint`, `no_direct_client_writes_new_tables`, `research_cache_no_client_select`, `index:idx_messages_user_recent_sync`).
5. **Rollback (only if ever needed):**
   - Run [AGENTX_INTELLIGENCE_UPGRADE_ROLLBACK.sql](AGENTX_INTELLIGENCE_UPGRADE_ROLLBACK.sql). Default mode is strictly non-destructive (revokes client grants on new tables and retains all data; destructive `DROP TABLE` lines are commented out).

## What Migration 0016 Changes
- **Extends `public.user_preferences`:** adds `explanation_complexity`, `large_text_enabled`, `high_contrast_enabled`, `hands_free_enabled`, `screen_reader_enabled`, `user_mode`, `communication_style`, `revision`.
- **Extends `public.tasks.status` constraint:** adds `'waiting_for_device'` while retaining all existing statuses including `'partially_completed'`.
- **Adds 5 least-privilege RLS-enabled tables:** `public.user_devices`, `public.device_actions`, `public.personal_routines`, `public.execution_plans`, `public.research_cache` (all mutations restricted to `service_role`; `research_cache` completely closed to clients).
- **Adds index:** `idx_messages_user_recent_sync` on `public.messages(user_id, created_at desc, id desc)`.
- **Does NOT touch:** `auth.users`, `private.oauth_credentials`, `connected_accounts`, `memories` (reused as-is!), `approvals`, `plans`, `platform_settings`, or `billing_orders`.

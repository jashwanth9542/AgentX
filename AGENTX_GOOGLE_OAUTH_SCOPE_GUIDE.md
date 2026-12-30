# AgentX Google OAuth Scope Guide

## Existing vs Required Scopes
- **Gmail:** `gmail.readonly` (search/read), `gmail.compose` (draft/send with formal approval)
- **Calendar / Meet:** `calendar.readonly` (list/read), `calendar.events` (create/update/delete/meet with formal approval)
- **Drive:** `drive.readonly` (search/read/metadata), `drive.file` (create folder, rename, restricted `drive.share` with formal approval, revoke permission)
- **Docs:** `documents.readonly` / `documents` (create with approval)
- **Sheets:** `spreadsheets.readonly` / `spreadsheets` (`sheets.append` now sanitizes formulas & uses `RAW`)
- **Tasks:** `tasks.readonly` / `tasks`

## Notes
- Existing refresh tokens and connected accounts are preserved.
- `drive.share` enforces `type: 'user'` and `role: 'reader' | 'commenter' | 'writer'` only — public/link sharing and ownership transfer are forbidden.
- Sharing an existing file NOT created by AgentX may require broader `drive` scope if Google returns `403 insufficientPermissions`; AgentX does **not** pretend broader scopes are granted.
- Transient `429`, `5xx`, timeout, and network errors never mark accounts expired. Only `invalid_grant` triggers `requiresReconnect: true`.
- Supabase Auth Google Sign-In (`/auth/v1/settings`) is currently `external.google = false` (enable in Supabase Dashboard → Authentication → Providers if Google login is desired).

# AgentX V4.1 — Universal Backend Requirements

This document specifies additional backend capabilities needed beyond the existing Supabase Edge Functions (`supabase/functions/`), without modifying existing backend code or migrations.

## 1. Windows Desktop Application Discovery Bridge (P0)
- **Endpoint**: Local authenticated desktop bridge (`GET /api/v1/desktop/apps`, `POST /api/v1/desktop/launch`) bound strictly to `127.0.0.1` with session token verification.
- **Discovery Sources**: Windows Start Menu `.lnk` shortcuts, AppX/UWP Start Menu AppIDs (`Get-StartApps`), and registered URI handlers.
- **Security**: Never execute arbitrary shell commands, downloaded `.exe`/`.bat`/`.ps1` scripts, or untrusted URI schemes. Require explicit user confirmation for newly discovered apps.

## 2. Universal Website Resolution via Backend Research (P0)
- Reuse `agent-command` / research endpoints to resolve official websites for ambiguous names (e.g., `"Open my state scholarship portal"`) instead of guessing `.com` domains.

## 3. Device Continuity & Cross-Device Pairing (P2)
- **Tables / Endpoints Needed**:
  - `registered_devices` (`id`, `user_id`, `device_name`, `platform`, `paired_at`, `last_seen_at`, `revoked_at`)
  - `device_pairing_tokens` (short-lived cryptographic pairing handshake)
  - `personal_shortcuts` (optional authenticated sync of user-approved shortcuts across paired devices)
- **Security**: One device must never control another without explicit pairing approval and per-device revocation.

## 4. Background Push & Native Mobile Bridges (P2)
- Web Push subscription management for closed-browser reminder delivery.
- Official Android (CameraX, Contacts, Dialer, App Links) and iOS native companion bridges using OS permission prompts.

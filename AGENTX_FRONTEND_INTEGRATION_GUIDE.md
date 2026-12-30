# AgentX — Frontend & Device Companion Integration Guide

This guide explains how the frontend, desktop companion, and Android teams integrate with the AgentX backend **without modifying backend security or introducing duplicate servers**.

## Clear Separation of Responsibilities

| Layer | Owns |
| --- | --- |
| **Supabase Backend (`backend` branch)** | Intent parsing, Gemini orchestration, verified web research, personal memory, DAG task planning, Human Approval Centre, cross-device sync, device action queueing/validation, context analysis, Scam Guard, routines, accessibility preference storage, OAuth token vault, RLS |
| **Frontend (React / Web)** | Floating interactive robot, animations/expressions, drag-and-drop positioning, double-click expand, right-click quick menu, listening/thinking/sleeping visuals, waveform, Emergency Stop button, UI rendering of plans/approvals/results, accessibility styling (font size/contrast/voice speed) |
| **Native Desktop Companion** | Local app discovery, safe opening/closing of allowlisted apps, OS timers/notifications, focus-mode distraction hiding, media pause/resume, screen capture/OCR with explicit consent, selected-text capture |
| **Android / Mobile Companion** | Mobile microphone/wake word, TTS playback, camera/OCR capture with permission, mobile app links, notifications, foreground/background consent handling |

## Recommended Command Flow (Step-by-Step)
1. **Register the device** once after sign-in:
   `POST /functions/v1/companion` with `{ "op": "device_register", "deviceName": "...", "platform": "desktop_windows | web | android", "capabilities": [...] }`. Store the returned `device.id` per installation.
2. **Parse intent first** (optional preview before full execution, or read `intent` returned by `agent-command`):
   `{ "op": "intent", "command": userText, "conversationId": activeConvId }`.
   - If `requiresClarification === true`, display `clarificationQuestion` instead of guessing.
   - If `intent === "open_website"`, render/open `parameters.url` directly via safe browser link (search query is `null` — never search `"Hi Mama, open YouTube"`!).
   - If `intent === "search_video"`, call `POST /functions/v1/youtube-search` with `parameters.query`.
   - If `intent === "search_web"`, call `{ "op": "research", "query": parameters.query }`.
3. **Display execution plan** for multi-step commands:
   Call `{ "op": "plan_create", "command": userText }`, show `plan.steps`, and respect `dependsOn` / `afterSuccessOf`. Stop downstream steps if any prerequisite fails or is denied.
4. **Poll & execute authorized device actions** (desktop/mobile companion only):
   - Call `{ "op": "device_action_poll", "deviceId": myDeviceId }` (also keeps `last_active_at` fresh so backend knows the device is online).
   - Execute only actions in your declared `capabilities` map. **Never** run arbitrary commands or unvalidated URLs.
   - Report actual result back via `{ "op": "device_action_result", "deviceId": myDeviceId, "actionId": id, "outcome": "completed" | "failed", "result": {} }`.
   - **Never** tell the user an app opened before receiving a genuine `completed` confirmation.
5. **Handle Human Approvals properly:**
   - When `agent-command` or `plan_create` returns `status: "waiting_for_approval"`, show the exact `proposedPayload` and link to `/app/approvals`.
   - Approval buttons must call `POST /functions/v1/approval-decision` (`approve` / `reject` / `edit`), and on `approve` call `POST /functions/v1/agent-resume`.
   - Never treat a conversational `"yes"` as approval.
6. **Synchronize across devices:**
   - Call `{ "op": "sync", "updatedSince": lastSyncIso }` on startup, focus, or device switch.
   - Use Supabase Realtime subscriptions on `tasks`, `task_steps`, `approvals`, `notifications`, and `messages` for live updates.
   - Never sync raw mic recordings, raw screen captures, local files, tokens, or unconsented clipboard contents.
7. **Always include both auth headers** on every Edge Function call:
   - `Authorization: Bearer <session.access_token>`
   - `apikey: <VITE_SUPABASE_PUBLISHABLE_KEY>`
   - Refresh session once and retry strictly once on HTTP `401` (never retry `5xx` or dropped write requests).
8. **Emergency Stop / Cancel:**
   - Call `POST /functions/v1/agent-cancel` with `{ "cancelAll": true }` (cancels active tasks, pending approvals, and pending `device_actions`) or `{ "taskId": id }`.
9. **Handling partial failures & errors:**
   - Read `code`, `details.correlationId`, `details.retryable`, and `details.nextAction`.
   - Only prompt the user to reconnect Google/external apps when `requiresReconnect === true`.

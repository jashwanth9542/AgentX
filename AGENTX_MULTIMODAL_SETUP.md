# AgentX Multimodal Image Setup (`multimodal.ts`)

## Capabilities
Implemented in `supabase/functions/_shared/intelligence/multimodal.ts`:
- Magic-byte file signature validation (`image/png`, `image/jpeg`, `image/webp`). Spoofed MIME headers are rejected.
- PNG IHDR dimension checking (default max `4096x4096`).
- Configurable max size (default `4 MB`).
- Explicit `consent: true` enforcement.
- Automatic medical & financial limitation disclaimers.
- Prompt-injection notice treating all visible image text as untrusted data.
- Clean `ocr_fallback_required` response when `GEMINI_API_KEY` is absent or model returns empty text.
- Zero automatic screen capture or image retention.

## Optional Environment Variable Names
- `GEMINI_API_KEY` (already configured)
- `GEMINI_MODEL` (optional override; defaults to `gemini-3.5-flash-lite`)
- `MAX_IMAGE_BYTES` (default `4194304`)
- `MAX_IMAGE_DIMENSION` (default `4096`)

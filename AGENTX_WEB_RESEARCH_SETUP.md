# AgentX Web Research Setup Guide

## Architecture (`supabase/functions/_shared/intelligence/webResearch.ts`)
Providers execute in privacy-safe priority order:
1. **Curated Trusted Directory** (44 verified official destinations, zero outbound call).
2. **Privacy Guard** (blocks emails, API keys, tokens, OTPs, passwords before any external search call).
3. **MDN Official Search API** (technical/web/JS/HTML/CSS/API documentation queries; free, no key required).
4. **Gemini Google Search Grounding** (optional; ONLY runs when `GEMINI_GROUNDING_ENABLED=true`).
5. **SearXNG or Generic External Search API** (optional; free self-hosted SearXNG JSON or configured REST endpoint).
6. **Honest `provider_unavailable` Fallback** (never fabricates URLs).

## Optional Environment Variable Names (No Values)
- `WEB_SEARCH_PROVIDER`: `auto` | `searxng` | `configured` | `gemini_grounding`
- `WEB_SEARCH_API_URL`: HTTPS endpoint (SSRF-validated; localhost/private IPs rejected)
- `WEB_SEARCH_API_KEY`: Optional for self-hosted SearXNG; required for generic `configured` provider
- `GEMINI_GROUNDING_ENABLED`: Set `'true'` ONLY if grounding is enabled & free/approved on your Gemini plan
- `WEB_SEARCH_MAX_RESULTS`: Default `8` (clamped `1..10`)
- `WEB_SEARCH_DAILY_LIMIT`: Default `200` (clamped `1..10000`)

## Free-Tier Notes
- Do **not** enable `GEMINI_GROUNDING_ENABLED` or billable search APIs without verifying current quota/pricing in your provider console.
- Self-hosted SearXNG (HTTPS) requires no paid API key.

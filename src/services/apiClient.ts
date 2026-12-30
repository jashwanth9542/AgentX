/**
 * FastAPI Backend Client & Execution Mode Configuration
 * -----------------------------------------------------
 * Supports explicit separation between:
 * - Demo Mode: local simulated AI execution (default when backend is not connected)
 * - Live Mode: real FastAPI backend execution via VITE_AGENTX_API_BASE_URL
 *
 * Never stores or exposes Gemini API keys in frontend code.
 */

export type ExecutionMode = 'demo' | 'live';

export interface ApiHealthResponse {
  status: 'demo-mode' | 'connected' | 'unreachable';
  backend: 'fastapi-pending' | 'fastapi-live';
  baseUrl: string;
}

const rawBaseUrl =
  (import.meta.env?.VITE_AGENTX_API_BASE_URL as string | undefined)?.trim() ||
  'http://localhost:8000/api/v1';

const rawMode =
  (import.meta.env?.VITE_AGENTX_EXECUTION_MODE as string | undefined)?.trim() === 'live'
    ? 'live'
    : 'demo';

export const apiClient = {
  baseUrl: rawBaseUrl.replace(/\/+$/, ''),
  mode: rawMode as ExecutionMode,

  isLiveModeConfigured(): boolean {
    return this.mode === 'live';
  },

  async getStatus(): Promise<ApiHealthResponse> {
    if (this.mode === 'demo') {
      return {
        status: 'demo-mode',
        backend: 'fastapi-pending',
        baseUrl: this.baseUrl,
      };
    }

    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        return {
          status: 'unreachable',
          backend: 'fastapi-live',
          baseUrl: this.baseUrl,
        };
      }
      return {
        status: 'connected',
        backend: 'fastapi-live',
        baseUrl: this.baseUrl,
      };
    } catch {
      return {
        status: 'unreachable',
        backend: 'fastapi-live',
        baseUrl: this.baseUrl,
      };
    }
  },
};

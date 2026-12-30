import type { PersonalityModeId } from '../types/agentx';

export type BackendCompanionStatus =
  | 'disabled'
  | 'waiting_wake'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'action_requested'
  | 'error';

export interface CompanionStatusSnapshot {
  status: BackendCompanionStatus;
  handsFreeEnabled: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  isPaused: boolean;
  lastTranscript: string;
  lastResponse: string;
  lastAction: string;
  errorMessage?: string | null;
  voskAvailable: boolean;
  micAvailable: boolean;
}

export interface ScamGuardResult {
  riskLevel:
    | 'Low apparent risk'
    | 'Suspicious'
    | 'High risk'
    | 'Insufficient information';
  warningSigns: string[];
  explanation: string;
  recommendedAction: string;
  disclaimer: string;
}

const BACKEND_BASE =
  (import.meta.env.VITE_AGENTX_COMPANION_URL as string | undefined)?.trim() ||
  'http://127.0.0.1:8000';

const SESSION_TOKEN =
  (import.meta.env.VITE_AGENTX_SESSION_TOKEN as string | undefined)?.trim() ||
  'agentx-local-dev-token';

async function postJson<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BACKEND_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-AgentX-Token': SESSION_TOKEN,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    throw new Error(`Backend request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const handsFreeClient = {
  baseUrl: BACKEND_BASE,

  async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${BACKEND_BASE}/api/v1/health`);
      return res.ok;
    } catch {
      return false;
    }
  },

  async getStatus(): Promise<CompanionStatusSnapshot> {
    const res = await fetch(`${BACKEND_BASE}/api/v1/companion/status`);
    if (!res.ok) throw new Error('Unable to fetch companion status');
    return res.json() as Promise<CompanionStatusSnapshot>;
  },

  startHandsFree(personality: PersonalityModeId, slowSpeech: boolean) {
    return postJson<CompanionStatusSnapshot>('/api/v1/companion/start', {
      personality,
      slowSpeech,
    });
  },

  pauseHandsFree() {
    return postJson<CompanionStatusSnapshot>('/api/v1/companion/pause');
  },

  stopHandsFree() {
    return postJson<CompanionStatusSnapshot>('/api/v1/companion/stop');
  },

  stopSpeaking() {
    return postJson<CompanionStatusSnapshot>('/api/v1/companion/stop-speaking');
  },

  analyzeScamMessage(messageText: string, userAuthorizedClipboardRead: boolean) {
    return postJson<ScamGuardResult>('/api/v1/scam-guard/analyze', {
      messageText,
      userAuthorizedClipboardRead,
    });
  },

  connectStatusSocket(
    onSnapshot: (snap: CompanionStatusSnapshot) => void,
    onCloseOrError: () => void
  ): () => void {
    const wsBase = BACKEND_BASE.replace(/^http/, 'ws');
    const ws = new WebSocket(
      `${wsBase}/ws/status?token=${encodeURIComponent(SESSION_TOKEN)}`
    );

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data as string) as CompanionStatusSnapshot;
        onSnapshot(parsed);
      } catch {
        // ignore malformed frame
      }
    };

    ws.onerror = () => onCloseOrError();
    ws.onclose = () => onCloseOrError();

    return () => {
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
    };
  },
};

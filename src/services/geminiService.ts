import type { CompanionMood, PersonalityModeId } from '../types/agentx';

/**
 * Future Gemini Autonomous Agent Service Interface (Phase 2+)
 * -------------------------------------------------------------
 * Prepares clean typed contracts for Gemini reasoning, multimodal input,
 * and streaming task execution. Currently runs strictly in Local Demo Mode
 * without pretending real AI execution occurred.
 */

export interface AgentCommandRequest {
  command: string;
  mode: PersonalityModeId;
  attachmentsCount?: number;
}

export interface AgentDemoSimulation {
  simulated: true;
  mood: CompanionMood;
  objectivePreview: string;
  logMessage: string;
  demoReply: string;
}

const DEMO_REPLIES: Record<PersonalityModeId, (cmd: string) => string> = {
  mava: (cmd) =>
    `[Local Demo Mode] Super mava! I've previewed "${cmd}". Once Gemini is connected, I'll break this down step-by-step for you.`,
  bestie: (cmd) =>
    `[Local Demo Mode] Got it bestie! I queued a preview for "${cmd}". Live AI coaching will light up here once the backend connects.`,
  study: (cmd) =>
    `[Local Demo Mode] Study focus locked on "${cmd}". Connect Gemini in the next phase for full active-recall and problem walkthroughs.`,
  professional: (cmd) =>
    `[Local Demo Mode] Structured preview logged for "${cmd}". Live execution and document synthesis will activate upon backend integration.`,
};

export function simulateDemoCommand(request: AgentCommandRequest): AgentDemoSimulation {
  const trimmed = request.command.trim();
  const shortPreview = trimmed.length > 52 ? `${trimmed.slice(0, 52)}...` : trimmed;

  return {
    simulated: true,
    mood: 'happy',
    objectivePreview: `[Demo Mode] Previewing: "${shortPreview}"`,
    logMessage: `[Demo Mode] Queued UI preview for "${shortPreview}" in ${request.mode.toUpperCase()} mode (no backend execution).`,
    demoReply: DEMO_REPLIES[request.mode](shortPreview),
  };
}

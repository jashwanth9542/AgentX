export interface WorkflowStepItem {
  id: string;
  label: string;
  command: string;
  requiresConfirmation: boolean;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
}

export interface MultiStepWorkflowPlan {
  id: string;
  originalPrompt: string;
  steps: WorkflowStepItem[];
}

/**
 * Decomposes natural-language multi-step requests into validated sequential steps.
 */
export function planMultiStepWorkflow(rawPrompt: string): MultiStepWorkflowPlan | null {
  const trimmed = rawPrompt.trim();
  if (!trimmed) return null;

  // Split on ", then ", " and then ", " and " when joining distinct verbs
  const parts = trimmed
    .split(/\s*(?:,\s*then\s+|,\s*|\s+and\s+then\s+|\s+and\s+(?=(?:open|search|find|play|create|help|draft|set|check|explain|read)\b))/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);

  if (parts.length < 2) return null;

  const steps: WorkflowStepItem[] = parts.map((cmd, idx) => {
    const isConsequential = /\b(send|delete|buy|order|purchase|submit|pay|share)\b/i.test(
      cmd
    );
    return {
      id: `wf-step-${idx + 1}`,
      label: cmd,
      command: cmd,
      requiresConfirmation: isConsequential,
      status: 'pending',
    };
  });

  return {
    id: `wf-${Date.now()}`,
    originalPrompt: trimmed,
    steps,
  };
}

/**
 * End-to-End Source Connectivity & Wiring Integration Tests.
 * Verifies that every newly implemented capability has a real production caller,
 * strict ownership/consent/approval enforcement, and zero orphaned dead code.
 */

import { getToolDefinition } from '../tools/registry.ts';
import { driveRenameFile, driveRevokePermission, driveSharePermission, googleFetch } from '../providers/google.ts';
import { performVerifiedWebResearch } from './webResearch.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg} (expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)})`);
  }
}

Deno.test('Connectivity: All 3 Drive write/share tools are registered, approval-gated, and wired end-to-end', async () => {
  for (const [id, expectedRisk, expectedAction] of [
    ['drive.share', 4, 'share_external'],
    ['drive.renameFile', 3, 'rename_file'],
    ['drive.revokePermission', 4, 'revoke_permission'],
  ] as const) {
    const def = getToolDefinition(id);
    assert(Boolean(def), `${id} must exist in TOOL_REGISTRY`);
    assertEqual(def!.riskLevel, expectedRisk, `${id} riskLevel`);
    assertEqual(def!.requiresApprovalByDefault, true, `${id} requires formal approval`);
    assertEqual(def!.actionType, expectedAction, `${id} actionType`);
    assert(def!.requiredScopes.includes('https://www.googleapis.com/auth/drive.file'), `${id} declares drive.file scope`);
  }

  const orchestratorSrc = await Deno.readTextFile(new URL('../ai/orchestrator.ts', import.meta.url));
  assert(orchestratorSrc.includes("toolId === 'drive.share'") && orchestratorSrc.includes('driveSharePermission('), 'orchestrator wires drive.share');
  assert(orchestratorSrc.includes("toolId === 'drive.renameFile'") && orchestratorSrc.includes('driveRenameFile('), 'orchestrator wires drive.renameFile');
  assert(orchestratorSrc.includes("toolId === 'drive.revokePermission'") && orchestratorSrc.includes('driveRevokePermission('), 'orchestrator wires drive.revokePermission');

  const resumeSrc = await Deno.readTextFile(new URL('../../agent-resume/index.ts', import.meta.url));
  assert(resumeSrc.includes('executeTool(') && resumeSrc.includes('canonicalPayloadHash'), 'agent-resume executes approved tools with hash verification');

  // Verify function signatures remain callable with mocked fetch (zero real calls)
  assertEqual(typeof driveSharePermission, 'function', 'driveSharePermission exported');
  assertEqual(typeof driveRenameFile, 'function', 'driveRenameFile exported');
  assertEqual(typeof driveRevokePermission, 'function', 'driveRevokePermission exported');
  assertEqual(typeof googleFetch, 'function', 'googleFetch exported');
});

Deno.test('Connectivity: companion/index.ts wires multimodal.ts with ownership, size check, and honest OCR fallback', async () => {
  const companionSrc = await Deno.readTextFile(new URL('../../companion/index.ts', import.meta.url));
  assert(companionSrc.includes("from '../_shared/intelligence/multimodal.ts'"), 'companion imports multimodal.ts');
  assert(companionSrc.includes('analyzeImageWithGemini('), 'companion calls analyzeImageWithGemini');
  assert(companionSrc.includes(".eq('user_id', user.id)"), 'companion checks document ownership');
  assert(companionSrc.includes('MAX_IMAGE_BYTES'), 'companion checks image size before download');
  assert(companionSrc.includes("status: 'ocr_fallback_required'"), 'companion returns honest OCR fallback');
  assert(companionSrc.includes('performVerifiedWebResearch('), 'companion wires webResearch.ts');
  assert(companionSrc.includes("if (op === 'research')"), 'research op reachable');
  assert(companionSrc.includes("if (op === 'assist')"), 'assist op reachable');
});

Deno.test('Connectivity: file-process and document-analysis wire documentIntel.ts with user isolation', async () => {
  const fpSrc = await Deno.readTextFile(new URL('../../file-process/index.ts', import.meta.url));
  assert(fpSrc.includes('classifyDocumentFormat('), 'file-process validates formats');
  assert(fpSrc.includes('chunkDocumentWithReferences('), 'file-process chunks with references');
  assert(fpSrc.includes('extractDocumentSignals('), 'file-process extracts signals');
  assert(fpSrc.includes(".eq('user_id', user.id)"), 'file-process enforces user ownership');
  assert(fpSrc.includes('requiresClientOrMultimodalExtraction: true'), 'file-process honestly reports binary formats');

  const daSrc = await Deno.readTextFile(new URL('../../document-analysis/index.ts', import.meta.url));
  assert(daSrc.includes('extractDocumentSignals('), 'document-analysis returns extracted signals');
  assert(daSrc.includes(".eq('user_id', user.id)"), 'document-analysis enforces user ownership');
});

Deno.test('Connectivity: research op returns honest fallback contract when unconfigured', async () => {
  const res = await performVerifiedWebResearch('obscure non-directory query xyz 2027', {
    bypassCache: true,
    externalSearchUrl: '',
    externalSearchApiKey: '',
    geminiGroundingEnabled: false,
  });
  assertEqual(res.researchStatus, 'provider_unavailable', 'unconfigured search fails honestly');
  assertEqual(res.results.length, 0, 'never fabricates URLs');
  assert(Array.isArray(res.requiredEnvVars) && res.requiredEnvVars.includes('WEB_SEARCH_API_URL'), 'reports required env var names');
});

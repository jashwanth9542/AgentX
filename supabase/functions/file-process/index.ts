import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

function chunkText(text: string, maxChars = 1800, overlap = 200): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length && chunks.length < 40) {
    const end = Math.min(clean.length, start + maxChars);
    chunks.push(clean.slice(start, end));
    if (end >= clean.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireAuth(req);
    const body = await readJsonWithLimit<{ documentId?: string }>(req, 8_000);
    if (!body.documentId) return errorResponse(req, 'documentId is required.', 400, 'INVALID_INPUT');

    const admin = getSupabaseAdmin();
    const { data: doc } = await admin
      .from('documents')
      .select('*')
      .eq('id', body.documentId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!doc) return errorResponse(req, 'Document not found.', 404, 'NOT_FOUND');

    const mime = String(doc.mime_type ?? '');
    const fileName = String(doc.file_name ?? '').toLowerCase();
    const isPlainText =
      mime === 'text/plain' ||
      mime === 'text/csv' ||
      mime === 'text/markdown' ||
      fileName.endsWith('.md') ||
      fileName.endsWith('.txt') ||
      fileName.endsWith('.csv');

    if (isPlainText) {
      const { data: fileBlob, error: dlErr } = await admin.storage
        .from('user-files')
        .download(doc.storage_path as string);
      if (dlErr || !fileBlob) {
        await admin.from('documents').update({ status: 'failed', error_message: 'Storage download failed.' }).eq('id', doc.id);
        return errorResponse(req, 'Failed to download file from private storage.', 500, 'DOWNLOAD_FAILED');
      }
      const text = (await fileBlob.text()).slice(0, 60_000);
      const chunks = chunkText(text);

      // Replace previous chunks cleanly (no upsert ownership risk)
      await admin.from('document_chunks').delete().eq('document_id', doc.id).eq('user_id', user.id);
      if (chunks.length > 0) {
        await admin.from('document_chunks').insert(
          chunks.map((content, idx) => ({
            document_id: doc.id,
            user_id: user.id,
            chunk_index: idx,
            content,
            token_estimate: Math.ceil(content.length / 4),
          })),
        );
      }

      await admin
        .from('documents')
        .update({
          status: 'ready',
          summary: `Indexed ${text.length} characters across ${chunks.length} chunk(s) from ${doc.file_name}. Content is treated as untrusted data during AI analysis.`,
        })
        .eq('id', doc.id);
      return jsonResponse(req, { status: 'ready', indexedChars: text.length, chunkCount: chunks.length });
    }

    await admin
      .from('documents')
      .update({
        status: 'ready',
        summary: `Stored privately (${mime}). Use local browser extraction or authorised Gemini multimodal analysis when enabled.`,
      })
      .eq('id', doc.id);

    return jsonResponse(req, { status: 'ready', note: 'Stored privately; binary extraction handled client-side or via multimodal endpoint.' });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Document processing failed.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});

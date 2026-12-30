import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import {
  chunkDocumentWithReferences,
  classifyDocumentFormat,
  extractDocumentSignals,
} from '../_shared/intelligence/documentIntel.ts';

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
    const fileName = String(doc.file_name ?? '');
    const formatInfo = classifyDocumentFormat(fileName, mime);

    if (!formatInfo.supported) {
      await admin
        .from('documents')
        .update({ status: 'failed', error_message: formatInfo.reason ?? 'Unsupported format.' })
        .eq('id', doc.id)
        .eq('user_id', user.id);
      return errorResponse(req, formatInfo.reason ?? 'Unsupported file format.', 400, 'UNSUPPORTED_FORMAT');
    }

    if (formatInfo.kind === 'plain_text' || formatInfo.kind === 'structured_data') {
      const { data: fileBlob, error: dlErr } = await admin.storage
        .from('user-files')
        .download(doc.storage_path as string);
      if (dlErr || !fileBlob) {
        await admin
          .from('documents')
          .update({ status: 'failed', error_message: 'Storage download failed.' })
          .eq('id', doc.id)
          .eq('user_id', user.id);
        return errorResponse(req, 'Failed to download file from private storage.', 500, 'DOWNLOAD_FAILED');
      }
      const text = (await fileBlob.text()).slice(0, 60_000);
      const chunks = chunkDocumentWithReferences(text);
      const signals = extractDocumentSignals(text, `${fileName} ${mime}`);

      await admin.from('document_chunks').delete().eq('document_id', doc.id).eq('user_id', user.id);
      if (chunks.length > 0) {
        await admin.from('document_chunks').insert(
          chunks.map((c) => ({
            document_id: doc.id,
            user_id: user.id,
            chunk_index: c.chunkIndex,
            content: c.content,
            token_estimate: c.tokenEstimate,
          })),
        );
      }

      const refSummary =
        `Indexed ${text.length} characters across ${chunks.length} chunk(s) from ${fileName}. ` +
        `Deadlines found: ${signals.deadlines.length}. Action items: ${signals.actionItems.length}. ` +
        'Content is treated as untrusted data during AI analysis.';

      await admin
        .from('documents')
        .update({ status: 'ready', summary: refSummary })
        .eq('id', doc.id)
        .eq('user_id', user.id);

      return jsonResponse(req, {
        status: 'ready',
        formatKind: formatInfo.kind,
        indexedChars: text.length,
        chunkCount: chunks.length,
        signals,
      });
    }

    await admin
      .from('documents')
      .update({
        status: 'ready',
        summary: `Stored privately (${mime}). Use client-side extraction or authorised Gemini multimodal analysis when enabled.`,
      })
      .eq('id', doc.id)
      .eq('user_id', user.id);

    return jsonResponse(req, {
      status: 'ready',
      formatKind: formatInfo.kind,
      requiresClientOrMultimodalExtraction: true,
      note: 'Stored privately; binary extraction handled client-side or via multimodal analysis.',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Document processing failed.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});

-- ============================================================
-- AgentX Migration 0011: Phase 10 Document Intelligence
-- LOCAL FILE ONLY — DO NOT EXECUTE AGAINST PRODUCTION AUTOMATICALLY
-- ============================================================

begin;

alter table public.documents
  add column if not exists page_count integer,
  add column if not exists word_count integer,
  add column if not exists extracted_meta jsonb not null default '{}'::jsonb;

alter table public.document_chunks
  add column if not exists source_ref text,
  add column if not exists heading text,
  add column if not exists content_tsv tsvector
    generated always as (to_tsvector('english', coalesce(content, ''))) stored;

create index if not exists idx_document_chunks_tsv
  on public.document_chunks using gin (content_tsv);

create index if not exists idx_document_chunks_doc_user
  on public.document_chunks(document_id, user_id, chunk_index);

notify pgrst, 'reload schema';

commit;

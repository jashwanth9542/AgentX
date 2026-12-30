-- ============================================================
-- AgentX Migration 0010: Phase 9 Advanced AI Memory
-- LOCAL FILE ONLY — DO NOT EXECUTE AGAINST PRODUCTION AUTOMATICALLY
-- Additive only. Extends existing public.memories table without duplicating it.
-- ============================================================

begin;

alter table public.memories
  add column if not exists source text not null default 'user_manual'
    check (source in ('user_manual', 'user_chat_explicit', 'user_confirmed')),
  add column if not exists source_conversation_id uuid references public.conversations(id) on delete set null,
  add column if not exists last_used_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists confirmed boolean not null default true;

create index if not exists idx_memories_user_updated
  on public.memories(user_id, updated_at desc);

create index if not exists idx_memories_user_key_lower
  on public.memories(user_id, category, lower(key));

notify pgrst, 'reload schema';

commit;

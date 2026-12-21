-- Multi-source Zalo inbound message capture for ILSUNG-TECH.
create table if not exists public.zalo_data_sources (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('bot_group','bot_private','oa_group')),
  external_chat_id text not null,
  group_name text,
  enabled boolean not null default true,
  capture_categories text[] not null default array['production','manpower','ot','incident','other']::text[],
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_type, external_chat_id)
);
create table if not exists public.zalo_inbound_messages (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('bot_group','bot_private','oa_group')),
  external_chat_id text not null,
  group_name text,
  external_message_id text not null,
  sender_id text,
  event_name text,
  message_text text not null default '',
  category text not null default 'other' check (category in ('production','manpower','ot','incident','other')),
  extracted_data jsonb not null default '{}'::jsonb,
  raw_payload jsonb not null default '{}'::jsonb,
  message_at timestamptz,
  received_at timestamptz not null default now(),
  parse_status text not null default 'auto_saved' check (parse_status in ('auto_saved','needs_review','unsupported')),
  unique(source_type, external_message_id)
);
create index if not exists zalo_inbound_messages_received_idx on public.zalo_inbound_messages(received_at desc);
create index if not exists zalo_inbound_messages_chat_idx on public.zalo_inbound_messages(external_chat_id, received_at desc);
create index if not exists zalo_inbound_messages_category_idx on public.zalo_inbound_messages(category, received_at desc);
alter table public.zalo_data_sources enable row level security;
alter table public.zalo_inbound_messages enable row level security;
drop policy if exists "Admin manage Zalo data sources" on public.zalo_data_sources;
create policy "Admin manage Zalo data sources" on public.zalo_data_sources for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admin read Zalo inbound messages" on public.zalo_inbound_messages;
create policy "Admin read Zalo inbound messages" on public.zalo_inbound_messages for select to authenticated using (public.is_admin());
grant select, insert, update, delete on public.zalo_data_sources to authenticated;
grant select on public.zalo_inbound_messages to authenticated;
grant all on public.zalo_data_sources, public.zalo_inbound_messages to service_role;
notify pgrst, 'reload schema';

-- Zalo forwarded message capture and admin moderation
alter table public.zalo_data_sources drop constraint if exists zalo_data_sources_source_type_check;
alter table public.zalo_data_sources add constraint zalo_data_sources_source_type_check
 check (source_type in ('bot_group','bot_private','bot_forwarded','oa_group'));
alter table public.zalo_inbound_messages drop constraint if exists zalo_inbound_messages_source_type_check;
alter table public.zalo_inbound_messages add constraint zalo_inbound_messages_source_type_check
 check (source_type in ('bot_group','bot_private','bot_forwarded','oa_group'));
alter table public.zalo_inbound_messages
 add column if not exists review_status text not null default 'pending',
 add column if not exists reviewed_at timestamptz,
 add column if not exists reviewed_by uuid references auth.users(id);
alter table public.zalo_inbound_messages drop constraint if exists zalo_inbound_messages_review_status_check;
alter table public.zalo_inbound_messages add constraint zalo_inbound_messages_review_status_check
 check (review_status in ('pending','approved','rejected'));
drop policy if exists "Admin update Zalo inbound messages" on public.zalo_inbound_messages;
create policy "Admin update Zalo inbound messages"
 on public.zalo_inbound_messages for update to authenticated
 using (public.is_admin()) with check (public.is_admin());
grant select, update on public.zalo_inbound_messages to authenticated;

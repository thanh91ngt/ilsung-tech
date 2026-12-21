-- Keep the Zalo processor's persisted workflow states valid under the table check constraint.
ALTER TABLE public.zalo_inbound_messages
  DROP CONSTRAINT IF EXISTS zalo_inbound_messages_parse_status_check;

ALTER TABLE public.zalo_inbound_messages
  ADD CONSTRAINT zalo_inbound_messages_parse_status_check
  CHECK (parse_status = ANY (ARRAY[
    'auto_saved',
    'needs_review',
    'review_required',
    'auto_applied',
    'unsupported'
  ]::text[]));

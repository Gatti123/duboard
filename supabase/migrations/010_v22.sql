-- v22. Run in Supabase -> SQL Editor BEFORE deploying the code. Safe to run twice.
-- /stop: the user does not want news broadcasts (messages about their own listings still arrive).
alter table users add column if not exists no_broadcast boolean not null default false;
notify pgrst, 'reload schema';

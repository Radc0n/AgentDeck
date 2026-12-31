-- Bütün RLS policy'leri; storage.objects ve realtime.messages dahil.
select schemaname as schema_name, tablename as table_name, policyname as policy_name, cmd,
  permissive, array_to_string(roles, ',') as roles, qual, with_check
from pg_catalog.pg_policies
where schemaname not in ('auth', 'cron', 'vault', 'pgsodium', 'supabase_functions', 'supabase_migrations')
order by 1, 2, 4, 3

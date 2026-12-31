-- Uygulama trigger'ları (auth.users üzerindekiler dahil).
select n.nspname as schema_name, c.relname as table_name, t.tgname as trigger_name,
  t.tgenabled as enabled, pg_get_triggerdef(t.oid) as definition
from pg_catalog.pg_trigger t
join pg_catalog.pg_class c on c.oid = t.tgrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal and n.nspname not in ('storage', 'realtime', 'vault', 'cron', 'pgsodium', 'supabase_functions')
order by 1, 2, 3

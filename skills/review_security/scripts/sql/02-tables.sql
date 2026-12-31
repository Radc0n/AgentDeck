-- Tablo/view başına RLS durumu ve anon/authenticated yetkileri (satır okunmaz).
select n.nspname as schema_name, c.relname as table_name,
  case c.relkind when 'r' then 'table' when 'p' then 'partitioned' when 'v' then 'view'
    when 'm' then 'matview' when 'f' then 'foreign' end as kind,
  c.relrowsecurity as rls, c.relforcerowsecurity as rls_forced,
  pg_catalog.pg_get_userbyid(c.relowner) as owner,
  array_to_string(c.reloptions, ',') as options,
  (select count(*) from pg_catalog.pg_policy p where p.polrelid = c.oid) as policy_count,
  concat_ws(',',
    case when has_table_privilege('anon', c.oid, 'SELECT') then 'select' end,
    case when has_table_privilege('anon', c.oid, 'INSERT') then 'insert' end,
    case when has_table_privilege('anon', c.oid, 'UPDATE') then 'update' end,
    case when has_table_privilege('anon', c.oid, 'DELETE') then 'delete' end,
    case when has_table_privilege('anon', c.oid, 'TRUNCATE') then 'truncate' end) as anon_grants,
  concat_ws(',',
    case when has_table_privilege('authenticated', c.oid, 'SELECT') then 'select' end,
    case when has_table_privilege('authenticated', c.oid, 'INSERT') then 'insert' end,
    case when has_table_privilege('authenticated', c.oid, 'UPDATE') then 'update' end,
    case when has_table_privilege('authenticated', c.oid, 'DELETE') then 'delete' end,
    case when has_table_privilege('authenticated', c.oid, 'TRUNCATE') then 'truncate' end) as authenticated_grants
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p', 'v', 'm', 'f')
  and n.nspname not like 'pg\_%'
  and n.nspname not in ('information_schema', 'auth', 'storage', 'realtime', 'vault', 'extensions', 'graphql',
    'graphql_public', 'pgsodium', 'pgsodium_masks', 'supabase_functions', 'supabase_migrations', 'net', 'cron', 'pgbouncer')
order by 1, 2

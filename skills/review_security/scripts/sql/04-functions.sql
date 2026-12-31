-- Uygulama fonksiyonları: SECURITY DEFINER, search_path, kimin çağırabildiği ve gövde.
select n.nspname as schema_name, p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as args,
  pg_get_function_result(p.oid) as returns,
  l.lanname as language, p.prosecdef as security_definer, p.provolatile as volatility,
  array_to_string(p.proconfig, ',') as config,
  pg_get_userbyid(p.proowner) as owner,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  p.prorettype = 'pg_catalog.trigger'::pg_catalog.regtype as is_trigger,
  position('auth.uid()' in p.prosrc) > 0 as body_mentions_uid,
  pg_get_functiondef(p.oid) as definition
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
join pg_catalog.pg_language l on l.oid = p.prolang
where p.prokind in ('f', 'p') and l.lanname in ('sql', 'plpgsql', 'plv8')
  and n.nspname not like 'pg\_%'
  and n.nspname not in ('information_schema', 'auth', 'storage', 'realtime', 'vault', 'extensions', 'graphql',
    'graphql_public', 'pgsodium', 'pgsodium_masks', 'supabase_functions', 'supabase_migrations', 'net', 'cron', 'pgbouncer')
  and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid
    and d.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and d.deptype = 'e')
order by 1, 2, 3

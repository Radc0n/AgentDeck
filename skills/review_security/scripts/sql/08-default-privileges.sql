-- Yeni nesnelere kendiliğinden verilecek yetkiler (gelecekteki tablo/fonksiyonlar için).
select pg_get_userbyid(d.defaclrole) as grantor, coalesce(n.nspname, '(tümü)') as schema_name,
  case d.defaclobjtype when 'r' then 'table' when 'f' then 'function' when 'S' then 'sequence' else d.defaclobjtype::text end as object_type,
  array_to_string(d.defaclacl, ' ; ') as acl
from pg_catalog.pg_default_acl d
left join pg_catalog.pg_namespace n on n.oid = d.defaclnamespace
where n.nspname is null or n.nspname not in ('auth', 'storage', 'realtime', 'graphql', 'graphql_public', 'extensions', 'cron', 'vault', 'supabase_functions')
order by 1, 2, 3

-- Tablo düzeyinden dar verilmiş kolon yetkileri.
select table_schema as schema_name, table_name, grantee, privilege_type,
  string_agg(column_name, ',' order by ordinal_position) as columns
from (
  select g.table_schema, g.table_name, g.grantee, g.privilege_type, g.column_name, c.ordinal_position
  from information_schema.column_privileges g
  join information_schema.columns c using (table_schema, table_name, column_name)
  where g.grantee in ('anon', 'authenticated', 'PUBLIC')
    and g.table_schema not in ('auth', 'storage', 'realtime', 'extensions', 'graphql', 'graphql_public',
      'pg_catalog', 'information_schema', 'vault', 'cron', 'net')
    and not exists (select 1 from information_schema.table_privileges t
      where t.table_schema = g.table_schema and t.table_name = g.table_name
        and t.grantee = g.grantee and t.privilege_type = g.privilege_type)
) x
group by 1, 2, 3, 4
order by 1, 2, 3, 4

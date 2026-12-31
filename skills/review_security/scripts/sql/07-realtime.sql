-- Realtime ile yayımlanan tablolar.
select pubname as publication, schemaname as schema_name, tablename as table_name, rowfilter as row_filter
from pg_catalog.pg_publication_tables
where pubname like 'supabase_realtime%' and schemaname <> 'realtime'
order by 1, 2, 3

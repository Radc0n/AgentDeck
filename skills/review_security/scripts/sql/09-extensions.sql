-- Kurulu eklentiler ve şemaları (pg_graphql, pg_net, pg_cron, http varlığı önemlidir).
select e.extname as extension, e.extversion as version, n.nspname as schema_name
from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace
order by 1

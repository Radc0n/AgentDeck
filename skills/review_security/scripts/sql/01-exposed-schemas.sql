-- PostgREST'e açık şemalar. Yalnız iki ayar adı seçilir: rolconfig başka gizli değer taşıyabilir.
select r.rolname as role_name, c.cfg as setting
from pg_catalog.pg_db_role_setting s
join pg_catalog.pg_roles r on r.oid = s.setrole
cross join lateral unnest(s.setconfig) as c(cfg)
where c.cfg like 'pgrst.db_schemas=%' or c.cfg like 'pgrst.db_extra_search_path=%'
order by 1, 2

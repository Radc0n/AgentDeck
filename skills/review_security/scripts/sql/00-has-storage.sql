-- Storage şeması kurulu mu? (scan.py buna göre bucket sorgularını atlar)
select pg_catalog.to_regclass('storage.buckets') is not null as has_storage

select /* Yalnız yapı okur, kullanıcı satırı okumaz. Dosya "--" ile başlamamalı: sbx bunu seçenek sanır. */ json_build_object(
 'tablolar', (select json_agg(json_build_object('ad',c.relname,'rls',c.relrowsecurity,
     'kolonlar',(select string_agg(a.attname||' '||format_type(a.atttypid,a.atttypmod), ', ' order by a.attnum)
        from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)) order by c.relname)
   from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')),
 'politikalar', (select json_agg(json_build_object('sema',schemaname,'tablo',tablename,'ad',policyname,'rol',roles::text,
     'komut',cmd,'using',qual,'check',with_check) order by schemaname,tablename)
   from pg_policies where schemaname in ('public','storage')),
 'gorunumler', (select json_agg(json_build_object('ad',c.relname,'secenek',c.reloptions::text))
   from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('v','m')),
 'fonksiyonlar', (select json_agg(json_build_object('ad',p.proname,'security_definer',p.prosecdef,
     'anon_calistirir',has_function_privilege('anon',p.oid,'execute')) order by p.proname)
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'),
 'yabanci_anahtarlar', (select json_agg(json_build_object('tablo',conrelid::regclass::text,'tanim',pg_get_constraintdef(oid)))
   from pg_constraint where contype='f' and connamespace='public'::regnamespace),
 'tetikleyiciler', (select json_agg(json_build_object('tablo',tgrelid::regclass::text,'ad',tgname))
   from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
   where not tgisinternal and n.nspname in ('public','auth')),
 'bucketlar', (select json_agg(json_build_object('ad',b.id,'herkese_acik',b.public)) from storage.buckets b),
 'eklentiler', (select json_agg(extname) from pg_extension)
) as yapi;

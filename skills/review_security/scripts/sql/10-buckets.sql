-- Storage bucket ayarları (dosya adları okunmaz). storage.buckets yoksa atlanır.
select id as bucket_id, public, file_size_limit, array_to_string(allowed_mime_types, ',') as allowed_mime_types
from storage.buckets
order by 1

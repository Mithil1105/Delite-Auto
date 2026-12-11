-- Public Storage bucket for the 3D models used by the landing page ("/") and the 3D explorer ("/product").
-- Files: delite.glb, innova-parts.glb — uploaded with `npm run models:upload`.
-- Idempotent: safe to run twice. Read-only for the public; writes need the service-role key.
insert into storage.buckets (id, name, public, file_size_limit)
values ('models', 'models', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists "models are public" on storage.objects;
create policy "models are public" on storage.objects for select using (bucket_id = 'models');

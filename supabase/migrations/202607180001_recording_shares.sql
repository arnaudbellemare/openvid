create extension if not exists pgcrypto;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recording-shares', 'recording-shares', false, 2147483648, array['video/mp4'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.recording_shares (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  storage_path text not null unique,
  mime_type text not null default 'video/mp4' check (mime_type = 'video/mp4'),
  file_size bigint not null check (file_size > 0 and file_size <= 2147483648),
  duration_seconds double precision,
  allow_downloads boolean not null default false,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint owner_storage_path check (storage_path = owner_id::text || '/' || id::text || '.mp4')
);

alter table public.recording_shares enable row level security;

create policy "owners can read recording shares"
on public.recording_shares for select to authenticated
using (owner_id = auth.uid());

create policy "owners can create recording shares"
on public.recording_shares for insert to authenticated
with check (owner_id = auth.uid());

create policy "owners can update recording shares"
on public.recording_shares for update to authenticated
using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owners can remove recording shares"
on public.recording_shares for delete to authenticated
using (owner_id = auth.uid());

create policy "owners can upload recording share objects"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'recording-shares'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "owners can read recording share objects"
on storage.objects for select to authenticated
using (
  bucket_id = 'recording-shares'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "owners can delete recording share objects"
on storage.objects for delete to authenticated
using (
  bucket_id = 'recording-shares'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create index if not exists recording_shares_owner_created_idx
on public.recording_shares(owner_id, created_at desc);

create index if not exists recording_shares_owner_active_idx
on public.recording_shares(owner_id, expires_at)
where revoked_at is null;

create index if not exists recording_shares_public_lookup_idx
on public.recording_shares(id) where revoked_at is null;

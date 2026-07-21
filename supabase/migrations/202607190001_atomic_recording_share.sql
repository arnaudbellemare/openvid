create or replace function public.create_recording_share(
  share_id uuid,
  share_title text,
  share_storage_path text,
  share_file_size bigint,
  share_duration_seconds double precision,
  share_allow_downloads boolean,
  share_expires_at timestamptz
)
returns public.recording_shares
language plpgsql
security invoker
set search_path = public
as $$
declare
  owner uuid := auth.uid();
  active_count integer;
  created public.recording_shares;
begin
  if owner is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  select count(*) into active_count
  from public.recording_shares
  where owner_id = owner
    and revoked_at is null
    and (expires_at is null or expires_at > now());

  if active_count >= 50 then
    raise exception using errcode = 'P0001', message = 'active_share_limit';
  end if;

  insert into public.recording_shares (
    id, owner_id, title, storage_path, mime_type, file_size,
    duration_seconds, allow_downloads, expires_at
  ) values (
    share_id, owner, share_title, share_storage_path, 'video/mp4', share_file_size,
    share_duration_seconds, share_allow_downloads, share_expires_at
  ) returning * into created;

  return created;
end;
$$;

revoke all on function public.create_recording_share(uuid, text, text, bigint, double precision, boolean, timestamptz) from public;
grant execute on function public.create_recording_share(uuid, text, text, bigint, double precision, boolean, timestamptz) to authenticated;

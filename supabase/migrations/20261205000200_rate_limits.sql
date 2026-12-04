-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — general rate limiter for Edge Functions (service role only).
--   hit_rate_limit('verify:<ip>', 30, 600) → true = allowed (and counted), false = over the limit.
-- Buckets are free-form keys ("<function>:<ip or user id>"). Old rows are pruned as we go.
-- ════════════════════════════════════════════════════════════════════════════
create table public.rate_limit_hits (
  id          bigint generated always as identity primary key,
  bucket      text not null check (char_length(bucket) between 1 and 200),
  created_at  timestamptz not null default now()
);
create index rate_limit_hits_bucket_idx on public.rate_limit_hits (bucket, created_at desc);

revoke all on public.rate_limit_hits from anon, authenticated;
grant all on public.rate_limit_hits to service_role;
alter table public.rate_limit_hits enable row level security;

create or replace function public.hit_rate_limit(p_bucket text, p_max integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if p_bucket is null or p_max < 1 or p_window_seconds < 1 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- Serialise hits on the same bucket so concurrent requests can't all slip under the limit.
  perform pg_advisory_xact_lock(hashtext('rate:' || p_bucket));
  select count(*) into v_count from public.rate_limit_hits
  where bucket = p_bucket and created_at > now() - make_interval(secs => p_window_seconds);
  if v_count >= p_max then
    return false;
  end if;
  insert into public.rate_limit_hits (bucket) values (p_bucket);
  -- Opportunistic cleanup (bounded): rows older than a day are never needed.
  delete from public.rate_limit_hits
  where id in (select id from public.rate_limit_hits where created_at < now() - interval '1 day' limit 200);
  return true;
end $$;
revoke execute on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

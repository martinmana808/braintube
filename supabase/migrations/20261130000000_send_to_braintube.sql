-- =============================================================================
-- BrainTube v2: "Send to BrainTube" + saved items beyond YouTube
-- =============================================================================
-- What this adds (nothing existing is altered or dropped):
--   1. saved_items      Everything you save: YouTube videos, web pages, Instagram posts.
--   2. share_tokens     Personal tokens for the iOS Shortcut (only a SHA-256 hash is stored).
--   3. consume_share_token()  Validates a token + applies the per-token rate limit atomically.
--
-- How YouTube saves fit with the existing tables:
--   * video_metadata.saved stays the on/off switch for YouTube videos, so the
--     Today / Past 7 Days feeds and counters keep working exactly as before.
--   * saved_items stores the video's own metadata (title, thumbnail, channel...),
--     so a saved video shows up even when you do not follow its channel.
--
-- Future (not implemented): following RSS feeds. A `sources` table
-- (user_id, kind: 'youtube_channel' | 'rss', url, title, ...) can live next to
-- `channels`; saved_items already carries source_type + site_name, so it will
-- not need changes for that.
--
-- How to run: paste this whole file into the Supabase SQL editor and run it once.
-- It is idempotent (safe to run again).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. saved_items
-- -----------------------------------------------------------------------------
create table if not exists public.saved_items (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source_type     text not null check (source_type in ('youtube', 'web', 'instagram')),
  url             text not null,                 -- the URL as shared (cleaned of tracking params)
  normalized_url  text not null,                 -- canonical form, used for de-duplication
  title           text,
  description     text,
  thumbnail_url   text,
  site_name       text,
  tags            text[] not null default '{}',
  tags_status     text not null default 'pending' check (tags_status in ('pending', 'done', 'failed')),
  note            text,
  saved_at        timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- YouTube only (null for web / instagram)
  video_id        text,
  channel_id      text,
  channel_title   text,
  duration        text,                          -- ISO 8601, e.g. PT12M3S (same as the feed cache)
  published_at    timestamptz,

  constraint saved_items_user_url_key unique (user_id, normalized_url),
  constraint saved_items_youtube_has_video check (source_type <> 'youtube' or video_id is not null)
);

create index if not exists saved_items_user_saved_at_idx
  on public.saved_items (user_id, saved_at desc);
create index if not exists saved_items_user_video_idx
  on public.saved_items (user_id, video_id) where video_id is not null;
create index if not exists saved_items_pending_tags_idx
  on public.saved_items (user_id) where tags_status = 'pending';

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists saved_items_touch_updated_at on public.saved_items;
create trigger saved_items_touch_updated_at
  before update on public.saved_items
  for each row execute function public.touch_updated_at();

alter table public.saved_items enable row level security;

drop policy if exists saved_items_select_own on public.saved_items;
create policy saved_items_select_own on public.saved_items
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists saved_items_insert_own on public.saved_items;
create policy saved_items_insert_own on public.saved_items
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists saved_items_update_own on public.saved_items;
create policy saved_items_update_own on public.saved_items
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists saved_items_delete_own on public.saved_items;
create policy saved_items_delete_own on public.saved_items
  for delete to authenticated using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 2. share_tokens
-- -----------------------------------------------------------------------------
-- token_hash = lowercase hex SHA-256 of the full raw token string, including
-- its "bt_" prefix. The raw token is shown to the user once and never stored.
create table if not exists public.share_tokens (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token_hash         text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label              text not null default 'iPhone',
  created_at         timestamptz not null default now(),
  last_used_at       timestamptz,
  revoked_at         timestamptz,
  -- fixed-window rate limit bookkeeping (written only by consume_share_token)
  rate_window_start  timestamptz,
  rate_window_count  integer not null default 0
);

create index if not exists share_tokens_user_idx on public.share_tokens (user_id);

alter table public.share_tokens enable row level security;

drop policy if exists share_tokens_select_own on public.share_tokens;
create policy share_tokens_select_own on public.share_tokens
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists share_tokens_insert_own on public.share_tokens;
create policy share_tokens_insert_own on public.share_tokens
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists share_tokens_update_own on public.share_tokens;
create policy share_tokens_update_own on public.share_tokens
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists share_tokens_delete_own on public.share_tokens;
create policy share_tokens_delete_own on public.share_tokens
  for delete to authenticated using (auth.uid() = user_id);

-- Signed-in users may only rename or revoke their tokens, nothing else.
revoke update on public.share_tokens from authenticated;
grant update (label, revoked_at) on public.share_tokens to authenticated;

-- -----------------------------------------------------------------------------
-- 3. consume_share_token(): validate + rate limit in one atomic step
-- -----------------------------------------------------------------------------
-- Returns no row when the token does not exist.
-- Otherwise returns the owner and whether this request is allowed.
create or replace function public.consume_share_token(
  p_token_hash text,
  p_limit      integer  default 60,
  p_window     interval default interval '1 hour'
)
returns table (token_id uuid, token_user_id uuid, is_revoked boolean, is_allowed boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.share_tokens%rowtype;
begin
  select * into t
  from public.share_tokens st
  where st.token_hash = p_token_hash
  for update;

  if not found then
    return;
  end if;

  if t.revoked_at is not null then
    return query select t.id, t.user_id, true, false;
    return;
  end if;

  if t.rate_window_start is null or now() - t.rate_window_start >= p_window then
    update public.share_tokens st
       set rate_window_start = now(), rate_window_count = 1, last_used_at = now()
     where st.id = t.id;
    return query select t.id, t.user_id, false, true;
    return;
  end if;

  if t.rate_window_count >= p_limit then
    return query select t.id, t.user_id, false, false;
    return;
  end if;

  update public.share_tokens st
     set rate_window_count = st.rate_window_count + 1, last_used_at = now()
   where st.id = t.id;
  return query select t.id, t.user_id, false, true;
end;
$$;

revoke all on function public.consume_share_token(text, integer, interval) from public, anon, authenticated;
grant execute on function public.consume_share_token(text, integer, interval) to service_role;

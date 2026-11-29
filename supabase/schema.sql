-- Shhh: multiplayer rooms + player feedback.
--
-- Run this ONCE in the Supabase dashboard:  SQL Editor -> New query -> paste -> Run.
-- It is safe to run again (everything is "if not exists" / "create or replace"), and it only adds
-- objects whose names start with `shhh_` (plus the shared `feedback` table, which the cuzi project already has).
--
-- How multiplayer uses Supabase (kept deliberately tiny, because Realtime Messages are the scarce quota):
--   * these functions are the room registry (create / look up / update / close)       -> normal REST calls, no Realtime
--   * one Realtime *Broadcast* channel per room carries only the join handshake and the WebRTC signalling
--     (a few dozen messages per game). No Presence, no database-change subscriptions.
--   * all gameplay (positions, shots, steals...) goes peer-to-peer over WebRTC data channels = 0 Realtime Messages.

-- ---------- rooms ----------
create table if not exists public.shhh_rooms (
  code        text primary key,                                   -- the invitation id, e.g. K7QF2X
  host_id     text        not null,                               -- the host's peer id (used for the WebRTC handshake)
  host_name   text        not null default 'Host',
  secret      text        not null default gen_random_uuid()::text, -- only the host gets this back; it proves who may edit the room
  settings    jsonb       not null default '{}'::jsonb,           -- the Room Settings the host chose (map, thieves, police, ...)
  status      text        not null default 'lobby' check (status in ('lobby', 'playing')),
  members     int         not null default 1,
  capacity    int         not null default 2,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- No policies on purpose: the public key cannot read or write this table directly, only through the functions below.
alter table public.shhh_rooms enable row level security;

create or replace function public.shhh_create_room(p_host_id text, p_host_name text, p_settings jsonb, p_capacity int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   -- no 0/O, 1/I/L: easy to read out loud
  v_code text;
  v_secret text;
  i int;
  tries int := 0;
begin
  delete from shhh_rooms where updated_at < now() - interval '30 minutes';   -- housekeeping: abandoned rooms
  if (select count(*) from shhh_rooms) >= 3000 then raise exception 'Too many open rooms right now, try again in a minute.'; end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    begin
      insert into shhh_rooms (code, host_id, host_name, settings, capacity)
      values (
        v_code,
        left(coalesce(p_host_id, ''), 40),
        left(coalesce(nullif(trim(p_host_name), ''), 'Host'), 20),
        coalesce(p_settings, '{}'::jsonb),
        greatest(2, least(coalesce(p_capacity, 2), 8))
      )
      returning secret into v_secret;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 10 then raise exception 'Could not find a free room code, try again.'; end if;
    end;
  end loop;
  return jsonb_build_object('code', v_code, 'secret', v_secret);
end $$;

-- What a joiner may see about a room (never the secret). Returns null when there is no such room (or it went quiet).
create or replace function public.shhh_get_room(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', r.code, 'host_id', r.host_id, 'host_name', r.host_name, 'settings', r.settings,
    'status', r.status, 'members', r.members, 'capacity', r.capacity
  )
  from shhh_rooms r
  where r.code = upper(trim(p_code)) and r.updated_at > now() - interval '5 minutes'
$$;

-- The host keeps the row fresh (also acts as a heartbeat) and publishes the settings joiners will see.
create or replace function public.shhh_update_room(
  p_code text, p_secret text, p_settings jsonb default null, p_status text default null,
  p_members int default null, p_capacity int default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update shhh_rooms set
    settings   = coalesce(p_settings, settings),
    status     = coalesce(p_status, status),
    members    = coalesce(p_members, members),
    capacity   = greatest(2, least(coalesce(p_capacity, capacity), 8)),
    updated_at = now()
  where code = upper(trim(p_code)) and secret = p_secret;
  return found;
end $$;

create or replace function public.shhh_close_room(p_code text, p_secret text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from shhh_rooms where code = upper(trim(p_code)) and secret = p_secret;
  return found;
end $$;

grant execute on function
  public.shhh_create_room(text, text, jsonb, int),
  public.shhh_get_room(text),
  public.shhh_update_room(text, text, jsonb, text, int, int),
  public.shhh_close_room(text, text)
to anon, authenticated;

-- ---------- player feedback (bugs, features, suggestions) ----------
-- The same table the cuzi project uses (it is one shared Supabase project), so if you already ran cuzi's schema this part does nothing.
-- Anyone can SEND feedback; nobody can read it with the public key. You read it through feedback_list / feedback_shot / feedback_mark,
-- which need the secret key in FEEDBACK_READ_KEY (see .env):  insert into public.feedback_admin (k) values ('your-secret-key');
-- Shhh tags every message with context.app = 'shhh', so you can tell the two games apart.

create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  kind        text        not null check (kind in ('feature', 'bug', 'suggestion')),
  details     text        not null check (char_length(details) between 1 and 2000),
  player      text,
  context     jsonb,
  screenshot  text        check (screenshot is null or char_length(screenshot) < 400000), -- a small compressed JPEG (data URL)
  status      text        not null default 'open'                                          -- open | done
);

alter table public.feedback enable row level security;
drop policy if exists "feedback: anyone can send" on public.feedback;
create policy "feedback: anyone can send" on public.feedback for insert to anon, authenticated with check (status = 'open');

create table if not exists public.feedback_admin (k text primary key);
alter table public.feedback_admin enable row level security; -- (no policies: only the functions below can look inside)

create or replace function public.feedback_list(p_key text, p_status text default 'open')
returns table (id bigint, created_at timestamptz, kind text, details text, player text, context jsonb, has_shot boolean, status text)
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from feedback_admin a where a.k = p_key) then raise exception 'wrong key'; end if;
  return query select f.id, f.created_at, f.kind, f.details, f.player, f.context, f.screenshot is not null, f.status
    from feedback f where p_status = 'all' or f.status = p_status order by f.created_at;
end $$;

create or replace function public.feedback_shot(p_key text, p_id bigint)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from feedback_admin a where a.k = p_key) then raise exception 'wrong key'; end if;
  return (select f.screenshot from feedback f where f.id = p_id);
end $$;

create or replace function public.feedback_mark(p_key text, p_id bigint, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from feedback_admin a where a.k = p_key) then raise exception 'wrong key'; end if;
  update feedback set status = p_status where id = p_id;
end $$;

grant execute on function public.feedback_list(text, text), public.feedback_shot(text, bigint), public.feedback_mark(text, bigint, text) to anon, authenticated;

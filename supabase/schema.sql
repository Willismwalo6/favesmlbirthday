-- Faves, My Love: private two-person space. Run once in Supabase > SQL Editor.
-- To start over: delete from public.fav_space;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.fav_space (
  id int primary key default 1 check (id = 1),          -- only ONE space can ever exist
  invite_code text not null,
  pin_hash text not null,
  failed int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.fav_members (
  id uuid primary key default gen_random_uuid(),
  space_id int not null default 1 references public.fav_space(id) on delete cascade,
  name text not null
);
create unique index if not exists fav_members_name on public.fav_members (lower(name));
create table if not exists public.fav_devices (
  token_hash text primary key,
  member_id uuid not null references public.fav_members(id) on delete cascade
);

-- RLS on with no policies: the tables are unreachable except through the functions below.
alter table public.fav_space enable row level security;
alter table public.fav_members enable row level security;
alter table public.fav_devices enable row level security;

-- Internal: verify the PIN, with lockout after every 5 wrong tries. Returns null when correct.
create or replace function public.fav_check_pin(p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare s fav_space; n int; until_ts timestamptz;
begin
  select * into s from fav_space where id = 1 for update;
  if not found then return json_build_object('ok', false, 'error', 'no_space'); end if;
  if s.locked_until > now() then
    return json_build_object('ok', false, 'error', 'locked',
      'retry_after', ceil(extract(epoch from s.locked_until - now())));
  end if;
  if crypt(coalesce(p_pin, ''), s.pin_hash) = s.pin_hash then
    update fav_space set failed = 0, locked_until = null where id = 1;
    return null;
  end if;
  n := s.failed + 1;
  if n % 5 = 0 then until_ts := now() + make_interval(mins => least(15 * (n / 5), 1440)); end if;
  update fav_space set failed = n, locked_until = until_ts where id = 1;
  return json_build_object('ok', false,
    'error', case when until_ts is null then 'wrong_pin' else 'locked' end,
    'tries_left', 5 - (n % 5),
    'retry_after', ceil(extract(epoch from until_ts - now())));
end $$;

-- Internal: link a new device to a member and describe the session.
create or replace function public.fav_session(p_member uuid, p_token text) returns json
language sql security definer set search_path = public, extensions as $$
  select json_build_object('ok', true, 'token', p_token, 'name', m.name, 'code', s.invite_code,
    'members', (select count(*) from fav_members))
  from fav_members m join fav_space s on s.id = m.space_id where m.id = p_member
$$;

create or replace function public.fav_new_device(p_member uuid) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare t text := encode(gen_random_bytes(32), 'hex');
begin
  insert into fav_devices values (encode(digest(t, 'sha256'), 'hex'), p_member);
  return fav_session(p_member, t);
end $$;

create or replace function public.space_status() returns json
language sql security definer set search_path = public as $$
  select json_build_object('exists', exists(select 1 from fav_space))
$$;

create or replace function public.create_space(p_name text, p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; code text := ''; b bytea; m uuid;
begin
  if p_pin !~ '^[0-9]{4}$' or length(trim(coalesce(p_name, ''))) not between 1 and 30 then
    return json_build_object('ok', false, 'error', 'invalid');
  end if;
  b := gen_random_bytes(12);
  for i in 0..11 loop code := code || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;
  insert into fav_space (id, invite_code, pin_hash)
    values (1, code, crypt(p_pin, gen_salt('bf', 10))) on conflict (id) do nothing;
  if not found then return json_build_object('ok', false, 'error', 'space_exists'); end if;
  insert into fav_members (name) values (trim(p_name)) returning id into m;
  return fav_new_device(m);
end $$;

create or replace function public.join_space(p_code text, p_name text, p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare s fav_space; bad json; m uuid; who text := trim(coalesce(p_name, ''));
begin
  select * into s from fav_space where id = 1 for update;
  if not found or s.invite_code <> upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) then
    return json_build_object('ok', false, 'error', 'bad_invite');
  end if;
  if length(who) not between 1 and 30 then return json_build_object('ok', false, 'error', 'invalid'); end if;
  bad := fav_check_pin(p_pin);
  if bad is not null then return bad; end if;
  select id into m from fav_members where lower(name) = lower(who);   -- returning partner, new device
  if m is null then
    if (select count(*) from fav_members) >= 2 then return json_build_object('ok', false, 'error', 'full'); end if;
    insert into fav_members (name) values (who) returning id into m;
  end if;
  return fav_new_device(m);
end $$;

create or replace function public.unlock_space(p_token text, p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare m uuid; bad json;
begin
  select member_id into m from fav_devices where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if m is null then return json_build_object('ok', false, 'error', 'unknown_device'); end if;
  bad := fav_check_pin(p_pin);
  if bad is not null then return bad; end if;
  return fav_session(m, p_token);
end $$;

revoke execute on function public.fav_check_pin(text), public.fav_session(uuid, text), public.fav_new_device(uuid)
  from public, anon, authenticated;
grant execute on function public.space_status(), public.create_space(text, text),
  public.join_space(text, text, text), public.unlock_space(text, text) to anon, authenticated;

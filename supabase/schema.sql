-- =====================================================================
-- Sebungkus — FULL SUPABASE SCHEMA
-- Paste into Supabase SQL Editor. Idempotent: safe to re-run.
-- =====================================================================

create extension if not exists pgcrypto;

-- Secret used for QR HMAC. GANTI dengan string acak milikmu sebelum pakai.
create or replace function public.qr_hmac_secret()
returns text language sql immutable as $$ select 'GANTI_DENGAN_STRING_RAHASIA_PANJANG_MU' $$;

-- =====================================================================
-- 1. TABLES
-- =====================================================================

create table if not exists organizers (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists meal_sessions (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references organizers(id) on delete cascade,
  title text not null,
  menu text,
  venue text,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  date text not null,
  time text not null,
  status text not null default 'scheduled',
  cutoff_minutes integer not null default 15,
  qr_quota integer not null default 0,
  qr_remaining integer not null default 0,
  qr_redeemed integer not null default 0,
  walkin_quota integer not null default 0,
  walkin_remaining integer not null default 0,
  walkin_served integer not null default 0,
  created_at timestamptz not null default now(),
  check (status in ('scheduled','confirmed_h1','live','closed'))
);

create table if not exists reservations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references meal_sessions(id) on delete cascade,
  ticket_code text not null,
  hmac_signature text not null,
  device_token_hash text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '1 day'),
  check (status in ('active','redeemed','expired_released'))
);

create index if not exists idx_meal_sessions_org on meal_sessions (organizer_id);
create index if not exists idx_meal_sessions_status_date on meal_sessions (status, date);
create index if not exists idx_res_session on reservations (session_id);
create index if not exists idx_res_ticket on reservations (ticket_code);
create index if not exists idx_res_device_session on reservations (device_token_hash, session_id);

-- =====================================================================
-- 2. AUTO-CREATE ORGANIZER ROW SAAT SIGNUP
-- =====================================================================
create or replace function public.handle_new_organizer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.organizers (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_organizer();

-- =====================================================================
-- 3. ROW LEVEL SECURITY
-- =====================================================================
alter table organizers enable row level security;
alter table meal_sessions enable row level security;
alter table reservations enable row level security;

drop policy if exists organizers_select_public on organizers;
create policy organizers_select_public on organizers for select to anon, authenticated using (true);

drop policy if exists organizers_write_self on organizers;
create policy organizers_write_self on organizers for all to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists meal_sessions_select_public on meal_sessions;
create policy meal_sessions_select_public on meal_sessions for select to anon, authenticated using (true);

drop policy if exists meal_sessions_insert_owner on meal_sessions;
create policy meal_sessions_insert_owner on meal_sessions for insert to authenticated
  with check (auth.uid() = organizer_id);

drop policy if exists meal_sessions_update_owner on meal_sessions;
create policy meal_sessions_update_owner on meal_sessions for update to authenticated
  using (auth.uid() = organizer_id) with check (auth.uid() = organizer_id);

drop policy if exists meal_sessions_delete_owner on meal_sessions;
create policy meal_sessions_delete_owner on meal_sessions for delete to authenticated
  using (auth.uid() = organizer_id);

-- Reservations: anon & authenticated bisa BACA (cek kupon sendiri), TIDAK bisa tulis.
drop policy if exists reservations_select on reservations;
create policy reservations_select on reservations for select to anon, authenticated using (true);

-- Guard: blokir perubahan langsung pada kolom stok kecuali lewat RPC.
create or replace function public.guard_quota_columns()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.rpc_guard', true),'') = '1' then return new; end if;
  if tg_op = 'UPDATE' and (
       new.qr_remaining is distinct from old.qr_remaining or
       new.qr_redeemed is distinct from old.qr_redeemed or
       new.walkin_remaining is distinct from old.walkin_remaining or
       new.walkin_served is distinct from old.walkin_served
     ) then
    raise exception 'Stok hanya bisa diubah lewat RPC Sebungkus';
  end if;
  return new;
end; $$;

drop trigger if exists guard_meal_session_quota on meal_sessions;
create trigger guard_meal_session_quota before update on meal_sessions
  for each row execute function public.guard_quota_columns();

-- =====================================================================
-- 4. RPC: AMBIL PORSI (anon, 1 perangkat per sesi, atomik)
-- =====================================================================
create or replace function public.claim_portion(
  p_session_id uuid,
  p_device_token_hash text
)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_qr_remaining int;
  v_status text;
  v_ticket_code text;
  v_sig text;
  v_exp timestamptz;
  v_exp_epoch bigint;
  v_id uuid;
begin
  perform set_config('app.rpc_guard','1',true);

  select qr_remaining, status into v_qr_remaining, v_status
  from meal_sessions where id = p_session_id for update;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if v_status not in ('live','confirmed_h1') then return json_build_object('error','Sesi belum dibuka.'); end if;
  if v_qr_remaining <= 0 then return json_build_object('error','Kuota QR habis.'); end if;

  if exists (select 1 from reservations
             where session_id = p_session_id and device_token_hash = p_device_token_hash and status = 'active') then
    return json_build_object('error','Kamu sudah mengambil porsi di sesi ini.');
  end if;

  update meal_sessions set qr_remaining = qr_remaining - 1
  where id = p_session_id and qr_remaining > 0;
  if not found then return json_build_object('error','Kuota habis saat proses.'); end if;

  v_exp := now() + interval '1 day';
  v_exp_epoch := extract(epoch from v_exp)::bigint;
  v_ticket_code := 'SBG-' || upper(encode(gen_random_bytes(4),'hex'));
  v_sig := encode(hmac(v_ticket_code || '.' || p_session_id::text || '.' || v_exp_epoch::text,
                       public.qr_hmac_secret(), 'sha256'),'hex');

  insert into reservations (session_id, ticket_code, hmac_signature, device_token_hash, status, expires_at)
  values (p_session_id, v_ticket_code, v_sig, p_device_token_hash, 'active', v_exp)
  returning id into v_id;

  return json_build_object('ok', true, 'ticket', json_build_object(
    'id', v_id,
    'code', v_ticket_code,
    'payload', v_ticket_code || '.' || p_session_id::text || '.' || v_exp_epoch::text || '.' || v_sig,
    'sessionId', p_session_id,
    'expiresAt', v_exp_epoch
  ));
end; $$;

-- =====================================================================
-- 5. RPC: REDEEM QR (hanya organizer pemilik sesi)
-- =====================================================================
create or replace function public.redeem_qr_ticket(
  p_ticket_code text,
  p_session_id uuid
)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_res reservations%rowtype;
begin
  perform set_config('app.rpc_guard','1',true);

  select organizer_id into v_owner from meal_sessions where id = p_session_id;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.uid() is null or auth.uid() <> v_owner then return json_build_object('error','Bukan sesi milikmu.'); end if;

  select * into v_res from reservations
  where ticket_code = upper(trim(p_ticket_code)) and session_id = p_session_id
  order by created_at desc limit 1 for update;

  if not found then return json_build_object('error','Kupon tidak ditemukan.'); end if;
  if v_res.status <> 'active' then return json_build_object('error','Kupon sudah dipakai.'); end if;
  if v_res.expires_at < now() then
    update reservations set status = 'expired_released' where id = v_res.id;
    return json_build_object('error','Kupon kedaluwarsa.');
  end if;

  update reservations set status = 'redeemed', redeemed_at = now() where id = v_res.id;
  update meal_sessions set qr_redeemed = qr_redeemed + 1 where id = p_session_id;
  return json_build_object('ok', true, 'ticket', json_build_object('id', v_res.id, 'sessionId', p_session_id));
end; $$;

-- =====================================================================
-- 6. RPC: WALK-IN +1 / -1 (hanya organizer pemilik)
-- =====================================================================
create or replace function public.record_walkin_claim(
  p_session_id uuid,
  p_delta integer
)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_remaining int;
begin
  perform set_config('app.rpc_guard','1',true);
  select organizer_id into v_owner from meal_sessions where id = p_session_id for update;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.uid() is null or auth.uid() <> v_owner then return json_build_object('error','Bukan sesi milikmu.'); end if;

  if p_delta = 1 then
    update meal_sessions set walkin_remaining = walkin_remaining - 1, walkin_served = walkin_served + 1
    where id = p_session_id and walkin_remaining > 0
    returning walkin_remaining into v_remaining;
    if not found then return json_build_object('error','Kuota walk-in habis.'); end if;
  else
    update meal_sessions set walkin_remaining = least(walkin_quota, walkin_remaining + 1),
      walkin_served = greatest(0, walkin_served - 1)
    where id = p_session_id returning walkin_remaining into v_remaining;
  end if;

  return json_build_object('ok', true, 'walkin_remaining', v_remaining);
end; $$;

-- =====================================================================
-- 7. RPC: RELEASE NO-SHOW (dipanggil organizer / cron)
-- =====================================================================
create or replace function public.release_expired_reservations(p_session_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_cutoff timestamptz;
  v_count int;
begin
  perform set_config('app.rpc_guard','1',true);
  select ((date || ' ' || time)::timestamp at time zone 'Asia/Jakarta') + cutoff_minutes * interval '1 minute'
  into v_cutoff from meal_sessions where id = p_session_id;
  if v_cutoff is null or now() <= v_cutoff then return 0; end if;

  update reservations set status = 'expired_released', redeemed_at = now()
  where session_id = p_session_id and status = 'active' and created_at < v_cutoff;
  get diagnostics v_count = row_count;

  if v_count > 0 then
    update meal_sessions set walkin_remaining = walkin_remaining + v_count
    where id = p_session_id;
  end if;
  return v_count;
end; $$;

-- =====================================================================
-- 8. REALTIME
-- =====================================================================
do $$ begin
  alter publication supabase_realtime add table meal_sessions;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table reservations;
exception when duplicate_object then null; end $$;

-- =====================================================================
-- 9. AUTO RELEASE NO-SHOW TIAP 5 MENIT (opsional, butuh pg_cron)
-- =====================================================================
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule(
    'sebungkus-release-no-show',
    '*/5 * * * *',
    $job$ select public.release_expired_reservations(id) from public.meal_sessions where status in ('live','closed'); $job$
  );
exception when others then
  raise notice 'pg_cron tidak tersedia, rilis no-show bisa dipicu tombol Rilis di aplikasi.';
end $$;

-- =====================================================================
-- 10. SEED: 3 titik komunitas (aman diulang)
--    JALANKAN SETELAH minimal 1 organizer signup lewat aplikasi.
-- =====================================================================
insert into organizers (id, name, address, lat, lng, verified)
select u.id, 'DKM Komunitas Bandung', 'Bandung', -6.9175, 107.6191, true
from auth.users u
where not exists (select 1 from organizers o where o.id = u.id)
limit 1
on conflict (id) do nothing;

insert into meal_sessions (organizer_id, title, menu, venue, address, lat, lng, date, time, status, cutoff_minutes, qr_quota, qr_remaining, walkin_quota, walkin_remaining)
select o.id, v.title, v.menu, v.venue, v.address, v.lat, v.lng,
       (current_date + v.d), v.time, v.st, 15, v.q, v.q, v.w, v.w
from organizers o
cross join (values
  ('Jumat Berkah Komunitas','Nasi padang, ayam goreng, lalapan','Masjid Raya Al-Falah','Jl. Cibadak No.45, Bandung',-6.9175::float8,107.6191::float8,0,'05:30','live',35,25),
  ('Jamah Subuh Keluarga','Nasi uduk, sayur lodeh, tempe orek','Masjid Al-Lathif','Jl. Cihampelas No.12, Bandung',-6.8956::float8,107.6043::float8,1,'07:00','confirmed_h1',20,20),
  ('Dapur Komunitas Pasir Kaliki','Soto ayam, keripik, es teh manis','Dapur Komunitas Pasir Kaliki','Jl. Raya Pasir Kaliki, Bandung',-6.9083::float8,107.5985::float8,2,'11:00','scheduled',15,25)
) as v(title,menu,venue,address,lat,lng,d,time,st,q,w)
where o.verified = true
  and not exists (select 1 from meal_sessions ms where ms.organizer_id = o.id and ms.title = v.title)
on conflict do nothing;

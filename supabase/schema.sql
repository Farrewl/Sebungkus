-- =====================================================================
-- Sebungkus — FULL SUPABASE SCHEMA
-- Paste into Supabase SQL Editor. Idempotent: safe to re-run.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Secret QR HMAC. GANTI string ini sebelum dipakai publik.
create or replace function public.qr_hmac_secret()
returns text language sql immutable
set search_path = public, extensions
as $$ select '8zhILpXwESsVT0QYbdkGQ3Rribyi8Zji3Qd2lr/ElQk=' $$;

-- Secret tidak boleh dibaca siapapun lewat SQL/RPC.
revoke all on function public.qr_hmac_secret() from public, anon, authenticated;

-- =====================================================================
-- 1. TABLES
-- =====================================================================

create table if not exists public.organizers (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.meal_sessions (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.organizers(id) on delete cascade,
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
  constraint meal_sessions_status_check check (status in ('scheduled','confirmed_h1','live','closed')),
  constraint meal_sessions_quota_check check (
    qr_quota >= 0 and walkin_quota >= 0
    and qr_remaining >= 0 and walkin_remaining >= 0
    and qr_redeemed >= 0 and walkin_served >= 0
    and qr_quota + walkin_quota > 0
  ),
  constraint meal_sessions_text_len check (
    char_length(title) between 1 and 120 and
    char_length(coalesce(menu,'')) <= 240 and
    char_length(coalesce(venue,'')) <= 120 and
    char_length(address) between 1 and 240
  )
);

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.meal_sessions(id) on delete cascade,
  ticket_code text not null,
  hmac_signature text not null,
  device_token_hash text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '1 day'),
  constraint reservations_status_check check (status in ('active','redeemed','expired_released'))
);

create index if not exists idx_meal_sessions_org on public.meal_sessions (organizer_id);
create index if not exists idx_meal_sessions_status_date on public.meal_sessions (status, date);
create index if not exists idx_res_session on public.reservations (session_id);
create index if not exists idx_res_ticket on public.reservations (ticket_code);
create index if not exists idx_res_device_session on public.reservations (device_token_hash, session_id);

-- Kunci keras: 1 perangkat maksimal 1 kupon aktif/terpakai per sesi (tahan race condition).
-- Catatan: bila ada data lama duplikat, bersihkan dulu sebelum indeks ini bisa dibuat.
create unique index if not exists reservations_one_claim_per_device_idx
  on public.reservations (session_id, device_token_hash)
  where status in ('active','redeemed');

-- =====================================================================
-- 2. AUTO-CREATE ORGANIZER ROW SAAT SIGNUP
-- =====================================================================
create or replace function public.handle_new_organizer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.organizers (id, name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name',''), split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_organizer();

-- Jaring pengaman untuk akun yang dibuat sebelum trigger terpasang.
create or replace function public.ensure_organizer_profile()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.organizers (id, name)
  select id, coalesce(nullif(raw_user_meta_data->>'name',''), split_part(email,'@',1))
  from auth.users where id = auth.uid()
  on conflict (id) do nothing;
end; $$;

revoke all on function public.ensure_organizer_profile() from public;
grant execute on function public.ensure_organizer_profile() to authenticated;

-- =====================================================================
-- 3. ROW LEVEL SECURITY
-- =====================================================================
alter table public.organizers enable row level security;
alter table public.meal_sessions enable row level security;
alter table public.reservations enable row level security;

drop policy if exists organizers_select_public on public.organizers;
create policy organizers_select_public on public.organizers for select to anon, authenticated using (true);

drop policy if exists organizers_write_self on public.organizers;
drop policy if exists organizers_insert_self on public.organizers;
drop policy if exists organizers_update_self on public.organizers;
drop policy if exists organizers_delete_self on public.organizers;
create policy organizers_insert_self on public.organizers for insert to authenticated
  with check (auth.uid() = id);
create policy organizers_update_self on public.organizers for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
create policy organizers_delete_self on public.organizers for delete to authenticated
  using (auth.uid() = id);

drop policy if exists meal_sessions_select_public on public.meal_sessions;
create policy meal_sessions_select_public on public.meal_sessions for select to anon, authenticated using (true);

drop policy if exists meal_sessions_insert_owner on public.meal_sessions;
create policy meal_sessions_insert_owner on public.meal_sessions for insert to authenticated
  with check (auth.uid() = organizer_id);

drop policy if exists meal_sessions_update_owner on public.meal_sessions;
create policy meal_sessions_update_owner on public.meal_sessions for update to authenticated
  using (auth.uid() = organizer_id) with check (auth.uid() = organizer_id);

drop policy if exists meal_sessions_delete_owner on public.meal_sessions;
create policy meal_sessions_delete_owner on public.meal_sessions for delete to authenticated
  using (auth.uid() = organizer_id);

-- Reservations: hanya organizer pemilik sesi yang boleh membaca.
-- device_token_hash dan hmac_signature tidak boleh bocor ke anon.
drop policy if exists reservations_select on public.reservations;
drop policy if exists reservations_owner_select on public.reservations;
create policy reservations_owner_select on public.reservations for select to authenticated
  using (exists (
    select 1 from public.meal_sessions ms
    where ms.id = session_id and ms.organizer_id = auth.uid()
  ));

-- Guard: blokir perubahan langsung kolom stok kecuali lewat RPC.
create or replace function public.guard_quota_columns()
returns trigger
language plpgsql
set search_path = public
as $$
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

drop trigger if exists guard_meal_session_quota on public.meal_sessions;
create trigger guard_meal_session_quota before update on public.meal_sessions
  for each row execute function public.guard_quota_columns();

-- =====================================================================
-- 4. RPC: AMBIL PORSI (anon, 1 perangkat per sesi, atomik)
-- =====================================================================
create or replace function public.claim_portion(
  p_session_id uuid,
  p_device_token_hash text
)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_qr_remaining int;
  v_status text;
  v_device text;
  v_ticket_code text;
  v_sig text;
  v_exp timestamptz;
  v_exp_epoch bigint;
  v_id uuid;
  v_try int := 0;
begin
  perform set_config('app.rpc_guard','1',true);

  v_device := nullif(trim(coalesce(p_device_token_hash,'')), '');
  if v_device is null or char_length(v_device) < 32 or char_length(v_device) > 128 then
    return json_build_object('error','Perangkat tidak dikenali.');
  end if;

  select qr_remaining, status into v_qr_remaining, v_status
  from public.meal_sessions where id = p_session_id for update;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if v_status not in ('live','confirmed_h1') then return json_build_object('error','Sesi belum dibuka.'); end if;
  if v_qr_remaining <= 0 then return json_build_object('error','Kuota QR sudah habis.'); end if;

  -- 1 perangkat = 1 kupon per sesi, termasuk setelah kupon di-scan (redeemed).
  if exists (select 1 from public.reservations
             where session_id = p_session_id and device_token_hash = v_device
               and status in ('active','redeemed')) then
    return json_build_object('error','Perangkat ini sudah menggunakan jatah 1 kupon untuk sesi ini.');
  end if;

  update public.meal_sessions set qr_remaining = qr_remaining - 1
  where id = p_session_id and qr_remaining > 0;
  if not found then return json_build_object('error','Kuota QR sudah habis.'); end if;

  v_exp := now() + interval '1 day';
  v_exp_epoch := extract(epoch from v_exp)::bigint;

  -- Ulangi bila kode kupon bentrok (tabrakan 4 byte sangat jarang tapi mungkin).
  loop
    v_try := v_try + 1;
    v_ticket_code := 'SBG-' || upper(encode(gen_random_bytes(4),'hex'));
    exit when not exists (select 1 from public.reservations where ticket_code = v_ticket_code);
    if v_try >= 5 then
      update public.meal_sessions set qr_remaining = qr_remaining + 1 where id = p_session_id;
      return json_build_object('error','Gagal membuat kode kupon. Coba lagi.');
    end if;
  end loop;

  v_sig := encode(hmac(v_ticket_code || '.' || p_session_id::text || '.' || v_exp_epoch::text,
                                  public.qr_hmac_secret(), 'sha256'),'hex');

  begin
    insert into public.reservations (session_id, ticket_code, hmac_signature, device_token_hash, status, expires_at)
    values (p_session_id, v_ticket_code, v_sig, v_device, 'active', v_exp)
    returning id into v_id;
  exception when unique_violation then
    -- Double-tap paralel dari perangkat yang sama: kembalikan kuota yang sudah dikurangi.
    update public.meal_sessions set qr_remaining = qr_remaining + 1 where id = p_session_id;
    return json_build_object('error','Perangkat ini sudah menggunakan jatah 1 kupon untuk sesi ini.');
  end;

  return json_build_object('ok', true, 'ticket', json_build_object(
    'id', v_id,
    'code', v_ticket_code,
    'payload', v_ticket_code || '.' || p_session_id::text || '.' || v_exp_epoch::text || '.' || v_sig,
    'sessionId', p_session_id,
    'expiresAt', v_exp_epoch
  ));
end; $$;

revoke all on function public.claim_portion(uuid, text) from public;
grant execute on function public.claim_portion(uuid, text) to anon, authenticated;

-- =====================================================================
-- 5. RPC: REDEEM QR (hanya organizer pemilik sesi)
--    p_ticket_code: kode saja (SBG-XXXX) ATAU payload QR penuh.
-- =====================================================================
create or replace function public.redeem_qr_ticket(
  p_ticket_code text,
  p_payload text default null
)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_owner uuid;
  v_res public.reservations%rowtype;
  v_code text;
  v_parts text[];
  v_epoch bigint;
  v_sig text;
begin
  perform set_config('app.rpc_guard','1',true);

  v_code := upper(trim(split_part(coalesce(p_ticket_code,''), '.', 1)));
  if v_code = '' then return json_build_object('error','Kode kupon kosong.'); end if;

  select * into v_res from public.reservations
  where ticket_code = v_code order by created_at desc limit 1 for update;
  if not found then return json_build_object('error','Kupon tidak ditemukan.'); end if;

  select organizer_id into v_owner from public.meal_sessions where id = v_res.session_id;
  if auth.uid() is null or auth.uid() <> v_owner then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;

  -- Validasi tanda tangan bila pemindai mengirim payload QR lengkap.
  if coalesce(p_payload,'') <> '' then
    v_parts := string_to_array(trim(p_payload), '.');
    if array_length(v_parts, 1) <> 4 then return json_build_object('error','Kupon tidak valid.'); end if;
    begin
      v_epoch := v_parts[3]::bigint;
    exception when others then
      return json_build_object('error','Kupon tidak valid.');
    end;
    v_sig := encode(hmac(v_parts[1] || '.' || v_parts[2] || '.' || v_parts[3],
                                    public.qr_hmac_secret(), 'sha256'),'hex');
    if v_sig <> v_parts[4] then return json_build_object('error','Kupon tidak valid.'); end if;
  end if;

  if v_res.status = 'redeemed' then return json_build_object('error','Kupon sudah dipakai.'); end if;
  if v_res.status = 'expired_released' then return json_build_object('error','Kupon kedaluwarsa.'); end if;
  if v_res.expires_at < now() then
    update public.reservations set status = 'expired_released' where id = v_res.id;
    return json_build_object('error','Kupon kedaluwarsa.');
  end if;

  update public.reservations set status = 'redeemed', redeemed_at = now() where id = v_res.id;
  update public.meal_sessions set qr_redeemed = qr_redeemed + 1 where id = v_res.session_id;
  return json_build_object('ok', true, 'ticket', json_build_object('id', v_res.id, 'sessionId', v_res.session_id));
end; $$;

revoke all on function public.redeem_qr_ticket(text, text) from public;
grant execute on function public.redeem_qr_ticket(text, text) to authenticated;

-- =====================================================================
-- 6. RPC: WALK-IN +1 / -1 (hanya organizer pemilik)
-- =====================================================================
create or replace function public.record_walkin_claim(
  p_session_id uuid,
  p_delta integer
)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_owner uuid;
  v_remaining int;
begin
  perform set_config('app.rpc_guard','1',true);
  if p_delta not in (-1, 1) then return json_build_object('error','Delta tidak valid.'); end if;
  select organizer_id into v_owner from public.meal_sessions where id = p_session_id for update;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.uid() is null or auth.uid() <> v_owner then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;

  if p_delta > 0 then
    update public.meal_sessions set walkin_remaining = walkin_remaining - 1, walkin_served = walkin_served + 1
    where id = p_session_id and walkin_remaining > 0
    returning walkin_remaining into v_remaining;
    if not found then return json_build_object('error','Kuota walk-in habis.'); end if;
  else
    update public.meal_sessions set walkin_remaining = walkin_remaining + 1,
      walkin_served = greatest(0, walkin_served - 1)
    where id = p_session_id and walkin_served > 0
    returning walkin_remaining into v_remaining;
    if not found then return json_build_object('error','Belum ada walk-in untuk dibatalkan.'); end if;
  end if;

  return json_build_object('ok', true, 'walkin_remaining', v_remaining);
end; $$;

revoke all on function public.record_walkin_claim(uuid, integer) from public;
grant execute on function public.record_walkin_claim(uuid, integer) to authenticated;

-- =====================================================================
-- 7. RPC: RELEASE NO-SHOW (organizer atau pg_cron)
--    Slot kupon yang tidak diambil pindah ke walk-in.
-- =====================================================================
create or replace function public.release_expired_reservations(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_owner uuid;
  v_cutoff timestamptz;
  v_count int;
begin
  perform set_config('app.rpc_guard','1',true);

  select organizer_id,
         ((date || ' ' || time)::timestamp at time zone 'Asia/Jakarta') + cutoff_minutes * interval '1 minute'
  into v_owner, v_cutoff
  from public.meal_sessions where id = p_session_id;
  if v_cutoff is null then return 0; end if;

  -- Owner (lewat aplikasi) atau pemanggil SQL langsung tanpa JWT (pg_cron).
  if auth.role() is not null and (auth.uid() is null or auth.uid() is distinct from v_owner) then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;
  if now() <= v_cutoff then return 0; end if;

  update public.reservations set status = 'expired_released'
  where session_id = p_session_id and status = 'active'
    and (expires_at < now() or created_at < v_cutoff);
  get diagnostics v_count = row_count;

  if v_count > 0 then
    update public.meal_sessions set walkin_remaining = walkin_remaining + v_count
    where id = p_session_id;
  end if;
  return v_count;
end; $$;

revoke all on function public.release_expired_reservations(uuid) from public;
grant execute on function public.release_expired_reservations(uuid) to authenticated;

-- =====================================================================
-- 7b. RPC: STATUS KUPON MILIK PERANGKAT INI (anon)
--     Dipakai untuk menandai kupon hangus setelah di-scan atau sesi tutup.
--     Hanya mengembalikan kupon milik device hash yang dikirim.
-- =====================================================================
create or replace function public.device_tickets(p_device_token_hash text)
returns json
language sql
security definer
set search_path = public
as $$
  select coalesce(
    json_agg(json_build_object(
      'code', r.ticket_code,
      'status', r.status,
      'expires_at', extract(epoch from r.expires_at)::bigint,
      'session_status', ms.status
    )),
    '[]'::json
  )
  from public.reservations r
  join public.meal_sessions ms on ms.id = r.session_id
  where r.device_token_hash = nullif(trim(coalesce(p_device_token_hash,'')), '');
$$;

revoke all on function public.device_tickets(text) from public;
grant execute on function public.device_tickets(text) to anon, authenticated;

-- =====================================================================
-- 8. REALTIME
-- =====================================================================
do $$ begin
  alter publication supabase_realtime add table public.meal_sessions;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- =====================================================================
-- 9. AUTO RELEASE NO-SHOW TIAP 5 MENIT (opsional, butuh pg_cron)
-- =====================================================================
do $$
begin
  begin
    create extension if not exists pg_cron;
    perform cron.unschedule('sebungkus-release-no-show');
  exception when others then null;
  end;
  begin
    perform cron.schedule(
      'sebungkus-release-no-show',
      '*/5 * * * *',
      $job$ select public.release_expired_reservations(id) from public.meal_sessions where status in ('live','closed'); $job$
    );
  exception when others then
    raise notice 'pg_cron tidak tersedia, rilis no-show bisa dipicu tombol Rilis di aplikasi.';
  end;
end $$;

-- =====================================================================
-- 10. SEED: 3 titik komunitas (aman diulang)
--     Butuh minimal 1 organizer di tabel organizers.
-- =====================================================================
update public.organizers set verified = true
where id = (select id from auth.users order by created_at limit 1);

insert into public.meal_sessions (organizer_id, title, menu, venue, address, lat, lng, date, time, status, cutoff_minutes, qr_quota, qr_remaining, walkin_quota, walkin_remaining)
select o.id, v.title, v.menu, v.venue, v.address, v.lat, v.lng,
       to_char((current_date + v.d)::date, 'YYYY-MM-DD'), v.time, v.st, 15, v.q, v.q, v.w, v.w
from public.organizers o
cross join (values
  ('Jumat Berkah Komunitas','Nasi padang, ayam goreng, lalapan','Masjid Raya Al-Falah','Jl. Cibadak No.45, Bandung',-6.9175::float8,107.6191::float8,0,'05:30','live',35,25),
  ('Jamah Subuh Keluarga','Nasi uduk, sayur lodeh, tempe orek','Masjid Al-Lathif','Jl. Cihampelas No.12, Bandung',-6.8956::float8,107.6043::float8,1,'07:00','confirmed_h1',20,20),
  ('Dapur Komunitas Pasir Kaliki','Soto ayam, keripik, es teh manis','Dapur Komunitas Pasir Kaliki','Jl. Raya Pasir Kaliki, Bandung',-6.9083::float8,107.5985::float8,2,'11:00','scheduled',15,25)
) as v(title,menu,venue,address,lat,lng,d,time,st,q,w)
where o.verified = true
  and not exists (select 1 from public.meal_sessions ms where ms.organizer_id = o.id and ms.title = v.title)
on conflict do nothing;

-- =====================================================================
-- 7c. RPC: UPDATE STATUS SESI (organizer)
-- =====================================================================
create or replace function public.update_session_status(p_session_id uuid, p_status text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare v_owner uuid; begin
  select organizer_id into v_owner from public.meal_sessions where id = p_session_id;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.uid() is null or auth.uid() <> v_owner then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;
  if p_status not in ('scheduled','confirmed_h1','live','closed') then return json_build_object('error','Status tidak valid.'); end if;
  if p_status = 'closed' then perform public.release_expired_reservations(p_session_id); end if;
  update public.meal_sessions set status = p_status where id = p_session_id;
  return json_build_object('ok', true);
end; $$;
revoke all on function public.update_session_status(uuid, text) from public;
grant execute on function public.update_session_status(uuid, text) to authenticated;

-- Idempotent constraints update
alter table public.organizers drop constraint if exists organizers_name_len;
alter table public.organizers add constraint organizers_name_len check (char_length(name) between 1 and 80);
alter table public.meal_sessions drop constraint if exists meal_sessions_quota_check;
alter table public.meal_sessions add constraint meal_sessions_quota_check check (qr_quota >= 0 and walkin_quota >= 0 and qr_remaining >= 0 and walkin_remaining >= 0 and qr_redeemed >= 0 and walkin_served >= 0 and qr_quota + walkin_quota > 0);
alter table public.meal_sessions drop constraint if exists meal_sessions_text_len;
alter table public.meal_sessions add constraint meal_sessions_text_len check (char_length(title) between 1 and 120 and char_length(coalesce(menu,'')) <= 240 and char_length(coalesce(venue,'')) <= 120 and char_length(address) between 1 and 240);

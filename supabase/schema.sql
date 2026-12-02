-- =====================================================================
-- Sebungkus — FULL SUPABASE SCHEMA
-- Paste into Supabase SQL Editor. Idempotent: safe to re-run.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;


-- Keamanan Secret: Menggunakan tabel private, tidak di-expose ke anon/auth via policy.
create table if not exists public.app_secrets (key text primary key, value text not null);
insert into public.app_secrets (key, value) values ('qr_hmac_secret', '8zhILpXwESsVT0QYbdkGQ3Rribyi8Zji3Qd2lr/ElQk=') on conflict do nothing;
-- Keamanan Secret: Menggunakan tabel private, tidak di-expose ke anon/auth via policy.
create or replace function public.qr_hmac_secret()
returns text language sql security definer set search_path = public
as $$ select value from public.app_secrets where key = 'qr_hmac_secret' $$;
revoke all on function public.qr_hmac_secret() from public, anon, authenticated;

-- Server Time RPC
create or replace function public.server_time() returns timestamptz language sql as $$ select now() $$;
grant execute on function public.server_time() to anon, authenticated;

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

-- Tambahan kolom Sesi Selesai
alter table public.meal_sessions add column if not exists ends_at timestamptz;
alter table public.meal_sessions add column if not exists closed_at timestamptz;
alter table public.meal_sessions add column if not exists closed_reason text;
alter table public.meal_sessions drop constraint if exists meal_sessions_closed_reason_check;
alter table public.meal_sessions add constraint meal_sessions_closed_reason_check
  check (closed_reason is null or closed_reason in ('auto_timeout','manual','legacy'));

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.meal_sessions(id) on delete cascade,
  ticket_code text not null,
  hmac_signature text not null,
  device_token_hash text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  redeemed_at timestamptz, voided_at timestamptz,
  expires_at timestamptz not null default (now() + interval '1 day'),
  constraint reservations_status_check check (status in ('active','redeemed','expired_released','voided'))
);

-- Migrasi tabel reservations yang sudah ada (create table if not exists tidak mengubah constraint lama).
alter table public.reservations add column if not exists voided_at timestamptz;
alter table public.reservations drop constraint if exists reservations_status_check;
alter table public.reservations add constraint reservations_status_check
  check (status in ('active','redeemed','expired_released','voided'));

create index if not exists idx_meal_sessions_org on public.meal_sessions (organizer_id);
create index if not exists idx_meal_sessions_status_date on public.meal_sessions (status, date);
create index if not exists idx_res_session on public.reservations (session_id);
create index if not exists idx_res_ticket on public.reservations (ticket_code);
create index if not exists idx_res_device_session on public.reservations (device_token_hash, session_id);

-- Kunci keras: 1 perangkat maksimal 1 kupon aktif/terpakai per sesi (tahan race condition).
-- Catatan: bila ada data lama duplikat, bersihkan dulu sebelum indeks ini bisa dibuat.
drop index if exists public.reservations_one_claim_per_device_idx;
create unique index reservations_one_claim_per_device_idx
  on public.reservations (session_id, device_token_hash)
  where status in ('active','redeemed','voided');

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


-- Audit Sesi
create table if not exists public.session_audit (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.meal_sessions(id) on delete cascade,
  actor uuid references auth.users(id),
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
alter table public.session_audit enable row level security;
drop policy if exists session_audit_owner_select on public.session_audit;
create policy session_audit_owner_select on public.session_audit for select to authenticated
  using (exists (select 1 from public.meal_sessions where id = session_id and organizer_id = auth.uid()));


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

-- Guard: blokir perubahan langsung kolom stok/kolom sensitif kecuali lewat RPC.
create or replace function public.guard_quota_columns()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_is_rpc boolean;
begin
  v_is_rpc := coalesce(current_setting('app.rpc_guard', true),'') = '1';
  if v_is_rpc then return new; end if;
  if tg_op = 'UPDATE' and (
       new.qr_remaining is distinct from old.qr_remaining or
       new.qr_redeemed is distinct from old.qr_redeemed or
       new.walkin_remaining is distinct from old.walkin_remaining or
       new.walkin_served is distinct from old.walkin_served or
       new.status is distinct from old.status or
       new.ends_at is distinct from old.ends_at or
       new.closed_at is distinct from old.closed_at or
       new.closed_reason is distinct from old.closed_reason or
       new.date is distinct from old.date or
       new.time is distinct from old.time
     ) then
    raise exception 'Sistem: kolom ini hanya boleh diubah lewat RPC Sebungkus';
  end if;
  return new;
end; $$;

drop trigger if exists guard_meal_session_quota on public.meal_sessions;
create trigger guard_meal_session_quota before update on public.meal_sessions
  for each row execute function public.guard_quota_columns();

-- =====================================================================
-- 3b. VALIDASI WAKTU SESI (INSERT/UPDATE)
-- =====================================================================
create or replace function public.validate_meal_session_times()
returns trigger language plpgsql set search_path = public as $$
declare v_starts timestamptz;
begin
  -- Insert langsung dari klien harus bersih dan selalu mulai dari status 'scheduled'.
  if tg_op = 'INSERT' and coalesce(current_setting('app.rpc_guard', true),'') <> '1' then
    if new.status is distinct from 'scheduled' then raise exception 'Sesi baru harus berstatus scheduled.'; end if;
    if new.qr_remaining is distinct from new.qr_quota or new.walkin_remaining is distinct from new.walkin_quota then
      raise exception 'Kuota awal tidak konsisten.';
    end if;
    if new.closed_at is not null or new.closed_reason is not null then
      raise exception 'Kolom penutupan tidak boleh diisi saat membuat sesi.';
    end if;
  end if;
  v_starts := (new.date || ' ' || new.time)::timestamp at time zone 'Asia/Jakarta';
  if new.ends_at is not null then
    if new.ends_at <= v_starts then raise exception 'Waktu selesai harus setelah waktu mulai.'; end if;
    if new.ends_at > v_starts + interval '12 hours' then raise exception 'Durasi sesi maksimal 12 jam.'; end if;
  end if;
  return new;
end; $$;
drop trigger if exists validate_meal_session_times_trigger on public.meal_sessions;
create trigger validate_meal_session_times_trigger before insert or update on public.meal_sessions
  for each row execute function public.validate_meal_session_times();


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
  v_ends timestamptz;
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

  select qr_remaining, status, ends_at into v_qr_remaining, v_status, v_ends
  from public.meal_sessions where id = p_session_id for update;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if v_status not in ('live','confirmed_h1') then return json_build_object('error','Sesi belum dibuka.'); end if;
  -- Cek waktu sesi selesai (server time, bukan jam perangkat).
  if v_ends is not null and now() >= v_ends then
    return json_build_object('error','SESSION_ENDED'); end if;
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

  -- Kupon tidak boleh hidup melewati akhir sesi.
  v_exp := least(now() + interval '1 day', coalesce(v_ends, now() + interval '1 day'));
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
    'expiresAt', v_exp_epoch,
    'endsAt', extract(epoch from v_ends)::bigint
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
  if not found then return json_build_object('error','TICKET_INVALID'); end if;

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

  -- Guard waktu sesi: server yang menentukan, bukan jam perangkat.
  if exists (
    select 1 from public.meal_sessions ms
    where ms.id = v_res.session_id
      and (ms.status = 'closed' or (ms.ends_at is not null and now() >= ms.ends_at))
  ) then
    return json_build_object('error','SESSION_ENDED');
  end if;

  if v_res.status = 'redeemed' then return json_build_object('error','ALREADY_USED'); end if;
  if v_res.status = 'voided' or v_res.voided_at is not null then return json_build_object('error','TICKET_INVALID'); end if;
  if v_res.status = 'expired_released' then return json_build_object('error','TICKET_INVALID'); end if;
  if v_res.expires_at < now() then
    update public.reservations set status = 'expired_released' where id = v_res.id;
    return json_build_object('error','TICKET_INVALID');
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
  -- Walk-in tidak bisa dicatat setelah sesi selesai/ditutup.
  if exists (
    select 1 from public.meal_sessions ms
    where ms.id = p_session_id
      and (ms.status = 'closed' or (ms.ends_at is not null and now() >= ms.ends_at))
  ) then
    return json_build_object('error','SESSION_ENDED');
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
  if v_cutoff is not null and now() > v_cutoff then
    -- Skip jika sesi sudah ditutup (closed).
    if exists (select 1 from public.meal_sessions where id = p_session_id and status = 'closed') then
      return 0;
    end if;
  end if;

  update public.reservations set status = 'expired_released'
  where session_id = p_session_id and status = 'active'
    and (expires_at < now() or created_at < v_cutoff)
    and not exists (select 1 from public.meal_sessions where id = session_id and status = 'closed');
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
      'session_status', ms.status,
      'ends_at', extract(epoch from ms.ends_at)::bigint,
      'voided', (r.status = 'voided' or r.voided_at is not null)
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
  create extension if not exists pg_cron;
exception when others then
  raise notice 'pg_cron tidak tersedia; penutupan otomatis mengandalkan cron eksternal atau tombol Tutup.';
end $$;

do $$
begin
  perform cron.unschedule('sebungkus-release-no-show');
exception when others then null;
end $$;

do $$
begin
  perform cron.schedule(
    'sebungkus-release-no-show',
    '*/5 * * * *',
    $job$ select public.release_expired_reservations(id) from public.meal_sessions where status = 'live'; $job$
  );
exception when others then
  raise notice 'Job rilis no-show tidak terjadwal.';
end $$;

do $$
begin
  perform cron.unschedule('sebungkus-close-sessions');
exception when others then null;
end $$;

do $$
begin
  perform cron.schedule(
    'sebungkus-close-sessions',
    '*/1 * * * *',
    $job$ select public.close_expired_sessions(); $job$
  );
exception when others then
  raise notice 'Job tutup sesi tidak terjadwal.';
end $$;

-- =====================================================================
-- 10. SEED: 3 titik komunitas (aman diulang)
--     Butuh minimal 1 organizer di tabel organizers.
-- =====================================================================


select set_config('app.rpc_guard','1',true);

update public.organizers set verified = true
where id = (select id from auth.users order by created_at limit 1);

insert into public.meal_sessions (organizer_id, title, menu, venue, address, lat, lng, date, time, status, cutoff_minutes, qr_quota, qr_remaining, walkin_quota, walkin_remaining, ends_at)
select o.id, v.title, v.menu, v.venue, v.address, v.lat, v.lng,
       to_char((current_date + v.d)::date, 'YYYY-MM-DD'), v.time, v.st, 15, v.q, v.q, v.w, v.w,
       (to_char((current_date + v.d)::date, 'YYYY-MM-DD') || ' ' || v.time)::timestamp at time zone 'Asia/Jakarta' + interval '2 hours'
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
-- 7h. HELPER: RECAP SESI (untuk close_session_internal)
-- =====================================================================
create or replace function public.recap_session(p_session_id uuid)
returns json language sql security definer set search_path = public as $$
select json_build_object(
  'total', qr_quota + walkin_quota,
  'qr_claimed', greatest(0, qr_quota - qr_remaining),
  'qr_redeemed', qr_redeemed,
  'voided', coalesce((select count(*) from public.reservations where session_id = p_session_id and status = 'voided'), 0),
  'walkin_served', walkin_served,
  'closed_at', closed_at,
  'closed_reason', closed_reason
) from public.meal_sessions where id = p_session_id;
$$;

-- =====================================================================
-- 7d. RPC: CLOSE SESSION INTERNAL (hanya dipanggil dari cron/other RPC)
-- =====================================================================
create or replace function public.close_session_internal(p_session_id uuid, p_reason text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_owner uuid;
  v_count int;
  v_res_count int;
begin
  -- Lock baris sesi
  select organizer_id into v_owner from public.meal_sessions where id = p_session_id for update;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.role() is not null and auth.uid() is distinct from v_owner then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;
  -- Idempoten: kalau sudah closed, return recap tanpa efek.
  if exists (select 1 from public.meal_sessions where id = p_session_id and status = 'closed') then
    return public.recap_session(p_session_id);
  end if;
  -- 1. Reservasi 'active' menjadi 'voided' + voided_at.
  update public.reservations set status = 'voided', voided_at = now()
  where session_id = p_session_id and status = 'active';
  -- 2. Reservasi 'redeemed' diberi voided_at (tetap jangan ubah status, tetap redeemed).
  update public.reservations set voided_at = now()
  where session_id = p_session_id and status = 'redeemed';
  -- 3. Sesi status closed, closed_at, closed_reason.
  update public.meal_sessions set status = 'closed', closed_at = now(), closed_reason = p_reason where id = p_session_id;
  -- Catat audit
  insert into public.session_audit (session_id, actor, action, detail)
  values (p_session_id, auth.uid(), 'close_' || p_reason, jsonb_build_object('ended_at', now()::text));
  -- Return recap.
  return public.recap_session(p_session_id);
end; $$;

-- =====================================================================
-- 7e. RPC: CLOSE EXPIRED SESSIONS (pg_cron)
-- =====================================================================
create or replace function public.close_expired_sessions()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  v_session record;
  v_result json;
  v_total int := 0;
begin
  -- Loop semua sesi non-closed dengan ends_at <= now(), pakai skip locked agar dua eksekusi cron tidak bentrok.
  for v_session in
    select id from public.meal_sessions
    where status != 'closed' and ends_at is not null and now() >= ends_at
    for update skip locked
  loop
    v_result := public.close_session_internal(v_session.id, 'auto_timeout');
    v_total := v_total + 1;
  end loop;
  return v_total;
end; $$;

-- =====================================================================
-- 7f. RPC: CLOSE SESSION NOW (manual, hanya pemilik)
-- =====================================================================
create or replace function public.close_session_now(p_session_id uuid)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare v_owner uuid; begin
  select organizer_id into v_owner from public.meal_sessions where id = p_session_id;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.uid() is null or auth.uid() <> v_owner then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;
  -- Jika sesi sudah closed, return idempoten.
  if exists (select 1 from public.meal_sessions where id = p_session_id and status = 'closed') then
    return public.recap_session(p_session_id);
  end if;
  return public.close_session_internal(p_session_id, 'manual');
end; $$;

-- =====================================================================
-- 7g. RPC: EXTEND SESSION (hanya pemilik, hanya jika belum closed dan belum lewat ends_at)
-- =====================================================================
create or replace function public.extend_session(p_session_id uuid, p_minutes integer)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_owner uuid;
  v_session public.meal_sessions%rowtype;
  v_starts_at timestamptz;
  v_new_ends timestamptz;
begin
  select organizer_id into v_owner from public.meal_sessions where id = p_session_id;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.uid() is null or auth.uid() <> v_owner then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;
  if p_minutes not in (15, 30, 60) then
    return json_build_object('error','Durasi ekstensi tidak valid. Pilih 15, 30, atau 60 menit.');
  end if;
  select * into v_session from public.meal_sessions where id = p_session_id for update;
  if v_session.status = 'closed' then
    return json_build_object('error','Sesi sudah ditutup, tidak bisa diperpanjang.');
  end if;
  if v_session.ends_at is not null and now() >= v_session.ends_at then
    return json_build_object('error','Sesi sudah lewat waktu selesai, tidak bisa diperpanjang.');
  end if;
  v_starts_at := (v_session.date || ' ' || v_session.time)::timestamp at time zone 'Asia/Jakarta';
  if v_session.ends_at is not null and v_session.ends_at < v_starts_at + interval '12 hours' then
    v_new_ends := least(v_session.ends_at + interval '1 minute' * p_minutes, v_starts_at + interval '12 hours');
    update public.meal_sessions set ends_at = v_new_ends where id = p_session_id;
    insert into public.session_audit (session_id, actor, action, detail)
    values (p_session_id, auth.uid(), 'extend', jsonb_build_object('minutes', p_minutes, 'new_ends_at', v_new_ends::text));
    return json_build_object('ok', true, 'new_ends_at', extract(epoch from v_new_ends)::bigint);
  else
    return json_build_object('error','Tidak bisa memperpanjang: total durasi sudah mencapai batas 12 jam dari waktu mulai.');
  end if;
end; $$;

-- =====================================================================
-- 7i. RPC: CREATE SESSION (validasi ends_at di server)
-- =====================================================================
create or replace function public.create_session(
  p_title text,
  p_menu text,
  p_venue text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_date text,
  p_time text,
  p_ends_at timestamptz,
  p_qr_quota integer,
  p_total_portions integer,
  p_cutoff_minutes integer default 15
)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_owner uuid := auth.uid();
  v_walkin int;
  v_starts timestamptz;
  v_id uuid;
begin
  perform set_config('app.rpc_guard','1',true);
  if v_owner is null then return json_build_object('error','LOGIN_REQUIRED'); end if;
  if p_ends_at is null then return json_build_object('error','Waktu selesai wajib diisi.'); end if;

  v_starts := (p_date || ' ' || p_time)::timestamp at time zone 'Asia/Jakarta';
  if p_ends_at <= v_starts then return json_build_object('error','Waktu selesai harus setelah waktu mulai.'); end if;
  if p_ends_at > v_starts + interval '12 hours' then return json_build_object('error','Durasi sesi maksimal 12 jam.'); end if;
  if p_ends_at <= now() then return json_build_object('error','Waktu selesai sudah lewat. Periksa jam perangkat atau pilih waktu lain.'); end if;
  if p_qr_quota is null or p_qr_quota < 0 or p_total_portions is null or p_total_portions < 1
     or p_qr_quota > p_total_portions then
    return json_build_object('error','Kuota QR harus antara 0 dan total porsi.');
  end if;

  v_walkin := greatest(0, p_total_portions - p_qr_quota);

  insert into public.meal_sessions (
    organizer_id, title, menu, venue, address, lat, lng, date, time,
    qr_quota, qr_remaining, walkin_quota, walkin_remaining, cutoff_minutes, ends_at
  ) values (
    v_owner, btrim(p_title), btrim(coalesce(p_menu,'')), btrim(coalesce(p_venue,'')), btrim(p_address),
    p_lat, p_lng, p_date, p_time,
    p_qr_quota, p_qr_quota, v_walkin, v_walkin, coalesce(p_cutoff_minutes, 15), p_ends_at
  ) returning id into v_id;

  insert into public.session_audit (session_id, actor, action, detail)
  values (v_id, v_owner, 'create', jsonb_build_object('ends_at', p_ends_at::text));

  return json_build_object('ok', true, 'id', v_id);
end; $$;

revoke all on function public.create_session(text, text, text, text, double precision, double precision, text, text, timestamptz, integer, integer, integer) from public, anon;
grant execute on function public.create_session(text, text, text, text, double precision, double precision, text, text, timestamptz, integer, integer, integer) to authenticated;

-- =====================================================================
-- 7c. RPC: UPDATE STATUS SESI (organizer)
-- =====================================================================
create or replace function public.update_session_status(p_session_id uuid, p_status text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_owner uuid;
  v_cur text;
  v_ends timestamptz;
begin
  select organizer_id, status, ends_at into v_owner, v_cur, v_ends
  from public.meal_sessions where id = p_session_id for update;
  if not found then return json_build_object('error','Sesi tidak ditemukan.'); end if;
  if auth.uid() is null or auth.uid() <> v_owner then
    raise exception 'Akses ditolak: jadwal ini milik penyelenggara lain';
  end if;
  if p_status not in ('scheduled','confirmed_h1','live','closed') then
    return json_build_object('error','Status tidak valid.');
  end if;
  if v_cur = 'closed' then return json_build_object('error','Sesi sudah ditutup dan bersifat final.'); end if;
  if v_ends is not null and now() >= v_ends and p_status <> 'closed' then
    return json_build_object('error','SESSION_ENDED');
  end if;
  if p_status = 'closed' then
    perform set_config('app.rpc_guard','1',true);
    if exists (select 1 from public.meal_sessions where id = p_session_id and ends_at is not null and now() >= ends_at) then
      return public.close_session_internal(p_session_id, 'auto_timeout');
    else
      return public.close_session_internal(p_session_id, 'manual');
    end if;
  end if;
  if not (
       (v_cur = 'scheduled' and p_status in ('confirmed_h1','live'))
    or (v_cur = 'confirmed_h1' and p_status in ('live','scheduled'))
    or (v_cur = 'live' and p_status in ('scheduled','confirmed_h1'))
  ) then
    return json_build_object('error','Urutan status tidak sah.');
  end if;
  perform set_config('app.rpc_guard','1',true);
  update public.meal_sessions set status = p_status where id = p_session_id;
  return json_build_object('ok', true);
end; $$;
revoke all on function public.update_session_status(uuid, text) from public;
grant execute on function public.update_session_status(uuid, text) to authenticated;

-- =====================================================================
-- 7j. HAK AKSES FUNGSI BARU
-- =====================================================================
revoke all on function public.recap_session(uuid) from public, anon, authenticated;
revoke all on function public.close_session_internal(uuid, text) from public, anon, authenticated;
revoke all on function public.close_expired_sessions() from public, anon, authenticated;
revoke all on function public.close_session_now(uuid) from public, anon;
grant execute on function public.close_session_now(uuid) to authenticated;
revoke all on function public.extend_session(uuid, integer) from public, anon;
grant execute on function public.extend_session(uuid, integer) to authenticated;

-- Idempotent constraints update
alter table public.organizers drop constraint if exists organizers_name_len;
alter table public.organizers add constraint organizers_name_len check (char_length(name) between 1 and 80);
alter table public.meal_sessions drop constraint if exists meal_sessions_quota_check;
alter table public.meal_sessions add constraint meal_sessions_quota_check check (qr_quota >= 0 and walkin_quota >= 0 and qr_remaining >= 0 and walkin_remaining >= 0 and qr_redeemed >= 0 and walkin_served >= 0 and qr_quota + walkin_quota > 0);
alter table public.meal_sessions drop constraint if exists meal_sessions_text_len;
alter table public.meal_sessions add constraint meal_sessions_text_len check (char_length(title) between 1 and 120 and char_length(coalesce(menu,'')) <= 240 and char_length(coalesce(venue,'')) <= 120 and char_length(address) between 1 and 240);

-- Backfill ends_at untuk sesi lama + 3 jam WIB (hanya baris yang masih null)
update public.meal_sessions set ends_at = (date || ' ' || time)::timestamp at time zone 'Asia/Jakarta' + interval '3 hours'
where ends_at is null;
alter table public.meal_sessions alter column ends_at set not null;

-- RPC tipis untuk klien: menutup sesi kedaluwarsa lewat jalur yang sama dengan cron.
-- Aman untuk anon karena hanya menjalankan aturan deterministik (ends_at <= now()).
revoke all on function public.close_expired_sessions() from public, anon, authenticated;

create or replace function public.sweep_expired_sessions()
returns integer language plpgsql security definer set search_path = public, extensions as $$
begin
  return public.close_expired_sessions();
end; $$;

revoke all on function public.sweep_expired_sessions() from public, anon, authenticated;
grant execute on function public.sweep_expired_sessions() to anon, authenticated;

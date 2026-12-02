-- =====================================================================
-- Sebungkus — SMOKE TEST WAKTU SELESAI SESI
-- Jalankan di Supabase SQL Editor. Semua perubahan di-rollback.
-- Catatan: di SQL Editor auth.uid() = null, jadi jalur "hanya pemilik"
-- (close_session_now, extend_session, redeem, walkin) tidak bisa diuji
-- di sini; uji lewat aplikasi atau curl dengan JWT organizer.
-- =====================================================================
begin;

do $$
declare
  v_org uuid;
  v_id uuid;
  v_res json;
  v_ticket text;
  v_recap1 json;
  v_recap2 json;
  v_dev text := md5(random()::text) || md5(random()::text); -- 64 char
begin
  select id into v_org from public.organizers limit 1;
  if v_org is null then
    raise notice 'SKIP: belum ada organizer.';
    return;
  end if;

  perform set_config('app.rpc_guard', '1', true);
  insert into public.meal_sessions (
    organizer_id, title, menu, venue, address, lat, lng, date, time, status,
    qr_quota, qr_remaining, walkin_quota, walkin_remaining, ends_at
  ) values (
    v_org, 'TEST sesi selesai', 'uji', 'uji', 'uji', -6.9, 107.6,
    to_char(current_date, 'YYYY-MM-DD'), '00:00', 'live',
    2, 2, 2, 2, now() + interval '30 minutes'
  ) returning id into v_id;

  -- TEST 3: klaim ditolak begitu now() >= ends_at (tanpa menunggu cron).
  perform set_config('app.rpc_guard', '1', true);
  update public.meal_sessions set ends_at = now() - interval '1 second' where id = v_id;
  v_res := public.claim_portion(v_id, v_dev);
  if (v_res->>'error') <> 'SESSION_ENDED' then
    raise exception 'FAIL test 3: claim_portion = %', v_res;
  end if;
  raise notice 'PASS test 3: claim ditolak saat waktu habis';

  -- TEST 1: close_expired_sessions menutup sesi dan menyelesaikan kupon.
  perform set_config('app.rpc_guard', '1', true);
  update public.meal_sessions set ends_at = now() + interval '2 minutes' where id = v_id;
  v_res := public.claim_portion(v_id, v_dev);
  if (v_res->>'ok') is distinct from 'true' then
    raise exception 'FAIL test 1a: claim harus sukses sebelum sesi selesai = %', v_res;
  end if;
  v_ticket := v_res->'ticket'->>'code';

  perform set_config('app.rpc_guard', '1', true);
  update public.meal_sessions set ends_at = now() - interval '1 second' where id = v_id;
  perform public.close_expired_sessions();
  if (select status from public.meal_sessions where id = v_id) <> 'closed' then
    raise exception 'FAIL test 1b: sesi tidak tertutup';
  end if;
  if exists (select 1 from public.reservations where session_id = v_id and status = 'active') then
    raise exception 'FAIL test 1c: masih ada kupon active';
  end if;
  if not exists (select 1 from public.reservations where session_id = v_id and status = 'voided' and voided_at is not null) then
    raise exception 'FAIL test 1d: kupon active tidak menjadi voided';
  end if;
  raise notice 'PASS test 1: sesi tertutup, kupon menjadi voided';

  -- TEST 4: tutup dua kali idempoten, rekap sama.
  v_recap1 := public.close_session_internal(v_id, 'auto_timeout');
  v_recap2 := public.close_session_internal(v_id, 'auto_timeout');
  if v_recap1::text <> v_recap2::text then
    raise exception 'FAIL test 4: recap berbeda % vs %', v_recap1, v_recap2;
  end if;
  raise notice 'PASS test 4: close idempoten';

  -- TEST 2: setelah closed, claim & release tidak menambah kuota.
  v_res := public.claim_portion(v_id, v_dev);
  if (v_res->>'error') <> 'SESSION_ENDED' then
    raise exception 'FAIL test 2: claim setelah closed = %', v_res;
  end if;
  if public.release_expired_reservations(v_id) <> 0 then
    raise exception 'FAIL test 2b: release pada sesi closed mengubah kuota';
  end if;
  raise notice 'PASS test 2: claim/release setelah closed ditolak';

  -- TEST 6 (sebagian): anon/publik tidak bisa memanggil fungsi internal.
  if has_function_privilege('anon', 'public.close_session_internal(uuid,text)', 'execute') then
    raise exception 'FAIL test 6: anon bisa memanggil close_session_internal';
  end if;
  if has_function_privilege('anon', 'public.recap_session(uuid)', 'execute') then
    raise exception 'FAIL test 6b: anon bisa memanggil recap_session';
  end if;
  raise notice 'PASS test 6: fungsi internal tertutup untuk anon';

  raise notice 'SEMUA SMOKE TEST LULUS (sebagian jalur owner perlu JWT)';
end $$;

rollback;

-- ============================================================
-- 9. K-apt 목록에 없는 아파트(소규모·나홀로 등)를 실거래 기록으로 단지 만들기
--   같은 필지(PNU)에 이미 단지가 있으면 그 단지로 연결(이름이 달라 놓친 큰 단지),
--   없으면 새 단지(house_type 'apt', kapt_code 없음)를 만들고 위치는 카카오로 찾는다.
-- ============================================================

create or replace function public.apt_from_unmatched(max_groups int default 200) returns jsonb
language plpgsql as $$
declare g record; v_id uuid; v_bjd text; v_sgg_name text; n_new int := 0; n_link int := 0;
begin
  for g in
    select coalesce('aptSeq:' || apt_seq, 'aptT:' || sgg_cd || ':' || coalesce(umd_nm, '') || ':' || coalesce(jibun, '') || ':' || public.norm_name(apt_nm)) as alias,
           min(sgg_cd) sgg_cd, min(umd_cd) umd_cd, min(umd_nm) umd_nm, min(jibun) jibun, min(apt_nm) apt_nm,
           min(pnu) pnu, max(build_year) build_year
    from public.trades
    where complex_id is null and apt_nm is not null and source_key like 'T%'
    group by 1
    limit max_groups
  loop
    v_id := null;
    select complex_id into v_id from public.complex_aliases where alias = g.alias;
    if v_id is null and g.pnu is not null then
      select cp.complex_id into v_id from public.complex_parcels cp where cp.pnu = g.pnu limit 1;
      if v_id is not null then n_link := n_link + 1; end if;
    end if;
    if v_id is null then
      v_bjd := case when length(g.umd_cd) = 5 then g.sgg_cd || g.umd_cd else public.resolve_bjdong(g.sgg_cd, g.umd_nm) end;
      select name into v_sgg_name from public.regions where code = g.sgg_cd;
      insert into public.complexes (name, sigungu_code, bjdong_code, dong_name, jibun_address, approved_date, house_type)
      values (g.apt_nm, g.sgg_cd, v_bjd, g.umd_nm,
              trim('울산광역시 ' || coalesce(v_sgg_name, '') || ' ' || coalesce(g.umd_nm, '') || ' ' || coalesce(g.jibun, '')),
              case when g.build_year between 1950 and 2100 then make_date(g.build_year, 1, 1) end, 'apt')
      returning id into v_id;
      if g.pnu is not null then
        insert into public.complex_parcels (complex_id, pnu, source) values (v_id, g.pnu, 'trade') on conflict do nothing;
      end if;
      n_new := n_new + 1;
    end if;
    insert into public.complex_aliases (alias, complex_id, source) values (g.alias, v_id, 'auto:trade') on conflict do nothing;
    update public.trades set complex_id = v_id
    where complex_id is null and source_key like 'T%'
      and coalesce('aptSeq:' || apt_seq, 'aptT:' || sgg_cd || ':' || coalesce(umd_nm, '') || ':' || coalesce(jibun, '') || ':' || public.norm_name(apt_nm)) = g.alias;
  end loop;
  return jsonb_build_object('new', n_new, 'linked', n_link,
    'left', (select count(*) from public.trades where complex_id is null and source_key like 'T%'));
end $$;

-- 위치 없는 단지 (오피스텔 + 실거래로 만든 아파트) — 카카오로 찾을 대상
create or replace function public.offi_to_geocode(max_rows int default 50) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'address', jibun_address)), '[]')
  from (select id, name, jibun_address from public.complexes
        where kapt_code is null and location is null and geocoded_at is null and jibun_address is not null
        order by updated_at limit max_rows) t
$$;

revoke all on function public.apt_from_unmatched(int) from public, anon, authenticated;
grant execute on function public.apt_from_unmatched(int) to service_role;

-- 건축물대장을 아직 안 받은(또는 실패한) 필지 — 최근 시도한 건 빼고
create table if not exists public.building_fetch_log (pnu text primary key, tried_at timestamptz not null default now(), found int);
create or replace function public.parcels_missing_buildings(max_rows int default 25) returns setof text
language sql stable as $$
  select distinct cp.pnu from public.complex_parcels cp
  where not exists (select 1 from public.buildings b where b.pnu = cp.pnu)
    and not exists (select 1 from public.building_fetch_log l where l.pnu = cp.pnu and l.tried_at > now() - interval '7 days')
  order by 1 limit max_rows
$$;
revoke all on function public.parcels_missing_buildings(int) from public, anon, authenticated;
grant execute on function public.parcels_missing_buildings(int) to service_role;
revoke all on table public.building_fetch_log from anon, authenticated;
create or replace function public.log_building_fetch(p_pnu text, p_found int) returns void
language sql as $$
  insert into public.building_fetch_log (pnu, found) values (p_pnu, p_found)
  on conflict (pnu) do update set tried_at = now(), found = excluded.found
$$;
revoke all on function public.log_building_fetch(text, int) from public, anon, authenticated;
grant execute on function public.log_building_fetch(text, int) to service_role;

-- K-apt 정보가 없는 단지(실거래로 만든 아파트·오피스텔): 세대수·최고층·동 수·사용승인일을 건축물대장으로 채움
create or replace function public.backfill_from_buildings() returns jsonb
language sql as $$
  with agg as (
    select complex_id,
           coalesce(max(households) filter (where kind = 'recap'), sum(households) filter (where kind = 'title')) hh,
           max(ground_floors) filter (where kind = 'title') top_floor,
           count(*) filter (where kind = 'title') dongs,
           min(approved_date) approved
    from public.buildings where complex_id is not null group by complex_id
  ), u as (
    update public.complexes c set
      households = coalesce(c.households, nullif(a.hh, 0)),
      top_floor = coalesce(c.top_floor, nullif(a.top_floor, 0)),
      dong_count = coalesce(c.dong_count, nullif(a.dongs, 0)),
      approved_date = coalesce(a.approved, c.approved_date),
      updated_at = now()
    from agg a where a.complex_id = c.id and c.kapt_code is null
    returning 1
  )
  select jsonb_build_object('updated', (select count(*) from u))
$$;
revoke all on function public.backfill_from_buildings() from public, anon, authenticated;
grant execute on function public.backfill_from_buildings() to service_role;

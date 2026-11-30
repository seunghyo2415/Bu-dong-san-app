-- ============================================================
-- 7. 오피스텔 + 최근 1년 거래 횟수 + 필터 확장 + 타입별 표
--   오피스텔은 단지 목록 API가 없어서, 실거래(국토교통부 오피스텔 매매·전월세) 기록의
--   (시군구, 법정동, 지번, 이름)으로 단지를 만든다. 위치는 지번 주소를 카카오로 찾는다.
-- ============================================================

-- 오피스텔 한 건 → 단지 id (없으면 새로 만듦)
create or replace function public.offi_complex(p_sgg text, p_umd text, p_jibun text, p_name text, p_build_year int)
returns uuid language plpgsql as $$
declare v_alias text; v_id uuid; v_bjd text; v_pnu text; v_sgg_name text;
begin
  if coalesce(p_name, '') = '' then return null; end if;
  v_alias := 'offi:' || p_sgg || ':' || coalesce(p_umd, '') || ':' || coalesce(p_jibun, '') || ':' || public.norm_name(p_name);
  select complex_id into v_id from public.complex_aliases where alias = v_alias;
  if v_id is not null then return v_id; end if;

  v_bjd := public.resolve_bjdong(p_sgg, p_umd);
  v_pnu := public.make_pnu(v_bjd, p_jibun);
  -- 같은 필지에 이미 오피스텔 단지가 있으면 그걸로
  if v_pnu is not null then
    select cp.complex_id into v_id from public.complex_parcels cp join public.complexes c on c.id = cp.complex_id
    where cp.pnu = v_pnu and c.house_type = 'officetel' limit 1;
  end if;
  if v_id is null then
    select name into v_sgg_name from public.regions where code = p_sgg;
    insert into public.complexes (name, sigungu_code, bjdong_code, dong_name, jibun_address, approved_date, house_type)
    values (p_name, p_sgg, v_bjd, p_umd,
            trim('울산광역시 ' || coalesce(v_sgg_name, '') || ' ' || coalesce(p_umd, '') || ' ' || coalesce(p_jibun, '')),
            case when p_build_year between 1950 and 2100 then make_date(p_build_year, 1, 1) end, 'officetel')
    returning id into v_id;
    if v_pnu is not null then
      insert into public.complex_parcels (complex_id, pnu, source) values (v_id, v_pnu, 'offi') on conflict do nothing;
    end if;
  end if;
  insert into public.complex_aliases (alias, complex_id, source) values (v_alias, v_id, 'auto:offi') on conflict do nothing;
  return v_id;
end $$;

-- rows: tradeRow 와 같은 모양 (apt_nm = 오피스텔 이름)
create or replace function public.ingest_offi_trades(rows jsonb) returns jsonb
language plpgsql as $$
declare r jsonb; v_id uuid; n int := 0;
begin
  for r in select * from jsonb_array_elements(rows) loop
    v_id := public.offi_complex(r->>'sgg_cd', r->>'umd_nm', r->>'jibun', r->>'apt_nm', (r->>'build_year')::int);
    if v_id is not null then n := n + 1; end if;
    insert into public.trades (source_key, complex_id, sgg_cd, umd_cd, pnu, umd_nm, apt_nm, jibun,
      exclusive_m2, floor, price, deal_date, build_year, is_direct, canceled, cancel_date)
    values (r->>'source_key', v_id, r->>'sgg_cd', r->>'umd_cd', null, r->>'umd_nm', r->>'apt_nm', r->>'jibun',
      (r->>'exclusive_m2')::numeric, (r->>'floor')::int, (r->>'price')::int, (r->>'deal_date')::date,
      (r->>'build_year')::int, coalesce((r->>'is_direct')::boolean, false),
      coalesce((r->>'canceled')::boolean, false), (r->>'cancel_date')::date)
    on conflict (source_key) do update set
      complex_id = coalesce(excluded.complex_id, public.trades.complex_id),
      canceled = excluded.canceled, cancel_date = excluded.cancel_date, fetched_at = now();
  end loop;
  return jsonb_build_object('rows', jsonb_array_length(rows), 'matched', n);
end $$;

create or replace function public.ingest_offi_rents(rows jsonb) returns jsonb
language plpgsql as $$
declare r jsonb; v_id uuid; n int := 0;
begin
  for r in select * from jsonb_array_elements(rows) loop
    v_id := public.offi_complex(r->>'sgg_cd', r->>'umd_nm', r->>'jibun', r->>'apt_nm', (r->>'build_year')::int);
    if v_id is not null then n := n + 1; end if;
    insert into public.rents (source_key, complex_id, sgg_cd, pnu, umd_nm, apt_nm, jibun, exclusive_m2, floor,
      deposit, monthly_rent, deal_date, build_year, contract_term, contract_type, renew_used, pre_deposit, pre_monthly_rent)
    values (r->>'source_key', v_id, r->>'sgg_cd', null, r->>'umd_nm', r->>'apt_nm', r->>'jibun',
      (r->>'exclusive_m2')::numeric, (r->>'floor')::int, (r->>'deposit')::int, coalesce((r->>'monthly_rent')::int, 0),
      (r->>'deal_date')::date, (r->>'build_year')::int, r->>'contract_term', r->>'contract_type',
      (r->>'renew_used')::boolean, (r->>'pre_deposit')::int, (r->>'pre_monthly_rent')::int)
    on conflict (source_key) do update set
      complex_id = coalesce(excluded.complex_id, public.rents.complex_id), fetched_at = now();
  end loop;
  return jsonb_build_object('rows', jsonb_array_length(rows), 'matched', n);
end $$;

-- 위치 없는 오피스텔 (카카오로 찾을 대상)
create or replace function public.offi_to_geocode(max_rows int default 50) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'address', jibun_address)), '[]')
  from (select id, name, jibun_address from public.complexes
        where house_type = 'officetel' and location is null and geocoded_at is null
        order by updated_at limit max_rows) t
$$;

-- rows: [{id, lat, lng, pnu}] — lat 이 없으면 '찾기 실패'로만 표시
create or replace function public.set_complex_locations_by_id(rows jsonb) returns jsonb
language plpgsql as $$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(rows) loop
    update public.complexes set
      location = case when r->>'lat' is not null then
        extensions.st_setsrid(extensions.st_makepoint((r->>'lng')::float8, (r->>'lat')::float8), 4326)::extensions.geography end,
      geocoded_at = now()
    where id = (r->>'id')::uuid;
    if r->>'lat' is not null then n := n + 1; end if;
    if length(r->>'pnu') = 19 then
      insert into public.complex_parcels (complex_id, pnu, source) values ((r->>'id')::uuid, r->>'pnu', 'kakao')
      on conflict do nothing;
    end if;
  end loop;
  return jsonb_build_object('located', n);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'offi_complex(text,text,text,text,int)', 'ingest_offi_trades(jsonb)', 'ingest_offi_rents(jsonb)',
    'offi_to_geocode(int)', 'set_complex_locations_by_id(jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ---------- 요약 뷰 다시 만들기 (최근 1년 거래 횟수·마지막 거래일 추가) ----------
drop materialized view if exists public.complex_summary_mv cascade;
create materialized view public.complex_summary_mv as
with rep as (
  select distinct on (complex_id) complex_id, exclusive_m2
  from public.trades
  where complex_id is not null and not canceled
  group by complex_id, exclusive_m2
  order by complex_id, count(*) filter (where deal_date >= current_date - interval '3 years') desc, count(*) desc, exclusive_m2
),
last_sale as (
  select distinct on (t.complex_id) t.complex_id, t.price, t.deal_date
  from public.trades t join rep on rep.complex_id = t.complex_id and rep.exclusive_m2 = t.exclusive_m2
  where not t.canceled
  order by t.complex_id, t.deal_date desc, t.id desc
),
any_last as (
  select complex_id, max(deal_date) as last_any,
         count(*) filter (where deal_date >= current_date - interval '1 year') as n_1y
  from public.trades where complex_id is not null and not canceled group by complex_id
),
rent_1y as (
  select complex_id, count(*) as n_1y, max(deal_date) as last_any
  from public.rents where complex_id is not null and deal_date >= current_date - interval '1 year' group by complex_id
),
park as (
  select distinct on (complex_id) complex_id, source, total, as_of
  from public.parking_facts where total > 0
  order by complex_id, (source = 'kapt') desc
)
select
  c.id, c.name, c.sigungu_code, c.bjdong_code, c.dong_name, c.road_address, c.location,
  c.house_type, c.approved_date, extract(year from c.approved_date)::int as approved_year,
  c.households, rep.exclusive_m2 as rep_m2,
  ls.price as last_price, ls.deal_date as last_date,
  case when rep.exclusive_m2 > 0 then round(ls.price / (rep.exclusive_m2 / 3.305785))::int end as price_per_pyeong,
  case when c.households > 0 then round(park.total::numeric / c.households, 2) end as parking_per_hh,
  park.source as parking_source, park.as_of as parking_as_of,
  park.total as parking_total,
  al.last_any as last_sale_date,
  coalesce(al.n_1y, 0)::int as sales_1y,
  coalesce(r1.n_1y, 0)::int as rents_1y
from public.complexes c
left join rep on rep.complex_id = c.id
left join last_sale ls on ls.complex_id = c.id
left join any_last al on al.complex_id = c.id
left join rent_1y r1 on r1.complex_id = c.id
left join park on park.complex_id = c.id;

create unique index complex_summary_mv_id on public.complex_summary_mv (id);
create index complex_summary_mv_loc on public.complex_summary_mv using gist (location);
grant select on public.complex_summary_mv to anon, authenticated, service_role;

create or replace function public.summary_json(s public.complex_summary_mv) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'sigunguCode', s.sigungu_code, 'dongName', coalesce(s.dong_name, ''),
    'roadAddress', coalesce(s.road_address, ''),
    'location', case when s.location is not null then jsonb_build_object(
        'lat', extensions.st_y(s.location::extensions.geometry), 'lng', extensions.st_x(s.location::extensions.geometry)) end,
    'houseType', s.house_type, 'approvedDate', coalesce(s.approved_date::text, ''),
    'households', coalesce(s.households, 0),
    'representativeM2', coalesce(s.rep_m2, 0),
    'recentPrice', case when s.last_price is not null then jsonb_build_object(
        'value', s.last_price, 'source', '국토교통부 실거래가 (' || s.last_date || ' 거래)', 'asOf', s.last_date) end,
    'pricePerPyeong', s.price_per_pyeong,
    'parkingPerHousehold', case when s.parking_per_hh is not null then jsonb_build_object(
        'value', s.parking_per_hh, 'source', public.parking_source_label(s.parking_source), 'asOf', s.parking_as_of) end,
    'parkingTotal', s.parking_total,
    'lastSaleDate', s.last_sale_date,
    'sales1y', s.sales_1y,
    'rents1y', s.rents_1y
  )
$$;

-- 필터: 기존 + houseTypes(배열) · sales1yMin · parkingTotalMin · builtBefore
create or replace function public.summary_matches(s public.complex_summary_mv, f jsonb) returns boolean
language sql immutable as $$
  select (f->>'priceMin' is null or s.last_price >= (f->>'priceMin')::int)
     and (f->>'priceMax' is null or s.last_price <= (f->>'priceMax')::int)
     and (f->>'areaMin' is null or s.rep_m2 >= (f->>'areaMin')::numeric)
     and (f->>'areaMax' is null or s.rep_m2 <= (f->>'areaMax')::numeric)
     and (f->>'builtAfter' is null or s.approved_year >= (f->>'builtAfter')::int)
     and (f->>'builtBefore' is null or s.approved_year <= (f->>'builtBefore')::int)
     and (f->>'householdsMin' is null or s.households >= (f->>'householdsMin')::int)
     and (f->>'parkingMin' is null or s.parking_per_hh >= (f->>'parkingMin')::numeric)
     and (f->>'parkingTotalMin' is null or s.parking_total >= (f->>'parkingTotalMin')::int)
     and (f->>'sales1yMin' is null or s.sales_1y >= (f->>'sales1yMin')::int)
     and (f->'houseTypes' is null or jsonb_typeof(f->'houseTypes') <> 'array' or jsonb_array_length(f->'houseTypes') = 0
          or f->'houseTypes' ? s.house_type)
$$;

-- map_markers / list_complexes / complex_summary 는 뷰를 다시 만들며 지워졌으므로 그대로 다시 정의
create or replace function public.map_markers(
  sw_lat float8, sw_lng float8, ne_lat float8, ne_lng float8, mode text, filters jsonb default '{}'
) returns jsonb
language sql stable as $$
  with s as (
    select * from public.complex_summary_mv m
    where m.location is not null and public.summary_matches(m, coalesce(filters, '{}'))
  )
  select coalesce(jsonb_agg(x), '[]') from (
    select jsonb_build_object('kind', 'complex', 'id', s.id, 'name', s.name, 'houseType', s.house_type,
             'location', jsonb_build_object('lat', extensions.st_y(s.location::extensions.geometry), 'lng', extensions.st_x(s.location::extensions.geometry)),
             'recentPrice', s.last_price, 'pricePerPyeong', s.price_per_pyeong) x
    from (select * from s
          where mode = 'complex'
            and extensions.st_intersects(s.location::extensions.geometry, public.bbox_geom(sw_lat, sw_lng, ne_lat, ne_lng))
          order by s.households desc nulls last
          limit 400) s
    union all
    select jsonb_build_object('kind', 'region', 'id', 'dong:' || r.code, 'name', r.name,
             'location', jsonb_build_object('lat', extensions.st_y(r.center::extensions.geometry), 'lng', extensions.st_x(r.center::extensions.geometry)),
             'count', count(*), 'avgPricePerPyeong', round(avg(s.price_per_pyeong))::int)
    from s join public.regions r on r.code = s.bjdong_code
    where mode = 'dong' and r.center is not null
      and extensions.st_intersects(r.center::extensions.geometry, public.bbox_geom(sw_lat, sw_lng, ne_lat, ne_lng))
    group by r.code, r.name, r.center
    union all
    select jsonb_build_object('kind', 'region', 'id', 'sgg:' || r.code, 'name', r.name,
             'location', jsonb_build_object('lat', extensions.st_y(r.center::extensions.geometry), 'lng', extensions.st_x(r.center::extensions.geometry)),
             'count', count(*), 'avgPricePerPyeong', round(avg(s.price_per_pyeong))::int)
    from s join public.regions r on r.code = s.sigungu_code
    where mode = 'sigungu'
    group by r.code, r.name, r.center
  ) t
$$;

create or replace function public.list_complexes(
  filters jsonb default '{}', sw_lat float8 default null, sw_lng float8 default null,
  ne_lat float8 default null, ne_lng float8 default null, max_rows int default 300
) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(public.summary_json(m) order by m.households desc nulls last), '[]')
  from (
    select * from public.complex_summary_mv m
    where public.summary_matches(m, coalesce(filters, '{}'))
      and (sw_lat is null or (m.location is not null and
           extensions.st_intersects(m.location::extensions.geometry, public.bbox_geom(sw_lat, sw_lng, ne_lat, ne_lng))))
    order by m.households desc nulls last
    limit least(max_rows, 500)
  ) m
$$;

create or replace function public.complex_summary(p_id uuid) returns jsonb
language sql stable as $$
  select public.summary_json(m) from public.complex_summary_mv m where m.id = p_id
$$;

-- 상세: 타입(전용면적)별 표 — 거래 수·최근 매매가·최근 전세가 + 평면도 외부 링크용 kaptCode
create or replace function public.complex_detail(p_id uuid) returns jsonb
language sql stable as $$
  with m as (select * from public.complex_summary_mv where id = p_id),
  c as (select * from public.complexes where id = p_id),
  last_jeonse as (
    select r.deposit, r.deal_date from public.rents r, m
    where r.complex_id = p_id and r.monthly_rent = 0 and r.exclusive_m2 = m.rep_m2
    order by r.deal_date desc, r.id desc limit 1
  ),
  types as (
    select round(exclusive_m2)::int as m2_key, min(exclusive_m2) as exclusive_m2 from (
      select exclusive_m2 from public.trades where complex_id = p_id
      union all select exclusive_m2 from public.rents where complex_id = p_id) a
    group by round(exclusive_m2)
  ),
  rank_in_dong as (
    select count(*) filter (where o.parking_per_hh > m.parking_per_hh) + 1 as position, count(*) as total
    from public.complex_summary_mv o, m
    where o.bjdong_code = m.bjdong_code and o.parking_per_hh is not null and m.parking_per_hh is not null
  )
  select public.summary_json(m) || jsonb_build_object(
    'jibunAddress', coalesce(c.jibun_address, ''),
    'kaptCode', c.kapt_code,
    'dongCount', c.dong_count, 'topFloor', c.top_floor, 'builder', c.builder,
    'heating', c.heating, 'hallType', c.hall_type,
    'far', c.far, 'bcr', c.bcr,
    'areaTypes', coalesce((select jsonb_agg(jsonb_build_object(
        'exclusiveM2', t.exclusive_m2, 'supplyM2', null, 'households', null,
        'pyeong', round(t.exclusive_m2 / 3.305785, 1),
        'sales1y', (select count(*) from public.trades x where x.complex_id = p_id and round(x.exclusive_m2) = t.m2_key
                      and not x.canceled and x.deal_date >= current_date - interval '1 year'),
        'lastSale', (select jsonb_build_object('price', x.price, 'date', x.deal_date, 'floor', x.floor)
                     from public.trades x where x.complex_id = p_id and round(x.exclusive_m2) = t.m2_key and not x.canceled
                     order by x.deal_date desc, x.id desc limit 1),
        'lastJeonse', (select jsonb_build_object('price', x.deposit, 'date', x.deal_date)
                       from public.rents x where x.complex_id = p_id and round(x.exclusive_m2) = t.m2_key and x.monthly_rent = 0
                       order by x.deal_date desc, x.id desc limit 1)
      ) order by t.exclusive_m2) from types t), '[]'),
    'recentJeonse', (select jsonb_build_object('value', j.deposit, 'source', '국토교통부 전월세 실거래가 (' || j.deal_date || ' 거래)', 'asOf', j.deal_date) from last_jeonse j),
    'parking', jsonb_build_object(
      'facts', coalesce((select jsonb_agg(jsonb_build_object(
                  'source', p.source, 'sourceLabel', public.parking_source_label(p.source), 'asOf', p.as_of,
                  'ground', p.ground_total, 'underground', p.under_total,
                  'indoorSelf', p.indoor_self, 'indoorMech', p.indoor_mech,
                  'outdoorSelf', p.outdoor_self, 'outdoorMech', p.outdoor_mech) order by (p.source = 'kapt') desc)
                 from public.parking_facts p where p.complex_id = p_id), '[]'),
      'elevatorToUnderground', null,
      'dongRank', (select jsonb_build_object('position', position, 'total', total, 'dongName', coalesce(m.dong_name, '')) from rank_in_dong),
      'evChargers', case when c.ev_chargers_ground is not null or c.ev_chargers_underground is not null then
                      jsonb_build_object('value', coalesce(c.ev_chargers_ground, 0) + coalesce(c.ev_chargers_underground, 0),
                                         'source', '공동주택 상세정보(K-apt) 단지 내 충전기', 'asOf', c.detail_fetched_at::date) end,
      'reviews', jsonb_build_object('average', 0, 'count', 0, 'recent', '[]'::jsonb)
    )
  )
  from m, c
$$;

-- search_all 은 뷰를 참조하므로 cascade 로 지워졌을 수 있음 → 다시 (오피스텔 표시 추가)
create or replace function public.search_all(q text) returns jsonb
language sql stable as $$
  with qn as (select public.norm_name(q) n, trim(q) raw)
  select coalesce(jsonb_agg(x), '[]') from (
    (select jsonb_build_object('kind', 'dong', 'id', r.code, 'title', r.name,
              'subtitle', '울산 ' || coalesce((select name from public.regions p where p.code = r.parent_code), ''),
              'location', jsonb_build_object('lat', extensions.st_y(r.center::extensions.geometry), 'lng', extensions.st_x(r.center::extensions.geometry))) x
     from public.regions r, qn
     where r.level = 'dong' and r.center is not null and qn.raw <> '' and r.name like '%' || qn.raw || '%'
     limit 5)
    union all
    (select jsonb_build_object('kind', 'complex', 'id', m.id, 'title', m.name,
              'subtitle', case when m.house_type = 'officetel' then '오피스텔 · ' else '' end ||
                          coalesce((select name from public.regions p where p.code = m.sigungu_code), '') || ' ' ||
                          coalesce(m.dong_name, '') ||
                          case when coalesce(m.households, 0) > 0 then ' · ' || m.households || '세대' else '' end,
              'location', jsonb_build_object('lat', extensions.st_y(m.location::extensions.geometry), 'lng', extensions.st_x(m.location::extensions.geometry)))
     from public.complex_summary_mv m, qn
     where qn.n <> '' and m.location is not null
       and (public.norm_name(m.name) like '%' || qn.n || '%' or extensions.similarity(public.norm_name(m.name), qn.n) > 0.3)
     order by (public.norm_name(m.name) like qn.n || '%') desc, extensions.similarity(public.norm_name(m.name), qn.n) desc
     limit 15)
  ) t
$$;

grant execute on function public.map_markers(float8, float8, float8, float8, text, jsonb) to anon, authenticated;
grant execute on function public.list_complexes(jsonb, float8, float8, float8, float8, int) to anon, authenticated;
grant execute on function public.complex_summary(uuid) to anon, authenticated;
grant execute on function public.complex_detail(uuid) to anon, authenticated;
grant execute on function public.search_all(text) to anon, authenticated;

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

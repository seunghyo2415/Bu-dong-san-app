-- 10. 오피스텔 이름이 "(576-2)" 처럼 지번뿐인 단지는 알아볼 수 있는 이름으로 (동 + 지번 + 오피스텔)
update public.complexes
set name = trim(coalesce(dong_name, '') || ' ' || trim(both '() ' from name) || ' 오피스텔'), updated_at = now()
where house_type = 'officetel' and name ~ '^[(]?[0-9 -]+[)]?$';

-- 앞으로 들어오는 것도 같은 규칙
create or replace function public.display_name_for(p_name text, p_dong text, p_kind text) returns text
language sql immutable as $$
  select case when p_name ~ '^[(]?[0-9 -]+[)]?$'
              then trim(coalesce(p_dong, '') || ' ' || trim(both '() ' from p_name) || case when p_kind = 'officetel' then ' 오피스텔' else '' end)
              else p_name end
$$;

-- 새 오피스텔·아파트 단지를 만들 때 이름 규칙 적용 (offi_complex / apt_from_unmatched 의 insert 직후 보정)
create or replace function public.fix_junk_names() returns int
language sql as $$
  with u as (
    update public.complexes set name = public.display_name_for(name, dong_name, house_type), updated_at = now()
    where name ~ '^[(]?[0-9 -]+[)]?$' returning 1)
  select count(*)::int from u
$$;
revoke all on function public.fix_junk_names() from public, anon, authenticated;
grant execute on function public.fix_junk_names() to service_role;

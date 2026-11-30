-- 8. 필터 직접 입력(최소~최대): 세대수·세대당 주차·총 주차·1년 거래 건수 최대값 추가
create or replace function public.summary_matches(s public.complex_summary_mv, f jsonb) returns boolean
language sql immutable as $$
  select (f->>'priceMin' is null or s.last_price >= (f->>'priceMin')::numeric)
     and (f->>'priceMax' is null or s.last_price <= (f->>'priceMax')::numeric)
     and (f->>'areaMin' is null or s.rep_m2 >= (f->>'areaMin')::numeric)
     and (f->>'areaMax' is null or s.rep_m2 <= (f->>'areaMax')::numeric)
     and (f->>'builtAfter' is null or s.approved_year >= (f->>'builtAfter')::numeric)
     and (f->>'builtBefore' is null or s.approved_year <= (f->>'builtBefore')::numeric)
     and (f->>'householdsMin' is null or s.households >= (f->>'householdsMin')::numeric)
     and (f->>'householdsMax' is null or s.households <= (f->>'householdsMax')::numeric)
     and (f->>'parkingMin' is null or s.parking_per_hh >= (f->>'parkingMin')::numeric)
     and (f->>'parkingMax' is null or s.parking_per_hh <= (f->>'parkingMax')::numeric)
     and (f->>'parkingTotalMin' is null or s.parking_total >= (f->>'parkingTotalMin')::numeric)
     and (f->>'parkingTotalMax' is null or s.parking_total <= (f->>'parkingTotalMax')::numeric)
     and (f->>'sales1yMin' is null or s.sales_1y >= (f->>'sales1yMin')::numeric)
     and (f->>'sales1yMax' is null or s.sales_1y <= (f->>'sales1yMax')::numeric)
     and (f->'houseTypes' is null or jsonb_typeof(f->'houseTypes') <> 'array' or jsonb_array_length(f->'houseTypes') = 0
          or f->'houseTypes' ? s.house_type)
$$;

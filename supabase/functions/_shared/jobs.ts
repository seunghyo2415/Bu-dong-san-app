/**
 * 수집 작업 묶음. Node(내 PC: ingest/cli.ts)와 Deno(Supabase Edge Function: functions/ingest)에서 같이 쓴다.
 */
import { KakaoClient } from './kakao.ts';
import { aptListRow, buildingRow, compact, kaptBasisRow, kaptDetailRow, offiRentRow, offiTradeRow, pnuToBuildingParams, rentRow, tradeRow } from './normalize.ts';
import { PublicDataClient, recentMonths } from './publicdata.ts';
import type { Sink } from './sink.ts';

/** 울산 시군구 코드 (중구·남구·동구·북구·울주군) — 첫 수집 때 단지목록의 bjdCode 앞 5자리와 대조해 로그로 확인 */
export const ULSAN_SIGUNGU = ['31110', '31140', '31170', '31200', '31710'];

export type JobContext = {
  pd: PublicDataClient;
  kakao: KakaoClient | null;
  db: Sink;
  log: (msg: string) => void;
};

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

async function tracked<T>(ctx: JobContext, job: string, params: unknown, fn: () => Promise<{ rowsIn: number; rowsOk: number; result?: T }>) {
  const run = (await ctx.db.insert('ingest_runs', { job, params })) as { id: number };
  try {
    const r = await fn();
    await ctx.db.patch('ingest_runs', `id=eq.${run.id}`, { finished_at: new Date().toISOString(), rows_in: r.rowsIn, rows_ok: r.rowsOk });
    return r;
  } catch (e) {
    await ctx.db.patch('ingest_runs', `id=eq.${run.id}`, { finished_at: new Date().toISOString(), error: String(e).slice(0, 1000) });
    throw e;
  }
}

/** 단지 목록 + 기본·상세정보 + 좌표 */
export async function syncComplexes(ctx: JobContext, sigungus = ULSAN_SIGUNGU, range: { offset?: number; limit?: number } = {}) {
  return tracked(ctx, 'complexes', { sigungus }, async () => {
    let rowsIn = 0, rowsOk = 0;
    for (const sgg of sigungus) {
      const list = compact((await ctx.pd.aptList(sgg)).map(aptListRow));
      const wrongPrefix = list.filter((r) => r.bjdong_code && !r.bjdong_code.startsWith(sgg));
      if (wrongPrefix.length) ctx.log(`⚠️ ${sgg}: 법정동코드 앞자리가 다른 단지 ${wrongPrefix.length}곳 (시군구 코드 확인 필요)`);
      ctx.log(`${sgg}: 단지 ${list.length}곳`);
      rowsIn += list.length;
      if (!range.offset) await ctx.db.rpcBatched('ingest_apt_list', list);

      const basis: NonNullable<ReturnType<typeof kaptBasisRow>>[] = [];
      const detail: NonNullable<ReturnType<typeof kaptDetailRow>>[] = [];
      const part = list.slice(range.offset ?? 0, range.limit ? (range.offset ?? 0) + range.limit : undefined);
      ctx.log(`  상세 ${range.offset ?? 0}~${(range.offset ?? 0) + part.length}`);
      await pool(part, 1, async (c) => {
        try {
          const b = kaptBasisRow((await ctx.pd.kaptBasis(c.kapt_code!)) ?? {});
          if (b) basis.push(b);
          const d = kaptDetailRow((await ctx.pd.kaptDetail(c.kapt_code!)) ?? {});
          if (d) detail.push(d);
        } catch (e) {
          ctx.log(`  ${c.kapt_code} ${c.name}: ${e}`);
        }
      });
      await ctx.db.rpcBatched('ingest_kapt_basis', basis);
      await ctx.db.rpcBatched('ingest_kapt_detail', detail);
      rowsOk += basis.length;

      if (ctx.kakao) {
        const locs: { kapt_code: string; lat: number; lng: number; pnu: string | null }[] = [];
        await pool(basis, 4, async (b) => {
          const q = b.road_address ?? b.jibun_address;
          if (!q) return;
          try {
            const g = await ctx.kakao!.geocode(q.replace(/\s+\S*(아파트|APT)\S*$/i, ''));
            if (g) locs.push({ kapt_code: b.kapt_code!, lat: g.lat, lng: g.lng, pnu: g.pnu });
          } catch (e) {
            ctx.log(`  좌표 실패 ${b.name}: ${e}`);
          }
        });
        await ctx.db.rpcBatched('set_complex_locations', locs);
        ctx.log(`  좌표 ${locs.length}/${basis.length}`);
      }
    }
    return { rowsIn, rowsOk };
  });
}

/** 건축물대장 총괄표제부·표제부 (단지 필지 기준) */
export async function syncBuildings(ctx: JobContext, range: { offset?: number; limit?: number; missing?: boolean } = {}) {
  return tracked(ctx, 'buildings', range, async () => {
    let pnus: string[];
    if (range.missing) {
      // 아직 건축물대장이 없는 필지만 (최근 7일 안에 시도해서 0건이었던 곳은 제외)
      pnus = (await ctx.db.rpc<string[]>('parcels_missing_buildings', { max_rows: range.limit ?? 25 })) ?? [];
    } else {
      const parcels = await ctx.db.select<{ pnu: string }>('complex_parcels', 'select=pnu');
      const all = [...new Set(parcels.map((p) => p.pnu))].sort();
      // 실행 시간 제한 때문에 나눠서 (offset·limit 없으면 전체)
      pnus = all.slice(range.offset ?? 0, range.limit ? (range.offset ?? 0) + range.limit : undefined);
    }
    let rowsOk = 0;
    await pool(pnus, 1, async (pnu) => {
      try {
        const params = pnuToBuildingParams(pnu);
        const recap = compact((await ctx.pd.buildings('recap', params)).map((it) => buildingRow(it, 'recap')));
        const title = compact((await ctx.pd.buildings('title', params)).map((it) => buildingRow(it, 'title')));
        const rows = [...recap, ...title];
        if (rows.length) await ctx.db.rpcBatched('ingest_buildings', rows, 200);
        await ctx.db.rpc('log_building_fetch', { p_pnu: pnu, p_found: rows.length });
        rowsOk += rows.length;
      } catch (e) {
        ctx.log(`  건축물대장 ${pnu}: ${e}`);
      }
    });
    ctx.log(`건축물대장: 필지 ${pnus.length}개, 건물 ${rowsOk}건`);
    return { rowsIn: pnus.length, rowsOk };
  });
}

/** 매매·전월세 실거래 (최근 months 개월) */
export async function syncTrades(ctx: JobContext, months: number | string[], sigungus = ULSAN_SIGUNGU) {
  const yms = Array.isArray(months) ? months : recentMonths(months);
  return tracked(ctx, 'trades', { months: yms, sigungus }, async () => {
    let rowsIn = 0, rowsOk = 0;
    for (const sgg of sigungus) {
      for (const ym of yms) {
        const t = compact((await ctx.pd.trades(sgg, ym)).map(tradeRow));
        const r = compact((await ctx.pd.rents(sgg, ym)).map(rentRow));
        const rt = (await ctx.db.rpcBatched('ingest_trades', t)) as { matched: number }[];
        const rr = (await ctx.db.rpcBatched('ingest_rents', r)) as { matched: number }[];
        const mt = rt.reduce((a, b) => a + (b?.matched ?? 0), 0);
        const mr = rr.reduce((a, b) => a + (b?.matched ?? 0), 0);
        ctx.log(`${sgg} ${ym}: 매매 ${t.length}(매칭 ${mt}) · 전월세 ${r.length}(매칭 ${mr})`);
        rowsIn += t.length + r.length;
        rowsOk += mt + mr;
      }
    }
    return { rowsIn, rowsOk };
  });
}

/** 오피스텔 매매·전월세 (실거래 기록으로 단지를 만들고, 위치는 지번 주소로 카카오에서 찾음) */
export async function syncOfficetels(ctx: JobContext, months: number | string[], sigungus = ULSAN_SIGUNGU) {
  const yms = Array.isArray(months) ? months : recentMonths(months);
  return tracked(ctx, 'officetel', { months: yms, sigungus }, async () => {
    let rowsIn = 0, rowsOk = 0;
    for (const sgg of sigungus) {
      for (const ym of yms) {
        const t = compact((await ctx.pd.offiTrades(sgg, ym)).map(offiTradeRow));
        const r = compact((await ctx.pd.offiRents(sgg, ym)).map(offiRentRow));
        await ctx.db.rpcBatched('ingest_offi_trades', t);
        await ctx.db.rpcBatched('ingest_offi_rents', r);
        ctx.log(`오피스텔 ${sgg} ${ym}: 매매 ${t.length} · 전월세 ${r.length}`);
        rowsIn += t.length + r.length;
        rowsOk += t.length + r.length;
      }
    }
    await geocodeOfficetels(ctx);
    return { rowsIn, rowsOk };
  });
}

export async function geocodeOfficetels(ctx: JobContext) {
  if (!ctx.kakao) return;
  const todo = (await ctx.db.rpc<{ id: string; name: string; address: string }[]>('offi_to_geocode', { max_rows: 200 })) ?? [];
  const out: { id: string; lat?: number; lng?: number; pnu?: string | null }[] = [];
  await pool(todo, 2, async (c) => {
    try {
      const g = await ctx.kakao!.geocode(c.address);
      out.push(g ? { id: c.id, lat: g.lat, lng: g.lng, pnu: g.pnu } : { id: c.id });
    } catch (e) {
      ctx.log(`  좌표 실패 ${c.name}: ${e}`);
    }
  });
  if (out.length) await ctx.db.rpc('set_complex_locations_by_id', { rows: out });
  ctx.log(`새 단지 좌표 ${out.filter((x) => x.lat).length}/${todo.length}`);
}

/** 마무리: 실패했던 매칭 다시 시도 + 요약 갱신 */
export async function finish(ctx: JobContext) {
  // K-apt 목록에 없는 아파트는 실거래 기록으로 단지를 만들고 위치를 찾음
  const a = await ctx.db.rpc<{ new: number; linked: number }>('apt_from_unmatched', { max_groups: 300 });
  if (a?.new) ctx.log(`실거래로 새 아파트 ${a.new}곳`);
  await geocodeOfficetels(ctx);
  await ctx.db.rpc('fix_junk_names');
  await ctx.db.rpc('backfill_from_buildings');
  const r = await ctx.db.rpc<{ rematched: number }>('rematch_unmatched');
  await ctx.db.rpc('refresh_summaries');
  ctx.log(`다시 매칭 ${r?.rematched ?? 0}건, 요약 갱신 완료`);
}

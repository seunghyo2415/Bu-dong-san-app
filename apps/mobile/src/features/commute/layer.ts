import type { CommuteRoute } from '@ulsan/shared';

import type { BusLayer } from '@/features/map/KakaoMap';
import { COMPANY_WORD, editedLabel, routePath, type StopGeo } from '@/stores/commute';

const COLORS = ['#E8590C', '#1C7ED6', '#2F9E44', '#AE3EC9', '#F08C00', '#0CA678', '#D6336C', '#5C7CFA'];

/** 지도에 그릴 노선 (지역별 색) */
export function buildBusLayer(routes: CommuteRoute[], stops: Record<string, StopGeo>, company: { name: string; location: { lat: number; lng: number } | null }): BusLayer {
  const regions = [...new Set(routes.map((r) => r.region))];
  const seen: Record<string, number> = {};
  return routes
    .map((r) => {
      const no = (seen[r.region] = (seen[r.region] ?? 0) + 1);
      const color = COLORS[regions.indexOf(r.region) % COLORS.length];
      const path = routePath(r, stops, company);
      const times = r.departures.map((d) => `${d.boardAt} ${[d.shift1 && `1직 ${d.shift1}`, d.shift2 && `2직 ${d.shift2}`].filter(Boolean).join(' / ')}`).join('\n');
      return {
        color,
        path: path.map((p) => p.location),
        stops: path
          .filter((p) => p.name !== COMPANY_WORD)
          .map((p) => ({ name: p.name, lat: p.location.lat, lng: p.location.lng, note: stopNote(stops[p.name]), info: `🚌 ${r.region} ${no}번 노선 (${path.filter((q) => q.name !== COMPANY_WORD).map((q) => q.name).join(' → ')} → 회사)\n${times}` })),
      };
    })
    .filter((r) => r.path.length >= 2);
}

function stopNote(g?: StopGeo): string {
  const e = editedLabel(g);
  if (e) return `✏️ ${e}`;
  if (g?.status === 'estimated') return '❔ 앞뒤 정류장으로 추정한 위치';
  return '';
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { isWaypoint, type CommuteRoute } from '@ulsan/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { LatLng } from '@/data';

/**
 * 통근버스 노선 (사용자가 불러온 파일에서). 회사 내부 자료일 수 있어 이 폰에만 저장하고 서버로 보내지 않는다.
 */
export type StopGeo = {
  location: LatLng | null;
  status: 'ok' | 'notfound' | 'manual' | 'estimated';
  placeName?: string;
  address?: string;
  /** 사용자가 직접 고친 시각 (ISO) */
  editedAt?: string;
};

/** "11월 30일 08:30 직접 수정" */
export function editedLabel(g?: StopGeo | null): string | null {
  if (!g?.editedAt) return null;
  const d = new Date(g.editedAt);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hh}:${mm} 직접 수정`;
}

type State = {
  fileName: string | null;
  importedAt: string | null;
  routes: CommuteRoute[];
  stops: Record<string, StopGeo>;
  company: { name: string; location: LatLng | null };
  setImport: (routes: CommuteRoute[], fileName: string) => void;
  setStop: (name: string, geo: StopGeo) => void;
  setStops: (stops: Record<string, StopGeo>) => void;
  setCompany: (c: { name: string; location: LatLng | null }) => void;
  clear: () => void;
};

export const COMPANY_WORD = '회사';

export const stopKey = (name: string) => name.replace(/\s+/g, '');
export const stopCore = (name: string) => stopKey(name.replace(/\([^)]*\)/g, ''));

/** 새 노선의 정류장마다 이전에 찾아 둔 위치를 이름(정확히 → 띄어쓰기 무시 → 괄호 무시)으로 찾아 이어 줌 */
export function carryOverStops(routes: CommuteRoute[], prev: Record<string, StopGeo>): Record<string, StopGeo> {
  const byKey = new Map<string, StopGeo>();
  const byCore = new Map<string, StopGeo>();
  for (const [name, geo] of Object.entries(prev)) {
    if (!geo.location) continue;
    if (!byKey.has(stopKey(name))) byKey.set(stopKey(name), geo);
    if (!byCore.has(stopCore(name))) byCore.set(stopCore(name), geo);
  }
  const out: Record<string, StopGeo> = {};
  for (const name of new Set(routes.flatMap((r) => r.stops))) {
    if (name === COMPANY_WORD || isWaypoint(name)) continue;
    const geo = (prev[name]?.location ? prev[name] : undefined) ?? byKey.get(stopKey(name)) ?? (stopCore(name) ? byCore.get(stopCore(name)) : undefined);
    if (geo) out[name] = geo;
  }
  return out;
}

export const useCommute = create<State>()(
  persist(
    (set) => ({
      fileName: null,
      importedAt: null,
      routes: [],
      stops: {},
      company: { name: '현대자동차 울산공장', location: null },
      // 새 노선표를 넣어도 이름이 같은(띄어쓰기·괄호만 다른) 정류장은 이전 위치를 그대로 이어 씀
      setImport: (routes, fileName) => set((s) => ({ routes, fileName, importedAt: new Date().toISOString(), stops: carryOverStops(routes, s.stops) })),
      setStop: (name, geo) => set((s) => ({ stops: { ...s.stops, [name]: geo } })),
      setStops: (stops) => set((s) => ({ stops: { ...s.stops, ...stops } })),
      setCompany: (company) => set({ company }),
      clear: () => set({ routes: [], stops: {}, fileName: null, importedAt: null }),
    }),
    { name: 'commute', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** 노선의 좌표 경로 (회사로 끝나지 않는 노선은 회사까지 이어 줌) */
export function routePath(r: CommuteRoute, stops: Record<string, StopGeo>, company: State['company']): { name: string; location: LatLng }[] {
  const pts = r.stops
    .filter((name) => !isWaypoint(name))
    .map((name) => ({ name, location: name === COMPANY_WORD ? company.location : stops[name]?.location ?? null }))
    .filter((p): p is { name: string; location: LatLng } => !!p.location);
  if (r.stops[r.stops.length - 1] !== COMPANY_WORD && company.location) pts.push({ name: COMPANY_WORD, location: company.location });
  return pts;
}

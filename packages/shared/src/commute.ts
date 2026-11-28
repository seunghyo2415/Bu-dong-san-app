/**
 * 통근버스 노선표 해석 (사용자가 앱에서 불러온 파일, 폰 안에서만 처리).
 *
 * 지원 형식
 *  A) 노선도 표 형식: 머리글에 "지역 · 노선 · 출근(1조/2조) · 운행노선" 이 있고,
 *     운행노선 칸에 "정류장1-정류장2-…-회사" 처럼 '-' 로 이어진 경로가 적힌 표.
 *     병합된 칸(빈 칸)은 위 행의 값을 이어받는다.
 *  B) 간단 CSV: 노선명,순번,정류장명,1조시간,2조시간 (첫 줄 머리글)
 */

export type CommuteDeparture = { boardAt: string; shift1: string | null; shift2: string | null };
export type CommuteRoute = {
  id: string;
  region: string;
  stops: string[]; // 순서대로, 마지막은 보통 '회사'
  departures: CommuteDeparture[];
};

const clean = (v: unknown) => {
  if (v == null) return '';
  return String(v).replace(/\s+/g, ' ').trim();
};
const timeOf = (v: unknown): string | null => {
  // 엑셀이 시간을 하루의 비율(0.2257… = 05:25)로 저장한 경우
  if (typeof v === 'number' && v > 0 && v < 1) {
    const mins = Math.round(v * 24 * 60);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }
  const t = clean(v);
  if (!t) return null;
  const m = t.match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}${t.replace(m[0], '').trim() ? ` (${t.replace(m[0], '').replace(/[()]/g, '').trim()})` : ''}` : t;
};

/** "A-B - C-회사 " → ['A','B','C','회사'] (괄호 안의 '-' 는 나누지 않음) */
export function splitPath(path: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of path) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === '-' && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map((s) => s.replace(/\s+/g, ' '));
}

function findHeader(rows: unknown[][]) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const cells = rows[r].map(clean);
    const pathCol = cells.findIndex((c) => c.replace(/\s/g, '').includes('운행노선'));
    if (pathCol >= 0) return { row: r, pathCol };
  }
  return null;
}

/** 형식 A: 2차원 셀 배열(엑셀 시트) → 노선 목록 */
export function parseRouteTable(rows: unknown[][]): CommuteRoute[] {
  const h = findHeader(rows);
  if (!h) return parseRouteGrid(rows);
  const routes = new Map<string, CommuteRoute>();
  let region = '';
  let path = '';
  let boardAt = '';
  for (let r = h.row + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const [a, b, c, d] = [row[0], row[1], row[2], row[3]].map(clean);
    const e = clean(row[h.pathCol]);
    if (!a && !b && !c && !d && !e) continue;
    if (/^(조별구분|1조|2조)$/.test(c) && !b) continue; // 두 번째 머리글 줄
    if (a) region = a.replace(/\s/g, '');
    if (b) boardAt = b;
    if (e) path = e;
    if (!path || !(c || d)) continue;
    const key = `${region}|${path}`;
    let route = routes.get(key);
    if (!route) {
      route = { id: `r${routes.size + 1}`, region, stops: splitPath(path), departures: [] };
      routes.set(key, route);
    }
    route.departures.push({ boardAt: boardAt || route.stops[0], shift1: timeOf(row[2]), shift2: timeOf(row[3]) });
  }
  return [...routes.values()].filter((x) => x.stops.length >= 2);
}

/**
 * 형식 C: "노선명 | 출발지/출발시간 | 경유 정류장 … | 퇴근" 표 (2교대 노선현황).
 * 노선마다 두 줄: 윗줄 = NO·노선명·출발지·경유 정류장들, 아랫줄 = 1직·2직 출발 시간.
 * 경유 칸의 "↑"는 바로 위 노선과 같은 정류장, 노선명이 비어 있으면 위 노선명을 이어 씀.
 */
export function parseRouteGrid(rows: unknown[][]): CommuteRoute[] {
  const hr = rows.findIndex((r) => (r ?? []).some((c) => clean(c) === '노선명') && (r ?? []).some((c) => /경유/.test(clean(c))));
  if (hr < 0) return [];
  const head = (rows[hr] ?? []).map(clean);
  const nameCol = head.indexOf('노선명');
  const noCol = head.indexOf('NO');
  const fromCol = head.findIndex((c) => /출발지/.test(c));
  const viaCol = head.findIndex((c) => /경유/.test(c));
  let endCol = head.findIndex((c, i) => i > viaCol && /퇴근|비고/.test(c));
  if (endCol < 0) endCol = head.length;
  if (nameCol < 0 || fromCol < 0 || viaCol < 0) return [];

  const routes = new Map<string, CommuteRoute>();
  let region = '';
  let prevVia: string[] = [];
  // 정류장 칸에 같이 적힌 시간("05:40 / 14:05")·정류장 번호("04199")·운행 메모("(직행)", "(다운 경유)")는 이름에서 뺀다
  const stopName = (v: string) =>
    v
      .replace(/\s*\d{1,2}:\d{2}.*$/, '')
      .replace(/\s+\d{5}$/, '')
      .replace(/\s*\((직행|[^)]*경유)\)/g, '')
      .trim();
  const firstLine = (v: unknown) => (v == null ? '' : String(v).split(/\r?\n/)[0].replace(/\s+/g, ' ').trim());
  for (let r = hr + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const from = stopName(firstLine(row[fromCol]));
    const no = noCol >= 0 ? clean(row[noCol]) : '';
    if (!from || /^\d{1,2}:\d{2}/.test(from) || typeof row[fromCol] === 'number' || (noCol >= 0 && !/^\d+$/.test(no))) continue;
    const name = clean(row[nameCol]);
    if (name) region = name.replace(/\s/g, '');
    const cells: string[] = [];
    for (let c = viaCol; c < endCol; c++) cells.push(stopName(clean(row[c])));
    const via: string[] = [];
    cells.forEach((v, i) => {
      const cell = v === '↑' ? prevVia[i] ?? '' : v;
      // 한 칸에 "경주역 → 팔우정"처럼 여러 정류장이 들어 있으면 나눔
      for (const part of cell.split(/\s*(?:→|->|⇒)\s*/)) {
        const name = stopName(part);
        if (name) via.push(name);
      }
    });
    prevVia = cells.map((v, i) => (v === '↑' ? prevVia[i] ?? '' : v));
    const stops = [from, ...via];
    if (stops.length < 2) continue;
    const times = rows[r + 1] ?? [];
    const key = `${region}|${stops.join('>')}`;
    let route = routes.get(key);
    if (!route) {
      route = { id: `r${routes.size + 1}`, region, stops, departures: [] };
      routes.set(key, route);
    }
    const t = (v: unknown) => {
      const x = timeOf(v);
      return x && /\d{1,2}:\d{2}/.test(x) ? x : null;
    };
    route.departures.push({ boardAt: from, shift1: t(times[fromCol]), shift2: t(times[fromCol + 1]) });
  }
  return [...routes.values()];
}

/** 형식 B: CSV 문자열 (노선명,순번,정류장명,1조,2조) */
export function parseRouteCsv(csv: string): CommuteRoute[] {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.split(',').map((x) => x.trim()));
  const body = lines.slice(1).filter((l) => l.length >= 3 && l[0] && l[2]);
  const byRoute = new Map<string, { seq: number; stop: string; t1: string; t2: string }[]>();
  for (const [name, seq, stop, t1 = '', t2 = ''] of body) {
    const arr = byRoute.get(name) ?? [];
    arr.push({ seq: Number(seq) || arr.length + 1, stop, t1, t2 });
    byRoute.set(name, arr);
  }
  return [...byRoute.entries()].map(([name, arr], i) => {
    arr.sort((a, b) => a.seq - b.seq);
    return {
      id: `c${i + 1}`,
      region: name,
      stops: arr.map((x) => x.stop),
      departures: [{ boardAt: arr[0].stop, shift1: timeOf(arr[0].t1), shift2: timeOf(arr[0].t2) }],
    };
  });
}

export const CSV_TEMPLATE = '노선명,순번,정류장명,1조 출발시간,2조 출발시간\n무거,1,문수중학교 입구,05:25,14:10\n무거,2,삼호교입구,,\n무거,3,회사,,\n';

/** "(7번국도)"처럼 괄호로만 된 건 정류장이 아니라 지나가는 길 */
export function isWaypoint(stop: string): boolean {
  return /^\(.*\)$/.test(stop.trim());
}

/** 모든 정류장 이름 (중복 제거, '회사'·경유 도로 제외) */
export function uniqueStops(routes: CommuteRoute[], companyWord = '회사'): string[] {
  return [...new Set(routes.flatMap((r) => r.stops).filter((s) => s !== companyWord && !isWaypoint(s)))];
}

/**
 * 지도 검색용 검색어 후보: 원래 이름 → 흔한 오타 교정 → "앞·입구·정류장·맞은편" 같은 꼬리말 제거 → 괄호 안 이름.
 * 예) "남운프라자 버스정류장(무거 위브자이)" → [..., "남운프라자", "무거 위브자이"]
 */
const TYPO: [RegExp, string][] = [
  [/케슬/g, '캐슬'],
  [/흴스/g, '힐스'],
  [/은헹/g, '은행'],
  [/펜트리움/g, '펜테리움'],
  [/아파$/, '아파트'],
];
const TAIL = /\s*(버스\s*정류장|정류장|승강장|맞은편|건너편|입구|정문|후문|앞|사이|간판|육교|쪽)$/;
export function stopSearchQueries(stop: string): string[] {
  const noParen = stop.replace(/\([^)]*\)/g, '').trim();
  const inParen = [...stop.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).filter((x) => x && !/^\d|부$|경유|출발/.test(x));
  const out: string[] = [];
  const add = (q: string) => {
    const t = q.replace(/\s+/g, ' ').trim();
    if (t.length >= 2 && !out.includes(t)) out.push(t);
  };
  for (const q of [stop, noParen, ...inParen]) {
    add(q);
    let t = q;
    for (const [a, b] of TYPO) t = t.replace(a, b);
    add(t);
    let u = t;
    for (let i = 0; i < 3; i++) {
      const v = u.replace(TAIL, '').trim();
      if (v === u) break;
      u = v;
    }
    add(u);
    add(u.replace(/\d+,?\d*차\s*사이/, ''));
  }
  return out;
}

export type StopLocationRow =
  | { name: string; lat: number; lng: number; place: string; estimated: boolean; notFound: false }
  | { name: string; lat: null; lng: null; place: string; estimated: false; notFound: true };

/** 위치 보정 파일(CSV: 정류장명,위도,경도[,찾은 장소,상태]) 읽기. 위도·경도가 비어 있으면 '위치 못 찾음'으로 */
export function parseStopLocationCsv(csv: string): StopLocationRow[] {
  const rows = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!rows.length || !/위도/.test(rows[0])) return [];
  const out: StopLocationRow[] = [];
  for (const line of rows.slice(1)) {
    // 정류장 이름에 쉼표가 있을 수 있어 따옴표 처리
    const cells: string[] = [];
    let cur = '';
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) {
        cells.push(cur);
        cur = '';
      } else cur += ch;
    }
    cells.push(cur);
    const [name, lat, lng, place = '', status = ''] = cells.map((c) => c.trim());
    if (!name) continue;
    if (!lat && !lng) {
      out.push({ name, lat: null, lng: null, place, estimated: false, notFound: true });
      continue;
    }
    const la = Number(lat);
    const ln = Number(lng);
    if (Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && (la !== 0 || ln !== 0))
      out.push({ name, lat: la, lng: ln, place, estimated: status.includes('추정'), notFound: false });
  }
  return out;
}

// ---------- 거리 ----------
export type LatLngLike = { lat: number; lng: number };

/** 두 좌표 사이 직선거리 (m) */
export function haversineM(a: LatLngLike, b: LatLngLike): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** 도보 시간(분): 직선거리 × 1.3(길 굽음 보정) ÷ 분당 67m. 참고용 */
export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round((meters * 1.3) / 67));
}

/** 자동차 시간 추정(분): 직선거리 × 1.4 ÷ 시속 30km. 실제 경로 조회가 없을 때만 */
export function driveMinutesEstimate(meters: number): number {
  return Math.max(1, Math.round((meters * 1.4) / (30000 / 60)));
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`;
}

/** 가장 가까운 지점 */
export function nearest<T extends { location: LatLngLike | null }>(from: LatLngLike, items: T[]): (T & { distanceM: number }) | null {
  let best: (T & { distanceM: number }) | null = null;
  for (const it of items) {
    if (!it.location) continue;
    const d = haversineM(from, it.location);
    if (!best || d < best.distanceM) best = { ...it, distanceM: d };
  }
  return best;
}

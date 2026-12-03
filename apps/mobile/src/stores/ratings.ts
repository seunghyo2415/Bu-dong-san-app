import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** 세부 항목 (10점 만점). 이름은 그대로 화면에 보인다. */
export const RATING_ITEMS = ['주차', '위치', '컨디션', '채광·조망', '소음', '교통·통근', '가격', '주변시설'] as const;

/** 내가 보고 마음에 든 집의 평가 (이 폰에만 저장) */
export type MyRating = {
  complexId: string;
  name: string;
  dongName: string;
  /** 총점 1~10 */
  overall: number;
  /** 세부 항목 → 1~10 (매기지 않은 항목은 없음) */
  items: Record<string, number>;
  oneLine: string;
  /** 저장할 때의 최근 실거래가(만원) — 나중에 비교용 */
  priceAtSave: number | null;
  createdAt: string;
  updatedAt: string;
};

type State = {
  ratings: Record<string, MyRating>;
  save: (r: Omit<MyRating, 'createdAt' | 'updatedAt'>) => void;
  remove: (complexId: string) => void;
};

export const useRatings = create<State>()(
  persist(
    (set) => ({
      ratings: {},
      save: (r) =>
        set((s) => {
          const now = new Date().toISOString();
          return { ratings: { ...s.ratings, [r.complexId]: { ...r, createdAt: s.ratings[r.complexId]?.createdAt ?? now, updatedAt: now } } };
        }),
      remove: (complexId) =>
        set((s) => {
          const ratings = { ...s.ratings };
          delete ratings[complexId];
          return { ratings };
        }),
    }),
    { name: 'my-ratings', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** 세부 항목 평균 (총점과 비교용). 매긴 항목이 없으면 null */
export function itemsAverage(items: Record<string, number>): number | null {
  const v = Object.values(items);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}

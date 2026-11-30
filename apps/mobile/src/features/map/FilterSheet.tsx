import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';

import { Chip } from '@/components/ui';
import { RangeSlider } from '@/components/RangeSlider';
import type { ComplexFilters } from '@/data';
import { radius, space, usePalette } from '@/theme/colors';

type Option<T> = { label: string; value: T };

const KIND: Option<Pick<ComplexFilters, 'houseTypes'>>[] = [
  { label: '전체', value: {} },
  { label: '아파트', value: { houseTypes: ['apt'] } },
  { label: '오피스텔', value: { houseTypes: ['officetel'] } },
];
const PRICE: Option<Pick<ComplexFilters, 'priceMin' | 'priceMax'>>[] = [
  { label: '전체', value: {} },
  { label: '2억 이하', value: { priceMax: 20000 } },
  { label: '2~4억', value: { priceMin: 20000, priceMax: 40000 } },
  { label: '4~6억', value: { priceMin: 40000, priceMax: 60000 } },
  { label: '6~8억', value: { priceMin: 60000, priceMax: 80000 } },
  { label: '8억 이상', value: { priceMin: 80000 } },
];
const AREA: Option<Pick<ComplexFilters, 'areaMin' | 'areaMax'>>[] = [
  { label: '전체', value: {} },
  { label: '10평 미만', value: { areaMax: 33 } },
  { label: '10평대', value: { areaMin: 33, areaMax: 66 } },
  { label: '20평대', value: { areaMin: 66, areaMax: 99 } },
  { label: '30평 이상', value: { areaMin: 99 } },
];
const BUILT: Option<Pick<ComplexFilters, 'builtAfter' | 'builtBefore'>>[] = [
  { label: '전체', value: {} },
  { label: '5년 이내', value: { builtAfter: 2022 } },
  { label: '10년 이내', value: { builtAfter: 2017 } },
  { label: '20년 이내', value: { builtAfter: 2007 } },
  { label: '20년 넘음 (재건축 관심)', value: { builtBefore: 2006 } },
];
const HOUSEHOLDS: Option<Pick<ComplexFilters, 'householdsMin'>>[] = [
  { label: '전체', value: {} },
  { label: '300세대↑', value: { householdsMin: 300 } },
  { label: '500세대↑', value: { householdsMin: 500 } },
  { label: '1000세대↑', value: { householdsMin: 1000 } },
];
const PARKING_TOTAL: Option<Pick<ComplexFilters, 'parkingTotalMin'>>[] = [
  { label: '전체', value: {} },
  { label: '100대↑', value: { parkingTotalMin: 100 } },
  { label: '500대↑', value: { parkingTotalMin: 500 } },
  { label: '1000대↑', value: { parkingTotalMin: 1000 } },
];
const SALES_1Y: Option<Pick<ComplexFilters, 'sales1yMin'>>[] = [
  { label: '전체', value: {} },
  { label: '1건↑', value: { sales1yMin: 1 } },
  { label: '5건↑', value: { sales1yMin: 5 } },
  { label: '10건↑', value: { sales1yMin: 10 } },
  { label: '30건↑ (거래 활발)', value: { sales1yMin: 30 } },
];
const PARKING: Option<Pick<ComplexFilters, 'parkingMin'>>[] = [
  { label: '전체', value: {} },
  { label: '1.0대↑', value: { parkingMin: 1.0 } },
  { label: '1.2대↑', value: { parkingMin: 1.2 } },
  { label: '1.5대↑ (여유)', value: { parkingMin: 1.5 } },
];

/** 직접 입력 칸: 화면 단위(억·평·년…) ↔ 저장 단위(만원·㎡…) */
type Range = {
  title: string;
  min: keyof ComplexFilters;
  max: keyof ComplexFilters;
  unit: string;
  /** 화면 숫자 → 저장 숫자 */
  toStore: (v: number) => number;
  fromStore: (v: number) => number;
  decimals?: boolean;
  /** 슬라이더 (화면 단위) */
  slider: { min: number; max: number; step: number; ticks: string[] };
};
const PY = 3.305785;
const RANGES: Record<string, Range> = {
  price: { title: '가격', min: 'priceMin', max: 'priceMax', unit: '억', toStore: (v) => Math.round(v * 10000), fromStore: (v) => v / 10000, decimals: true, slider: { min: 0, max: 10, step: 0.1, ticks: ['0', '2억', '4억', '6억', '8억', '최대'] } },
  area: { title: '평형', min: 'areaMin', max: 'areaMax', unit: '평', toStore: (v) => Math.round(v * PY * 10) / 10, fromStore: (v) => Math.round((v / PY) * 10) / 10, decimals: true, slider: { min: 0, max: 50, step: 1, ticks: ['0', '10평', '20평', '30평', '40평', '최대'] } },
  built: { title: '입주', min: 'builtAfter', max: 'builtBefore', unit: '년', toStore: (v) => v, fromStore: (v) => v, slider: { min: 1980, max: 2026, step: 1, ticks: ['1980', '1990', '2000', '2010', '2020', '최신'] } },
  households: { title: '세대수', min: 'householdsMin', max: 'householdsMax', unit: '세대', toStore: (v) => v, fromStore: (v) => v, slider: { min: 0, max: 3000, step: 50, ticks: ['0', '1000', '2000', '최대'] } },
  parking: { title: '세대당 주차', min: 'parkingMin', max: 'parkingMax', unit: '대', toStore: (v) => v, fromStore: (v) => v, decimals: true, slider: { min: 0, max: 2, step: 0.05, ticks: ['0', '0.5', '1.0', '1.5', '최대'] } },
  parkingTotal: { title: '총 주차', min: 'parkingTotalMin', max: 'parkingTotalMax', unit: '대', toStore: (v) => v, fromStore: (v) => v, slider: { min: 0, max: 3000, step: 50, ticks: ['0', '1000', '2000', '최대'] } },
  sales1y: { title: '1년 거래', min: 'sales1yMin', max: 'sales1yMax', unit: '건', toStore: (v) => v, fromStore: (v) => v, slider: { min: 0, max: 100, step: 1, ticks: ['0', '25', '50', '75', '최대'] } },
};

function rangeLabel(f: ComplexFilters, r: Range) {
  const a = f[r.min] as number | undefined;
  const b = f[r.max] as number | undefined;
  if (a == null && b == null) return null;
  const fmt = (v?: number) => (v == null ? '' : `${r.fromStore(v)}${r.unit}`);
  return `${r.title} ${fmt(a)}~${fmt(b)}`;
}

const same = (a: Record<string, unknown>, b: Record<string, unknown>) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
};

/** 현재 필터 값이 이 그룹의 어떤 선택지와 같은지 찾는다 (없으면 undefined) */
function pick<T extends object>(filters: ComplexFilters, options: Option<T>[]) {
  const groupKeys = new Set(options.flatMap((x) => Object.keys(x.value) as (keyof ComplexFilters)[]));
  const current: Record<string, unknown> = {};
  groupKeys.forEach((k) => {
    if (filters[k] != null) current[k] = filters[k];
  });
  return options.find((o) => same(current, o.value as Record<string, unknown>));
}

/** 필터 요약 문구 (지도 상단 칩에 표시) */
export function describeFilters(f: ComplexFilters): string[] {
  const out: string[] = [];
  const groups: [Option<object>[], Range | null][] = [
    [KIND, null], [PRICE, RANGES.price], [AREA, RANGES.area], [BUILT, RANGES.built], [HOUSEHOLDS, RANGES.households],
    [PARKING, RANGES.parking], [PARKING_TOTAL, RANGES.parkingTotal], [SALES_1Y, RANGES.sales1y],
  ];
  for (const [group, r] of groups) {
    const o = pick(f, group);
    if (o && o.label !== '전체') out.push(o.label);
    else if (!o) {
      const l = r && rangeLabel(f, r);
      if (l) out.push(l);
    }
  }
  return out;
}

export function FilterSheet({
  visible,
  value,
  onClose,
  onApply,
}: {
  visible: boolean;
  value: ComplexFilters;
  onClose: () => void;
  onApply: (f: ComplexFilters) => void;
}) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<ComplexFilters>(value);

  const section = <T extends object>(title: string, options: Option<T>[], clearKeys: (keyof ComplexFilters)[], range?: Range) => {
    const selected = pick(draft, options);
    const setRange = (key: keyof ComplexFilters, text: string) => {
      const next: ComplexFilters = { ...draft };
      // 직접 입력하면 같은 그룹의 다른 키(예: 20년 넘음의 builtBefore)는 범위 칸 두 개만 남김
      clearKeys.filter((k) => k !== range!.min && k !== range!.max).forEach((k) => delete next[k]);
      const t = text.replace(/[^0-9.]/g, '');
      const n = Number(t);
      if (t === '' || !Number.isFinite(n)) delete next[key];
      else (next as Record<string, number>)[key] = range!.toStore(n);
      setDraft(next);
    };
    const shown = (key: keyof ComplexFilters) => {
      const v = draft[key] as number | undefined;
      return v == null ? '' : String(range!.fromStore(v));
    };
    return (
      <View style={{ marginBottom: space.lg, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Text style={{ color: c.primary, fontWeight: '700', fontSize: 14 }}>
            {selected && selected.label !== '전체' ? selected.label : range ? rangeLabel(draft, range)?.replace(range.title + ' ', '') ?? '전체' : selected?.label ?? '전체'}
          </Text>
        </View>
        {range ? (
          <View style={{ marginBottom: space.sm }}>
            <RangeSlider
              min={range.slider.min}
              max={range.slider.max}
              step={range.slider.step}
              low={draft[range.min] != null ? range.fromStore(draft[range.min] as number) : undefined}
              high={draft[range.max] != null ? range.fromStore(draft[range.max] as number) : undefined}
              ticks={range.slider.ticks}
              onChange={(lo, hi) => {
                const next: ComplexFilters = { ...draft };
                clearKeys.forEach((k) => delete next[k]);
                if (lo != null) (next as Record<string, number>)[range.min] = range.toStore(lo);
                if (hi != null) (next as Record<string, number>)[range.max] = range.toStore(hi);
                setDraft(next);
              }}
            />
          </View>
        ) : null}
        <View style={styles.row}>
          {options.map((o) => (
            <Chip
              key={o.label}
              label={o.label}
              active={selected?.label === o.label}
              onPress={() => {
                const next: ComplexFilters = { ...draft };
                clearKeys.forEach((k) => delete next[k]);
                setDraft({ ...next, ...o.value });
              }}
            />
          ))}
        </View>
        {range ? (
          <View style={[styles.rangeRow]}>
            <RangeBox value={shown(range.min)} unit={range.unit} placeholder="최소" decimals={range.decimals} onChange={(t) => setRange(range.min, t)} />
            <Text style={{ color: c.textSub, fontSize: 18 }}>~</Text>
            <RangeBox value={shown(range.max)} unit={range.unit} placeholder="최대" decimals={range.decimals} onChange={(t) => setRange(range.max, t)} />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} onShow={() => setDraft(value)}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="필터 닫기" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.sheet, { backgroundColor: c.card, paddingBottom: insets.bottom + space.lg }]}>
        <Text style={[styles.header, { color: c.text }]}>필터</Text>
        <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
          {section('종류', KIND, ['houseTypes'])}
          {section('매매가 (최근 실거래, 억 단위 · 예: 2.5)', PRICE, ['priceMin', 'priceMax'], RANGES.price)}
          {section('평형 (전용면적, 평)', AREA, ['areaMin', 'areaMax'], RANGES.area)}
          {section('연식 (입주 연도)', BUILT, ['builtAfter', 'builtBefore'], RANGES.built)}
          {section('세대수', HOUSEHOLDS, ['householdsMin', 'householdsMax'], RANGES.households)}
          {section('세대당 주차대수', PARKING, ['parkingMin', 'parkingMax'], RANGES.parking)}
          {section('총 주차대수', PARKING_TOTAL, ['parkingTotalMin', 'parkingTotalMax'], RANGES.parkingTotal)}
          {section('최근 1년 매매 건수', SALES_1Y, ['sales1yMin', 'sales1yMax'], RANGES.sales1y)}
          <Text style={{ color: c.textSub, fontSize: 13, marginBottom: space.md }}>
            여러 조건을 함께 고르면 모두 만족하는 단지만 보여요. 오피스텔은 세대수·주차 정보가 없는 곳이 많아, 그 조건을 고르면 빠질 수 있어요.
          </Text>
        </ScrollView>
        {/* 한 손 조작: 주요 버튼은 아래쪽 */}
        <View style={styles.actions}>
          <Pressable onPress={() => setDraft({})} style={[styles.btn, { backgroundColor: c.chip }]}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>초기화</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              onApply(draft);
              onClose();
            }}
            style={[styles.btn, { backgroundColor: c.primary, flex: 2 }]}>
            <Text style={{ color: c.primaryText, fontWeight: '700', fontSize: 16 }}>적용하기</Text>
          </Pressable>
        </View>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** 숫자 입력칸 (입력 중인 글자는 그대로 두고, 바깥 값이 바뀌면 맞춤) */
function RangeBox({ value, unit, placeholder, decimals, onChange }: { value: string; unit: string; placeholder: string; decimals?: boolean; onChange: (t: string) => void }) {
  const c = usePalette();
  const [text, setText] = useState(value);
  useEffect(() => {
    if (Number(text) !== Number(value) || (value === '' && text !== '')) setText(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <View style={[styles.box, { borderColor: c.border, backgroundColor: c.bg }]}>
      <TextInput
        value={text}
        onChangeText={(t) => {
          setText(t);
          onChange(t);
        }}
        placeholder={placeholder}
        placeholderTextColor={c.textSub}
        keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
        style={{ flex: 1, color: c.text, fontSize: 16, paddingVertical: 8 }}
        accessibilityLabel={`${placeholder} ${unit}`}
      />
      <Text style={{ color: c.textSub, fontSize: 14 }}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  box: { flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { padding: space.lg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  header: { fontSize: 20, fontWeight: '800', marginBottom: space.lg },
  title: { fontSize: 15, fontWeight: '700', marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  btn: { flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: radius.md },
});

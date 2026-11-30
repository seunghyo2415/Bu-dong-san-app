import { useRef, useState } from 'react';
import { PanResponder, Text, View, type LayoutChangeEvent } from 'react-native';

import { usePalette } from '@/theme/colors';

/**
 * 손잡이 두 개짜리 범위 슬라이더 (순수 JS — 앱 안 업데이트로 배포 가능).
 * low/high 가 undefined 면 끝(0 / 최대 = 제한 없음).
 */
export function RangeSlider({
  min,
  max,
  step,
  low,
  high,
  ticks,
  onChange,
}: {
  min: number;
  max: number;
  step: number;
  low: number | undefined;
  high: number | undefined;
  ticks: string[];
  onChange: (low: number | undefined, high: number | undefined) => void;
}) {
  const c = usePalette();
  const [w, setW] = useState(0);
  const KNOB = 28;
  const span = Math.max(1, w - KNOB);
  const toX = (v: number) => ((v - min) / (max - min)) * span;
  const toV = (x: number) => {
    const raw = min + (Math.min(Math.max(x, 0), span) / span) * (max - min);
    return Math.round(Math.round(raw / step) * step * 1000) / 1000;
  };
  const lowV = low ?? min;
  const highV = high ?? max;

  // 최신 값을 PanResponder 안에서 읽기 위한 ref
  const st = useRef({ lowV, highV, startX: 0, span, onChange });
  st.current = { ...st.current, lowV, highV, span, onChange };

  const make = (which: 'low' | 'high') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const s = st.current;
        s.startX = toX(which === 'low' ? s.lowV : s.highV);
      },
      onPanResponderMove: (_, g) => {
        const s = st.current;
        let v = toV(s.startX + g.dx);
        if (which === 'low') {
          v = Math.min(v, s.highV);
          s.onChange(v <= min ? undefined : v, s.highV >= max ? undefined : s.highV);
        } else {
          v = Math.max(v, s.lowV);
          s.onChange(s.lowV <= min ? undefined : s.lowV, v >= max ? undefined : v);
        }
      },
    });
  // 매 렌더마다 만들면 드래그가 끊겨서 한 번만
  const lowPan = useRef(make('low')).current;
  const highPan = useRef(make('high')).current;

  const x1 = toX(lowV);
  const x2 = toX(highV);

  return (
    <View>
      <View style={{ height: KNOB + 8, justifyContent: 'center' }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
        <View style={{ position: 'absolute', left: KNOB / 2, right: KNOB / 2, height: 6, borderRadius: 3, backgroundColor: c.chip }} />
        <View style={{ position: 'absolute', left: KNOB / 2 + x1, width: Math.max(0, x2 - x1), height: 6, borderRadius: 3, backgroundColor: c.primary }} />
        {[
          { x: x1, pan: lowPan, label: '최소' },
          { x: x2, pan: highPan, label: '최대' },
        ].map((k) => (
          <View
            key={k.label}
            {...k.pan.panHandlers}
            hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            accessibilityLabel={`${k.label} 손잡이`}
            style={{
              position: 'absolute', left: k.x, width: KNOB, height: KNOB, borderRadius: KNOB / 2,
              backgroundColor: '#fff', borderWidth: 1, borderColor: c.border,
              shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 3,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
        {ticks.map((t) => (
          <Text key={t} style={{ color: c.textSub, fontSize: 12 }}>{t}</Text>
        ))}
      </View>
    </View>
  );
}

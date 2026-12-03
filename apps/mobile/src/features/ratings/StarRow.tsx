import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { usePalette } from '@/theme/colors';

/** 별 10개. 같은 별을 다시 누르면 점수를 지운다(allowClear). */
export function StarRow({
  value,
  onChange,
  size = 28,
  allowClear,
}: {
  value: number;
  onChange?: (v: number) => void;
  size?: number;
  allowClear?: boolean;
}) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: 'row', gap: 1 }} accessibilityRole="adjustable" accessibilityValue={{ min: 0, max: 10, now: value }}>
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
        const star = <Ionicons name={n <= value ? 'star' : 'star-outline'} size={size} color={n <= value ? c.warn : c.textSub} />;
        return onChange ? (
          <Pressable key={n} hitSlop={2} onPress={() => onChange(allowClear && n === value ? 0 : n)} accessibilityLabel={`${n}점`}>
            {star}
          </Pressable>
        ) : (
          <View key={n}>{star}</View>
        );
      })}
    </View>
  );
}

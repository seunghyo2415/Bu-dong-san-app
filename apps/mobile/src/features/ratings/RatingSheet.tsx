import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardSheet } from '@/components/ui';
import { RATING_ITEMS, useRatings } from '@/stores/ratings';
import { radius, space, usePalette } from '@/theme/colors';

import { StarRow } from './StarRow';

/** 집 평가 입력창: 총점(10점) + 세부 항목 + 한줄 평 */
export function RatingSheet({
  visible,
  onClose,
  complex,
}: {
  visible: boolean;
  onClose: () => void;
  complex: { id: string; name: string; dongName: string; recentPrice: number | null };
}) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { ratings, save, remove } = useRatings();
  const saved = ratings[complex.id];
  const [overall, setOverall] = useState(0);
  const [items, setItems] = useState<Record<string, number>>({});
  const [oneLine, setOneLine] = useState('');

  // 열 때마다 저장된 값으로 채움
  useEffect(() => {
    if (!visible) return;
    setOverall(saved?.overall ?? 0);
    setItems(saved?.items ?? {});
    setOneLine(saved?.oneLine ?? '');
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const setItem = (k: string, v: number) =>
    setItems((prev) => {
      const next = { ...prev };
      if (v > 0) next[k] = v;
      else delete next[k];
      return next;
    });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardSheet onClose={onClose}>
        <View style={{ backgroundColor: c.card, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingBottom: insets.bottom + space.lg }}>
          <View style={{ padding: space.lg, paddingBottom: space.sm }}>
            <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>{complex.name} 평가</Text>
            <Text style={{ color: c.textSub, fontSize: 12, marginTop: 2 }}>내가 본 느낌을 남겨요. 이 폰에만 저장돼요.</Text>
          </View>
          <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
            <View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>총점</Text>
                <Text style={{ color: c.warn, fontSize: 22, fontWeight: '900' }}>
                  {overall || '-'}
                  <Text style={{ color: c.textSub, fontSize: 14, fontWeight: '600' }}> / 10</Text>
                </Text>
              </View>
              <View style={{ marginTop: 6 }}>
                <StarRow value={overall} onChange={setOverall} size={29} />
              </View>
            </View>

            <View>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>세부 항목 <Text style={{ color: c.textSub, fontSize: 12, fontWeight: '400' }}>(원하는 것만)</Text></Text>
              <View style={{ gap: space.md, marginTop: space.sm }}>
                {RATING_ITEMS.map((k) => (
                  <View key={k} style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ color: c.text, fontSize: 14, width: 78 }}>{k}</Text>
                    <StarRow value={items[k] ?? 0} onChange={(v) => setItem(k, v)} size={21} allowClear />
                    <Text style={{ color: c.textSub, fontSize: 13, width: 22, textAlign: 'right' }}>{items[k] ?? ''}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>한줄 평가</Text>
              <TextInput
                value={oneLine}
                onChangeText={(t) => setOneLine(t.slice(0, 60))}
                placeholder="예) 남향에 조망 좋은데 주차가 빠듯해요"
                placeholderTextColor={c.textSub}
                style={{ marginTop: 6, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, fontSize: 16, color: c.text }}
              />
              <Text style={{ color: c.textSub, fontSize: 12, textAlign: 'right', marginTop: 2 }}>{oneLine.length}/60</Text>
            </View>
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md }}>
            {saved ? (
              <Pressable
                onPress={() =>
                  Alert.alert('평가 삭제', '저장한 평가를 지울까요?', [
                    { text: '취소', style: 'cancel' },
                    { text: '삭제', style: 'destructive', onPress: () => { remove(complex.id); onClose(); } },
                  ])
                }
                style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: radius.md, backgroundColor: c.chip }}>
                <Text style={{ color: c.text, fontWeight: '700' }}>삭제</Text>
              </Pressable>
            ) : null}
            <Pressable
              disabled={overall === 0}
              onPress={() => {
                save({ complexId: complex.id, name: complex.name, dongName: complex.dongName, overall, items, oneLine: oneLine.trim(), priceAtSave: complex.recentPrice });
                onClose();
              }}
              style={{ flex: 2, alignItems: 'center', paddingVertical: 14, borderRadius: radius.md, backgroundColor: overall ? c.primary : c.chip }}
              accessibilityRole="button">
              <Text style={{ color: overall ? c.primaryText : c.textSub, fontWeight: '800' }}>{overall ? (saved ? '수정 저장' : '저장') : '총점을 먼저 골라 주세요'}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardSheet>
    </Modal>
  );
}

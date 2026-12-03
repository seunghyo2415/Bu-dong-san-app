import { formatManwon } from '@ulsan/shared';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';

import { Chip, EmptyState } from '@/components/ui';
import { RATING_ITEMS, itemsAverage, useRatings, type MyRating } from '@/stores/ratings';
import { radius, space, usePalette } from '@/theme/colors';

import { RatingSheet } from './RatingSheet';
import { StarRow } from './StarRow';

type Sort = 'recent' | 'score';

/** 내가 평가한 집 목록: 총점·한줄평이 먼저 보이고, '자세히 보기'로 세부 항목 점수를 펼친다 */
export function RatedList() {
  const c = usePalette();
  const { ratings, remove } = useRatings();
  const [sort, setSort] = useState<Sort>('recent');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<MyRating | null>(null);

  const list = useMemo(() => {
    const all = Object.values(ratings);
    return sort === 'score'
      ? all.sort((a, b) => b.overall - a.overall || b.updatedAt.localeCompare(a.updatedAt))
      : all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [ratings, sort]);

  return (
    <>
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 40 }}
        data={list}
        keyExtractor={(r) => r.complexId}
        ListHeaderComponent={
          list.length ? (
            <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
              <Text style={{ color: c.textSub, fontSize: 13, marginRight: 4 }}>{list.length}곳 · 정렬</Text>
              <Chip label="최근순" active={sort === 'recent'} onPress={() => setSort('recent')} />
              <Chip label="높은 점수순" active={sort === 'score'} onPress={() => setSort('score')} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            title="아직 평가한 집이 없어요"
            message="단지 정보 화면 아래의 「평가」 버튼으로 마음에 드는 집에 점수와 한줄평을 남겨 보세요."
          />
        }
        renderItem={({ item: r }) => {
          const expanded = !!open[r.complexId];
          const avg = itemsAverage(r.items);
          const rated = RATING_ITEMS.filter((k) => r.items[k] != null);
          return (
            <View style={{ backgroundColor: c.card, borderColor: c.border, borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.sm }}>
              <Pressable onPress={() => router.push(`/complex/${r.complexId}`)} accessibilityRole="button">
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }} numberOfLines={1}>{r.name}</Text>
                    <Text style={{ color: c.textSub, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                      {[r.dongName, r.priceAtSave ? `평가 때 최근 실거래 ${formatManwon(r.priceAtSave)}` : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Text style={{ color: c.warn, fontSize: 26, fontWeight: '900' }}>
                    {r.overall}
                    <Text style={{ color: c.textSub, fontSize: 13, fontWeight: '600' }}>/10</Text>
                  </Text>
                </View>
                <View style={{ marginTop: 6 }}>
                  <StarRow value={r.overall} size={17} />
                </View>
                {r.oneLine ? (
                  <Text style={{ color: c.text, fontSize: 15, marginTop: space.sm, lineHeight: 21 }}>“{r.oneLine}”</Text>
                ) : null}
              </Pressable>

              <Pressable
                onPress={() => setOpen((o) => ({ ...o, [r.complexId]: !expanded }))}
                style={{ paddingVertical: 6 }}
                accessibilityRole="button"
                accessibilityState={{ expanded }}>
                <Text style={{ color: c.primary, fontWeight: '800' }}>{expanded ? '접기 ▴' : '자세히 보기 ▾'}</Text>
              </Pressable>

              {expanded ? (
                <View style={{ gap: space.sm }}>
                  {rated.length === 0 ? (
                    <Text style={{ color: c.textSub, fontSize: 13 }}>세부 항목 점수를 남기지 않았어요. 「수정」에서 추가할 수 있어요.</Text>
                  ) : (
                    <>
                      {rated.map((k) => (
                        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                          <Text style={{ color: c.text, fontSize: 14, width: 78 }}>{k}</Text>
                          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.chip, overflow: 'hidden' }}>
                            <View style={{ width: `${r.items[k] * 10}%`, height: 8, backgroundColor: c.warn }} />
                          </View>
                          <Text style={{ color: c.text, fontSize: 14, fontWeight: '800', width: 24, textAlign: 'right' }}>{r.items[k]}</Text>
                        </View>
                      ))}
                      {avg != null ? <Text style={{ color: c.textSub, fontSize: 12 }}>세부 항목 평균 {avg}점 (총점은 따로 매긴 값이에요)</Text> : null}
                    </>
                  )}
                  <Text style={{ color: c.textSub, fontSize: 12 }}>
                    {new Date(r.updatedAt).toLocaleDateString('ko-KR')}에 {r.updatedAt === r.createdAt ? '평가함' : '수정함'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: space.sm, marginTop: 2 }}>
                    <Pressable onPress={() => router.push(`/complex/${r.complexId}`)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, backgroundColor: c.chip }}>
                      <Text style={{ color: c.text, fontWeight: '700' }}>단지 보기</Text>
                    </Pressable>
                    <Pressable onPress={() => setEditing(r)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, backgroundColor: c.chip }}>
                      <Text style={{ color: c.text, fontWeight: '700' }}>수정</Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        Alert.alert('평가 삭제', `「${r.name}」 평가를 지울까요?`, [
                          { text: '취소', style: 'cancel' },
                          { text: '삭제', style: 'destructive', onPress: () => remove(r.complexId) },
                        ])
                      }
                      style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, backgroundColor: c.chip }}>
                      <Text style={{ color: c.bad, fontWeight: '700' }}>삭제</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          );
        }}
      />
      {editing ? (
        <RatingSheet
          visible
          onClose={() => setEditing(null)}
          complex={{ id: editing.complexId, name: editing.name, dongName: editing.dongName, recentPrice: editing.priceAtSave }}
        />
      ) : null}
    </>
  );
}

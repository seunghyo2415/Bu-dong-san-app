import { formatArea } from '@ulsan/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { dataSource } from '@/data';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { formatManwon } from '@ulsan/shared';
import { Card, Chip, EmptyState, Row } from '@/components/ui';
import { Checklist } from '@/features/listings/Checklist';
import { DEAL_LABEL, listingPriceText, priceLooksWrong } from '@/features/listings/format';
import { useListings } from '@/stores/listings';
import { radius, space, usePalette } from '@/theme/colors';

export default function ListingScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const listing = useListings((s) => s.listings.find((l) => l.id === id));
  const update = useListings((s) => s.update);
  const [memo, setMemo] = useState(listing?.memo ?? '');
  const [priceText, setPriceText] = useState(listing?.price != null ? String(listing.price) : '');
  const [rentText, setRentText] = useState(listing?.monthlyRent != null ? String(listing.monthlyRent) : '');

  useEffect(() => {
    if (listing) {
      setMemo(listing.memo);
      setPriceText(listing.price != null ? String(listing.price) : '');
      setRentText(listing.monthlyRent != null ? String(listing.monthlyRent) : '');
    }
  }, [listing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 단지에 연결 안 된 채 저장된 매물: 이름으로 단지를 다시 찾아 연결하고 단지 화면으로 보낸다
  useEffect(() => {
    if (!listing || listing.complexId || !listing.complexName) return;
    let alive = true;
    (async () => {
      try {
        const r = await dataSource.findCandidates({ name: listing.complexName, address: null, dong: null });
        const t = r[0];
        if (alive && t && ((t.distanceM != null && t.distanceM <= 150) || t.score >= 1)) {
          update(listing.id, { complexId: t.id });
          router.replace(`/complex/${t.id}?savedListing=${listing.id}`);
        }
      } catch {
        /* 못 찾으면 그대로 */
      }
    })();
    return () => {
      alive = false;
    };
  }, [listing?.id, listing?.complexId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!listing) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}>
        <EmptyState title="매물을 찾을 수 없어요" message="삭제되었을 수 있어요." />
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: listing.complexName ?? '저장한 매물' }} />
      <Card>
        <Text style={{ color: c.textSub }}>{listing.dealType ? DEAL_LABEL[listing.dealType] : '거래유형 미입력'}</Text>
        <Text style={{ color: c.text, fontSize: 28, fontWeight: '900' }}>{listingPriceText(listing)}</Text>
        <Row label="전용면적" value={listing.areaM2 ? formatArea(listing.areaM2) : '-'} />
        <Row label="층" value={listing.floor ? `${listing.floor}층` : '-'} />
        <Row label="저장일" value={new Date(listing.createdAt).toLocaleString('ko-KR')} />
        <Row label="정보 출처" value={listing.parseStatus === 'preview' ? '공유 글 + 링크 미리보기' : listing.parseStatus === 'text' ? '공유 글' : '직접 입력'} />
        {listing.title ? <Text style={{ color: c.textSub, fontSize: 13, marginTop: space.sm }}>{listing.title}</Text> : null}
      </Card>

      <Card>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>가격 수정</Text>
        {priceLooksWrong(listing) ? (
          <Text style={{ color: c.warn, fontSize: 13, fontWeight: '700', marginTop: 4 }}>⚠️ 금액이 너무 작아요. 공유 글에서 잘못 읽었을 수 있어요. 아래에서 고쳐 주세요.</Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
          {(['sale', 'jeonse', 'monthly'] as const).map((t) => (
            <Chip key={t} label={DEAL_LABEL[t]} active={listing.dealType === t} onPress={() => update(listing.id, { dealType: t })} />
          ))}
        </View>
        <Text style={{ color: c.textSub, fontSize: 13, marginTop: space.md }}>{listing.dealType === 'sale' || !listing.dealType ? '매매가' : '보증금'} (만원 단위)</Text>
        <TextInput
          value={priceText}
          onChangeText={(t) => setPriceText(t.replace(/[^\d]/g, ''))}
          onBlur={() => update(listing.id, { price: priceText ? Number(priceText) : null })}
          keyboardType="number-pad"
          placeholder="예) 32000 = 3억 2,000만"
          placeholderTextColor={c.textSub}
          style={{ color: c.text, fontSize: 18, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, marginTop: 4 }}
        />
        <Text style={{ color: c.textSub, fontSize: 13, marginTop: 4 }}>{priceText ? `→ ${formatManwon(Number(priceText))}` : '숫자만 넣으면 돼요'}</Text>
        {listing.dealType === 'monthly' ? (
          <>
            <Text style={{ color: c.textSub, fontSize: 13, marginTop: space.md }}>월세 (만원)</Text>
            <TextInput
              value={rentText}
              onChangeText={(t) => setRentText(t.replace(/[^\d]/g, ''))}
              onBlur={() => update(listing.id, { monthlyRent: rentText ? Number(rentText) : null })}
              keyboardType="number-pad"
              placeholder="예) 50"
              placeholderTextColor={c.textSub}
              style={{ color: c.text, fontSize: 18, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, marginTop: 4 }}
            />
          </>
        ) : null}
        <Text style={{ color: c.textSub, fontSize: 12, marginTop: 6 }}>입력칸을 벗어나면 자동 저장돼요.</Text>
      </Card>

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {listing.complexId ? (
          <Pressable onPress={() => router.push(`/complex/${listing.complexId}`)} style={{ flex: 1, padding: 14, borderRadius: radius.md, backgroundColor: c.primary, alignItems: 'center' }}>
            <Text style={{ color: c.primaryText, fontWeight: '800' }}>단지 정보 보기</Text>
          </Pressable>
        ) : null}
        {listing.url ? (
          <Pressable onPress={() => Linking.openURL(listing.url!)} style={{ flex: 1, padding: 14, borderRadius: radius.md, backgroundColor: c.chip, alignItems: 'center' }}>
            <Text style={{ color: c.text, fontWeight: '800' }}>원본 글 열기</Text>
          </Pressable>
        ) : null}
      </View>

      <Card>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>메모</Text>
        <TextInput
          value={memo}
          onChangeText={setMemo}
          onBlur={() => update(listing.id, { memo })}
          multiline
          placeholder="예) 남향, 주차장 입구 가까움, 집주인 협의 가능"
          placeholderTextColor={c.textSub}
          style={{ color: c.text, fontSize: 16, minHeight: 90, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, marginTop: space.sm, textAlignVertical: 'top' }}
        />
        <Text style={{ color: c.textSub, fontSize: 12, marginTop: 4 }}>입력칸을 벗어나면 자동 저장돼요. (이 폰에만)</Text>
      </Card>

      <Checklist listing={listing} />
    </ScrollView>
  );
}

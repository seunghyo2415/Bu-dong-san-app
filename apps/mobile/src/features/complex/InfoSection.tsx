import { externalSearchUrl, formatArea, formatManwon } from '@ulsan/shared';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, Row, SectionTitle, SourceNote } from '@/components/ui';
import type { ComplexDetail } from '@/data';
import { radius, space, usePalette } from '@/theme/colors';

export function InfoSection({ d }: { d: ComplexDetail }) {
  const c = usePalette();
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle title="단지 정보" />
      <Card>
        <Row label="난방 방식" value={d.heating ?? '정보 없음'} />
        <Row label="복도 형태" value={d.hallType ?? '정보 없음'} />
        {d.far != null ? <Row label="용적률 · 건폐율" value={`${d.far}% · ${d.bcr ?? '-'}%`} /> : null}
        <Row label="지번 주소" value={d.jibunAddress} />
        <Row label="사용승인일" value={d.approvedDate} />
      </Card>
      <Card>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '800', marginBottom: space.xs }}>타입별 정보</Text>
        {d.areaTypes.length === 0 ? <Text style={{ color: c.textSub }}>거래 기록이 없어 타입 정보를 만들 수 없어요.</Text> : null}
        {d.areaTypes.map((a) => (
          <View key={a.exclusiveM2} style={{ paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>
                전용 {formatArea(a.exclusiveM2)}
                <Text style={{ color: c.textSub, fontSize: 13, fontWeight: '400' }}>  약 {a.pyeong ?? Math.round((a.exclusiveM2 / 3.305785) * 10) / 10}평(전용)</Text>
              </Text>
              <Text style={{ color: c.textSub, fontSize: 13 }}>1년 {a.sales1y ?? 0}건</Text>
            </View>
            <Text style={{ color: c.text, fontSize: 14, marginTop: 2 }}>
              매매 {a.lastSale ? `${formatManwon(a.lastSale.price)} (${a.lastSale.date}${a.lastSale.floor != null ? ` · ${a.lastSale.floor}층` : ''})` : '기록 없음'}
            </Text>
            <Text style={{ color: c.text, fontSize: 14 }}>
              전세 {a.lastJeonse ? `${formatManwon(a.lastJeonse.price)} (${a.lastJeonse.date})` : '기록 없음'}
            </Text>
          </View>
        ))}
        <Pressable
          onPress={() => Linking.openURL(externalSearchUrl('naver', d.name))}
          style={{ marginTop: space.sm, paddingVertical: 12, borderRadius: radius.md, backgroundColor: c.chip, alignItems: 'center' }}
          accessibilityRole="link">
          <Text style={{ color: c.text, fontWeight: '700' }}>📐 평면도 보기 (네이버부동산에서 열기)</Text>
        </Pressable>
        <Text style={{ color: c.textSub, fontSize: 12, marginTop: 6 }}>
          평면도는 공공데이터로 제공되지 않아, 외부 사이트에서 해당 단지를 열어 드려요. (다른 서비스 자료를 앱에 복사하지 않아요)
        </Text>
        <SourceNote source="국토교통부 매매·전월세 실거래가" asOf={d.lastSaleDate ?? ''} />
      </Card>
    </View>
  );
}

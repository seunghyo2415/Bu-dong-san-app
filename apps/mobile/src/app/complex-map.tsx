import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/ui';
import { dataSource, type BBox, type LatLng, type MapMarker } from '@/data';
import { buildBusLayer } from '@/features/commute/layer';
import { KAKAO_JS_KEY, KakaoMap } from '@/features/map/KakaoMap';
import { levelToMode } from '@/map-web/kakao-map-html';
import { editedLabel, useCommute } from '@/stores/commute';
import { radius, space, usePalette } from '@/theme/colors';

type Label = 'price' | 'none';

/**
 * 단지 위치 전체화면 지도.
 * 단지 정보 화면의 작은 지도를 누르면 열린다. 이 단지만 이름표로 보이고,
 * 통근버스 정류장·내 위치·주변 단지 보기를 켜고 끌 수 있다.
 */
export default function ComplexMapScreen() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ id: string; lat: string; lng: string; name?: string; price?: string }>();
  const center = useMemo<LatLng>(() => ({ lat: Number(p.lat), lng: Number(p.lng) }), [p.lat, p.lng]);
  const price = p.price ? Number(p.price) : null;

  const commute = useCommute();
  const [showBus, setShowBus] = useState(false);
  const [showNearby, setShowNearby] = useState(false);
  const [rvMode, setRvMode] = useState(false);
  const [label, setLabel] = useState<Label>('price');
  const [myLocation, setMyLocation] = useState<LatLng | null>(null);
  const [focus, setFocus] = useState<{ location: LatLng; level: number } | null>(null);
  const [view, setView] = useState<{ bbox: BBox; level: number } | null>(null);
  const [mapError, setMapError] = useState<string | null>(KAKAO_JS_KEY ? null : 'no-key');
  const [busStop, setBusStop] = useState<string | null>(null);
  const [movingStop, setMovingStop] = useState<string | null>(null);

  const busLayer = useMemo(
    () => (showBus ? buildBusLayer(commute.routes, commute.stops, commute.company) : null),
    [showBus, commute.routes, commute.stops, commute.company],
  );

  const onIdle = useCallback((bbox: BBox, level: number) => setView({ bbox, level }), []);

  // 주변 단지 보기를 켰을 때만 화면 안 단지를 불러온다
  const nearby = useQuery({
    queryKey: ['complex-map-nearby', view, p.id],
    queryFn: () => dataSource.getMapMarkers(view!.bbox, levelToMode(view!.level), {}),
    enabled: showNearby && !!view,
    placeholderData: (prev) => prev,
  });

  const markers = useMemo<MapMarker[]>(() => {
    const me: MapMarker = { kind: 'complex', id: p.id ?? 'me', name: p.name ?? '', location: center, recentPrice: price, pricePerPyeong: null };
    const others = showNearby ? (nearby.data ?? []).filter((m) => m.id !== p.id) : [];
    return [me, ...others];
  }, [p.id, p.name, center, price, showNearby, nearby.data]);

  const goToMyLocation = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    setMyLocation(loc);
    setFocus({ location: loc, level: 5 });
  };

  const onMapPressed = (pt: LatLng) => {
    if (!movingStop) return;
    const name = movingStop;
    Alert.alert('정류장 위치 옮기기', `「${name}」을(를) 누른 곳으로 옮길까요?`, [
      { text: '다시 고르기', style: 'cancel' },
      {
        text: '옮기기',
        onPress: () => {
          commute.setStop(name, { location: pt, status: 'manual', placeName: '지도에서 직접 지정', editedAt: new Date().toISOString() });
          setMovingStop(null);
          setBusStop(null);
        },
      },
    ]);
  };

  const noMap = !!mapError;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {!noMap ? (
        <KakaoMap
          initialCenter={center}
          initialLevel={3}
          markers={markers}
          priceLabel={label}
          focus={focus}
          myLocation={myLocation}
          busLayer={busLayer}
          roadviewMode={rvMode}
          onRoadviewPress={(pt) => router.push({ pathname: '/roadview', params: { lat: String(pt.lat), lng: String(pt.lng), name: '선택한 곳' } })}
          onIdle={onIdle}
          onMarkerPress={(m) => {
            if (m.kind === 'complex' && m.id !== p.id) router.push(`/complex/${m.id}`);
            else if (m.kind === 'region') setFocus({ location: m.location, level: 5 });
          }}
          onMapPress={onMapPressed}
          onBusStopPress={(n) => !movingStop && setBusStop(n)}
          onError={(msg) => setMapError(msg)}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
          <Text style={{ color: c.textSub, textAlign: 'center' }}>지도를 불러오지 못했어요. 카카오 JavaScript 키와 인터넷을 확인해 주세요.</Text>
        </View>
      )}

      {/* 상단: 뒤로가기 + 단지 이름 + 켜고 끄기 칩 */}
      <View style={[styles.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
        <View style={[styles.titleBar, { backgroundColor: c.card, borderColor: c.border }]}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="뒤로">
            <Ionicons name="chevron-back" size={24} color={c.text} />
          </Pressable>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800', flex: 1 }} numberOfLines={1}>
            {p.name}
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="🚶 거리뷰" active={rvMode} onPress={() => setRvMode((v) => !v)} />
          <Chip label="🏘 주변 단지" active={showNearby} onPress={() => setShowNearby((v) => !v)} />
          {commute.routes.length ? <Chip label="🚌 통근버스" active={showBus} onPress={() => setShowBus((v) => !v)} /> : null}
        </ScrollView>
      </View>

      {rvMode ? (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.primary, bottom: insets.bottom + space.lg }]}>
          <Text style={{ color: c.text, fontSize: 14, flex: 1 }}>🚶 지도에 보이는 <Text style={{ fontWeight: '800', color: c.primary }}>파란 길</Text>을 누르면 그 자리의 거리뷰가 열려요.</Text>
        </View>
      ) : null}

      {/* 통근버스 정류장을 눌렀을 때: 상태 + 위치 옮기기 */}
      {showBus && (busStop || movingStop) ? (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: movingStop ? c.primary : c.border, bottom: insets.bottom + space.lg }]}>
          <View style={{ flex: 1 }}>
            {movingStop ? (
              <>
                <Text style={{ color: c.primary, fontWeight: '800', fontSize: 15 }}>📍 「{movingStop}」 옮길 곳을 지도에서 누르세요</Text>
                <Text style={{ color: c.textSub, fontSize: 13, marginTop: 2 }}>지도를 움직여 정확한 곳을 찾은 뒤 누르면 돼요</Text>
              </>
            ) : (
              <>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>{busStop}</Text>
                <Text style={{ color: c.textSub, fontSize: 13, marginTop: 2 }}>
                  {editedLabel(commute.stops[busStop!]) ??
                    (commute.stops[busStop!]?.status === 'estimated' ? '앞뒤 정류장으로 추정한 위치' : placeNote(busStop!, commute.stops[busStop!]?.placeName))}
                </Text>
              </>
            )}
          </View>
          {movingStop ? (
            <Pressable onPress={() => setMovingStop(null)} hitSlop={10}>
              <Text style={{ color: c.textSub, fontWeight: '700' }}>취소</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => setMovingStop(busStop)} style={{ backgroundColor: c.primary, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 12 }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>위치 옮기기</Text>
            </Pressable>
          )}
        </View>
      ) : null}

      {!noMap ? (
        <View style={[styles.fabs, { bottom: insets.bottom + (showBus && (busStop || movingStop) ? 110 : space.xl) }]}>
          <Pressable
            onPress={() => setLabel((l) => (l === 'price' ? 'none' : 'price'))}
            style={[styles.fab, { backgroundColor: c.card, borderColor: c.border }]}
            accessibilityLabel={`이름표: ${label === 'price' ? '가격' : '이름만'}`}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{label === 'price' ? '가격' : '이름만'}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push({ pathname: '/roadview', params: { lat: String(center.lat), lng: String(center.lng), name: p.name ?? '' } })}
            style={[styles.fab, { backgroundColor: c.card, borderColor: c.border }]}
            accessibilityLabel="이 단지 거리뷰 보기">
            <Ionicons name="walk" size={22} color={c.primary} />
          </Pressable>
          <Pressable
            onPress={() => setFocus({ location: center, level: 3 })}
            style={[styles.fab, { backgroundColor: c.card, borderColor: c.border }]}
            accessibilityLabel="이 단지로 돌아가기">
            <Ionicons name="home" size={20} color={c.primary} />
          </Pressable>
          <Pressable
            onPress={goToMyLocation}
            style={[styles.fab, { backgroundColor: c.card, borderColor: c.border }]}
            accessibilityLabel="현재 위치로 이동">
            <Ionicons name="locate" size={22} color={c.primary} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg, zIndex: 2 },
  titleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    height: 50,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  chips: { gap: space.sm, paddingVertical: space.sm },
  card: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: space.md,
    zIndex: 3,
  },
  fabs: { position: 'absolute', right: space.lg, gap: space.sm, zIndex: 3 },
  fab: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});

/** 찾은 장소 이름이 정류장 이름과 같으면 되풀이하지 않는다 */
function placeNote(stop: string, place?: string | null) {
  return !place || place.replace(/\s/g, '') === stop.replace(/\s/g, '') ? '자동으로 찾은 위치' : place;
}

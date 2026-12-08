import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Card } from '@/components/ui';
import { TRAVEL_DEFAULTS, useTravel } from '@/stores/travel';
import { radius, space, usePalette } from '@/theme/colors';

const GROUPS = ['서류·돈', '전자기기', '옷', '날씨', '세면·위생', '기타'];

export default function TravelScreen() {
  const c = usePalette();
  const { checked, custom, toggle, add, removeCustom, resetChecks } = useTravel();
  const [text, setText] = useState('');
  const all = [...TRAVEL_DEFAULTS, ...custom];
  const done = all.filter((i) => checked[i.id]).length;

  return (
    <>
      <Stack.Screen options={{ title: '나트랑 준비물' }} />
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <Card>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>
            {done} / {all.length} 챙김
          </Text>
          <Text style={{ color: c.textSub, fontSize: 12, marginTop: 4 }}>체크 상태는 이 폰에만 저장돼요.</Text>
          <Pressable
            onPress={() => Alert.alert('체크 모두 해제', '체크 표시를 전부 지울까요?', [{ text: '취소' }, { text: '해제', onPress: resetChecks }])}
            style={{ marginTop: space.sm, alignSelf: 'flex-start' }}
          >
            <Text style={{ color: c.primary, fontWeight: '700' }}>체크 모두 해제</Text>
          </Pressable>
        </Card>

        {GROUPS.map((g) => {
          const list = all.filter((i) => i.group === g);
          if (!list.length) return null;
          return (
            <Card key={g}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '800', marginBottom: space.xs }}>{g}</Text>
              {list.map((i) => (
                <Pressable
                  key={i.id}
                  onPress={() => toggle(i.id)}
                  onLongPress={() => i.id.startsWith('c') && removeCustom(i.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: !!checked[i.id] }}
                  style={{ flexDirection: 'row', gap: space.sm, paddingVertical: 8 }}
                >
                  <Ionicons name={checked[i.id] ? 'checkbox' : 'square-outline'} size={22} color={checked[i.id] ? c.primary : c.textSub} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontSize: 15, textDecorationLine: checked[i.id] ? 'line-through' : 'none', opacity: checked[i.id] ? 0.5 : 1 }}>{i.name}</Text>
                    {i.memo ? <Text style={{ color: c.textSub, fontSize: 12, marginTop: 2 }}>{i.memo}</Text> : null}
                  </View>
                </Pressable>
              ))}
            </Card>
          );
        })}

        <Card>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>준비물 추가 (기타에 들어가요)</Text>
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="예: 카메라"
              placeholderTextColor={c.textSub}
              style={{ flex: 1, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10 }}
            />
            <Pressable
              onPress={() => { if (text.trim()) { add(text, '기타'); setText(''); } }}
              style={{ backgroundColor: c.primary, borderRadius: radius.md, paddingHorizontal: space.lg, justifyContent: 'center' }}
            >
              <Text style={{ color: '#fff', fontWeight: '800' }}>추가</Text>
            </Pressable>
          </View>
          <Text style={{ color: c.textSub, fontSize: 12, marginTop: 6 }}>추가한 항목은 길게 누르면 지워져요.</Text>
        </Card>
      </ScrollView>
    </>
  );
}

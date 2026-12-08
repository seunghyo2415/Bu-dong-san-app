import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type TravelItem = { id: string; name: string; group: string; memo: string };

/** 나트랑 여행 준비물 기본 목록 */
export const TRAVEL_DEFAULTS: TravelItem[] = [
  { id: 's1', name: "여권", group: "서류·돈", memo: "유효기간 6개월 이상 남았는지 확인 / 3명 모두" },
  { id: 's2', name: "항공권 e티켓 캡처", group: "서류·돈", memo: "" },
  { id: 's3', name: "숙소 예약 확인서", group: "서류·돈", memo: "" },
  { id: 's4', name: "픽업·마사지 예약 내역", group: "서류·돈", memo: "" },
  { id: 's5', name: "여행자 보험", group: "서류·돈", memo: "출발 전 가입, 증권 캡처" },
  { id: 's6', name: "해외결제 되는 카드", group: "서류·돈", memo: "" },
  { id: 's7', name: "베트남 동 (소액권 위주)", group: "서류·돈", memo: "" },
  { id: 's8', name: "마사지 팁용 잔돈", group: "서류·돈", memo: "보통 60분 5만 · 90분 7.5만 · 120분 10만 동 / 마사지 3~4회 × 3명분" },
  { id: 's9', name: "휴대폰 충전기 + 케이블", group: "전자기기", memo: "" },
  { id: 's10', name: "보조배터리", group: "전자기기", memo: "위탁 수하물 금지 → 기내 가방에" },
  { id: 's11', name: "eSIM 또는 유심", group: "전자기기", memo: "" },
  { id: 's12', name: "그랩 앱 설치 + 카드 등록", group: "전자기기", memo: "" },
  { id: 's13', name: "멀티탭 / 어댑터", group: "전자기기", memo: "베트남은 대부분 한국 플러그 그대로 사용 가능, 혹시 대비용" },
  { id: 's14', name: "반팔 · 반바지 4~5벌", group: "옷", memo: "낮에는 반팔로 충분" },
  { id: 's15', name: "얇은 긴팔 아우터", group: "옷", memo: "비 오면 20도 초반까지 내려가고, 실내 에어컨·밤 대비" },
  { id: 's16', name: "수영복 (+ 래시가드)", group: "옷", memo: "" },
  { id: 's17', name: "잠옷 · 속옷 5일치", group: "옷", memo: "" },
  { id: 's18', name: "마지막 날 갈아입을 옷 1벌", group: "옷", memo: "" },
  { id: 's19', name: "한국 겨울 외투", group: "옷", memo: "" },
  { id: 's20', name: "슬리퍼 · 샌들", group: "옷", memo: "수영장, 비 오는 날" },
  { id: 's21', name: "편한 운동화", group: "옷", memo: "" },
  { id: 's22', name: "접이식 우산 또는 우비", group: "날씨", memo: "12월은 우기 끝물이라 소나기 잦음" },
  { id: 's23', name: "휴대폰 방수팩", group: "날씨", memo: "수영장, 갑작스러운 비" },
  { id: 's24', name: "선크림 · 선글라스 · 모자", group: "날씨", memo: "흐려도 해 나면 햇볕 강함" },
  { id: 's25', name: "모기 기피제", group: "날씨", memo: "우기 막바지라 모기 있음" },
  { id: 's26', name: "세면도구 · 칫솔 · 치약", group: "세면·위생", memo: "숙소 어메니티 없을 때 대비" },
  { id: 's27', name: "화장품 · 클렌징", group: "세면·위생", memo: "" },
  { id: 's28', name: "물티슈 · 손소독제", group: "세면·위생", memo: "시장, 해산물 식당" },
  { id: 's29', name: "비상약", group: "세면·위생", memo: "지사제, 소화제(해산물 많이 먹는 일정), 해열진통제, 밴드, 개인 복용약" },
  { id: 's30', name: "지퍼백 · 비닐봉지", group: "기타", memo: "젖은 수영복, 마지막 날 짐 정리" },
  { id: 's31', name: "작은 크로스백", group: "기타", memo: "" },
  { id: 's32', name: "접이식 보조가방", group: "기타", memo: "" },
  { id: 's33', name: "목베개 · 얇은 담요", group: "기타", memo: "" },
];

type State = {
  checked: Record<string, boolean>;
  custom: TravelItem[];
  toggle: (id: string) => void;
  add: (name: string, group: string) => void;
  removeCustom: (id: string) => void;
  resetChecks: () => void;
};

/** 체크 상태·추가한 항목은 이 폰에만 저장된다 */
export const useTravel = create<State>()(
  persist(
    (set) => ({
      checked: {},
      custom: [],
      toggle: (id) => set((s) => ({ checked: { ...s.checked, [id]: !s.checked[id] } })),
      add: (name, group) =>
        set((s) => ({ custom: [...s.custom, { id: 'c' + Date.now(), name: name.trim(), group, memo: '' }] })),
      removeCustom: (id) => set((s) => ({ custom: s.custom.filter((x) => x.id !== id) })),
      resetChecks: () => set({ checked: {} }),
    }),
    { name: 'travel-checklist', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

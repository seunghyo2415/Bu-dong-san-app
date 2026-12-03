import { formatManwon } from '@ulsan/shared';

import type { SavedListing } from '@/stores/listings';

export const DEAL_LABEL = { sale: '매매', jeonse: '전세', monthly: '월세' } as const;

export function listingPriceText(l: Pick<SavedListing, 'price' | 'dealType' | 'monthlyRent'>) {
  if (l.price == null) return '가격 미입력';
  return l.dealType === 'monthly' ? `${formatManwon(l.price)} / 월 ${l.monthlyRent ?? '-'}만` : formatManwon(l.price);
}

/** 매매·전세 금액이 1,000만원 미만이면 읽는 중 틀렸을 가능성이 커서 확인을 권한다 */
export function priceLooksWrong(l: Pick<SavedListing, 'price' | 'dealType'>) {
  return l.price != null && l.dealType !== 'monthly' && l.price < 1000;
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatManwonKo, dealAmountText, dealShareText, SHARE_SOURCE, APP_NAME } from '../public/share.js';

const complex = { aptNm: '반포자이', regionName: '서울특별시 서초구', umdNm: '반포동' };

test('금액 한국식 표기: 억+만원, 억만, 만원만', () => {
  assert.equal(formatManwonKo(123000), '12억 3,000만원');
  assert.equal(formatManwonKo(10000), '1억원');
  assert.equal(formatManwonKo(9500), '9,500만원');
  assert.equal(formatManwonKo(300000), '30억원');
  assert.equal(formatManwonKo(0), '0만원');
});

test('거래 종류별 금액 문구', () => {
  assert.equal(dealAmountText({ type: 'trade', price: 123000 }), '12억 3,000만원');
  assert.equal(dealAmountText({ type: 'jeonse', deposit: 80000 }), '전세금 8억원');
  assert.equal(dealAmountText({ type: 'monthly', deposit: 10000, monthlyRent: 150 }), '보증금 1억원 / 월세 150만원');
});

test('카톡 복사 문구: 매매 전체 구성', () => {
  const text = dealShareText(
    { type: 'trade', date: '2026-12-20', price: 123000, area: 84.93, floor: 12, dong: '101', dealingGbn: '중개거래' },
    complex,
  );
  assert.match(text, /\[실거래 소식\] 반포자이 매매/);
  assert.match(text, /서울특별시 서초구 반포동/);
  assert.match(text, /84\.93㎡ \(25\.7평\) · 12층 · 101동/);
  assert.match(text, /12억 3,000만원/);
  assert.match(text, /계약일 2026년 12월 20일 · 중개거래/);
  assert.match(text, new RegExp(`출처: ${SHARE_SOURCE}`));
  assert.match(text, /참고용입니다/);
  assert.match(text, new RegExp(`- ${APP_NAME}`));
});

test('카톡 복사 문구: 전세·월세·해제 거래', () => {
  const jeonse = dealShareText({ type: 'jeonse', date: '2026-11-02', deposit: 150000, area: 59.9, floor: 3 }, complex);
  assert.match(jeonse, /반포자이 전세/);
  assert.match(jeonse, /전세금 15억원/);

  const monthly = dealShareText({ type: 'monthly', date: '2026-11-05', deposit: 5000, monthlyRent: 120, area: 49.5, floor: 7 }, complex);
  assert.match(monthly, /반포자이 월세/);
  assert.match(monthly, /보증금 5,000만원 \/ 월세 120만원/);

  const canceled = dealShareText({ type: 'trade', date: '2026-10-01', price: 90000, area: 84.9, floor: 5, canceled: true }, complex);
  assert.match(canceled, /매매 \(해제\)/);
});

test('단지 정보가 없어도 거래의 aptNm·umdNm으로 문구 생성', () => {
  const text = dealShareText({ type: 'trade', date: '2026-12-01', price: 50000, area: 59, floor: 2, aptNm: '테스트아파트', umdNm: '역삼동' });
  assert.match(text, /테스트아파트 매매/);
  assert.match(text, /역삼동/);
  assert.match(text, /5억원/);
});

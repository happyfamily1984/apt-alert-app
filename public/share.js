// PRO 공유 기능: 카톡 복사 문구 + 카드뉴스 이미지 (1080x1080)
// 순수 함수(문구·금액 표기)는 Node 테스트에서 그대로 검증한다. canvas 부분은 브라우저 전용.

export const SHARE_TYPES = { trade: '매매', jeonse: '전세', monthly: '월세' };
export const SHARE_SOURCE = '국토교통부 실거래가 공개시스템';
export const SHARE_DISCLAIMER = '신고 기준 자료로 실제 거래와 다를 수 있어 참고용입니다.';
export const APP_NAME = '아파트 실거래가 알리미';

/** 금액(만원) → 한국식 표기. 123000 → '12억 3,000만원', 9500 → '9,500만원', 10000 → '1억원' */
export function formatManwonKo(v) {
  const n = Math.round(Number(v) || 0);
  const eok = Math.floor(n / 10000);
  const rest = n % 10000;
  if (eok && rest) return `${eok}억 ${rest.toLocaleString('en-US')}만원`;
  if (eok) return `${eok}억원`;
  return `${rest.toLocaleString('en-US')}만원`;
}

/** 거래 종류별 금액 문구. 매매 '12억 3,000만원', 전세 '전세금 8억원', 월세 '보증금 1억원 / 월세 150만원' */
export function dealAmountText(d) {
  if (d.type === 'trade') return formatManwonKo(d.price);
  if (d.type === 'jeonse') return `전세금 ${formatManwonKo(d.deposit)}`;
  return `보증금 ${formatManwonKo(d.deposit)} / 월세 ${Number(d.monthlyRent || 0).toLocaleString('en-US')}만원`;
}

const areaText = (d) => {
  const m2 = Math.round(Number(d.area) * 100) / 100;
  const pyeong = (Number(d.area) / 3.3058).toFixed(1);
  return `${m2}㎡ (${pyeong}평)`;
};

const dateText = (iso) => {
  const [y, m, day] = String(iso || '').split('-').map(Number);
  return y ? `${y}년 ${m}월 ${day}일` : '';
};

/**
 * 카톡에 붙여넣는 실거래 문구.
 * @param {object} d 거래 {type, date, price|deposit, monthlyRent, area, floor, dong?, canceled?, dealingGbn?, contractType?}
 * @param {object} complex 단지 {aptNm, regionName?, umdNm?}
 */
export function dealShareText(d, complex = {}) {
  const name = complex.aptNm || d.aptNm || '아파트';
  const place = [complex.regionName, complex.umdNm || d.umdNm].filter(Boolean).join(' ');
  const lines = [
    `[실거래 소식] ${name} ${SHARE_TYPES[d.type] || ''}${d.canceled ? ' (해제)' : ''}`.trim(),
    place,
    `${areaText(d)} · ${d.floor}층${d.dong ? ` · ${d.dong}동` : ''}`,
    dealAmountText(d),
    `계약일 ${dateText(d.date)}${d.dealingGbn ? ` · ${d.dealingGbn}` : ''}${d.contractType ? ` · ${d.contractType}` : ''}`,
    '',
    `출처: ${SHARE_SOURCE}`,
    `※ ${SHARE_DISCLAIMER}`,
    `- ${APP_NAME}`,
  ];
  return lines.filter((l, i) => l || i > 0).join('\n');
}

// ---------- 카드뉴스 이미지 (canvas, 브라우저 전용) ----------

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 긴 단지명은 폭에 맞게 글자 크기를 줄인다 */
function fitFont(ctx, text, maxWidth, startSize, weight = 700) {
  let size = startSize;
  const family = `'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`;
  while (size > 28) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 4;
  }
  return size;
}

/**
 * 1080x1080 카드뉴스를 canvas에 그린다. 딥다크·글래스·골드 포인트, 앱 이름 워터마크 포함.
 * @returns {HTMLCanvasElement} 전달받은 canvas (없으면 새로 만든다)
 */
export function drawShareCard(d, complex = {}, canvas) {
  const S = 1080;
  const cv = canvas || document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const name = complex.aptNm || d.aptNm || '아파트';
  const place = [complex.regionName, complex.umdNm || d.umdNm].filter(Boolean).join(' ');

  // 배경: 딥다크 그라데이션 + 골드 글로우
  const bg = ctx.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, '#060709');
  bg.addColorStop(0.55, '#0d1320');
  bg.addColorStop(1, '#131a2c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);
  const glow = ctx.createRadialGradient(S * 0.82, S * 0.12, 0, S * 0.82, S * 0.12, 560);
  glow.addColorStop(0, 'rgba(217,180,106,0.35)');
  glow.addColorStop(1, 'rgba(217,180,106,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);

  // 글래스 카드
  roundRect(ctx, 64, 64, S - 128, S - 128, 48);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(217,180,106,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const left = 128;
  const maxW = S - 256;
  ctx.textBaseline = 'top';

  // 상단: 실거래 소식 + 거래 종류 배지
  ctx.fillStyle = '#d9b46a';
  ctx.font = `700 40px 'Pretendard', 'Apple SD Gothic Neo', sans-serif`;
  ctx.fillText('실거래 소식', left, 132);
  const badge = `${SHARE_TYPES[d.type] || ''}${d.canceled ? ' · 해제' : ''}`;
  ctx.font = `700 36px 'Pretendard', 'Apple SD Gothic Neo', sans-serif`;
  const bw = ctx.measureText(badge).width + 48;
  roundRect(ctx, S - 128 - bw, 124, bw, 64, 32);
  ctx.fillStyle = 'rgba(217,180,106,0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(217,180,106,0.6)';
  ctx.stroke();
  ctx.fillStyle = '#e8cf96';
  ctx.fillText(badge, S - 128 - bw + 24, 138);

  // 단지명 · 위치
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, name, maxW, 84, 800);
  ctx.fillText(name, left, 224);
  if (place) {
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = `500 40px 'Pretendard', 'Apple SD Gothic Neo', sans-serif`;
    ctx.fillText(place, left, 336);
  }

  // 금액 (골드, 가장 크게)
  const amount = dealAmountText(d);
  ctx.fillStyle = '#e8cf96';
  fitFont(ctx, amount, maxW, 108, 800);
  ctx.fillText(amount, left, 448);

  // 상세 정보
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `600 46px 'Pretendard', 'Apple SD Gothic Neo', sans-serif`;
  ctx.fillText(`${areaText(d)} · ${d.floor}층${d.dong ? ` · ${d.dong}동` : ''}`, left, 616);
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = `500 42px 'Pretendard', 'Apple SD Gothic Neo', sans-serif`;
  ctx.fillText(`계약일 ${dateText(d.date)}${d.dealingGbn ? ` · ${d.dealingGbn}` : ''}`, left, 692);

  // 구분선 + 출처·참고용·워터마크
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(left, 800);
  ctx.lineTo(S - 128, 800);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `500 34px 'Pretendard', 'Apple SD Gothic Neo', sans-serif`;
  ctx.fillText(`출처: ${SHARE_SOURCE}`, left, 836);
  ctx.fillText(`※ ${SHARE_DISCLAIMER}`, left, 890);
  ctx.fillStyle = '#d9b46a';
  ctx.font = `800 38px 'Pretendard', 'Apple SD Gothic Neo', sans-serif`;
  ctx.fillText(APP_NAME, left, 952);

  return cv;
}

/** 카드 이미지를 PNG Blob으로 반환 */
export async function shareCardBlob(d, complex = {}) {
  // canvas는 글꼴이 로드되기 전이면 기본 글꼴로 그리므로 Pretendard를 먼저 불러 둔다
  try { await Promise.all(['500', '600', '700', '800'].map((w) => document.fonts?.load(`${w} 40px Pretendard`))); } catch { /* 무시 */ }
  const cv = drawShareCard(d, complex);
  return new Promise((resolve, reject) => {
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error('카드 이미지를 만들지 못했습니다'))), 'image/png');
  });
}

/** 문구 복사 (안드로이드 앱은 네이티브 클립보드, 그 외 클립보드 API → textarea 폴백) */
export async function copyShareText(d, complex = {}) {
  const text = dealShareText(d, complex);
  try { if (globalThis.AndroidBridge?.copyText?.(text)) return text; } catch { /* 브리지 없음 */ }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  return text;
}

/** Blob → base64 (data: 접두어 없이) */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('카드 이미지를 읽지 못했습니다'));
    r.readAsDataURL(blob);
  });
}

/**
 * 카드 이미지 공유. Web Share(파일) 가능하면 공유 시트,
 * 안 되면(안드로이드 WebView) 네이티브 공유(AndroidBridge.shareImage: FileProvider + 공유 Intent),
 * 그것도 없으면 PNG 다운로드로 폴백.
 * @returns {'shared'|'downloaded'}
 */
export async function shareCardImage(d, complex = {}) {
  const blob = await shareCardBlob(d, complex);
  const file = new File([blob], `실거래-${complex.aptNm || d.aptNm || '아파트'}.png`, { type: 'image/png' });
  const text = dealShareText(d, complex);
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: `${complex.aptNm || ''} 실거래`, text });
    return 'shared';
  }
  const native = globalThis.AndroidBridge;
  if (native?.shareImage) {
    if (native.shareImage(await blobToBase64(blob), file.name, text)) return 'shared';
    throw new Error('공유 화면을 열지 못했어요');
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

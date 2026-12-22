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

/** 단지명 해시 → 스카이라인 시드 (단지마다 다른 풍경, 같은 단지는 항상 같은 그림) */
function seedFrom(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 아파트 스카이라인 실루엣을 직접 그린다 (외부 이미지 없음).
 * 뒤층은 옅게, 앞층은 진하게, 창문 불빛은 따뜻한 금빛으로 점등.
 */
function drawSkyline(ctx, S, baseY, seed) {
  const rand = mulberry32(seed);
  const layers = [
    { color: 'rgba(58,74,110,0.55)', minH: 170, maxH: 295, winAlpha: 0.35, litRatio: 0.22 },
    { color: '#0a0f1c', minH: 120, maxH: 240, winAlpha: 0.95, litRatio: 0.38 },
  ];
  for (const layer of layers) {
    let x = -20;
    while (x < S + 20) {
      const w = 78 + rand() * 92;
      const h = layer.minH + rand() * (layer.maxH - layer.minH);
      const top = baseY - h;
      ctx.fillStyle = layer.color;
      ctx.fillRect(x, top, w, h + 4);
      // 옥탑·안테나
      if (rand() < 0.5) ctx.fillRect(x + w * 0.32, top - 16, w * 0.36, 16);
      if (rand() < 0.3) {
        ctx.fillRect(x + w / 2 - 1.5, top - 52, 3, 52);
        ctx.fillStyle = 'rgba(255,120,110,0.9)';
        ctx.beginPath(); ctx.arc(x + w / 2, top - 56, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = layer.color;
      }
      // 창문 불빛
      const cols = Math.max(2, Math.floor(w / 26));
      const rows = Math.max(3, Math.floor(h / 34));
      const cw = w / cols, ch = h / rows;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (rand() > layer.litRatio) continue;
          const warm = rand();
          ctx.fillStyle = warm < 0.72
            ? `rgba(255,205,130,${(0.45 + rand() * 0.55) * layer.winAlpha})`
            : `rgba(210,228,255,${(0.4 + rand() * 0.5) * layer.winAlpha})`;
          ctx.fillRect(x + c * cw + cw * 0.28, top + r * ch + ch * 0.3, cw * 0.44, ch * 0.4);
        }
      }
      x += w + 6 + rand() * 22;
    }
  }
}

/** 평당가 문구. 매매 '평당 4,788만원', 전세 '평당 전세금 …', 월세 '평당 월세 …' */
function pyeongPriceText(d) {
  const pyeong = Number(d.area) / 3.3058;
  if (!pyeong || !isFinite(pyeong)) return '';
  if (d.type === 'trade') return `평당 ${formatManwonKo(d.price / pyeong)}`;
  if (d.type === 'jeonse') return `평당 전세금 ${formatManwonKo(d.deposit / pyeong)}`;
  const per = (Number(d.monthlyRent || 0) / pyeong).toFixed(1);
  return `평당 월세 ${per}만원`;
}

/**
 * 1080x1080 카드뉴스를 canvas에 그린다.
 * 딥다크 밤하늘 + 아파트 스카이라인 히어로(직접 그림) + 골드 금액, 앱 이름 워터마크 포함.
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
  const family = `'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`;

  // 배경: 밤하늘 그라데이션 + 골드 글로우 + 달
  const bg = ctx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, '#05070d');
  bg.addColorStop(0.45, '#0b1220');
  bg.addColorStop(0.78, '#16223c');
  bg.addColorStop(1, '#0a0f1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);
  const glow = ctx.createRadialGradient(S * 0.84, S * 0.1, 0, S * 0.84, S * 0.1, 600);
  glow.addColorStop(0, 'rgba(232,207,150,0.32)');
  glow.addColorStop(1, 'rgba(232,207,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);
  // 별
  const starRand = mulberry32(seedFrom(name) ^ 0x9e3779b9);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.12 + starRand() * 0.5})`;
    ctx.beginPath();
    ctx.arc(starRand() * S, starRand() * S * 0.52, starRand() * 1.8 + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // 초승달
  ctx.fillStyle = '#f3dfae';
  ctx.beginPath(); ctx.arc(S - 292, 158, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0a101d';
  ctx.beginPath(); ctx.arc(S - 265, 140, 38, 0, Math.PI * 2); ctx.fill();

  const left = 76;
  const maxW = S - left * 2;
  ctx.textBaseline = 'top';

  // 상단: 실거래 소식 + 거래 종류 배지
  ctx.fillStyle = '#d9b46a';
  ctx.font = `700 38px ${family}`;
  ctx.fillText('실거래 소식', left, 76);
  const badge = `${SHARE_TYPES[d.type] || ''}${d.canceled ? ' · 해제' : ''}`;
  ctx.font = `700 36px ${family}`;
  const bw = ctx.measureText(badge).width + 52;
  roundRect(ctx, S - left - bw, 66, bw, 66, 33);
  ctx.fillStyle = d.canceled ? 'rgba(255,120,110,0.14)' : 'rgba(217,180,106,0.16)';
  ctx.fill();
  ctx.strokeStyle = d.canceled ? 'rgba(255,140,130,0.65)' : 'rgba(217,180,106,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = d.canceled ? '#ffb3ab' : '#e8cf96';
  ctx.fillText(badge, S - left - bw + 26, 80);

  // 단지명 · 위치
  ctx.fillStyle = '#ffffff';
  const nameSize = fitFont(ctx, name, maxW - 150, 96, 800);
  ctx.fillText(name, left, 168);
  let y = 168 + nameSize + 22;
  if (place) {
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = `500 40px ${family}`;
    ctx.fillText(place, left, y);
    y += 62;
  }

  // 골드 구분선
  const line = ctx.createLinearGradient(left, 0, left + 180, 0);
  line.addColorStop(0, '#d9b46a');
  line.addColorStop(1, 'rgba(217,180,106,0)');
  ctx.fillStyle = line;
  ctx.fillRect(left, y + 14, 180, 5);
  y += 52;

  // 금액 (골드 그라데이션, 가장 크게) + 평당가 칩
  const amount = dealAmountText(d);
  const amtSize = fitFont(ctx, amount, maxW, 122, 800);
  const gold = ctx.createLinearGradient(left, y, left, y + amtSize);
  gold.addColorStop(0, '#f6e3b4');
  gold.addColorStop(0.55, '#e8cf96');
  gold.addColorStop(1, '#c9a227');
  ctx.fillStyle = gold;
  ctx.fillText(amount, left, y);
  y += amtSize + 30;

  const per = pyeongPriceText(d);
  if (per) {
    ctx.font = `700 38px ${family}`;
    const pw = ctx.measureText(per).width + 48;
    roundRect(ctx, left, y, pw, 64, 32);
    ctx.fillStyle = 'rgba(217,180,106,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(217,180,106,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#e8cf96';
    ctx.fillText(per, left + 24, y + 12);
    y += 88;
  }

  // 상세 칩: 면적 · 층/동 · 계약일 (넘치면 다음 줄로)
  const chips = [
    areaText(d),
    `${d.floor}층${d.dong ? ` · ${d.dong}동` : ''}`,
    `계약일 ${dateText(d.date)}${d.dealingGbn ? ` · ${d.dealingGbn}` : ''}`,
  ];
  ctx.font = `600 36px ${family}`;
  let cx = left;
  for (const chip of chips) {
    const cw = ctx.measureText(chip).width + 44;
    if (cx + cw > S - left && cx > left) { cx = left; y += 78; }
    roundRect(ctx, cx, y, cw, 62, 31);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(chip, cx + 22, y + 12);
    cx += cw + 16;
  }

  // 스카이라인 히어로 (하단)
  drawSkyline(ctx, S, S, seedFrom(name));

  // 하단 가독성 그라데이션 + 출처·참고용·워터마크
  const fade = ctx.createLinearGradient(0, S - 300, 0, S);
  fade.addColorStop(0, 'rgba(3,5,10,0)');
  fade.addColorStop(0.55, 'rgba(3,5,10,0.72)');
  fade.addColorStop(1, 'rgba(3,5,10,0.94)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, S - 300, S, 300);

  ctx.fillStyle = 'rgba(255,255,255,0.66)';
  ctx.font = `500 33px ${family}`;
  ctx.fillText(`출처: ${SHARE_SOURCE}`, left, S - 148);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = `500 30px ${family}`;
  ctx.fillText(`※ ${SHARE_DISCLAIMER}`, left, S - 100);
  ctx.fillStyle = '#d9b46a';
  ctx.font = `800 36px ${family}`;
  const appW = ctx.measureText(APP_NAME).width;
  ctx.fillText(APP_NAME, S - left - appW, S - 62);

  return cv;
}

/** 카드 이미지를 PNG Blob으로 반환 */
export function shareCardBlob(d, complex = {}) {
  const cv = drawShareCard(d, complex);
  return new Promise((resolve, reject) => {
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error('카드 이미지를 만들지 못했습니다'))), 'image/png');
  });
}

/** 문구 복사 (클립보드 API 실패 시 textarea 폴백) */
export async function copyShareText(d, complex = {}) {
  const text = dealShareText(d, complex);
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

/**
 * 카드 이미지 공유. Web Share(파일) 가능하면 공유 시트, 아니면 PNG 다운로드로 폴백.
 * 안드로이드 앱(WebView)에서는 클로드코드가 네이티브 공유 브리지를 붙이면 그쪽이 우선한다.
 * @returns {'shared'|'downloaded'}
 */
export async function shareCardImage(d, complex = {}) {
  const blob = await shareCardBlob(d, complex);
  const file = new File([blob], `실거래-${complex.aptNm || d.aptNm || '아파트'}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: `${complex.aptNm || ''} 실거래`, text: dealShareText(d, complex) });
    return 'shared';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

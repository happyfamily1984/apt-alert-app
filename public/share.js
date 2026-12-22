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

/** 평당가 문구. 매매 '평당 4,788만원', 전세 '평당 전세금 …', 월세 '평당 월세 …' */
function pyeongPriceText(d) {
  const pyeong = Number(d.area) / 3.3058;
  if (!pyeong || !isFinite(pyeong)) return '';
  if (d.type === 'trade') return `평당 ${formatManwonKo(d.price / pyeong)}`;
  if (d.type === 'jeonse') return `평당 전세금 ${formatManwonKo(d.deposit / pyeong)}`;
  const per = (Number(d.monthlyRent || 0) / pyeong).toFixed(1);
  return `평당 월세 ${per}만원`;
}

// 히어로 사진은 한 번만 불러 캐시한다. 실패하면 null → 딥다크 그라데이션 폴백.
let heroPromise = null;
function loadHeroImage() {
  if (!heroPromise) {
    heroPromise = new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = 'img/share-hero.jpg';
      } catch { resolve(null); }
    });
  }
  return heroPromise;
}

/**
 * 1080x1080 카드뉴스를 canvas에 그린다.
 * 황혼 서울 히어로 사진 + 어둡게 깔리는 오버레이 + 하단 글래스 패널, 골드 금액, 앱 이름 워터마크.
 * @param {object} [heroImg] 미리 불러온 히어로 이미지 (테스트·렌더링용). 없으면 img/share-hero.jpg를 불러온다.
 * @returns {Promise<HTMLCanvasElement>} 전달받은 canvas (없으면 새로 만든다)
 */
export async function drawShareCard(d, complex = {}, canvas, heroImg) {
  const S = 1080;
  const cv = canvas || document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const name = complex.aptNm || d.aptNm || '아파트';
  const place = [complex.regionName, complex.umdNm || d.umdNm].filter(Boolean).join(' ');
  const family = `'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`;

  // 배경: 히어로 사진 (cover) 또는 딥다크 그라데이션 폴백
  const hero = heroImg !== undefined ? heroImg : await loadHeroImage();
  if (hero) {
    const scale = Math.max(S / hero.width, S / hero.height);
    const w = hero.width * scale, h = hero.height * scale;
    ctx.drawImage(hero, (S - w) / 2, (S - h) / 2, w, h);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0, '#05070d');
    bg.addColorStop(0.5, '#0e1830');
    bg.addColorStop(1, '#0a0f1c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    const glow = ctx.createRadialGradient(S * 0.82, S * 0.12, 0, S * 0.82, S * 0.12, 620);
    glow.addColorStop(0, 'rgba(232,207,150,0.28)');
    glow.addColorStop(1, 'rgba(232,207,150,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, S, S);
  }

  // 오버레이: 상단 하늘은 글자용으로 어둡게, 중간 사진은 살리고, 하단은 패널 뒤로 깊게
  const overlay = ctx.createLinearGradient(0, 0, 0, S);
  overlay.addColorStop(0, 'rgba(4,7,14,0.72)');
  overlay.addColorStop(0.38, 'rgba(4,7,14,0.42)');
  overlay.addColorStop(0.62, 'rgba(4,7,14,0.18)');
  overlay.addColorStop(0.82, 'rgba(4,7,14,0.55)');
  overlay.addColorStop(1, 'rgba(4,7,14,0.88)');
  ctx.fillStyle = overlay;
  ctx.fillRect(0, 0, S, S);
  // 좌측 비네트 (글자 뒤 대비 보강)
  const side = ctx.createLinearGradient(0, 0, S * 0.85, 0);
  side.addColorStop(0, 'rgba(4,7,14,0.38)');
  side.addColorStop(1, 'rgba(4,7,14,0)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, S, S * 0.66);

  const left = 72;
  const maxW = S - left * 2;
  ctx.textBaseline = 'top';
  const textShadow = () => { ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 4; };
  const noShadow = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; };

  // 상단: 실거래 소식 + 거래 종류 배지
  textShadow();
  ctx.fillStyle = '#d9b46a';
  ctx.font = `700 37px ${family}`;
  ctx.fillText('실거래 소식', left, 70);
  const badge = `${SHARE_TYPES[d.type] || ''}${d.canceled ? ' · 해제' : ''}`;
  ctx.font = `700 35px ${family}`;
  const bw = ctx.measureText(badge).width + 52;
  noShadow();
  roundRect(ctx, S - left - bw, 60, bw, 64, 32);
  ctx.fillStyle = d.canceled ? 'rgba(90,26,24,0.55)' : 'rgba(10,14,24,0.45)';
  ctx.fill();
  ctx.strokeStyle = d.canceled ? 'rgba(255,140,130,0.8)' : 'rgba(217,180,106,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = d.canceled ? '#ffb3ab' : '#e8cf96';
  ctx.fillText(badge, S - left - bw + 26, 74);

  // 단지명 · 위치 (어두운 하늘 영역)
  textShadow();
  ctx.fillStyle = '#ffffff';
  const nameSize = fitFont(ctx, name, maxW - 170, 94, 800);
  ctx.fillText(name, left, 156);
  let y = 156 + nameSize + 20;
  if (place) {
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `500 39px ${family}`;
    ctx.fillText(place, left, y);
    y += 60;
  }

  // 골드 구분선
  noShadow();
  const line = ctx.createLinearGradient(left, 0, left + 190, 0);
  line.addColorStop(0, '#d9b46a');
  line.addColorStop(1, 'rgba(217,180,106,0)');
  ctx.fillStyle = line;
  ctx.fillRect(left, y + 16, 190, 5);
  y += 54;

  // 금액 (골드 그라데이션, 가장 크게) + 평당가 칩
  textShadow();
  const amount = dealAmountText(d);
  const amtSize = fitFont(ctx, amount, maxW, 120, 800);
  const gold = ctx.createLinearGradient(left, y, left, y + amtSize);
  gold.addColorStop(0, '#f8e7bc');
  gold.addColorStop(0.55, '#e8cf96');
  gold.addColorStop(1, '#cfa93a');
  ctx.fillStyle = gold;
  ctx.fillText(amount, left, y);
  y += amtSize + 28;
  noShadow();

  const per = pyeongPriceText(d);
  if (per) {
    ctx.font = `700 37px ${family}`;
    const pw = ctx.measureText(per).width + 48;
    roundRect(ctx, left, y, pw, 62, 31);
    ctx.fillStyle = 'rgba(10,14,24,0.5)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(217,180,106,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#e8cf96';
    ctx.fillText(per, left + 24, y + 11);
  }

  // 하단 글래스 패널: 상세 칩 + 출처·참고용·워터마크
  const panelX = 48, panelW = S - 96, panelH = 340, panelY = S - 44 - panelH;
  roundRect(ctx, panelX, panelY, panelW, panelH, 36);
  ctx.fillStyle = 'rgba(7,11,20,0.66)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(217,180,106,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // 패널 상단 골드 하이라이트
  const hl = ctx.createLinearGradient(panelX, 0, panelX + panelW, 0);
  hl.addColorStop(0, 'rgba(217,180,106,0)');
  hl.addColorStop(0.5, 'rgba(232,207,150,0.75)');
  hl.addColorStop(1, 'rgba(217,180,106,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(panelX + 60, panelY, panelW - 120, 2);

  const px = panelX + 40;
  const pMax = panelX + panelW - 40;
  let py = panelY + 34;

  const chips = [
    areaText(d),
    `${d.floor}층${d.dong ? ` · ${d.dong}동` : ''}`,
    `계약일 ${dateText(d.date)}${d.dealingGbn ? ` · ${d.dealingGbn}` : ''}`,
  ];
  ctx.font = `600 35px ${family}`;
  let cx = px;
  for (const chip of chips) {
    const cw = ctx.measureText(chip).width + 44;
    if (cx + cw > pMax && cx > px) { cx = px; py += 76; }
    roundRect(ctx, cx, py, cw, 60, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(chip, cx + 22, py + 11);
    cx += cw + 14;
  }
  py += 88;

  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(pMax, py);
  ctx.stroke();
  py += 26;

  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `500 32px ${family}`;
  ctx.fillText(`출처: ${SHARE_SOURCE}`, px, py);
  // 앱 이름 워터마크는 출처 줄 오른쪽에 (참고용 문구와 겹치지 않게)
  ctx.fillStyle = '#d9b46a';
  ctx.font = `800 34px ${family}`;
  const appW = ctx.measureText(APP_NAME).width;
  ctx.fillText(APP_NAME, pMax - appW, py - 2);
  py += 48;
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = `500 29px ${family}`;
  ctx.fillText(`※ ${SHARE_DISCLAIMER}`, px, py);

  return cv;
}

/** 카드 이미지를 PNG Blob으로 반환 (히어로 이미지 로드까지 기다린다) */
export async function shareCardBlob(d, complex = {}) {
  // canvas는 글꼴이 로드되기 전이면 기본 글꼴로 그리므로 Pretendard를 먼저 불러 둔다
  try { await Promise.all(['500', '600', '700', '800'].map((w) => document.fonts?.load(`${w} 40px Pretendard`))); } catch { /* 무시 */ }
  const cv = await drawShareCard(d, complex);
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

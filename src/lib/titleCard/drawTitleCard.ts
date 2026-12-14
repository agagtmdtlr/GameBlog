/**
 * 제목 카드 그림 (2026-12-13 사용자 요청: 로파이 영상 표지처럼 장면 위에 큰 제목과 작은 손글씨 부제).
 * 가로로 긴 캔버스 한가운데에 굵고 둥근 제목을 꽉 차게 쓰고, 그 아래 조금 오른쪽에 손글씨 부제를 살짝 기울여 겹친다.
 * 배경은 투명하다. 스크린 패스 `titleCard`(lib/shading/post)가 장면 위에 덮는다. 글꼴은 `loadTitleCardFonts`로 먼저 불러 둔다.
 */
export interface TitleCardStyle {
  readonly title: string;
  readonly subtitle?: string;
  /** 제목·부제 글꼴 이름 (CSS font-family). 불러오지 못하면 대체 글꼴로 그린다 */
  /** 제목을 대문자로 그린다 */
  readonly titleUppercase?: boolean;
  readonly titleFont: string;
  readonly subtitleFont: string;
  /** CSS 색 */
  readonly titleColor?: string;
  readonly subtitleColor?: string;
}

export const TITLE_CARD_LOOK = {
  /** 캔버스 크기 (px). 화면 너비의 80~90%에 걸리므로 4K에서도 흐리지 않게 넉넉히 둔다 */
  width: 2048,
  height: 720,
  /** 제목이 캔버스 너비에서 차지하는 몫, 글자 사이 (글자 크기에 대한 몫, 음수면 좁힘) */
  fill: 0.94,
  tracking: -0.02,
  /** 부제 글자 크기 (제목 글자 크기에 대한 몫), 가로 자리 (캔버스 너비 몫), 기울기 (라디안) */
  subtitleSize: 0.34,
  subtitleX: 0.42,
  subtitleTilt: -0.05,
  /**
   * 제목 기준선에서 부제 글자 윗끝까지 (제목 글자 크기에 대한 몫). 부제를 제목 아래 끝(꼬리 글자 g의 내림)이 아니라
   * 기준선 바로 아래에 붙여 둘이 한 덩이로 보이게 한다 (2026-12-14 사용자 요청: 부제가 너무 아래로 치우쳐 배치 균형이 안 맞음)
   */
  subtitleGap: 0.12,
  /**
   * 제목 덩이 세로 자리를 정할 때 제목 아래에 비워 두는 몫 (부제 글자 크기에 대한 몫, 부제가 없어도 비운다).
   * 처음 부제 줄 몫이고, 메인 페이지 태엽 로봇이 끝 글자 g를 가리게 맞춘 제목 자리라 바꾸지 않는다
   */
  belowRoom: 0.76,
  /** 기본 색: 바랜 겨자색 제목, 흰 부제 */
  titleColor: '#f4d25a',
  subtitleColor: '#fff8ec',
  /** 글자 뒤 옅은 그림자 (장면 위에서도 읽히게) */
  shadow: { color: 'rgba(40, 18, 6, 0.35)', blur: 18, offset: 6 },
} as const;

/** 글꼴 하나를 불러 문서에 더한다. 실패해도 예외를 내지 않는다 (대체 글꼴로 그린다) */
async function loadFont(family: string, url: string): Promise<boolean> {
  try {
    const face = new FontFace(family, `url(${url})`);
    await face.load();
    document.fonts.add(face);
    return true;
  } catch {
    return false;
  }
}

/** 이미 불렀거나 부르는 중인 글꼴 (`family` + 주소). 로딩 화면과 장면 제목이 같은 글꼴을 두 번 받지 않게 한다 */
const loading = new Map<string, Promise<boolean>>();

/** 제목·부제 글꼴을 함께 불러온다. 둘 다 끝나면(성공이든 실패든) 풀린다. 같은 글꼴은 한 번만 받는다 */
export async function loadTitleCardFonts(fonts: readonly { family: string; url: string }[]): Promise<void> {
  await Promise.all(
    fonts.map((f) => {
      const key = `${f.family}\n${f.url}`;
      let promise = loading.get(key);
      if (!promise) loading.set(key, (promise = loadFont(f.family, f.url)));
      return promise;
    }),
  );
}

/** 캔버스를 지우고 제목 카드를 그린다. 캔버스 크기도 맞춘다 */
export function drawTitleCard(canvas: HTMLCanvasElement, style: TitleCardStyle): void {
  const look = TITLE_CARD_LOOK;
  canvas.width = look.width;
  canvas.height = look.height;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';

  // 제목: 큰 글자로 재서 너비에 맞게 크기를 정한다. 테두리·입체 그림자 없는 평평한 글자다
  // (2026-12-14 사용자 요청: 레트로 블록 글자를 그만두고 예전처럼 평평하게)
  const probe = 400;
  const titleFont = (size: number) => `${size}px "${style.titleFont}", "Cooper Black", Georgia, serif`;
  const spacedWidth = (text: string, size: number) => {
    g.font = titleFont(size);
    return g.measureText(text).width + Math.max(0, text.length - 1) * look.tracking * size;
  };
  const text = style.titleUppercase ? style.title.toUpperCase() : style.title;
  let size = (probe * (canvas.width * look.fill)) / Math.max(1, spacedWidth(text, probe));
  size = Math.min(size, canvas.height * 0.62);
  g.font = titleFont(size);
  const metrics = g.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent || size * 0.72;
  const descent = metrics.actualBoundingBoxDescent || size * 0.05;
  const subtitleSize = size * look.subtitleSize;
  // 제목 기준선은 처음(레트로 전) 자리 그대로다: 제목 글자 덩이와 그 아래 몫(`belowRoom`)을 세로 가운데에 놓은 자리.
  // 부제가 없어도 같은 자리다 (2026-12-14 메인 페이지 부제를 뺐다). 태엽 로봇이 이 자리에 맞춰 끝 글자를 가린다
  const block = ascent + descent + subtitleSize * look.belowRoom;
  const baseline = (canvas.height - block) / 2 + ascent;

  // 가로 가운데는 글자 폭(앞뒤 여백 포함)이 아니라 실제 잉크 끝(첫 글자 왼쪽 끝 ~ 끝 글자 오른쪽 끝)으로 맞춘다
  // (2026-12-14 사용자 요청: 제목이 왼쪽으로 치우쳐 보임)
  const placed: { ch: string; x: number }[] = [];
  let inkLeft = Infinity;
  let inkRight = -Infinity;
  let x = 0;
  for (const ch of text) {
    const m = g.measureText(ch);
    placed.push({ ch, x });
    if (ch.trim()) {
      inkLeft = Math.min(inkLeft, x - (m.actualBoundingBoxLeft ?? 0));
      inkRight = Math.max(inkRight, x + (m.actualBoundingBoxRight ?? m.width));
    }
    x += m.width + look.tracking * size;
  }
  if (!Number.isFinite(inkLeft)) {
    inkLeft = 0;
    inkRight = spacedWidth(text, size);
  }
  const left = canvas.width / 2 - (inkLeft + inkRight) / 2;

  g.save();
  g.shadowColor = look.shadow.color;
  g.shadowBlur = look.shadow.blur;
  g.shadowOffsetY = look.shadow.offset;
  g.fillStyle = style.titleColor ?? look.titleColor;
  for (const p of placed) g.fillText(p.ch, left + p.x, baseline);
  g.restore();

  if (style.subtitle) {
    g.save();
    g.font = `${subtitleSize}px "${style.subtitleFont}", "Segoe Print", "Comic Sans MS", cursive`;
    const subAscent = g.measureText(style.subtitle).actualBoundingBoxAscent || subtitleSize * 0.7;
    g.fillStyle = style.subtitleColor ?? look.subtitleColor;
    g.shadowColor = look.shadow.color;
    g.shadowBlur = look.shadow.blur * 0.6;
    g.shadowOffsetY = look.shadow.offset * 0.5;
    g.translate(canvas.width * look.subtitleX, baseline + look.subtitleGap * size + subAscent);
    g.rotate(look.subtitleTilt);
    g.fillText(style.subtitle, 0, 0);
    g.restore();
  }
}

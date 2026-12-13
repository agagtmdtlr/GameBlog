/**
 * 제목 카드 그림 (2026-12-13 사용자 요청: 로파이 영상 표지처럼 장면 위에 큰 제목과 작은 손글씨 부제).
 * 가로로 긴 캔버스 한가운데에 굵고 둥근 제목을 꽉 차게 쓰고, 그 아래 조금 오른쪽에 손글씨 부제를 살짝 기울여 겹친다.
 * 배경은 투명하다. 스크린 패스 `titleCard`(lib/shading/post)가 장면 위에 덮는다. 글꼴은 `loadTitleCardFonts`로 먼저 불러 둔다.
 */
export interface TitleCardStyle {
  readonly title: string;
  readonly subtitle?: string;
  /** 제목·부제 글꼴 이름 (CSS font-family). 불러오지 못하면 대체 글꼴로 그린다 */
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
  fill: 0.84,
  tracking: -0.02,
  /** 부제 글자 크기 (제목 글자 크기에 대한 몫), 가로 자리 (캔버스 너비 몫), 제목 아래 끝에서 겹치는 몫, 기울기 (라디안) */
  subtitleSize: 0.34,
  subtitleX: 0.42,
  subtitleOverlap: 0.06,
  subtitleTilt: -0.05,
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

  // 제목: 큰 글자로 재서 너비에 맞게 크기를 정한다
  const probe = 400;
  const titleFont = (size: number) => `${size}px "${style.titleFont}", "Cooper Black", Georgia, serif`;
  const spacedWidth = (text: string, size: number) => {
    g.font = titleFont(size);
    return g.measureText(text).width + Math.max(0, text.length - 1) * look.tracking * size;
  };
  let size = (probe * (canvas.width * look.fill)) / Math.max(1, spacedWidth(style.title, probe));
  size = Math.min(size, canvas.height * 0.62);
  g.font = titleFont(size);
  const metrics = g.measureText(style.title);
  const ascent = metrics.actualBoundingBoxAscent || size * 0.72;
  const descent = metrics.actualBoundingBoxDescent || size * 0.05;
  const totalWidth = spacedWidth(style.title, size);
  const subtitleSize = size * look.subtitleSize;
  // 제목 글자 덩이와 그 아래 부제 줄을 세로 가운데에 놓는다
  const block = ascent + descent + (style.subtitle ? subtitleSize * (1 - look.subtitleOverlap * 4) : 0);
  const baseline = (canvas.height - block) / 2 + ascent;

  g.save();
  g.shadowColor = look.shadow.color;
  g.shadowBlur = look.shadow.blur;
  g.shadowOffsetY = look.shadow.offset;
  g.fillStyle = style.titleColor ?? look.titleColor;
  let x = (canvas.width - totalWidth) / 2;
  for (const ch of style.title) {
    g.fillText(ch, x, baseline);
    x += g.measureText(ch).width + look.tracking * size;
  }
  g.restore();

  if (style.subtitle) {
    g.save();
    g.font = `${subtitleSize}px "${style.subtitleFont}", "Segoe Print", "Comic Sans MS", cursive`;
    g.fillStyle = style.subtitleColor ?? look.subtitleColor;
    g.shadowColor = look.shadow.color;
    g.shadowBlur = look.shadow.blur * 0.6;
    g.shadowOffsetY = look.shadow.offset * 0.5;
    g.translate(canvas.width * look.subtitleX, baseline + descent + subtitleSize * (0.75 - look.subtitleOverlap * 4));
    g.rotate(look.subtitleTilt);
    g.fillText(style.subtitle, 0, 0);
    g.restore();
  }
}

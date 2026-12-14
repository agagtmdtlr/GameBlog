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
  /** 부제 글자 크기 (제목 글자 크기에 대한 몫), 가로 자리 (캔버스 너비 몫), 제목 아래 끝에서 겹치는 몫, 기울기 (라디안) */
  subtitleSize: 0.34,
  subtitleX: 0.42,
  subtitleOverlap: 0.06,
  subtitleTilt: -0.05,
  /** 기본 색: 노란 제목 면, 흰 부제 */
  titleColor: '#ffc21f',
  subtitleColor: '#fff8ec',
  /**
   * 레트로 블록 글자 (2026-12-13 사용자 요청, 80년대 간판 글자 참고 그림): 진한 테두리, 오른쪽 아래로 밀린 빨간 입체 그림자, 가운데가 솟은 아치 줄.
   * 길이는 모두 제목 글자 크기에 대한 몫이다. `arch`는 줄 가운데가 양 끝보다 솟는 높이로, 양 끝 글자는 제자리에 남는다.
   */
  outline: { color: '#2a2433', width: 0.032 },
  extrude: { color: '#e4543a', x: 0.03, y: 0.1 },
  arch: 0.16,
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
  const titleFont = (size: number) => `${size}px "${style.titleFont}", "Rockwell Extra Bold", "Cooper Black", Georgia, serif`;
  const spacedWidth = (text: string, size: number) => {
    g.font = titleFont(size);
    return g.measureText(text).width + Math.max(0, text.length - 1) * look.tracking * size;
  };
  const text = style.titleUppercase ? style.title.toUpperCase() : style.title;
  // 테두리와 입체 그림자가 글자 밖으로 나가는 몫까지 너비에 넣는다
  const extra = look.outline.width * 2 + look.extrude.x;
  let size = (canvas.width * look.fill) / Math.max(1e-6, spacedWidth(text, probe) / probe + extra);
  size = Math.min(size, canvas.height * 0.62);
  g.font = titleFont(size);
  const metrics = g.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent || size * 0.72;
  const descent = metrics.actualBoundingBoxDescent || size * 0.05;
  const totalWidth = spacedWidth(text, size);
  const outline = look.outline.width * size;
  const depth = { x: look.extrude.x * size, y: look.extrude.y * size };
  const lift = look.arch * size;
  const subtitleSize = size * look.subtitleSize;
  // 제목 글자 덩이(아치로 솟는 몫, 테두리, 입체 그림자 포함)와 그 아래 부제 줄을 세로 가운데에 놓는다
  const block = lift + outline + ascent + descent + outline + depth.y + (style.subtitle ? subtitleSize * (1 - look.subtitleOverlap * 4) : 0);
  const baseline = (canvas.height - block) / 2 + lift + outline + ascent;

  // 글자마다 자리와 기울기: 줄을 포물선 아치로 휘고, 글자는 아치의 접선을 따라 돈다
  // 가로 가운데는 글자 폭(앞뒤 여백 포함)이 아니라 실제 잉크 끝(첫 글자 왼쪽 끝 ~ 끝 글자 오른쪽 끝, 테두리·입체 그림자 포함)으로 맞춘다
  // (2026-12-14 사용자 요청: 제목이 왼쪽으로 치우쳐 보임)
  const placed: { ch: string; x: number; w: number }[] = [];
  let inkLeft = Infinity;
  let inkRight = -Infinity;
  let x = 0;
  for (const ch of text) {
    const m = g.measureText(ch);
    placed.push({ ch, x, w: m.width });
    if (ch.trim()) {
      inkLeft = Math.min(inkLeft, x - (m.actualBoundingBoxLeft ?? 0));
      inkRight = Math.max(inkRight, x + (m.actualBoundingBoxRight ?? m.width));
    }
    x += m.width + look.tracking * size;
  }
  if (!Number.isFinite(inkLeft)) {
    inkLeft = 0;
    inkRight = totalWidth;
  }
  const left = canvas.width / 2 - (inkLeft + inkRight + depth.x) / 2;
  const glyphs: { ch: string; x: number; y: number; angle: number; half: number }[] = [];
  for (const p of placed) {
    const t = (p.x + p.w / 2) / Math.max(1, totalWidth) * 2 - 1;
    glyphs.push({ ch: p.ch, x: left + p.x + p.w / 2, y: baseline - lift * (1 - t * t), angle: Math.atan((4 * lift * t) / Math.max(1, totalWidth)), half: p.w / 2 });
  }
  const each = (paint: (ch: string, half: number) => void, dx = 0, dy = 0) => {
    for (const q of glyphs) {
      g.save();
      g.translate(q.x + dx, q.y + dy);
      g.rotate(q.angle);
      paint(q.ch, q.half);
      g.restore();
    }
  };
  const steps = Math.max(1, Math.ceil(Math.hypot(depth.x, depth.y)));
  g.lineJoin = 'round';
  g.lineWidth = outline * 2;

  // 1) 테두리 색으로 글자 면과 입체 그림자를 합친 덩이 (바깥 테두리). 옅은 그림자는 가장 깊은 한 겹에만 건다
  const solid = (ch: string, half: number) => {
    g.strokeText(ch, -half, 0);
    g.fillText(ch, -half, 0);
  };
  g.fillStyle = g.strokeStyle = look.outline.color;
  g.save();
  g.shadowColor = look.shadow.color;
  g.shadowBlur = look.shadow.blur;
  g.shadowOffsetY = look.shadow.offset;
  each(solid, depth.x, depth.y);
  g.restore();
  for (let i = 0; i < steps; i++) each(solid, (depth.x * i) / steps, (depth.y * i) / steps);
  // 2) 입체 그림자 면 (빨강)
  g.fillStyle = look.extrude.color;
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    each((ch, half) => g.fillText(ch, -half, 0), depth.x * k, depth.y * k);
  }
  // 3) 글자 면 테두리, 4) 글자 면
  g.strokeStyle = look.outline.color;
  each((ch, half) => g.strokeText(ch, -half, 0));
  g.fillStyle = style.titleColor ?? look.titleColor;
  each((ch, half) => g.fillText(ch, -half, 0));

  if (style.subtitle) {
    g.save();
    g.font = `${subtitleSize}px "${style.subtitleFont}", "Segoe Print", "Comic Sans MS", cursive`;
    g.fillStyle = style.subtitleColor ?? look.subtitleColor;
    g.shadowColor = look.shadow.color;
    g.shadowBlur = look.shadow.blur * 0.6;
    g.shadowOffsetY = look.shadow.offset * 0.5;
    g.translate(canvas.width * look.subtitleX, baseline + descent + outline + depth.y + subtitleSize * (0.75 - look.subtitleOverlap * 4));
    g.rotate(look.subtitleTilt);
    g.fillText(style.subtitle, 0, 0);
    g.restore();
  }
}

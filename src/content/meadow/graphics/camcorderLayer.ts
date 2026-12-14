import { BufferGeometry, CanvasTexture, Float32BufferAttribute, LinearFilter, Mesh, NoColorSpace, Sphere, Vector2, Vector4 } from 'three';
import type { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { createCamcorderMaterial, createCamcorderUniforms, TEXT_SLOTS } from '../shaders/camcorder';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { CAMCORDER, formatTimecode, hudTextRects, hudUnit, recDotOn, type HudText } from '../objects/camcorder';

/** 글자 아틀라스 크기와 칸 (캔버스 픽셀, 왼쪽 위 원점 `[x, y, 폭, 높이]`). 칸의 가로세로 비는 화면 칸(`hudTextRects`)과 같다. */
const ATLAS_SIZE = [512, 128] as const;
const ATLAS_SLOTS: Record<HudText, readonly [number, number, number, number]> = {
  timecode: [0, 0, 320, 64],
  rec: [320, 0, 160, 64],
  raw: [0, 64, 148, 64],
  hd: [160, 64, 128, 64],
  '4k': [288, 64, 128, 64],
};
/** 셰이더의 글자 칸 순서 */
const TEXT_ORDER: readonly HudText[] = ['timecode', 'rec', 'raw', 'hd', '4k'];
if (TEXT_ORDER.length !== TEXT_SLOTS) throw new Error('캠코더 글자 칸 수가 셰이더와 다르다');

/**
 * 캠코더 HUD 층. 화면을 덮는 삼각형 하나를 마지막에 그려, 스크린 패스(렌즈 왜곡·젖은 렌즈·필름 룩)를 다 거친 화면 위에
 * 뷰파인더 HUD를 덧입힌다 (`shaders/camcorder.ts`). 장면을 다시 읽지 않고 혼합만 쓰므로 렌더 타깃이 없다.
 * 글자(녹화 시간, REC, 4K·HD·RAW)는 캔버스 아틀라스에 써 두고, 녹화 시간이 바뀔 때(초마다)만 다시 쓴다.
 */
export class CamcorderLayer implements RenderLayer {
  readonly object: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly u = createCamcorderUniforms();
  /** 스크린 패스 뒤에 화면에 바로 그려 HUD가 휘지 않고 그레인이 끼지 않는다. */
  readonly overlay = true;
  private readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D;
  private readonly atlas: CanvasTexture;
  private readonly size = new Vector2();
  private timecode = '';
  private recordTime = 0;
  private exposure = 0;

  constructor() {
    [this.canvas.width, this.canvas.height] = ATLAS_SIZE;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('캠코더 글자 캔버스를 만들 수 없다');
    this.context = context;
    this.atlas = new CanvasTexture(this.canvas);
    this.atlas.colorSpace = NoColorSpace;
    this.atlas.minFilter = LinearFilter;
    this.atlas.generateMipmaps = false;
    this.drawStaticText();
    this.drawTimecode(formatTimecode(0));

    const geometry = new BufferGeometry();
    // 화면을 덮는 큰 삼각형 하나 (클립 좌표)
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geometry.boundingSphere = new Sphere();

    const [aw, ah] = ATLAS_SIZE;
    const atlasRects = TEXT_ORDER.map((name) => {
      const [x, y, w, h] = ATLAS_SLOTS[name];
      return new Vector4(x / aw, 1 - (y + h) / ah, (x + w) / aw, 1 - y / ah);
    });
    this.object = new Mesh(geometry, createCamcorderMaterial(this.u, this.atlas, atlasRects));
    this.object.frustumCulled = false;
    // 화면 크기는 그리는 순간 렌더러에서 읽는다.
    this.object.onBeforeRender = (renderer: unknown) => this.fitScreen(renderer as WebGPURenderer);
  }

  /**
   * 이번 프레임의 녹화 상태.
   * @param recordTime 녹화한 시간(초). 씬 시간이라 일시 정지하면 멈춘다.
   * @param exposure 노출 눈금을 튀게 하는 밝기 (번개 밝기)
   */
  set(recordTime: number, exposure: number): void {
    this.recordTime = recordTime;
    this.exposure = exposure;
  }

  update(_view: { camera: CameraView; environment: Environment }): void {
    const u = this.u;
    const timecode = formatTimecode(this.recordTime);
    if (timecode !== this.timecode) this.drawTimecode(timecode);
    u.time.value = this.recordTime;
    u.recOn.value = recDotOn(this.recordTime) ? 1 : 0;
    u.exposure.value = this.exposure;
    // 튜닝 값(`tuning.ts`의 camcorder)은 편집기에서 바꾸면 다음 프레임에 보인다.
    u.margin.value = CAMCORDER.margin;
    u.exposureKick.value = CAMCORDER.exposureKick;
  }

  private fitScreen(renderer: WebGPURenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const u = this.u;
    const unit = hudUnit(this.size.x, this.size.y);
    u.resolution.value.copy(this.size);
    u.unit.value = unit;
    const rects = hudTextRects(this.size.x / unit, this.size.y / unit);
    TEXT_ORDER.forEach((name, i) => {
      const [x, y, w, h] = rects[name];
      u.textScreen[i].value.set(x * unit, y * unit, w * unit, h * unit);
    });
  }

  private textStyle(size: number): void {
    const c = this.context;
    c.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#ffffff';
    c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0, 0, 0, 0.55)';
    c.shadowBlur = 5;
    c.shadowOffsetX = 1.5;
    c.shadowOffsetY = 1.5;
  }

  private drawStaticText(): void {
    const c = this.context;
    const slot = (name: HudText) => ATLAS_SLOTS[name];
    this.textStyle(46);
    c.textAlign = 'left';
    const [rx, ry, , rh] = slot('rec');
    c.fillText('REC', rx + 6, ry + rh / 2 + 2);

    this.textStyle(38);
    c.textAlign = 'right';
    for (const name of ['hd', '4k'] as const) {
      const [x, y, w, h] = slot(name);
      c.fillText(name.toUpperCase(), x + w - 6, y + h / 2 + 2);
    }
    // RAW는 테를 두른 칸
    const [x, y, w, h] = slot('raw');
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(x + 6, y + 8, w - 12, h - 16, 6);
    c.stroke();
    this.textStyle(34);
    c.textAlign = 'center';
    c.fillText('RAW', x + w / 2, y + h / 2 + 2);
    this.atlas.needsUpdate = true;
  }

  private drawTimecode(timecode: string): void {
    const c = this.context;
    const [x, y, w, h] = ATLAS_SLOTS.timecode;
    c.clearRect(x, y, w, h);
    this.textStyle(46);
    c.textAlign = 'center';
    // 숫자를 고정 칸에 하나씩 써서 초가 바뀌어도 글자가 옆으로 흔들리지 않는다.
    let left = x + 6;
    for (const ch of timecode) {
      const advance = ch === ':' ? 16 : 32;
      c.fillText(ch, left + advance / 2, y + h / 2 + 2);
      left += advance;
    }
    this.timecode = timecode;
    this.atlas.needsUpdate = true;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.atlas.dispose();
  }
}

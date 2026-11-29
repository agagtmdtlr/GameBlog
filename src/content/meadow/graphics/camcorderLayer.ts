import {
  BufferGeometry,
  CanvasTexture,
  CustomBlending,
  Float32BufferAttribute,
  GLSL3,
  LinearFilter,
  Mesh,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  Sphere,
  Vector2,
  Vector4,
  ZeroFactor,
  type WebGLRenderer,
} from 'three';
import camcorderVert from '../shaders/camcorder.vert?raw';
import camcorderFrag from '../shaders/camcorder.frag?raw';
import type { CameraView, Environment } from '../../../engine/frame';
import type { RenderLayer } from '../../../engine/render/graphics';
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

/**
 * 캠코더 화면 층. 화면을 덮는 삼각형 하나를 마지막에 그려, 이미 그려진 장면 위에 그레인·주사선·비네트·바랜 색과
 * 뷰파인더 HUD를 덧입힌다 (`shaders/camcorder.frag`). 장면을 다시 읽지 않고 혼합만 쓰므로 렌더 타깃이 없다.
 * 글자(녹화 시간, REC, 4K·HD·RAW)는 캔버스 아틀라스에 써 두고, 녹화 시간이 바뀔 때(초마다)만 다시 쓴다.
 */
export class CamcorderLayer implements RenderLayer {
  readonly object: Mesh<BufferGeometry, RawShaderMaterial>;
  /** 렌즈 왜곡(후처리) 뒤에 화면에 바로 그려 HUD가 휘지 않는다. */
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
    const { wash } = CAMCORDER;
    this.object = new Mesh(
      geometry,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: camcorderVert,
        fragmentShader: camcorderFrag,
        uniforms: {
          uResolution: { value: new Vector2(1, 1) },
          uUnit: { value: 1 },
          uTime: { value: 0 },
          uClock: { value: 0 },
          uRecOn: { value: 1 },
          uExposure: { value: 0 },
          uAtlas: { value: this.atlas },
          uTextScreen: { value: TEXT_ORDER.map(() => new Vector4()) },
          uTextAtlas: { value: atlasRects },
          uMargin: { value: CAMCORDER.margin },
          uGrain: { value: new Vector2(CAMCORDER.grain, CAMCORDER.grainPixels) },
          uScanline: { value: CAMCORDER.scanline },
          uVignette: { value: CAMCORDER.vignette },
          uWash: { value: new Vector4(...wash.color, wash.amount) },
          uFlicker: { value: CAMCORDER.flicker },
          uExposureKick: { value: CAMCORDER.exposureKick },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        // 미리 곱한 색으로 덮는다: 결과 = 층 색 + 장면 × (1 - 층 알파). 캔버스 알파(영상 화면 구멍)는 그대로 둔다.
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: OneFactor,
      }),
    );
    this.object.frustumCulled = false;
    // 화면 크기는 그리는 순간 렌더러에서 읽는다.
    this.object.onBeforeRender = (renderer: WebGLRenderer) => this.fitScreen(renderer);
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
    const u = this.object.material.uniforms;
    const timecode = formatTimecode(this.recordTime);
    if (timecode !== this.timecode) this.drawTimecode(timecode);
    u.uTime.value = this.recordTime;
    // 그레인은 일시 정지해도 살아 움직이도록 실제 시계를 쓴다.
    u.uClock.value = (performance.now() / 1000) % 1000;
    u.uRecOn.value = recDotOn(this.recordTime) ? 1 : 0;
    u.uExposure.value = this.exposure;
    // 튜닝 값(`tuning.ts`의 camcorder)은 편집기에서 바꾸면 다음 프레임에 보인다.
    const { wash } = CAMCORDER;
    u.uMargin.value = CAMCORDER.margin;
    u.uGrain.value.set(CAMCORDER.grain, CAMCORDER.grainPixels);
    u.uScanline.value = CAMCORDER.scanline;
    u.uVignette.value = CAMCORDER.vignette;
    u.uWash.value.set(...wash.color, wash.amount);
    u.uFlicker.value = CAMCORDER.flicker;
    u.uExposureKick.value = CAMCORDER.exposureKick;
  }

  private fitScreen(renderer: WebGLRenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const u = this.object.material.uniforms;
    const unit = hudUnit(this.size.x, this.size.y);
    u.uResolution.value.copy(this.size);
    u.uUnit.value = unit;
    const rects = hudTextRects(this.size.x / unit, this.size.y / unit);
    TEXT_ORDER.forEach((name, i) => {
      const [x, y, w, h] = rects[name];
      (u.uTextScreen.value as Vector4[])[i].set(x * unit, y * unit, w * unit, h * unit);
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

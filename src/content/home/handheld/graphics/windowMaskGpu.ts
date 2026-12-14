import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  ClampToEdgeWrapping,
  Color,
  CustomBlending,
  DoubleSide,
  DstColorFactor,
  GLSL3,
  LinearFilter,
  Mesh,
  NoBlending,
  RawShaderMaterial,
  Scene,
  type Texture,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
  ZeroFactor,
} from 'three';

/**
 * 창빛 가림 그림을 GPU에서 그린다 (`windowLight.ts`, 2026-12-14 사용자 요청: 휴대폰에서 가지·천을 함께 꺼야 프레임이 돌아왔다.
 * 둘 다 이 그림을 다시 그리게 하는데, 캔버스 2D로 1024² 흐림 필터를 돌리고 4MB를 GPU로 다시 올리던 것을 렌더 타깃에서 바로 그린다).
 *
 * 1. 그늘 층: 흰 바탕에 커튼 띠(덮어 칠하기)와 잎·가지(곱하기)를 삼각형으로 그린다 (`ShadowTriangles`, 자리는 클립 좌표 xy).
 * 2. 가로 가우스 흐림 → 3. 세로 가우스 흐림에 창 구멍 그림(`hole`, 처음 한 번만 올린 캔버스)을 곱해 결과 타깃에 낸다.
 * 결과 타깃의 텍스처가 책상 재질·먼지·빛줄기가 읽는 가림 그림이다. v는 위가 1이라 뒤집힌 캔버스 텍스처(`flipY`)와 같은 자리다.
 */

/** 그늘 층 삼각형: 정점마다 클립 xy와 칠(0 어두움 ~ 1 밝음). 앞 `curtain`개 정점은 덮어 칠하고, 나머지는 곱해 칠한다 */
export interface ShadowTriangles {
  readonly positions: Float32Array;
  readonly shades: Float32Array;
  readonly curtain: number;
  readonly count: number;
}

const QUAD_VERTEX = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const LAYER_VERTEX = /* glsl */ `
in vec3 position;
in float aShade;
out float vShade;
void main() {
  vShade = aShade;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const LAYER_FRAGMENT = /* glsl */ `
precision highp float;
in float vShade;
out vec4 fragColor;
void main() {
  fragColor = vec4(vec3(vShade), 1.0);
}
`;

/** 흐림 한 방향. `HOLE`이면 창 구멍 그림을 곱한다 */
const blurFragment = (taps: number, hole: boolean) => /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform float uWeights[${taps}];
${hole ? 'uniform sampler2D uHole;' : ''}
in vec2 vUv;
out vec4 fragColor;
void main() {
  float sum = texture(uSource, vUv).r * uWeights[0];
  for (int i = 1; i < ${taps}; i++) {
    vec2 off = uStep * float(i);
    sum += (texture(uSource, vUv + off).r + texture(uSource, vUv - off).r) * uWeights[i];
  }
  ${hole ? 'sum *= texture(uHole, vUv).r;' : ''}
  fragColor = vec4(vec3(sum), 1.0);
}
`;

/** 표준편차 `sigma`(픽셀) 가우스 무게: 가운데부터 한쪽 몫 (합이 1이 되게 양쪽을 센다) */
export function gaussianWeights(sigma: number): number[] {
  const taps = Math.max(1, Math.ceil(sigma * 3)) + 1;
  const raw = Array.from({ length: taps }, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  const total = raw.reduce((sum, w, i) => sum + (i === 0 ? w : 2 * w), 0);
  return raw.map((w) => w / total);
}

const target = (size: number) => {
  const t = new WebGLRenderTarget(size, size, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  t.texture.wrapS = t.texture.wrapT = ClampToEdgeWrapping;
  t.texture.generateMipmaps = false;
  return t;
};

export class WindowMaskRenderer {
  /** 가림 그림 결과 (재질이 읽는다). 처음 `render` 전에는 비어 있다 */
  readonly texture: Texture;
  private readonly result: WebGLRenderTarget;
  private readonly layer: WebGLRenderTarget;
  private readonly temp: WebGLRenderTarget;
  private readonly camera = new Camera();
  private readonly layerScene = new Scene();
  private readonly quadScene = new Scene();
  private readonly quad: Mesh;
  private readonly blurX: RawShaderMaterial;
  private readonly blurY: RawShaderMaterial;
  private readonly curtainMesh: Mesh;
  private readonly shadowMesh: Mesh;
  private position: BufferAttribute | null = null;
  private shade: BufferAttribute | null = null;
  private capacity = 0;
  private readonly clearColor = new Color();

  constructor(size: number, hole: Texture, blurPixels: number) {
    this.result = target(size);
    this.layer = target(size);
    this.temp = target(size);
    this.texture = this.result.texture;
    const weights = gaussianWeights(blurPixels);
    const blur = (step: Vector2, source: Texture, withHole: boolean) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: QUAD_VERTEX,
        fragmentShader: blurFragment(weights.length, withHole),
        uniforms: {
          uSource: { value: source },
          uStep: { value: step },
          uWeights: { value: weights },
          uHole: { value: hole },
        },
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
      });
    this.blurX = blur(new Vector2(1 / size, 0), this.layer.texture, false);
    this.blurY = blur(new Vector2(0, 1 / size), this.temp.texture, true);
    const quad = new BufferGeometry();
    quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(quad, this.blurX);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const layerMaterial = (multiply: boolean) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: LAYER_VERTEX,
        fragmentShader: LAYER_FRAGMENT,
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        ...(multiply
          ? { blending: CustomBlending, blendSrc: DstColorFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: DstColorFactor }
          : { blending: NoBlending }),
      });
    this.curtainMesh = new Mesh(new BufferGeometry(), layerMaterial(false));
    this.shadowMesh = new Mesh(new BufferGeometry(), layerMaterial(true));
    for (const mesh of [this.curtainMesh, this.shadowMesh]) {
      mesh.frustumCulled = false;
      this.layerScene.add(mesh);
    }
    // 커튼(덮어 칠하기)을 먼저, 잎·가지(곱하기)를 나중에
    this.curtainMesh.renderOrder = 0;
    this.shadowMesh.renderOrder = 1;
  }

  /** 그늘 층 삼각형을 올리고 세 번 그려 가림 그림을 새로 낸다. 렌더러의 타깃·지우기 설정은 되돌린다 */
  render(renderer: WebGLRenderer, triangles: ShadowTriangles): void {
    this.upload(triangles);
    const previous = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();
    try {
      renderer.autoClear = false;
      renderer.setClearColor(0xffffff, 1);
      renderer.setRenderTarget(this.layer);
      renderer.clear(true, false, false);
      renderer.render(this.layerScene, this.camera);
      this.quad.material = this.blurX;
      renderer.setRenderTarget(this.temp);
      renderer.render(this.quadScene, this.camera);
      this.quad.material = this.blurY;
      renderer.setRenderTarget(this.result);
      renderer.render(this.quadScene, this.camera);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(this.clearColor, clearAlpha);
      renderer.autoClear = autoClear;
    }
  }

  private upload({ positions, shades, curtain, count }: ShadowTriangles): void {
    if (!this.position || !this.shade || count > this.capacity) {
      this.capacity = Math.max(count, Math.ceil(this.capacity * 1.5));
      this.position = new BufferAttribute(new Float32Array(this.capacity * 3), 3);
      this.shade = new BufferAttribute(new Float32Array(this.capacity), 1);
      // 두 메시가 같은 버퍼를 나눠 그린다 (속성은 한 번만 올라간다): 커튼은 앞쪽, 잎·가지는 뒤쪽
      for (const mesh of [this.curtainMesh, this.shadowMesh]) {
        mesh.geometry.dispose();
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', this.position);
        geometry.setAttribute('aShade', this.shade);
        mesh.geometry = geometry;
      }
    }
    const p = this.position.array as Float32Array;
    for (let i = 0; i < count; i++) {
      p[i * 3] = positions[i * 2];
      p[i * 3 + 1] = positions[i * 2 + 1];
      p[i * 3 + 2] = 0;
    }
    (this.shade.array as Float32Array).set(shades.subarray(0, count));
    for (const [attribute, items] of [
      [this.position, 3],
      [this.shade, 1],
    ] as const) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * items);
      attribute.needsUpdate = true;
    }
    this.curtainMesh.visible = curtain > 0;
    this.shadowMesh.visible = count > curtain;
    this.curtainMesh.geometry.setDrawRange(0, curtain);
    this.shadowMesh.geometry.setDrawRange(curtain, count - curtain);
  }
}

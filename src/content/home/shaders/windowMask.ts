import {
  BufferAttribute,
  BufferGeometry,
  OrthographicCamera,
  ClampToEdgeWrapping,
  Color,
  CustomBlending,
  DoubleSide,
  DstColorFactor,
  LinearFilter,
  Mesh,
  NoBlending,
  Scene,
  type Texture,
  ZeroFactor,
} from 'three';
import { attribute, float, Fn, positionGeometry, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, RenderTarget, type Node, type WebGPURenderer } from 'three/webgpu';
import { gaussianWeights, type ShadowTriangles } from '../handheld/graphics/windowMaskGpu';

type V2 = Node<'vec2'>;

const target = (size: number) => {
  const t = new RenderTarget(size, size, { depthBuffer: false });
  t.texture.minFilter = LinearFilter;
  t.texture.magFilter = LinearFilter;
  t.texture.wrapS = t.texture.wrapT = ClampToEdgeWrapping;
  t.texture.generateMipmaps = false;
  return t;
};

/**
 * 창빛 가림 그림의 WebGPU판 (`windowMaskGpu.ts`의 `WindowMaskRenderer`와 같은 쓰임, 단계 8c). 그늘 층을 삼각형으로 그리고
 * 가로·세로 가우스 흐림(세로에는 창 구멍 그림을 곱한다)을 거쳐 결과 타깃에 낸다.
 * WebGPU 렌더 타깃은 읽을 때 v=0이 위 행이라 (Sponza 깊이 그림과 같다) GL판과 같은 자리를 읽도록 그늘 층 y를 뒤집어 그리고,
 * 흐림 패스는 타깃 행 기준 uv(`f`)로 읽는다. 창 구멍 캔버스 텍스처는 GL 방향이라 같은 uv `f`로 읽으면 GL판과 같은 자리다.
 */
export class WindowMaskNodeRenderer {
  readonly texture: Texture;
  private readonly result: RenderTarget;
  private readonly layer: RenderTarget;
  private readonly temp: RenderTarget;
  private readonly camera = new OrthographicCamera();
  private readonly layerScene = new Scene();
  private readonly quadScene = new Scene();
  private readonly quad: Mesh;
  private readonly blurX: MeshBasicNodeMaterial;
  private readonly blurY: MeshBasicNodeMaterial;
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
    const holeNode = texture(hole);
    const blur = (source: Texture, vertical: boolean, withHole: boolean) => {
      const material = new MeshBasicNodeMaterial();
      material.depthTest = false;
      material.depthWrite = false;
      material.blending = NoBlending;
      const src = texture(source);
      const step = uniform(vertical ? vec2(0, 1 / size) : vec2(1 / size, 0)) as unknown as V2;
      material.vertexNode = Fn(() => vec4(positionGeometry.xy, 0, 1))();
      // 클립 좌표를 속성으로 읽어 타깃 행 기준 uv `f`를 만든다 (v=0이 위)
      const clip = attribute('position', 'vec3');
      const fAt = vec2(clip.x.mul(0.5).add(0.5), float(0.5).sub(clip.y.mul(0.5)));
      let sum = src.sample(fAt).r.mul(weights[0]);
      for (let i = 1; i < weights.length; i++) {
        const off = step.mul(i);
        sum = sum.add(src.sample(fAt.add(off)).r.add(src.sample(fAt.sub(off)).r).mul(weights[i]));
      }
      if (withHole) sum = sum.mul(holeNode.sample(fAt).r);
      material.fragmentNode = vec4(vec3(sum), 1);
      return material;
    };
    this.blurX = blur(this.layer.texture, false, false);
    this.blurY = blur(this.temp.texture, true, true);
    const quad = new BufferGeometry();
    quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(quad, this.blurX);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const layerMaterial = (multiply: boolean) => {
      const material = new MeshBasicNodeMaterial();
      material.side = DoubleSide;
      material.depthTest = false;
      material.depthWrite = false;
      if (multiply) {
        material.blending = CustomBlending;
        material.blendSrc = DstColorFactor;
        material.blendDst = ZeroFactor;
        material.blendSrcAlpha = ZeroFactor;
        material.blendDstAlpha = DstColorFactor;
      } else material.blending = NoBlending;
      // y를 뒤집어 그린다 (클래스 설명)
      material.vertexNode = Fn(() => vec4(positionGeometry.x, positionGeometry.y.negate(), 0, 1))();
      const shade = attribute('aShade', 'float');
      material.fragmentNode = vec4(vec3(shade), 1);
      return material;
    };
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
  render(renderer: WebGPURenderer, triangles: ShadowTriangles): void {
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
    for (const [attr, items] of [
      [this.position, 3],
      [this.shade, 1],
    ] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * items);
      attr.needsUpdate = true;
    }
    this.curtainMesh.visible = curtain > 0;
    this.shadowMesh.visible = count > curtain;
    this.curtainMesh.geometry.setDrawRange(0, curtain);
    this.shadowMesh.geometry.setDrawRange(curtain, count - curtain);
  }
}

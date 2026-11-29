import {
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  LinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  RawShaderMaterial,
  Scene,
  Sphere,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import type { PostProcess } from './graphics';

/** 렌더 타깃의 멀티샘플 수. 캔버스의 안티에일리어싱을 대신한다. */
const SAMPLES = 4;

const VERTEX = `
in vec3 position;
out vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * 화면 전체 후처리 (2026-11-29). 메인 패스를 렌더 타깃에 그린 뒤, 콘텐츠의 조각 셰이더로 화면을 덮는 삼각형을 그려 옮긴다.
 * 렌더 타깃에는 셰이더가 쓴 값이 그대로 담긴다(엔진과 콘텐츠 셰이더는 화면 출력값 sRGB를 직접 쓴다).
 * 그래서 후처리 셰이더도 읽은 값을 그대로 화면 출력값으로 다룬다.
 */
export class PostProcessPass {
  private readonly target = new WebGLRenderTarget(1, 1, { samples: SAMPLES, depthBuffer: true });
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly mesh: Mesh<BufferGeometry, RawShaderMaterial>;
  private readonly size = new Vector2();

  constructor(post: PostProcess) {
    this.target.texture.minFilter = LinearFilter;
    this.target.texture.magFilter = LinearFilter;
    this.target.texture.generateMipmaps = false;
    const geometry = new BufferGeometry();
    // 화면을 덮는 큰 삼각형 하나 (클립 좌표)
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geometry.boundingSphere = new Sphere();
    this.mesh = new Mesh(
      geometry,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: post.fragmentShader,
        uniforms: {
          ...post.uniforms,
          uScene: { value: this.target.texture },
          uResolution: { value: new Vector2(1, 1) },
        },
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** 렌더 타깃을 캔버스 그리기 버퍼 크기에 맞추고 돌려준다. 메인 패스는 여기에 그린다. */
  begin(renderer: WebGLRenderer): WebGLRenderTarget {
    renderer.getDrawingBufferSize(this.size);
    const { width, height } = this.target;
    if (width !== this.size.x || height !== this.size.y) this.target.setSize(this.size.x, this.size.y);
    this.mesh.material.uniforms.uResolution.value.copy(this.size);
    return this.target;
  }

  /** 렌더 타깃을 후처리 셰이더로 지금의 렌더 타깃(보통 화면)에 옮긴다. */
  draw(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

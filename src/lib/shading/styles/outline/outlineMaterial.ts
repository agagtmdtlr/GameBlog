import { BackSide, GLSL3, ShaderMaterial } from 'three';
import { resolveShading } from '../../chunks';
import { floatUniform, vec2Uniform, vec3Uniform, type FloatInput, type Vec2Input, type Vec3Input } from '../../uniforms';
import outlineVert from './outline.vert?raw';
import outlineFrag from './outline.frag?raw';

export const OUTLINE_VERTEX_SHADER: string = resolveShading(outlineVert);
export const OUTLINE_FRAGMENT_SHADER: string = resolveShading(outlineFrag);

export interface OutlineOptions {
  /** 테두리 두께 (화면 픽셀, 그리기 버퍼 기준) */
  thickness: FloatInput;
  /** 그리기 버퍼 크기 (픽셀). 화면 크기가 바뀌면 같은 `Vector2`를 고쳐 준다. */
  resolution: Vec2Input;
  /** 잉크색 (sRGB) */
  ink: Vec3Input;
}

/**
 * 공용 외곽선 재질 (선 그림 테두리). 같은 지오메트리를 이 재질로 한 번 더 그리면 뒷면 껍데기가 테두리가 된다.
 * 지오메트리는 꼭짓점을 합친 부드러운 법선을 가져야 모서리에서 테두리가 끊기지 않는다.
 */
export function createOutlineMaterial(options: OutlineOptions): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: BackSide,
    uniforms: {
      uThickness: floatUniform(options.thickness),
      uResolution: vec2Uniform(options.resolution),
      uInk: vec3Uniform(options.ink),
    },
  });
}

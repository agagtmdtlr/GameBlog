import { Vector3, Vector4 } from 'three';
import { dot, float, If, int, mix, normalize, select, uniformArray, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Environment } from '../../../runtime/frame';
import { pbrAmbient, pbrDirect, srgbToLinear, surfaceBump, surfacePattern, toonRim, toonShade } from '../../../lib/shading/node';
import { FieldLightUniforms, type FieldLook, type FieldShadeInput } from '../graphics/fieldMaterial';
import { materialTable } from '../objects/materials';

/**
 * 구체 들판의 개체별 재질 (GLSL `material.glsl`의 TSL판, sphere·shape 셰이더가 함께 쓴다).
 * 개체마다 재질 번호로 재질 표를 읽는다 (objects/materials.ts의 FIELD_MATERIALS 순서).
 *   params = (거칠기, 금속성, 표면 무늬 번호(-1 없음, -2 툰), 무리 색 몫)
 * 툰은 세 단계 음영 + 가장자리 빛이고, 나머지는 공용 PBR(직사광 + 하늘·땅 반구 앰비언트)과 공용 절차 무늬(나무결, 솔질, 돌)다.
 */
export class FieldMaterialLook implements FieldLook {
  private readonly light = new FieldLightUniforms();
  private readonly base;
  private readonly params;

  constructor() {
    const table = materialTable();
    this.base = uniformArray(table.map((row) => new Vector3(...row.base)), 'vec3');
    this.params = uniformArray(table.map((row) => new Vector4(...row.params)), 'vec4');
  }

  update(environment: Environment): void {
    this.light.update(environment);
  }

  shade({ id, cluster: clusterSrgb, n, v, worldPos, localPos, localNormal }: FieldShadeInput): Node<'vec3'> {
    const u = this.light;
    const cluster = srgbToLinear(clusterSrgb).toVar();
    const params = (this.params.element(id) as unknown as Node<'vec4'>).toVar();
    const isToon = params.z.lessThan(-1.5);
    const hasPattern = params.z.greaterThanEqual(0);
    const kind = select(hasPattern, params.z.add(0.5).toInt(), int(-1));
    // 무늬 갈래는 고른 재질에서만 (아니면 tone 1, bump 0이라 아무것도 안 바뀐다). 화면 미분(범프)은 갈래 밖에서 부른다.
    const pattern = surfacePattern(kind, localPos.mul(u.patternScale), normalize(localNormal), vec3(0, 1, 0));
    const roughness = select(hasPattern, pattern.roughness, params.x);
    const metallic = select(hasPattern, pattern.metallic, params.y);
    const base = mix(this.base.element(id) as unknown as Node<'vec3'>, cluster, params.w).mul(pattern.tone);
    // 무늬의 요철 높이는 미터라서 월드 단위로 바꿔 넘긴다.
    const bumped = surfaceBump(n, worldPos, pattern.height, pattern.bump.div(u.patternScale));

    const color = vec3(0).toVar();
    If(isToon, () => {
      const ndl = dot(n, u.lightDir);
      const shade = toonShade(ndl, u.toonEdges, u.toonLevels);
      const ambient = mix(u.groundColor, u.skyColor, n.y.mul(0.5).add(0.5));
      const lit = cluster.mul(ambient.add(u.lightColor.mul(shade)));
      color.assign(lit.add(u.lightColor.mul(u.rim).mul(toonRim(n, v, ndl, u.rimEdge, float(0)))));
    }).Else(() => {
      const direct = pbrDirect(bumped, v, u.lightDir, base, metallic, roughness, u.lightColor);
      const ambient = pbrAmbient(bumped, v, vec3(0, 1, 0), base, metallic, roughness, u.skyColor, u.groundColor);
      color.assign(direct.add(ambient));
    });
    return color;
  }
}

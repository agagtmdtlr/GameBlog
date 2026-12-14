import { float, Fn, sin, smoothstep, sqrt, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MEADOW } from '../objects/meadowTerrain';

type F = Node<'float'>;
type V2 = Node<'vec2'>;

/**
 * 초원 땅 높이(`height`), 너울(`swell`), 땅 위의 점(`point`)의 TSL판 (GLSL `terrainGlsl.ts`).
 * `MEADOW`의 같은 값으로 만들므로 잔디 뿌리와 땅이 캐릭터가 걷는 땅과 늘 맞는다.
 * 너울의 시각 `time`(`MeadowWorld.time`과 같아야 한다)과 세기 `strength`는 uniform이라 층이 프레임마다 채운다.
 */
export class MeadowTerrain {
  readonly time = uniform(0);
  readonly strength = uniform(1);
  readonly curvature = MEADOW.curvature;

  /** 수평 좌표 p = (x, z), 시각 time의 너울 높이 (meadowTerrain.ts의 meadowSwell) */
  readonly swell = Fn(([p, time]: [V2, F]) => {
    const h = float(0).toVar();
    for (const [amplitude, wavelength, heading, speed, phase] of MEADOW.swells) {
      const k = (2 * Math.PI) / wavelength;
      const along = p.x.mul(Math.cos(heading)).add(p.y.mul(Math.sin(heading))).sub(time.mul(speed));
      h.addAssign(sin(along.mul(k).add(phase)).mul(amplitude));
    }
    return h.mul(this.strength);
  });

  /** 수평 좌표 p = (x, z)의 땅 높이 (meadowTerrain.ts의 meadowHeight) */
  readonly height = Fn(([p]: [V2]) => {
    const h = float(0).toVar();
    for (const [amplitude, kx, kz, phase] of MEADOW.waves) h.addAssign(sin(p.x.mul(kx).add(p.y.mul(kz)).add(phase)).mul(amplitude));
    const { start, end, height } = MEADOW.rim;
    const s = smoothstep(start, end, p.length());
    return h.add(s.mul(s).mul(height));
  });

  /** 지금 너울을 더한 땅 높이 */
  readonly surface = Fn(([p]: [V2]) => this.height(p).add(this.swell(p, this.time)));

  /** 수평 좌표 p, 지금 너울 위의 점을 위쪽으로 lift만큼 띄운 자리 (meadowTerrain.ts의 meadowPoint에 시각을 준 것) */
  readonly point = Fn(([p, lift]: [V2, F]) => {
    const R = this.curvature;
    const q = p.dot(p).div(R * R);
    const s = sqrt(float(1).sub(q).max(0));
    const h = this.surface(p).add(lift);
    return vec3(p.x.mul(h.div(R).add(1)), h.mul(s).sub(q.mul(R).div(s.add(1))), p.y.mul(h.div(R).add(1)));
  });

  update(swellTime: number): void {
    this.time.value = swellTime;
    this.strength.value = MEADOW.swellStrength;
  }
}


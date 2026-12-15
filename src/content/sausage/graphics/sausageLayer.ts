import {
  CircleGeometry, Euler, Group, LatheGeometry, Matrix4, Mesh, Quaternion, SkinnedMesh, Vector2, Vector3,
  type Bone, type BufferGeometry, type Material, type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from '../../../lib/assets/assetUrl';
import { createOutlineNodeMaterial, createToonNodeMaterial } from '../../../lib/shading/node';
import type { Vec3Input } from '../../../lib/shading/uniforms';
import type { FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { BONES, MORPHS, SEAT_CONTACT, seatOrigin, type BoneName, type SausageActor } from '../actor';
import { createCasingMaterial } from '../shaders/casing';
import { SAUSAGE_TUNING, TUNED } from '../tuning';

/** 접시의 단면 (반지름, 높이). 캐릭터가 서는 면이 높이 0이다 */
const PLATE_PROFILE = [[0, 0], [0.62, 0], [0.7, 0.012], [0.92, 0.075], [0.95, 0.072], [0.95, 0.055], [0.72, -0.03], [0.55, -0.05], [0, -0.05]];
/** 접시 테 (반지름 안, 밖)와 그 높이: 기울어진 가장자리에 얹는다 */
const RIM_PROFILE = [[0.83, 0.053], [0.885, 0.0685]];
const TABLE_Y = -0.05;
/** 외곽선 껍데기를 뒤로 물리는 거리 (미터): 겨드랑이처럼 접힌 곳에서 잉크가 비치지 않을 만큼 */
const INK_RECEDE = 0.012;
/** 바퀴 외곽선이 접시에 묻히지 않게 의자를 띄우는 높이 */
const FLOOR_GAP = 0.008;
/** 얇은 끈과 박음질: 외곽선을 두르면 이중선이 된다 (`tools/blender/gamingChair.py`) */
const CHAIR_TRIM = 'Chair_Trim_Mesh';

/** 몸짓의 각을 뼈에 넣을 때 쓰는 기본 자세. `frame`은 뼈의 부모가 기본 자세에서 선 방향 */
interface BoneRest {
  bone: Bone;
  name: BoneName;
  rest: Quaternion;
  frame: Quaternion;
  unframe: Quaternion;
}

/** 소시지 캐릭터(리소스 `sausage/model`)와 의자(`sausage/chair`), 접시를 그리는 층. 자세는 콘텐츠가 `sync`로 넘긴다 */
export class SausageLayer implements RenderLayer {
  readonly object = new Group();
  readonly ready: Promise<void>;
  private readonly sun = new Vector3(0, 1, 0);
  private readonly resolution = new Vector2(1, 1);
  private readonly inkWidth = { value: 1 };
  private readonly figure = new Group();
  /** 의자에서 도는 부분 (받침은 가만히 있다) */
  private swivel: Object3D | null = null;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly bones: BoneRest[] = [];
  private readonly morphed: { influences: number[]; index: readonly (number | undefined)[] }[] = [];
  private readonly outline: Material;
  private readonly euler = new Euler();
  private readonly turn = new Quaternion();
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    onError: (error: unknown) => void,
  ) {
    this.outline = this.keep(
      createOutlineNodeMaterial({ thickness: this.inkWidth, resolution: this.resolution, ink: SAUSAGE_TUNING.uniform('look', 'ink'), recede: INK_RECEDE }),
    );
    this.buildStage();
    this.object.add(this.figure);
    const loader = new GLTFLoader();
    this.ready = Promise.all([loader.loadAsync(assetUrl('sausage/model')), loader.loadAsync(assetUrl('sausage/chair'))])
      .then(([model, chair]) => {
        this.adopt(model.scene);
        this.adoptChair(chair.scene);
      })
      .catch((error: unknown) => onError(error));
  }

  /** 지금 자세와 표정을 뼈와 셰이프 키에 옮긴다 */
  sync(actor: SausageActor): void {
    const wide = 1 / Math.sqrt(actor.stretch);
    const [x, y, z] = seatOrigin(actor.yaw);
    // 좌판에 닿은 자리를 붙박아 두고 늘어난다
    this.figure.position.set(x, y + actor.lift + FLOOR_GAP + SEAT_CONTACT * (1 - actor.stretch), z);
    if (this.swivel) this.swivel.rotation.y = actor.yaw;
    this.figure.rotation.y = actor.yaw;
    this.figure.scale.set(wide, actor.stretch, wide);
    for (const { bone, name, rest, frame, unframe } of this.bones) {
      const [x, y, z] = actor.boneAngle(name);
      this.turn.setFromEuler(this.euler.set(x, y, z));
      // 캐릭터 축으로 돌린 뒤 뼈의 기본 자세를 얹는다
      bone.quaternion.copy(unframe).multiply(this.turn).multiply(frame).multiply(rest);
    }
    for (const { influences, index } of this.morphed) {
      index.forEach((at, i) => {
        if (at !== undefined) influences[at] = actor.morphs[MORPHS[i]];
      });
    }
  }

  update(view: FrameView): void {
    this.sun.fromArray(view.environment.lightDirection);
    const { width, height } = this.canvas;
    this.resolution.set(width, height);
    // 외곽선 굵기를 캐릭터가 선 거리의 미터로 맞춘다: 다가가면 선도 굵어져 시트의 비율이 그대로다
    const { position, target, fovY } = view.camera;
    const distance = Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]);
    this.inkWidth.value = (TUNED.look.inkWidth * height) / (2 * Math.tan(fovY / 2) * distance);
  }

  dispose(): void {
    this.disposed = true;
    for (const item of [...this.geometries, ...this.materials]) item.dispose();
  }

  private keep<T extends Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  /** 음영 없이 한 색 */
  private flat(color: Vec3Input): Material {
    return this.keep(createToonNodeMaterial({ color, lightDir: this.sun, shadeLevels: [1, 1, 1], rim: 0 }));
  }

  private shaded(color: Vec3Input, shadeLevels: [number, number, number] = [1, 0.88, 0.82]): Material {
    return this.keep(createToonNodeMaterial({ color, lightDir: this.sun, shadeEdges: [0.1, -0.5], shadeLevels, rim: 0 }));
  }

  /** 접시와 의자 그림자 */
  private buildStage(): void {
    const points = (profile: number[][]) => profile.map(([r, y]) => new Vector2(r, y)).reverse();
    const plate = new LatheGeometry(points(PLATE_PROFILE), 96);
    const rim = new LatheGeometry(points(RIM_PROFILE), 96);
    const disc = new CircleGeometry(1, 64).rotateX(-Math.PI / 2);
    this.geometries.push(plate, rim, disc);
    const table = new Mesh(disc, this.flat(SAUSAGE_TUNING.uniform('stage', 'tableShadow')));
    table.scale.setScalar(0.93);
    table.position.set(0.03, TABLE_Y, 0.03);
    const shadow = new Mesh(disc, this.flat(SAUSAGE_TUNING.uniform('stage', 'plateShadow')));
    shadow.position.y = 0.002;
    const spot = new Group();
    spot.add(shadow);
    spot.scale.set(0.53, 1, 0.5);
    const ring = new Mesh(rim, this.flat(SAUSAGE_TUNING.uniform('stage', 'rim')));
    this.object.add(table, new Mesh(plate, this.shaded(SAUSAGE_TUNING.uniform('stage', 'plate'))), new Mesh(plate, this.outline), ring, spot);
  }

  /** 의자: 재질을 이름으로 툰 재질에 잇고, 얇은 부품이 아니면 외곽선 껍데기를 더한다 */
  private adoptChair(scene: Object3D): void {
    const meshes: Mesh[] = [];
    scene.traverse((node) => {
      if (node instanceof Mesh) meshes.push(node);
    });
    if (this.disposed) {
      for (const mesh of meshes) mesh.geometry.dispose();
      return;
    }
    const paints: Record<string, Material> = {
      Chair_White: this.shaded(SAUSAGE_TUNING.uniform('chair', 'white')),
      Chair_Black: this.shaded(SAUSAGE_TUNING.uniform('chair', 'black'), [1, 0.72, 0.64]),
      Chair_Plastic: this.shaded(SAUSAGE_TUNING.uniform('chair', 'plastic'), [1, 0.74, 0.66]),
      Chair_Steel: this.shaded(SAUSAGE_TUNING.uniform('chair', 'steel')),
      Chair_Line: this.flat(SAUSAGE_TUNING.uniform('chair', 'stitch')),
    };
    const ink = this.keep(
      createOutlineNodeMaterial({ thickness: this.inkWidth, resolution: this.resolution, ink: SAUSAGE_TUNING.uniform('chair', 'ink'), recede: INK_RECEDE }),
    );
    const trim = scene.getObjectByName(CHAIR_TRIM);
    for (const mesh of meshes) {
      const source = mesh.material as Material;
      const paint = paints[source.name];
      if (!paint) throw new Error(`의자 모델에 모르는 재질이 있습니다: ${source.name} (sausageLayer.ts)`);
      source.dispose();
      this.geometries.push(mesh.geometry);
      mesh.material = paint;
      if (mesh !== trim && mesh.parent !== trim) mesh.parent?.add(new Mesh(mesh.geometry, ink));
    }
    this.swivel = scene.getObjectByName('Chair_Swivel') ?? null;
    scene.position.y = FLOOR_GAP;
    this.object.add(scene);
  }

  /** glTF 재질을 이름으로 툰 재질에 잇고 외곽선 껍데기를 더한다 */
  private adopt(scene: Object3D): void {
    const meshes: SkinnedMesh[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((node) => {
      if (node instanceof SkinnedMesh) meshes.push(node);
    });
    if (this.disposed) {
      for (const mesh of meshes) mesh.geometry.dispose();
      return;
    }
    const skin = this.keep(
      createCasingMaterial({
        body: SAUSAGE_TUNING.uniform('look', 'body'),
        shade: SAUSAGE_TUNING.uniform('look', 'shade'),
        highlight: SAUSAGE_TUNING.uniform('look', 'highlight'),
        highlightSize: SAUSAGE_TUNING.uniform('look', 'highlightSize'),
        shadeEdge: SAUSAGE_TUNING.uniform('look', 'shadeEdge'),
        lightDir: this.sun,
      }),
    );
    const paints: Record<string, Material> = {
      Body_Pink: skin,
      Peel_Red: this.shaded(SAUSAGE_TUNING.uniform('look', 'peel')),
      Clip_Silver: this.shaded(SAUSAGE_TUNING.uniform('look', 'clip')),
      Knot_Inside: this.flat(SAUSAGE_TUNING.uniform('look', 'knotInside')),
      Blush_Pink: this.flat(SAUSAGE_TUNING.uniform('look', 'blush')),
      Eye_Dark: this.flat(SAUSAGE_TUNING.uniform('look', 'eye')),
      Mouth_Inside: this.flat(SAUSAGE_TUNING.uniform('look', 'mouth')),
      Tongue: this.flat(SAUSAGE_TUNING.uniform('look', 'tongue')),
      Fang_White: this.flat(SAUSAGE_TUNING.uniform('look', 'fang')),
      Line_Dark: this.flat(SAUSAGE_TUNING.uniform('look', 'ink')),
    };
    /** 외곽선을 두르는 부위 (띠와 얼굴은 제 선이 있다) */
    const outlined = new Set(['Body_Pink', 'Clip_Silver', 'Knot_Inside']);

    const inverse = new Matrix4().copy(scene.matrixWorld).invert();
    const seen = new Set<Object3D>();
    for (const mesh of meshes) {
      for (const bone of mesh.skeleton.bones) {
        const name = BONES.find((b) => b.replace('.', '') === bone.name.replace('.', ''));
        if (!name || seen.has(bone) || !bone.parent) continue;
        seen.add(bone);
        const frame = new Quaternion().setFromRotationMatrix(new Matrix4().multiplyMatrices(inverse, bone.parent.matrixWorld));
        this.bones.push({ bone, name, rest: bone.quaternion.clone(), frame, unframe: frame.clone().invert() });
      }
    }

    for (const mesh of meshes) {
      const source = mesh.material as Material;
      const paint = paints[source.name];
      if (!paint) throw new Error(`소시지 모델에 모르는 재질이 있습니다: ${source.name} (sausageLayer.ts)`);
      source.dispose();
      this.geometries.push(mesh.geometry);
      mesh.material = paint;
      // 뼈로 움직이므로 기본 자세의 경계로 거르지 않는다
      mesh.frustumCulled = false;
      if (mesh.morphTargetInfluences && mesh.morphTargetDictionary) {
        const dictionary = mesh.morphTargetDictionary;
        this.morphed.push({ influences: mesh.morphTargetInfluences, index: MORPHS.map((m) => dictionary[m]) });
      }
      if (outlined.has(source.name)) {
        const hull = new SkinnedMesh(mesh.geometry, this.outline);
        hull.bind(mesh.skeleton, mesh.bindMatrix);
        hull.morphTargetInfluences = mesh.morphTargetInfluences;
        hull.morphTargetDictionary = mesh.morphTargetDictionary;
        hull.frustumCulled = false;
        mesh.parent?.add(hull);
      }
    }
    this.figure.add(scene);
  }
}

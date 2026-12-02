/**
 * 튜닝 스키마: 셰이더 페이지마다 편집할 값의 종류·범위·기본값 (docs/analysis/tuningEditor.md "튜닝").
 * GPU·DOM에 의존하지 않아 상태 코드(`objects/`, `World`)도 같은 값을 읽을 수 있다.
 */

/**
 * 값을 바꿨을 때 화면에 닿는 길.
 * - `live`: 값(또는 uniform)만 바꾸면 다음 프레임에 보인다.
 * - `rebuild`: 콘텐츠가 `onChange`에서 그 층·재질을 다시 만든다. 편집기는 손을 뗄 때만 값을 넘긴다.
 * - `reload`: 다시 만들기 어려운 값. 저장한 뒤 페이지를 다시 불러와야 보인다.
 */
export type Apply = 'live' | 'rebuild' | 'reload';

interface ParamBase {
  /** 패널에 보일 이름. 없으면 키 */
  label?: string;
  /** 값의 뜻 (지금 상수 위 주석을 옮긴다) */
  help?: string;
  /** 페이지 안의 무리 이름 (쓰임별 무리, D9) */
  group?: string;
  /** 기본 `live` */
  apply?: Apply;
}

export interface NumberParam extends ParamBase {
  type: 'number';
  default: number;
  min: number;
  max: number;
  step?: number;
}

export interface IntParam extends ParamBase {
  type: 'int';
  default: number;
  min: number;
  max: number;
}

export interface BoolParam extends ParamBase {
  type: 'bool';
  default: boolean;
}

export interface VectorParam extends ParamBase {
  type: 'vec2' | 'vec3' | 'vec4';
  default: readonly number[];
  /** 성분마다 같은 범위. 없으면 자르지 않는다. */
  min?: number;
  max?: number;
  step?: number;
}

export interface ColorParam extends ParamBase {
  type: 'color';
  /** RGB 0~1 (밝은 빛 색은 1을 넘을 수 있다) */
  default: readonly [number, number, number];
  /** 콘텐츠가 이 값을 다루는 색공간. 패널은 sRGB로 보여 주고 이 공간으로 바꿔 넣는다. */
  space: 'linear' | 'srgb';
}

export interface SelectParam extends ParamBase {
  type: 'select';
  default: string;
  options: readonly string[];
}

/**
 * 고를 것(`options`) 중 몇 개를 순서대로 늘어놓은 목록 (예: 스크린 패스 체인의 순서). 같은 것을 두 번 넣을 수 없다.
 * `check`가 문제를 돌려주면 그 목록은 받지 않는다 (저장 파일에 있으면 기본값을 쓰고 `problems`에 적는다).
 */
export interface ListParam extends ParamBase {
  type: 'list';
  default: readonly string[];
  options: readonly string[];
  /** 목록 전체의 규칙 검사. 괜찮으면 `null`, 아니면 까닭 */
  check?: (list: readonly string[]) => string | null;
}

export type Param = NumberParam | IntParam | BoolParam | VectorParam | ColorParam | SelectParam | ListParam;

/** 셰이더 하나의 페이지 (패널의 한 장) */
export interface ShaderPage {
  /** 패널 머리줄에 보일 셰이더 이름 */
  label: string;
  /** 이 셰이더의 원문 파일 (콘텐츠 폴더 기준, 예: `shaders/grass.frag`) */
  files?: readonly string[];
  /** 이 셰이더가 읽는 다른 페이지의 값 (`<페이지>.<키>`, 예: `environment.fogNear`). 이름만 보여 주고 그 페이지로 보낸다 (D8). */
  shared?: readonly string[];
  /** 키 순서가 패널과 저장 파일의 순서다. */
  params: Record<string, Param>;
}

/** 페이지 id → 페이지. 넣은 순서가 패널에서 넘기는 순서다. */
export type ShaderPages = Record<string, ShaderPage>;

export type ParamValue<P extends Param> = P extends ListParam
  ? string[]
  : P extends BoolParam
  ? boolean
  : P extends NumberParam | IntParam
    ? number
    : P extends SelectParam
      ? string
      : P['type'] extends 'vec2'
        ? [number, number]
        : P['type'] extends 'vec4'
          ? [number, number, number, number]
          : P['type'] extends 'vec3' | 'color'
            ? [number, number, number]
            : number[];

export type PageValues<S extends ShaderPage> = { [K in keyof S['params']]: ParamValue<S['params'][K]> };
export type TuningValues<P extends ShaderPages> = { [K in keyof P]: PageValues<P[K]> };

/** 값 하나 (저장 파일의 JSON 값) */
export type Value = number | boolean | string | number[] | string[];

const VECTOR_SIZE = { vec2: 2, vec3: 3, vec4: 4, color: 3 } as const;
const APPLIES: readonly Apply[] = ['live', 'rebuild', 'reload'];

export const applyOf = (param: Param): Apply => param.apply ?? 'live';

/** 스키마가 맞지 않으면(프로그램 잘못) 예외를 던진다. */
export function assertParam(name: string, param: Param): void {
  const fail = (why: string): never => {
    throw new Error(`튜닝 스키마 ${name}: ${why}`);
  };
  if (param.apply !== undefined && !APPLIES.includes(param.apply)) fail(`모르는 apply ${String(param.apply)}`);
  switch (param.type) {
    case 'number':
    case 'int':
      if (!(param.min < param.max)) fail('min < max여야 한다');
      if (!(param.default >= param.min && param.default <= param.max)) fail('기본값이 범위 밖이다');
      if (param.type === 'int' && ![param.min, param.max, param.default].every(Number.isInteger)) fail('int는 정수여야 한다');
      if (param.type === 'number' && param.step !== undefined && !(param.step > 0)) fail('step은 0보다 커야 한다');
      return;
    case 'bool':
      if (typeof param.default !== 'boolean') fail('기본값이 참거짓이 아니다');
      return;
    case 'vec2':
    case 'vec3':
    case 'vec4':
    case 'color': {
      const size = VECTOR_SIZE[param.type];
      if (param.default.length !== size || !param.default.every(Number.isFinite)) fail(`기본값은 수 ${size}개여야 한다`);
      if (param.type === 'color') {
        if (param.space !== 'linear' && param.space !== 'srgb') fail('색공간은 linear나 srgb다');
        if (param.default.some((c) => c < 0)) fail('색은 0보다 작을 수 없다');
        return;
      }
      const { min = -Infinity, max = Infinity } = param;
      if (!(min < max)) fail('min < max여야 한다');
      if (param.default.some((c) => c < min || c > max)) fail('기본값이 범위 밖이다');
      return;
    }
    case 'select':
      if (param.options.length === 0 || !param.options.includes(param.default)) fail('기본값이 고를 것에 없다');
      return;
    case 'list': {
      if (param.options.length === 0 || new Set(param.options).size !== param.options.length) fail('고를 것이 비었거나 겹친다');
      const problem = listProblem(param, param.default);
      if (problem) fail(`기본값: ${problem}`);
      return;
    }
    default:
      fail(`모르는 종류 ${String((param as { type: unknown }).type)}`);
  }
}

/** 목록 값이 고를 것에 있고 겹치지 않으며 `check`를 지키는지. 괜찮으면 `null` */
export function listProblem(param: ListParam, list: readonly string[]): string | null {
  const unknown = list.filter((item) => !param.options.includes(item));
  if (unknown.length > 0) return `고를 것(${param.options.join(', ')})에 없다: ${unknown.join(', ')}`;
  if (new Set(list).size !== list.length) return '같은 것을 두 번 넣었다';
  return param.check?.(list) ?? null;
}

/** 기본값의 복사본 (배열은 새 배열) */
export const defaultValue = (param: Param): Value =>
  Array.isArray(param.default) ? ([...param.default] as Value) : (param.default as Value);

/**
 * 들어온 값을 스키마에 맞춘다. 종류가 틀리면 `value`가 없고, 범위를 벗어나면 잘라서 `problem`과 함께 준다.
 */
export function coerce(param: Param, raw: unknown): { value?: Value; problem?: string } {
  switch (param.type) {
    case 'number':
    case 'int': {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return { problem: '수가 아니다' };
      let value = param.type === 'int' ? Math.round(raw) : raw;
      value = Math.min(param.max, Math.max(param.min, value));
      if (value !== raw) return { value, problem: `${raw} → ${value} (범위 ${param.min}~${param.max})` };
      return { value };
    }
    case 'bool':
      return typeof raw === 'boolean' ? { value: raw } : { problem: '참거짓이 아니다' };
    case 'select':
      return typeof raw === 'string' && param.options.includes(raw) ? { value: raw } : { problem: `고를 것(${param.options.join(', ')})에 없다` };
    case 'list': {
      if (!Array.isArray(raw) || !raw.every((item) => typeof item === 'string')) return { problem: '글자 목록이 아니다' };
      const problem = listProblem(param, raw as string[]);
      return problem ? { problem } : { value: [...(raw as string[])] };
    }
    default: {
      const size = VECTOR_SIZE[param.type];
      if (!Array.isArray(raw) || raw.length !== size || !raw.every((c) => typeof c === 'number' && Number.isFinite(c))) {
        return { problem: `수 ${size}개가 아니다` };
      }
      const [min, max] = param.type === 'color' ? [0, Infinity] : [param.min ?? -Infinity, param.max ?? Infinity];
      const value = (raw as number[]).map((c) => Math.min(max, Math.max(min, c)));
      if (value.some((c, i) => c !== raw[i])) return { value, problem: `범위 밖의 성분을 잘랐다` };
      return { value };
    }
  }
}

/** 두 값이 같은지 (배열은 성분마다) */
export function sameValue(a: Value, b: Value): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && (a as unknown[]).every((c, i) => c === b[i]);
  return a === b;
}

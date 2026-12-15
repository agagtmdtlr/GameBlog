/**
 * 불투명 PBR 우버 셰이더 켜짐 여부 (docs/lib/shading.md "노드 빌드 공유", docs/plans/progressiveLoad.md 결정 P7).
 * 켜면 표면 무늬 코드를 모든 재질에 넣어 구조 가짓수를 줄인다 (35 → 20종). 기본은 꺼짐이다: 폰에서 재 보니 프로그램 수는 줄지만
 * 셰이더가 커져 컴파일이 오히려 길었다 (2026-12-15, `home:compile` 6.5초 대 4.9초). 비교하려고 주소 `?uber=1`로 켤 수 있다.
 */
let enabled: boolean | null = null;

export function pbrUber(): boolean {
  enabled ??= typeof location !== 'undefined' && new URLSearchParams(location.search).get('uber') === '1';
  return enabled;
}

/** 테스트용: 켜짐 여부를 정한다 */
export function setPbrUber(value: boolean | null): void {
  enabled = value;
}

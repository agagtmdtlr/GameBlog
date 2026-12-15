/**
 * 불투명 PBR 우버 셰이더 켜짐 여부 (docs/lib/shading.md "노드 빌드 공유", docs/plans/progressiveLoad.md 결정 P7).
 * 켜지면 기능 유무(표면 무늬 코드)를 값으로 켜고 끄는 한 셰이더로 모아 재질 구조 가짓수를 줄인다. 같은 빌드로 폰에서
 * 견주려고 주소 `?uber=0`으로 끌 수 있다 (끄면 옛 구조: 무늬가 있는 재질만 무늬 코드를 갖는다).
 */
let enabled: boolean | null = null;

export function pbrUber(): boolean {
  enabled ??= typeof location === 'undefined' || new URLSearchParams(location.search).get('uber') !== '0';
  return enabled;
}

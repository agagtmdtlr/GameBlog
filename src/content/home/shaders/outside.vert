// 창밖 풍경 (`handheld/graphics/outsideView.ts`): 이웃 지붕·건물, 전봇대·전깃줄, 나뭇가지·잎.
// three.js ShaderMaterial (modelMatrix·viewMatrix·projectionMatrix·position·normal은 three.js가 선언한다).
// aUv: 잎은 잎자루→끝 0~1과 가운데→가장자리 −1~1, 나무껍질은 길이 쪽 자리와 둘레 몫 + 1 (그 밖은 0).
// 전깃줄은 바람에 천천히 출렁인다 (aSway: 줄 가운데가 1, 양 끝이 0. uWireSway는 가운데가 출렁이는 폭, 월드). 나뭇가지·잎은 CPU가 자리를 옮긴다 (잎 그림자와 맞춘다).

uniform float uTime;
uniform float uWireSway;

attribute vec3 aColor;
attribute float aGlow;
attribute float aLeaf;
attribute float aSway;
attribute vec2 aUv;

varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vGlow;
varying float vLeaf;
varying vec2 vUv;

void main() {
  vec3 p = position;
  float w = aSway * uWireSway;
  p.x += w * sin(uTime * 0.9 + position.y * 0.05);
  p.z += w * 0.5 * sin(uTime * 1.3 + position.y * 0.07 + 1.0);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vColor = aColor;
  vGlow = aGlow;
  vLeaf = aLeaf;
  vUv = aUv;
  gl_Position = projectionMatrix * viewMatrix * world;
}

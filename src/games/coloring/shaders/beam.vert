// 가로등 빛줄기: 머리에서 땅으로 퍼지는 원뿔 껍데기. vHeight는 위 1 ~ 아래 0
out float vHeight;
out float vEdge;

void main() {
  vHeight = uv.y;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 normalWorld = normalize(mat3(modelMatrix) * normal);
  vec3 toCamera = normalize(cameraPosition - world.xyz);
  // 옆에서 볼 때(가장자리) 흐리게, 정면으로 볼 때 짙게
  vEdge = abs(dot(normalWorld, toCamera));
  gl_Position = projectionMatrix * viewMatrix * world;
}

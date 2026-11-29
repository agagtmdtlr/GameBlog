// 공용 인스턴싱 조각 (three.js ShaderMaterial 정점 셰이더 전용).
// three.js가 InstancedMesh에 USE_INSTANCING, USE_INSTANCING_COLOR를 켜고 instanceMatrix, instanceColor를 선언한다.

// 인스턴싱이면 조각마다의 행렬을 곱한 모델 행렬
mat4 shadingModelMatrix() {
  mat4 model = modelMatrix;
#ifdef USE_INSTANCING
  model = model * instanceMatrix;
#endif
  return model;
}

// 인스턴싱 색이 있으면 그 색, 없으면 fallback
vec3 shadingInstanceColor(vec3 fallback) {
#ifdef USE_INSTANCING_COLOR
  return instanceColor;
#else
  return fallback;
#endif
}

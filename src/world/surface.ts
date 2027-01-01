import * as THREE from 'three'
import { WATER_GLSL, waterUniforms } from '../engine/water'

const SKY_GLSL = /* glsl */ `
uniform sampler2D uSky;
uniform vec3 uSunA;
vec3 skyAt(vec3 d, float lod) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  vec3 c = textureLod(uSky, uv, lod).rgb;
  c = c * 1.25 + c * c * c * 1.2;
  float s = max(dot(d, uSunA), 0.0);
  return c + vec3(1.0, 0.93, 0.8) * (pow(s, 2200.0) * 60.0 + pow(s, 90.0) * 0.5);
}`

/** Sóng lớn: dùng chung cho hình mặt nước và độ nổi của thuyền */
export function waveHeight(x: number, z: number, t: number) {
  return (
    Math.sin(x * 0.42 + z * 0.21 + t * 1.5) * 0.07 +
    Math.sin(x * -0.18 + z * 0.61 + t * 1.9) * 0.05 +
    Math.sin(x * 0.95 - z * 0.7 + t * 2.6) * 0.025
  )
}

export function createSurface() {
  // lưới dày ở gần, thưa dần ra xa
  const geometry = new THREE.PlaneGeometry(2, 2, 160, 160).rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    position.setXYZ(i, Math.sign(x) * Math.pow(Math.abs(x), 4) * 1400 + x * 22, 0, Math.sign(z) * Math.pow(Math.abs(z), 4) * 1400 + z * 22)
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: waterUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime; varying vec3 vW;
      void main(){
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        float near = 1.0 - smoothstep(40.0, 160.0, distance(p.xz, cameraPosition.xz));
        p.y += near * (sin(p.x*0.42+p.z*0.21+uTime*1.5)*0.07 + sin(p.x*-0.18+p.z*0.61+uTime*1.9)*0.05 + sin(p.x*0.95-p.z*0.7+uTime*2.6)*0.025);
        vW = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      uniform sampler2D uWavesN;
      ${WATER_GLSL}
      ${SKY_GLSL}
      vec2 slope(vec2 p){
        vec2 a = texture2D(uWavesN, p / 9.0 + uTime * vec2(0.021, 0.013)).xy * 2.0 - 1.0;
        vec2 b = texture2D(uWavesN, vec2(p.y, -p.x) / 4.1 + uTime * vec2(-0.03, 0.024)).xy * 2.0 - 1.0;
        vec2 c = texture2D(uWavesN, p / 31.0 + uTime * vec2(0.006, -0.009)).xy * 2.0 - 1.0;
        return a * 0.42 + b * 0.26 + c * 0.5;
      }
      void main(){
        vec3 V = vW - cameraPosition;
        float dist = length(V); V /= dist;
        float flat_ = exp(-dist * 0.012);
        vec2 s = slope(vW.xz) * mix(0.16, 0.36, flat_);
        vec3 N = normalize(vec3(s.x, 1.0, s.y));
        vec3 color;
        if (uCamY < 0.0) {
          // nhìn từ dưới lên: cửa sổ Snell, ngoài góc tới hạn là phản xạ toàn phần
          float cosI = max(dot(V, N), 0.0);
          vec3 R = refract(V, -N, 1.333);
          vec3 mirror = reflect(V, -N);
          mirror.y = min(mirror.y, -0.02);
          vec3 reflected = inscatter(mirror) * 1.15 + uWaterCol * 0.05;
          float fres = 1.0;
          vec3 sky = vec3(0.0);
          if (dot(R, R) > 0.0) {
            float r0 = 0.0204;
            float cosT = max(dot(R, N), 0.0);
            fres = r0 + (1.0 - r0) * pow(1.0 - cosT, 5.0);
            sky = skyAt(normalize(R), 1.5) * 1.15;
          }
          color = mix(sky, reflected, fres);
          color = applyWaterColumn(color, cameraPosition, vW);
        } else {
          float cosI = max(dot(-V, N), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
          vec3 r = reflect(V, N); r.y = abs(r.y) + 0.01;
          vec3 sky = skyAt(normalize(r), 2.0);
          vec3 body = uWaterCol * vec3(0.18, 0.42, 0.5) + vec3(0.0, 0.035, 0.03) * (0.5 + s.x);
          color = mix(body, sky, fres);
          color = mix(color, skyAt(normalize(vec3(V.x, 0.02, V.z)), 4.0) * 0.85, smoothstep(300.0, 1400.0, dist));
        }
        gl_FragColor = vec4(color, 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.onBeforeRender = () => {}
  return mesh
}

/** Vòm nền: trời ở trên, nước vô tận ở dưới */
export function createBackdrop() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: waterUniforms,
    vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vD;
      ${WATER_GLSL}
      ${SKY_GLSL}
      void main(){
        vec3 d = normalize(vD);
        gl_FragColor = vec4(uCamY < 0.0 ? inscatter(d) : skyAt(d, 0.0), 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -10
  return mesh
}

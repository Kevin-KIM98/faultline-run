// 후처리: (높음) 빛 번짐 → 방사형 모션 블러 → 황금빛 색보정 / (낮음) 속도선 + 색보정만
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new THREE.Vector2(0.5, 0.55) }, // 소실점
    uCarPos: { value: new THREE.Vector2(0.5, 0.35) }, // 차의 화면 위치 (흐려지지 않게)
    uBlur: { value: 0 },
    uLines: { value: 0 },
    uBoost: { value: 0 },
    uDanger: { value: 0 },
    uFlash: { value: 0 },
    uAspect: { value: 1.78 },
    uTime: { value: 0 },
    uExposure: { value: 0.86 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCenter;
    uniform vec2 uCarPos;
    uniform float uBlur;
    uniform float uLines;
    uniform float uBoost;
    uniform float uDanger;
    uniform float uFlash;
    uniform float uAspect;
    uniform float uTime;
    uniform float uExposure;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }
    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec2 dir = vUv - uCenter;
      vec2 dirA = dir * vec2(uAspect, 1.0);
      float r = length(dirA);
      vec3 col;

      #ifdef MOTION_BLUR
        // 소실점에서 멀수록 세게, 차 주변은 또렷하게
        vec2 dc = (vUv - uCarPos) * vec2(uAspect * 0.75, 1.25);
        float carMask = smoothstep(0.10, 0.30, length(dc));
        float amt = uBlur * smoothstep(0.12, 0.95, r) * carMask * 0.085;
        float jitter = hash(vUv * 917.0 + uTime) - 0.5;
        col = vec3(0.0);
        for (int i = 0; i < BLUR_SAMPLES; i++) {
          float t = (float(i) + 0.5 + jitter) / float(BLUR_SAMPLES);
          col += texture2D(tDiffuse, vUv - dir * amt * t).rgb;
        }
        col /= float(BLUR_SAMPLES);
      #else
        col = texture2D(tDiffuse, vUv).rgb;
      #endif

      #ifdef SPEED_LINES
        // 화면 가장자리 속도선 (모션 블러 대신)
        float ang = atan(dirA.y, dirA.x);
        float seg = floor(ang * 28.0);
        float rnd = hash(vec2(seg, 3.0));
        float flow = fract(r * (1.2 + rnd) - uTime * (2.5 + rnd * 3.0) + rnd * 7.0);
        float line = step(0.90, rnd) * smoothstep(0.0, 0.15, flow) * smoothstep(0.55, 0.15, flow);
        line *= smoothstep(0.45, 0.95, r) * (1.0 - smoothstep(0.35, 0.5, abs(fract(ang * 28.0) - 0.5)));
        col += vec3(1.0, 0.86, 0.62) * line * uLines * 0.55;
      #endif

      // 부스터: 가장자리에 푸른 기운
      col += vec3(0.10, 0.28, 0.55) * uBoost * smoothstep(0.5, 1.2, r) * 0.6;

      // 붕괴가 가까우면 가장자리가 붉게 맥박친다
      col += vec3(0.9, 0.08, 0.02) * uDanger * smoothstep(0.55, 1.25, r) * (0.55 + 0.45 * sin(uTime * 9.0));

      // 가까운 폭발의 빛: 화면 전체가 잠깐 달아오른다
      col = col * (1.0 + uFlash * 0.8) + vec3(0.55, 0.24, 0.07) * uFlash;

      // 톤 매핑 → 황금빛 색보정
      col = aces(col * uExposure);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, 1.12);                               // 채도
      col *= mix(vec3(0.96, 0.99, 1.08), vec3(1.10, 1.0, 0.80), smoothstep(0.05, 0.75, luma)); // 어두운 곳은 살짝 푸르게, 밝은 곳은 금빛
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);            // 대비
      col += vec3(0.020, 0.012, 0.0) * (1.0 - luma);                  // 그림자에 온기

      // 가장자리 어둡게 + 미세한 입자
      col *= 1.0 - 0.34 * smoothstep(0.45, 1.25, length((vUv - 0.5) * vec2(uAspect * 0.8, 1.0)) * 1.6);
      col += (hash(vUv * 640.0 + fract(uTime) * 31.0) - 0.5) * 0.012;

      // 선형 → sRGB
      col = clamp(col, 0.0, 1.0);
      col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function supportsHalfFloat(renderer) {
  return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
}

export function createPost(renderer, scene, camera) {
  let composer = null;
  let finalPass = null;
  let bloomPass = null;
  const halfFloat = supportsHalfFloat(renderer);
  const proj = new THREE.Vector3();

  function build(q, width, height, pixelRatio) {
    if (composer) {
      composer.dispose();
      if (bloomPass) bloomPass.dispose();
      finalPass.material.dispose();
    }
    const samples = Math.min(q.msaaSamples, renderer.capabilities.maxSamples || 0);
    const target = new THREE.WebGLRenderTarget(width * pixelRatio, height * pixelRatio, {
      type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples,
    });
    composer = new EffectComposer(renderer, target);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = null;
    if (q.bloom) {
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width * pixelRatio * 0.5, height * pixelRatio * 0.5), 0.26, 0.6, 1.35);
      composer.addPass(bloomPass);
    }
    finalPass = new ShaderPass(FinalShader);
    finalPass.material.defines = {};
    if (q.motionBlur) {
      finalPass.material.defines.MOTION_BLUR = 1;
      finalPass.material.defines.BLUR_SAMPLES = q.motionBlurSamples;
    }
    if (q.speedLines) finalPass.material.defines.SPEED_LINES = 1;
    finalPass.material.toneMapped = false;
    finalPass.material.needsUpdate = true;
    composer.addPass(finalPass);
  }

  return {
    halfFloat,
    build,
    setSize(width, height, pixelRatio) {
      if (!composer) return;
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      finalPass.uniforms.uAspect.value = width / height;
    },
    // state: { speedRatio 0..1, boost 0..1, danger 0..1, time, carPos(Vector3), aheadPos(Vector3) }
    render(state) {
      const u = finalPass.uniforms;
      proj.copy(state.aheadPos).project(camera);
      u.uCenter.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
      proj.copy(state.carPos).project(camera);
      u.uCarPos.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
      const s = Math.max(0, state.speedRatio - 0.25) / 0.75;
      u.uBlur.value = Math.min(1.6, s * s * 1.0 + state.boost * 0.6);
      u.uLines.value = Math.min(1.5, s * s + state.boost * 0.5);
      u.uBoost.value = state.boost;
      u.uDanger.value = state.danger || 0;
      u.uFlash.value = state.flash || 0;
      u.uTime.value = state.time % 1000;
      composer.render();
    },
  };
}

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
    uCockpit: { value: 0 }, // 1 = 운전석 시점: uCarPos(보닛 앞머리)보다 아래는 차 안이므로 흐리지 않는다
    uBlur: { value: 0 },
    uLines: { value: 0 },
    uBoost: { value: 0 },
    uKick: { value: 0 },
    uBoostLook: { value: new THREE.Vector4(1, 0.5, 0, 0) },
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
    uniform float uCockpit;
    uniform float uBlur;
    uniform float uLines;
    uniform float uBoost;
    uniform float uKick;
    uniform vec4 uBoostLook; // (가장자리 빛, 속도선, 색 번짐, 섬광)
    uniform float uDanger;
    uniform float uFlash;
    uniform float uAspect;
    uniform float uTime;
    uniform float uExposure;
    varying vec2 vUv;
    #include <faultline_grade>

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

      float outside = mix(1.0, smoothstep(uCarPos.y - 0.02, uCarPos.y + 0.1, vUv.y), uCockpit); // 운전석 시점에서 차 밖인 정도
      #ifdef MOTION_BLUR
        // 소실점에서 멀수록 세게, 차 주변은 또렷하게
        vec2 dc = (vUv - uCarPos) * vec2(uAspect * 0.75, 1.25);
        float carMask = mix(smoothstep(0.10, 0.30, length(dc)), outside, uCockpit);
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

      #ifdef MOTION_BLUR
        // 부스터: 가장자리에서 빨강·파랑이 갈라져 번진다
        float split = uBoost * uBoostLook.z * smoothstep(0.25, 1.0, r) * carMask;
        if (split > 0.0005) {
          col.r = mix(col.r, texture2D(tDiffuse, vUv - dir * split).r, 0.7);
          col.b = mix(col.b, texture2D(tDiffuse, vUv + dir * split).b, 0.7);
        }
      #endif
      float lines = uBoost * uBoostLook.y;
      #ifdef SPEED_LINES
        lines += uLines;
      #endif
      if (lines > 0.01) {
        // 화면 가장자리 속도선 (낮음 화질에서는 모션 블러 대신 늘 쓰고, 부스터 때는 모든 화질에서)
        float ang = atan(dirA.y, dirA.x);
        float seg = floor(ang * 28.0);
        float rnd = hash(vec2(seg, 3.0));
        float flow = fract(r * (1.2 + rnd) - uTime * (2.5 + rnd * 3.0) + rnd * 7.0);
        float line = step(0.90, rnd) * smoothstep(0.0, 0.15, flow) * smoothstep(0.55, 0.15, flow);
        line *= outside * smoothstep(0.45, 0.95, r) * (1.0 - smoothstep(0.35, 0.5, abs(fract(ang * 28.0) - 0.5)));
        col += mix(vec3(1.0, 0.86, 0.62), vec3(0.55, 0.85, 1.25), uBoost) * line * lines * 0.55;
      }

      // 부스터: 가장자리에 푸른 기운
      col += vec3(0.10, 0.28, 0.55) * uBoost * uBoostLook.x * smoothstep(0.45, 1.2, r) * (0.6 + 0.12 * sin(uTime * 24.0));
      // 발동 순간: 가장자리에서 밀려드는 푸른 섬광
      col += vec3(0.35, 0.65, 1.0) * uKick * uKick * uBoostLook.w * (0.25 + smoothstep(0.15, 1.0, r));

      // 붕괴가 가까우면 가장자리가 붉게 맥박친다
      col += vec3(0.9, 0.08, 0.02) * uDanger * smoothstep(0.55, 1.25, r) * (0.55 + 0.45 * sin(uTime * 9.0));

      // 가까운 폭발의 빛: 화면 전체가 잠깐 달아오른다
      col = col * (1.0 + uFlash * 0.8) + vec3(0.55, 0.24, 0.07) * uFlash;

      // 톤 매핑 → 황금빛 색보정
      col = aces(col * uExposure);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, 0.96);                               // 채도
      col *= mix(GRADE_LOW, GRADE_HIGH, smoothstep(0.05, 0.75, luma)); // 어두운 곳과 밝은 곳의 색 (looks.js)
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);            // 대비
      col += GRADE_SHADOW * (1.0 - luma);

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
      u.uCockpit.value = state.cockpit ? 1 : 0;
      const s = Math.max(0, state.speedRatio - 0.25) / 0.75;
      u.uBlur.value = Math.min(1.6, s * s * 1.0 + state.boost * (state.boostLook ? state.boostLook.blur : 0.6));
      u.uLines.value = Math.min(1.5, s * s + state.boost * 0.5);
      u.uBoost.value = state.boost;
      u.uKick.value = state.kick || 0;
      if (state.boostLook) u.uBoostLook.value.set(state.boostLook.glow, state.boostLook.lines, state.boostLook.aberration, state.boostLook.flash);
      u.uDanger.value = state.danger || 0;
      u.uFlash.value = state.flash || 0;
      u.uTime.value = state.time % 1000;
      composer.render();
    },
  };
}

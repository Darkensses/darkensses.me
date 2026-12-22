import * as THREE from 'three';
import defaultVertex from './default.vert';

// Ghost trail (feedback buffer/effect)
// draws the current image over a faded copy of the previous one.
// trail = how much of the old image survives each frame: 1 never fades, 0.9 long tail, 0 off.
// tOld must be the previous frame (for example, a SavePass target)
export const GhostShader = {
  uniforms: {
    tDiffuse: { value: null },
    tOld: { value: null },
    trail: { value: 0.9 },
    tint: { value: new THREE.Color(1,1,1) }
  },
  vertexShader: defaultVertex,
  fragmentShader: `
  uniform sampler2D tDiffuse;
  uniform sampler2D tOld;
  uniform float trail;
  uniform vec3 tint;
  varying vec2 vUv;

  void main() {
    vec4 now = texture2D(tDiffuse, vUv);
    vec4 old = texture2D(tOld, vUv) * trail;
    old.rgb *= tint;
    gl_FragColor = vec4(mix(old.rgb, now.rgb, now.a), now.a + old.a * (1.0 - now.a));
  }
  `
}
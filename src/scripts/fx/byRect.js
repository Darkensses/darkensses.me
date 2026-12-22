// Turns one of your existing shaders (CGA, BadTV, RGBShift...) into a version that uses parameter set A
// outside a screen rectangle and set B inside it. This is what lets ONE effect chain serve both the logo and
// the psx model (they only differ by params), instead of running two full chains.
//
//   const cga = new ShaderPass(byRect(CGAShader, rect, cgaLogo, cgaPsx));
//   cga.uniforms.rect.value = rect;   // ShaderPass clones uniforms, so re-share the live Vector4 once
//
// `rect` = THREE.Vector4(x0, y0, x1, y1) in uv space (0..1, y up). Update it with rect.set(...) from DOM bounds.

export function byRect(shader, rect, outside, inside) {
  let frag = shader.fragmentShader;
  let decl = 'uniform vec4 rect;\n', locals = 'bool inR = vUv.x > rect.x && vUv.x < rect.z && vUv.y > rect.y && vUv.y < rect.w;\n';
  const uniforms = { ...shader.uniforms, rect: { value: rect } };
  for (const name of Object.keys(outside)) {
    const re = new RegExp(`uniform\\s+(vec3|float)\\s+${name}\\s*;`);
    const type = frag.match(re)?.[1];
    if (!type) throw new Error(`byRect: "uniform <vec3|float> ${name};" not found in shader`);
    frag = frag.replace(re, '');
    decl += `uniform ${type} ${name}0; uniform ${type} ${name}1;\n`;
    locals += `${type} ${name} = inR ? ${name}1 : ${name}0;\n`; // same name as before, so the shader body is untouched
    delete uniforms[name];
    uniforms[name + '0'] = { value: outside[name] };
    uniforms[name + '1'] = { value: inside[name] };
  }
  return { ...shader, uniforms, fragmentShader: frag.replace(/void main\(\)\s*\{/, `${decl}void main() {\n${locals}`) };
}
// One render target, a small bloom chain and a single composite pass that carries radial motion
// blur, heat distortion, chromatic split, grading, vignette and grain.
import * as THREE from 'three';
import { G, U } from './core.js';
const VS = 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export function createPost(renderer) {
  const P = {}, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad);
  const mat = (fs, u, o) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, ...o });
  const down = mat(`varying vec2 vU; uniform sampler2D t; uniform vec2 px; uniform float th; vec3 s(vec2 o){ vec3 c = min(texture2D(t, vU+o*px).rgb, vec3(24.)); if (th > 0.) { float l = max(c.r,max(c.g,c.b)); c *= smoothstep(th, th*2.2, l); c /= 1.+dot(c,vec3(.333))*.12; } return c; } void main(){ gl_FragColor = vec4(s(vec2(0.))*.25 + (s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)))*.1875, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } });
  const up = mat(`varying vec2 vU; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = texture2D(t,vU+px).rgb+texture2D(t,vU-px).rgb+texture2D(t,vU+vec2(px.x,-px.y)).rgb+texture2D(t,vU+vec2(-px.x,px.y)).rgb + 2.*(texture2D(t,vU+vec2(px.x*2.,0.)).rgb*.5+texture2D(t,vU-vec2(px.x*2.,0.)).rgb*.5+texture2D(t,vU+vec2(0.,px.y*2.)).rgb*.5+texture2D(t,vU-vec2(0.,px.y*2.)).rgb*.5); gl_FragColor = vec4(c/8.*k,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const comp = u => mat(`varying vec2 vU; uniform sampler2D tS, tB; uniform float uBl, uMb, uCa, uSlip, uFx, uWarp, uFlashW, uHurt, uEra, uGray, uAsp; uniform vec2 uC;
vec3 aces(vec3 x){ x *= .62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec2 d = vU-uC; vec2 da = d*vec2(uAsp,1.); float r = length(da); vec2 uv = vU;
 float edge = smoothstep(.12,.75,r);
 if (uWarp > .001) { float a = atan(da.y,da.x); uv += d*edge*(sin(a*9.+uFx*13.)*.011+sin(a*23.-uFx*21.)*.006+sin(r*34.-uFx*26.)*.008)*uWarp; uv -= d*edge*r*.06*uWarp; }
 vec3 c;
#if MB > 0
 c = vec3(0.); float j = fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); float amt = uMb*edge*.16; for (int i=0;i<MB;i++){ float t = (float(i)+j)/float(MB); vec2 q = uv-d*amt*t; float ca = uCa*edge; c += vec3(texture2D(tS,q-d*ca).r, texture2D(tS,q).g, texture2D(tS,q+d*ca).b); } c /= float(MB);
#else
 float ca = uCa*edge; c = vec3(texture2D(tS,uv-d*ca).r, texture2D(tS,uv).g, texture2D(tS,uv+d*ca).b);
#endif
 c += texture2D(tB,uv).rgb*uBl;
 float l = dot(c,vec3(.3,.59,.11)); if (uSlip > .001) { vec3 s = mix(vec3(l), c, .42)*vec3(.55,.98,1.22); s += vec3(.28,.04,.34)*pow(edge,2.)*.28; float hot = smoothstep(.0,.5,c.r-c.b*1.05); s = mix(s, c*1.12, hot); c = mix(c, s, uSlip); }
 if (uEra > 1.5) { float k = clamp(uEra-1.,0.,1.); c = mix(c, l*vec3(1.18,.92,.62), .82*k); } else if (uEra > .01) { c = mix(c, c*vec3(.86,.98,1.26)+vec3(.05,0.,.08)*l, clamp(uEra,0.,1.)); }
 c = mix(c, vec3(l), uGray); c *= 1.-.42*smoothstep(.45,1.15,r); c += uFlashW; c = mix(c, vec3(.55,.02,.01), uHurt*smoothstep(.35,1.,r));
 c = aces(c); c = mix(c, c*c*(3.-2.*c), .22); c = pow(c, vec3(1./2.2)); c += (fract(sin(dot(gl_FragCoord.xy+fract(uFx)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.018; gl_FragColor = vec4(c,1.); }`, u);
  const u = P.u = { tS: { value: null }, tB: { value: null }, uBl: { value: .6 }, uMb: { value: 0 }, uCa: { value: 0 }, uSlip: U.uSlip, uFx: U.uFx, uWarp: { value: 0 }, uFlashW: { value: 0 }, uHurt: { value: 0 }, uEra: U.uEra, uGray: { value: 0 }, uC: { value: new THREE.Vector2(.5, .5) }, uAsp: { value: 1.7 } };
  const cm = comp(u); let rt, mips = []; const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
  P.resize = (w, h) => {
    rt?.dispose(); mips.forEach(m => m.dispose()); mips = []; const q = G.q; if (!q.post) { rt = null; return; }
    rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q.aa ? (q.aa === 2 ? 4 : 2) : 0 }); let a = w >> 1, b = h >> 1; if (q.bloom) for (let i = 0; i < 5 && b > 8; i++) { mips.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); a >>= 1; b >>= 1; }
    cm.defines = { MB: q.blur }; cm.needsUpdate = true; u.uAsp.value = w / h;
  };
  const pass = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(sc, cam); };
  // these uniforms are eased from their last value, so one bad number would blank the screen for good
  const heal = { uMb: 0, uCa: 0, uWarp: 0, uFlashW: 0, uHurt: 0, uGray: 0 };
  P.render = (scene, camera) => {
    for (const k in heal) if (!Number.isFinite(u[k].value)) u[k].value = heal[k]; if (!Number.isFinite(u.uC.value.x + u.uC.value.y)) u.uC.value.set(.5, .5);
    if (!rt) { renderer.setRenderTarget(null); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95; renderer.render(scene, camera); return; }
    renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.render(scene, camera); const ac = renderer.autoClear; renderer.autoClear = false;
    let src = rt; if (mips.length) { mips.forEach((m, i) => { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.th.value = i ? 0 : 1.0; pass(down, m); src = m; }); for (let i = mips.length - 1; i > 0; i--) { up.uniforms.t.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); up.uniforms.k.value = .82; pass(up, mips[i - 1]); } }
    u.tS.value = rt.texture; u.tB.value = mips.length ? mips[0].texture : black; pass(cm, null); renderer.autoClear = ac;
  };
  return P;
}

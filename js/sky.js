// Sun, moon, sky dome, clouds, water, weather and the day/night cycle.
import * as THREE from 'three';
import { G, U, V3, clamp, lerp, damp, smooth, rand, TAU, HALF, WATER, SKY_GLSL, HASH_GLSL } from './core.js';

const K = [ // sun elevation, zenith, horizon, light colour, light power, ambient
  [-.3, [.006, .011, .034], [.035, .045, .1], [.36, .46, .8], .55, .34], [-.09, [.03, .05, .17], [.34, .2, .3], [.5, .45, .7], .42, .42],
  [.03, [.1, .15, .38], [1.0, .46, .22], [1, .5, .22], 2.0, .62], [.2, [.13, .27, .6], [.85, .66, .5], [1, .78, .52], 3.1, .85], [.6, [.1, .27, .66], [.56, .71, .88], [1, .95, .86], 3.7, 1.05],
];
export function createSky(scene) {
  const S = { weather: 'clear', wt: 60, cloud: .35, rain: 0, wet: 0, fog: 1, bolt: 0, locked: false, seconds: 34 };
  const geo = new THREE.SphereGeometry(1, 32, 20), mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...U, uMoon: { value: new V3(0, 1, 0) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 100., 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 uMoon; uniform float uCloud; ${SKY_GLSL}${HASH_GLSL}
float fbm(vec2 p){ float a = 0., w = .5; for (int i = 0; i < 4; i++) { a += w*vn(p); p = p*2.03 + 7.1; w *= .5; } return a; }
void main(){ vec3 d = normalize(vD); vec3 c = skyBase(d); float up = max(d.y, 0.);
 float s = max(dot(d, uSunDir), 0.); c += uSunCol * smoothstep(.9994, .9998, s) * 14. * (1.-uSlip);
 vec2 sp = d.xz/(abs(d.y)+.25)*90.; float st = h21(floor(sp)); c += vec3(.8,.88,1.) * step(.988, st) * smoothstep(.42,0.,length(fract(sp)-.5)) * uNight * smoothstep(.02,.3,d.y) * (.5+.5*sin(uFx*2.+st*900.)) * 1.3;
 float m = dot(d, uMoon); c += vec3(.85,.9,1.) * (smoothstep(.9991,.9994,m)*(1.1-.4*vn(d.xy*90.)) + pow(max(m,0.),220.)*.18) * uNight;
 if (d.y > .015) { vec2 p = d.xz/(d.y+.1); float f = fbm(p*1.1 + uTime*.006), g = fbm(p*2.6 - uTime*.004 + f); float cv = smoothstep(1.-uCloud*1.05, 1.25-uCloud*.6, f*.72+g*.45); vec3 lit = mix(uSkyHor*1.05, uSunCol*.9 + .08, .35*(1.-uNight) ) * (1.-.45*g) ; lit = mix(lit, uSkyHor*.75, uCloud*.55); lit += uSunCol*pow(s,8.)*.5 + uFlash*1.6*g; c = mix(c, lit, cv*smoothstep(.015,.2,d.y)*.88*(1.-uSlip*.8)); }
 float az = atan(d.x, d.z); float rg = .018 + .05*vn(vec2(az*3.,1.)) + .022*vn(vec2(az*11.,4.)); float mt = smoothstep(rg+.003, rg-.003, d.y); c = mix(c, mix(uSkyHor, mix(uSkyHor*.62, uSkyTop*.6, .45), smoothstep(-.004,.03,d.y)), mt*.8*step(-.02,d.y));
 if (uSlip > .01) { float a2 = atan(d.x, d.z)*3., v = 0.; for (int i=0;i<3;i++){ float k = float(i); v += pow(1.-abs(sin(a2*(1.+k*.6) + fbm(vec2(a2, up*4.+k)+uFx*.22)*5. + uFx*(.3+k*.2))), 7.); } c += uSlip * (vec3(.1,.8,1.)*v*.5 + vec3(.9,.25,.9)*pow(v*.5,2.)*.35) * smoothstep(0.,.5,up+.08); float ring = pow(max(d.y,0.), 5.); c += uSlip*vec3(.8,.95,1.)*ring*(.5+.5*sin(up*70.-uFx*7.)); }
 gl_FragColor = vec4(c, 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
  const dome = new THREE.Mesh(geo, mat); dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);

  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.bias = -.0004; sun.shadow.normalBias = .06; scene.add(sun, sun.target); S.sun = sun;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(hemi); S.hemi = hemi;
  scene.fog = new THREE.FogExp2(0xffffff, .001);

  const wmat = new THREE.ShaderMaterial({
    uniforms: { ...U, uFogD: { value: .001 } }, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }',
    fragmentShader: `varying vec3 vW; uniform float uFogD; uniform vec4 uHero; uniform vec3 uHeroCol; ${SKY_GLSL}${HASH_GLSL}
void main(){ vec3 V = vW-cameraPosition; float dist = length(V); V /= dist; vec2 p = vW.xz; float t = uTime;
 float e = .35; vec2 q = p*.22; float a = vn(q+t*.5)+.5*vn(q*2.7-t*.8), b = vn(q+vec2(e,0)+t*.5)+.5*vn((q+vec2(e,0))*2.7-t*.8), c = vn(q+vec2(0,e)+t*.5)+.5*vn((q+vec2(0,e))*2.7-t*.8);
 float k = .34/(1.+dist*.006); vec3 n = normalize(vec3((a-b)*k*2., 1., (a-c)*k*2.)); vec3 R = reflect(V,n); R.y = abs(R.y);
 float f = .03+.97*pow(1.-max(dot(-V,n),0.),5.); vec3 deep = mix(vec3(.012,.05,.065), vec3(.004,.012,.022), uNight); vec3 col = mix(deep*(1.+uSkyHor), skyBase(R), f);
 col += uSunCol*pow(max(dot(R,uSunDir),0.),260.)*3.; float cl = step(.62,h21(floor(vec2(p.x*.09,3.))))*exp(-abs(fract(p.x*.09)-.5)*9.); col += uNight*vec3(1.,.62,.28)*cl*pow(1.-abs(V.y),6.)*.35*(.5+a*.5);
 float hd = length(vW-uHero.xyz); col += uHeroCol*uHero.w*.1*exp(-hd*.16)*(.6+a*.6); col += uSlip*vec3(.05,.5,.65)*pow(a*.66,6.)*2.;
 col = mix(uSkyHor, col, exp(-pow(dist*uFogD,2.))); gl_FragColor = vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), wmat); water.position.y = WATER; water.frustumCulled = false; scene.add(water); S.water = water;

  // rain hangs in the air when the world slows, because it runs on world time
  const RN = 5000, rg = new THREE.InstancedBufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); rg.setIndex([0, 1, 2, 0, 2, 3]); const sd = new Float32Array(RN * 4); for (let i = 0; i < sd.length; i++) sd[i] = Math.random(); rg.setAttribute('sd', new THREE.InstancedBufferAttribute(sd, 4));
  const rmat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uA: { value: 0 }, uLen: { value: 1 } },
    vertexShader: `attribute vec4 sd; uniform float uTime, uLen; varying float vA; void main(){ vec3 B = vec3(46.,30.,46.); vec3 p = sd.xyz*B; p.y -= uTime*(26.+sd.w*8.); p.x += uTime*3.; vec3 c = cameraPosition - B*.5; p = mod(p - c, B) + c; float l = (.35+sd.w*.5)*uLen; vec3 up = normalize(vec3(-.1,1.,0.)); vec3 side = normalize(cross(up, cameraPosition-p)); p += up*position.y*l + side*position.x*.009; vA = (1.-position.y*.6)*smoothstep(26.,8.,distance(p,cameraPosition)); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: 'varying float vA; uniform float uA, uSlip; uniform vec3 uSkyHor; void main(){ gl_FragColor = vec4((uSkyHor+.25)*mix(vec3(1.), vec3(.3,2.2,2.6), uSlip), vA*uA*.5); }' });
  const rain = new THREE.Mesh(rg, rmat); rain.frustumCulled = false; rain.renderOrder = 8; scene.add(rain); S.rainMesh = rain;

  const tc = new THREE.Color(), arr = (c, a, b, t) => c.setRGB(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
  S.setWeather = w => { S.weather = w; S.wt = rand(70, 140); };
  S.update = (dt, wdt) => {
    if (!S.locked) G.hour = (G.hour + wdt / S.seconds) % 24;
    const a = (G.hour - 6) / 12 * Math.PI, e = Math.sin(a) * .88, sd2 = U.uSunDir.value.set(Math.cos(a), e, .38).normalize(); mat.uniforms.uMoon.value.set(-Math.cos(a) * .8 + .2, Math.max(.35, -e), -.45).normalize();
    let i = 0; while (i < K.length - 2 && e > K[i + 1][0]) i++; const p = K[i], q = K[i + 1], t = clamp((e - p[0]) / (q[0] - p[0]));
    if ((S.wt -= wdt) < 0) { S.setWeather(['clear', 'clear', 'cloudy', 'rain', 'storm', 'fog'][Math.random() * 6 | 0]); }
    const w = S.weather, tg = { clear: [.36, 0, 1], cloudy: [.75, 0, 1.3], rain: [.92, .7, 1.7], storm: [1, 1, 2], fog: [.6, 0, 4.2] }[w]; S.cloud = damp(S.cloud, tg[0], .3, dt); S.rain = damp(S.rain, tg[1], .4, dt); S.fog = damp(S.fog, tg[2], .3, dt); S.wet = damp(S.wet, S.rain > .1 ? 1 : 0, S.rain > .1 ? .25 : .06, dt);
    arr(U.uSkyTop.value, p[1], q[1], t); arr(U.uSkyHor.value, p[2], q[2], t); const gl = S.cloud > .6 ? (S.cloud - .6) * 1.7 : 0; tc.copy(U.uSkyHor.value).lerp(U.uSkyTop.value, .4); const lum = (tc.r + tc.g + tc.b) / 3; tc.setRGB(lum * .92, lum, lum * 1.1); U.uSkyHor.value.lerp(tc, gl * .8); U.uSkyTop.value.lerp(tc, gl * .75);
    arr(U.uSunCol.value, p[3], q[3], t); const pow = lerp(p[4], q[4], t) * (1 - gl * .72); U.uNight.value = 1 - smooth(-.06, .16, e); U.uSunCol.value.multiplyScalar(e > -.05 ? 1 - gl * .8 : .02);
    const slip = U.uSlip.value; arr(sun.color, p[3], q[3], t); sun.color.lerp(tc.setRGB(.35, .85, 1), slip * .7); sun.intensity = lerp(pow, 1.1, slip * .6) + U.uFlash.value * 3;
    hemi.color.copy(U.uSkyTop.value).lerp(U.uSkyHor.value, .55).lerp(tc.setRGB(.3, .55, .8), slip * .7); const hm = Math.max(hemi.color.r, hemi.color.g, hemi.color.b, .001); hemi.color.multiplyScalar(1 / hm); hemi.groundColor.setRGB(.42, .37, .34).lerp(tc.setRGB(.5, .34, .2), U.uNight.value * .8); hemi.intensity = lerp(p[5], q[5], t) * 1.9 + slip * .5;
    G.scene.environmentIntensity = lerp(.75, .28, U.uNight.value) + slip * .3;
    U.uCloud.value = S.cloud; U.uWet.value = S.wet * (1 - slip); U.uFlash.value = damp(U.uFlash.value, 0, 7, dt);
    if (w === 'storm' && Math.random() < wdt * .12) { U.uFlash.value = 1; const c = G.camera.position, an = rand(TAU), r = rand(200, 600), x = c.x + Math.cos(an) * r, z = c.z + Math.sin(an) * r; G.fx?.strike(x, 0, z, 260, 5); G.audio?.thunder(r / 340); }
    const fd = scene.fog; fd.density = (.00078 + .0002 * U.uNight.value) * S.fog * G.q.fog; fd.color.copy(U.uSkyHor.value).lerp(tc.setRGB(.07, .3, .42), slip * .8); wmat.uniforms.uFogD.value = fd.density;
    const c = G.camera.position; water.position.x = c.x; water.position.z = c.z;
    rain.visible = S.rain > .03; rmat.uniforms.uA.value = S.rain; rmat.uniforms.uLen.value = lerp(1.5, .5, slip); rg.instanceCount = RN * G.q.parts * S.rain | 0;
    const f = G.player ? G.player.pos : c, L = mat.uniforms.uMoon.value, D = e > -.05 ? sd2 : L; const y = Math.max(D.y, .22); // keep shadows readable at dusk
    const R = G.q.shadowR, sx = Math.round(f.x / 4) * 4, sz = Math.round(f.z / 4) * 4, fy = Math.round(f.y / 4) * 4; sun.target.position.set(sx, fy, sz); sun.position.set(sx + D.x * 260, fy + y * 260, sz + D.z * 260); const sc = sun.shadow.camera; if (sc.right !== R) { sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 1; sc.far = 620; sc.updateProjectionMatrix(); }
  };
  return S;
}

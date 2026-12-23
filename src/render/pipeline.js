import * as T from 'three'
import { pass } from './pass.js'
import { sunDirection } from './atmosphere.js'
import { sunColor } from './light.js'

const view = `
  varying vec2 vUv; uniform sampler2D depth; uniform vec4 lens; uniform vec2 texel;
  float distanceAt(vec2 uv){ float z=texture2D(depth,uv).r; return lens.x*lens.y/(lens.y-z*(lens.y-lens.x)); }
  vec3 place(vec2 uv,float d){ return vec3((uv*2.-1.)*lens.zw*d,-d); }`

// Ambient occlusion from the depth buffer: three slices, horizon on both sides.
const occlusion = `
  ${view}
  // Rebuild the position at the centre of the depth texel, or flat ground shades itself.
  vec3 at(vec2 uv){ vec2 n=vec2(textureSize(depth,0)); uv=(floor(clamp(uv,0.,.9999)*n)+.5)/n; return place(uv,distanceAt(uv)); }
  void main(){
    vec3 P=at(vUv); float d=-P.z;
    if(d>lens.y*.9){ gl_FragColor=vec4(1.,d,0.,1.); return; }
    vec3 r=at(vUv+vec2(texel.x,0.))-P, l=P-at(vUv-vec2(texel.x,0.));
    vec3 u=at(vUv+vec2(0.,texel.y))-P, b=P-at(vUv-vec2(0.,texel.y));
    vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(b.z)?u:b)), V=normalize(-P);
    // Every row and column of the 4 by 4 pattern has the same average.
    vec2 cell=floor(mod(gl_FragCoord.xy,4.));
    float turn=(mod(cell.x+cell.y,4.)*4.+cell.x)/16., shift=mod(cell.y-cell.x+4.,4.)*.25;
    float reach=mix(.75,3.4,smoothstep(8.,90.,d)), wide=min(reach/(d*lens.w*2.),.16), sum=0.;
    for(int s=0;s<3;s++){
      float phi=(float(s)+turn)*1.0471976; vec3 dir=vec3(cos(phi),sin(phi),0.);
      vec3 ortho=dir-dot(dir,V)*V, axis=cross(dir,V), pn=N-axis*dot(N,axis)/dot(axis,axis);
      float len=length(pn), cn=clamp(dot(pn,V)/max(len,1e-4),0.,1.), n=sign(dot(ortho,pn))*acos(cn);
      vec2 step2=dir.xy*wide*vec2(lens.w/lens.z,1.); float c0=-1., c1=-1.;
      for(int i=0;i<6;i++){
        float k=(float(i)+shift+.12)/6.; k*=k;
        vec3 a=at(vUv+step2*k)-P, e=at(vUv-step2*k)-P; float la=length(a)+1e-5, le=length(e)+1e-5;
        // Only what rises above the surface itself can shade it.
        c0=max(c0,mix(-1.,dot(a,V)/la,(1.-smoothstep(.5,1.,la/reach))*smoothstep(.04,.16,dot(a,N)/la)));
        c1=max(c1,mix(-1.,dot(e,V)/le,(1.-smoothstep(.5,1.,le/reach))*smoothstep(.04,.16,dot(e,N)/le)));
      }
      float h0=n+max(-acos(c1)-n,-1.5707963), h1=n+min(acos(c0)-n,1.5707963);
      sum+=len*.25*(-cos(2.*h0-n)+cn+2.*h0*sin(n)-cos(2.*h1-n)+cn+2.*h1*sin(n));
    }
    gl_FragColor=vec4(clamp(sum/3.,0.,1.),d,0.,1.);
  }`
const smoothing = `
  varying vec2 vUv; uniform sampler2D source; uniform vec2 texel;
  void main(){
    vec2 c=texture2D(source,vUv).rg; float sum=0., weight=0.;
    for(int y=-2;y<2;y++) for(int x=-2;x<2;x++){
      vec2 s=texture2D(source,vUv+vec2(x,y)*texel).rg;
      float w=max(1e-3,1.-abs(s.g-c.g)/(.09*c.g+.03)); sum+=s.r*w; weight+=w;
    }
    gl_FragColor=vec4(sum/weight,c.g,0.,1.);
  }`

// Occlusion, haze between camera and surface, and motion blur of the world.
const combine = `
  ${view}
  uniform sampler2D color, shade, sky, shafts; uniform mat4 world, before; uniform vec3 eye, sun, glow; uniform float haze, blur;
  vec3 skyAt(vec3 d,float lod){ return textureLod(sky,vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5),lod).rgb; }
  void main(){
    float d=distanceAt(vUv); vec3 P=place(vUv,d); vec3 c=texture2D(color,vUv).rgb; bool isSky=d>lens.y*.9;
    vec3 ray=normalize(mat3(world)*P);
    if(blur>0.&&!isSky&&d>10.){
      vec4 old=before*vec4(mat3(world)*P+eye,1.); vec2 v=(vUv-(old.xy/old.w*.5+.5))*blur*smoothstep(10.,16.,d);
      v*=min(1.,.03/max(length(v),1e-5)); float n=1.;
      float start=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00583))))-.5;
      for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 q=vUv+v*(float(i)+start)/7.;
        if(distanceAt(q)>9.5){ c+=texture2D(color,q).rgb; n++; } }
      c/=n;
    }
    if(!isSky){
      float ao=texture2D(shade,vUv).r, bright=dot(c,vec3(.21,.72,.07));
      c*=mix(ao,1.,.55*smoothstep(1.,7.,bright));
      // Haze thins out with height. The colour comes from the sky behind it.
      float top=eye.y+ray.y*d, k=.0065, x=k*(max(top,0.)-max(eye.y,0.));
      float column=exp(-k*max(eye.y,0.))*(abs(x)<.02?1.-.5*x:(1.-exp(-x))/x)*d;
      vec3 fade=exp(-column*haze*vec3(.86,1.,1.24));
      vec3 level=normalize(vec3(ray.x,max(ray.y*.4,.07),ray.z));
      c=c*fade+skyAt(level,3.)*(1.-fade);
    }
    c+=glow*texture2D(shafts,vUv).r*.06;
    gl_FragColor=vec4(c,1.);
  }`
// Light streaks: the open sky around the sun, smeared away from it.
const rays = `
  ${view} uniform vec3 spot;
  void main(){
    float sum=0.; vec2 to=(spot.xy-vUv)*.72; float n=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00583))));
    for(int i=0;i<20;i++){
      vec2 q=vUv+to*(float(i)+n)/20.; float open=step(lens.y*.9,distanceAt(clamp(q,0.,1.)));
      vec2 e=(q-spot.xy)*vec2(lens.z/lens.w,1.); sum+=open*exp(-dot(e,e)*16.)*(1.-float(i)/26.);
    }
    gl_FragColor=vec4(vec3(sum/20.*spot.z),1.);
  }`
const down = `
  varying vec2 vUv; uniform sampler2D source; uniform vec2 texel; uniform float first;
  vec3 s(float x,float y){ vec3 c=texture2D(source,vUv+vec2(x,y)*texel).rgb; return first>.5?c/(1.+max(c.r,max(c.g,c.b))*.05):c; }
  void main(){
    vec3 c=s(0.,0.)*.125+(s(-2.,-2.)+s(2.,-2.)+s(-2.,2.)+s(2.,2.))*.03125
      +(s(0.,-2.)+s(-2.,0.)+s(2.,0.)+s(0.,2.))*.0625+(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.125;
    gl_FragColor=vec4(c,1.);
  }`
const upwards = `
  varying vec2 vUv; uniform sampler2D source, base; uniform vec2 texel; uniform float amount;
  vec3 s(float x,float y){ return texture2D(source,vUv+vec2(x,y)*texel).rgb; }
  void main(){
    vec3 c=s(0.,0.)*.25+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*.125+(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.0625;
    gl_FragColor=vec4(mix(texture2D(base,vUv).rgb,c,amount),1.);
  }`
const develop = `
  varying vec2 vUv; uniform sampler2D color, bloom; uniform vec2 texel; uniform float exposure, time;
  // AgX, after Troy Sobotka, with a warmer and slightly more contrasted look.
  vec3 agx(vec3 v){
    const mat3 enter=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
    const mat3 leave=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
    v=clamp((log2(max(enter*v,1e-10))+12.47393)/16.5,0.,1.);
    vec3 a=v*v, b=a*a; v=15.5*b*a-40.14*b*v+31.96*b-6.868*a*v+.4298*a+.1191*v-.00232;
    v=pow(max(v,0.),vec3(1.22,1.24,1.27)); float l=dot(v,vec3(.2126,.7152,.0722)); v=l+1.28*(v-l);
    return pow(max(leave*v,0.),vec3(2.2));
  }
  void main(){
    vec3 c=texture2D(color,vUv).rgb;
    vec3 around=(texture2D(color,vUv+vec2(texel.x,0.)).rgb+texture2D(color,vUv-vec2(texel.x,0.)).rgb
      +texture2D(color,vUv+vec2(0.,texel.y)).rgb+texture2D(color,vUv-vec2(0.,texel.y)).rgb)*.25;
    c=max(c+clamp((c-around)*.22,-c*.2,c*.2),0.);
    c=mix(c,texture2D(bloom,vUv).rgb,.055);
    vec2 p=vUv-.5; c*=1.-.42*dot(p,p);
    c=agx(c*exposure);
    c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
    float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453);
    gl_FragColor=vec4(c+(n-.5)*.018,1.);
  }`

export function makePipeline(renderer, skyMap) {
  const half = { type: T.HalfFloatType, depthBuffer: false }
  const scene = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 })
  scene.depthTexture = new T.DepthTexture(4, 4, T.FloatType)
  const ao = [0, 1].map(
    () => new T.WebGLRenderTarget(4, 4, { ...half, minFilter: T.NearestFilter, magFilter: T.NearestFilter }),
  )
  ao[1].texture.minFilter = ao[1].texture.magFilter = T.LinearFilter
  const mixed = new T.WebGLRenderTarget(4, 4, half),
    streaks = new T.WebGLRenderTarget(4, 4, half)
  const chain = Array.from({ length: 6 }, () => [0, 1].map(() => new T.WebGLRenderTarget(4, 4, half)))
  const value = (v) => ({ value: v })
  const lens = value(new T.Vector4()),
    depth = value(scene.depthTexture)
  const aoTexel = value(new T.Vector2()),
    fullTexel = value(new T.Vector2())
  const shade = pass(occlusion, { depth, lens, texel: aoTexel })
  const soften = pass(smoothing, { source: value(ao[0].texture), texel: aoTexel })
  const shafts = pass(rays, { depth, lens, texel: aoTexel, spot: value(new T.Vector3()) })
  const air = pass(combine, {
    depth,
    lens,
    texel: fullTexel,
    color: value(scene.texture),
    shade: value(ao[1].texture),
    shafts: value(streaks.texture),
    sky: value(skyMap),
    world: value(new T.Matrix4()),
    before: value(new T.Matrix4()),
    eye: value(new T.Vector3()),
    sun: value(sunDirection),
    glow: value(sunColor),
    haze: value(0),
    blur: value(0),
  })
  const shrink = pass(down, { source: value(null), texel: value(new T.Vector2()), first: value(0) })
  const grow = pass(upwards, {
    source: value(null),
    base: value(null),
    texel: value(new T.Vector2()),
    amount: value(0.62),
  })
  const final = pass(develop, {
    color: value(mixed.texture),
    bloom: value(chain[0][1].texture),
    texel: fullTexel,
    exposure: value(0.86),
    time: value(0),
  })
  const previous = new T.Matrix4(),
    spot = new T.Vector3()
  let width = 0,
    height = 0
  function size(w, h) {
    w = Math.max(2, Math.round(w))
    h = Math.max(2, Math.round(h))
    if (w === width && h === height) return
    width = w
    height = h
    scene.setSize(w, h)
    mixed.setSize(w, h)
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2)
    ao.forEach((t) => t.setSize(hw, hh))
    streaks.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    chain.forEach((pair, i) => pair.forEach((t) => t.setSize(Math.max(2, hw >> i), Math.max(2, hh >> i))))
    fullTexel.value.set(1 / w, 1 / h)
    aoTexel.value.set(1 / hw, 1 / hh)
  }
  function render(world, camera, { time, haze, blur, exposure }) {
    renderer.setRenderTarget(scene)
    renderer.render(world, camera)
    const tall = Math.tan(T.MathUtils.degToRad(camera.fov / 2))
    lens.value.set(camera.near, camera.far, tall * camera.aspect, tall)
    shade.render(renderer, ao[0])
    soften.render(renderer, ao[1])
    // Position of the sun on screen. The streaks fade when it leaves the view.
    spot.copy(camera.position).addScaledVector(sunDirection, 1000).project(camera)
    const ahead = -sunDirection.dot(camera.getWorldDirection(new T.Vector3())) < -0.1
    const off = Math.max(Math.abs(spot.x), Math.abs(spot.y))
    shafts.uniforms.spot.value.set(spot.x / 2 + 0.5, spot.y / 2 + 0.5, ahead ? T.MathUtils.smoothstep(1.7 - off, 0, 0.8) : 0)
    shafts.render(renderer, streaks)
    const u = air.uniforms
    u.world.value.copy(camera.matrixWorld)
    u.eye.value.copy(camera.position)
    u.before.value.copy(previous)
    u.haze.value = haze
    u.blur.value = blur
    air.render(renderer, mixed)
    previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    let source = mixed
    chain.forEach(([target], i) => {
      shrink.uniforms.source.value = source.texture
      shrink.uniforms.texel.value.set(1 / source.width, 1 / source.height)
      shrink.uniforms.first.value = i ? 0 : 1
      shrink.render(renderer, target)
      source = target
    })
    for (let i = chain.length - 2; i >= 0; i--) {
      grow.uniforms.source.value = source.texture
      grow.uniforms.base.value = chain[i][0].texture
      grow.uniforms.texel.value.set(1 / source.width, 1 / source.height)
      grow.render(renderer, chain[i][1])
      source = chain[i][1]
    }
    final.uniforms.time.value = time
    final.uniforms.exposure.value = exposure
    final.render(renderer, null)
  }
  return { size, render, air: air.uniforms, final: final.uniforms }
}

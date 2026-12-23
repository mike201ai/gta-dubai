import * as T from 'three'
import { fullscreen } from './pass.js'

// Low evening sun, on the same bearing as in the layout of the opening shot.
const azimuth = 0.556,
  elevation = 0.235
export const sunDirection = new T.Vector3(
  Math.sin(azimuth) * Math.cos(elevation),
  Math.sin(elevation),
  -Math.cos(azimuth) * Math.cos(elevation),
)
const rayleigh = [5.8e-6, 13.5e-6, 33.1e-6],
  ozone = [0.65e-6, 1.88e-6, 0.085e-6],
  mie = 1.15e-5

// Direct sunlight after its path through the air, relative to 1 outside the atmosphere.
export function sunlight(y = sunDirection.y) {
  const ground = 6360e3,
    top = 6420e3,
    steps = 64
  const reach = -ground * y + Math.sqrt(ground * ground * (y * y - 1) + top * top)
  let r = 0,
    m = 0,
    o = 0
  for (let i = 0; i < steps; i++) {
    const s = ((i + 0.5) / steps) * reach,
      h = Math.sqrt(ground * ground + s * s + 2 * ground * s * y) - ground,
      d = reach / steps
    r += Math.exp(-h / 8000) * d
    m += Math.exp(-h / 1200) * d
    o += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * d
  }
  return rayleigh.map((b, i) => Math.exp(-(b * r + ozone[i] * o + mie * 1.1 * m)))
}

const vec = (v) => 'vec3(' + v.map((x) => x.toExponential(4)).join(',') + ')'
const skyShader = `
  varying vec2 vUv;
  uniform vec3 sun;
  const float PI=3.14159265, GROUND=6360e3, TOP=6420e3;
  const vec3 BR=${vec(rayleigh)}, BO=${vec(ozone)};
  const float BM=${mie.toExponential(4)};
  float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){
    vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<7;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
  float exitTop(vec3 o, vec3 d){ float b=dot(o,d); return -b+sqrt(max(0.,b*b-dot(o,o)+TOP*TOP)); }
  vec3 density(float h){ return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25e3)/15e3)); }
  vec3 fade(vec3 depth){ return exp(-(BR*depth.x+BO*depth.z+BM*1.1*depth.y)); }
  vec3 toSun(vec3 p){
    float l=exitTop(p,sun)/8.; vec3 s=vec3(0);
    for(int i=0;i<8;i++) s+=density(length(p+sun*l*(float(i)+.5))-GROUND)*l;
    return fade(s);
  }
  vec3 air(vec3 d){
    vec3 o=vec3(0,GROUND+60.,0); float reach=exitTop(o,d), before=0.; vec3 depth=vec3(0), r=vec3(0), m=vec3(0), multi=vec3(0);
    for(int i=0;i<36;i++){
      float t=pow((float(i)+1.)/36.,2.)*reach, l=t-before;
      vec3 p=o+d*(before+l*.5); before=t;
      vec3 q=density(max(0.,length(p)-GROUND))*l; depth+=q;
      vec3 light=fade(depth-q*.5), lit=light*toSun(p);
      r+=lit*q.x; m+=lit*q.y; multi+=light*(q.x*BR+q.y*BM);
    }
    float c=dot(d,sun), g=.77, gg=g*g;
    float pr=3./(16.*PI)*(1.+c*c);
    float pm=3./(8.*PI)*(1.-gg)*(1.+c*c)/((2.+gg)*pow(1.+gg-2.*g*c,1.5));
    // The second term stands in for light that scatters more than once.
    return r*BR*pr+m*BM*pm+multi*vec3(.026,.034,.046);
  }
  void main(){
    float a=(vUv.x-.5)*2.*PI, e=(vUv.y-.5)*PI;
    vec3 d=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e));
    vec3 up=normalize(vec3(d.x,max(d.y,.004),d.z));
    vec3 c=air(up);
    if(d.y>0.){
      vec2 p=d.xz/(d.y+.11);
      vec2 warp=vec2(fbm(p*.7+3.),fbm(p*.7+19.));
      float high=fbm(vec2(p.x*.5+p.y*.9,p.y*2.6-p.x*1.1)+warp*1.7);
      float wisps=smoothstep(.52,.86,high)*.62;
      float puffs=smoothstep(.6,.86,fbm(p*1.15+warp*.5+41.))*.75;
      float cover=(1.-(1.-wisps)*(1.-puffs))*smoothstep(.02,.2,d.y);
      float forward=pow(max(0.,dot(d,sun)),6.);
      vec3 glow=toSun(vec3(0,GROUND+5e3,0));
      vec3 cloud=glow*(.052+.16*forward)+air(vec3(0,1,0))*.75+vec3(.006,.005,.006);
      c=mix(c,cloud*(1.-.28*puffs),cover);
    } else c*=mix(1.,.42,smoothstep(-.06,-.4,d.y));
    gl_FragColor=vec4(c*20.,1.);
  }`

export function makeAtmosphere(renderer, scene) {
  const target = new T.WebGLRenderTarget(2048, 1024, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    depthBuffer: false,
  })
  target.texture.mapping = T.EquirectangularReflectionMapping
  target.texture.wrapS = T.RepeatWrapping
  fullscreen(renderer, skyShader, { sun: { value: sunDirection } }, target)
  const sky = new T.Mesh(
    new T.SphereGeometry(1900, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        sky: { value: target.texture },
        sun: { value: sunDirection },
        glow: { value: new T.Vector3(...sunlight()) },
        disc: { value: 1 },
      },
      vertexShader: `varying vec3 dir;
        void main(){ dir=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }`,
      fragmentShader: `varying vec3 dir; uniform sampler2D sky; uniform vec3 sun, glow; uniform float disc;
        void main(){
          vec3 d=normalize(dir);
          vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5);
          vec3 c=textureLod(sky,uv,0.).rgb;
          float a=dot(d,sun);
          c+=disc*glow*(60.*smoothstep(.99997,.999985,a)+1.6*pow(max(a,0.),4200.)+.25*pow(max(a,0.),300.));
          gl_FragColor=vec4(c,1.);
        }`,
    }),
  )
  sky.renderOrder = -5
  sky.frustumCulled = false
  scene.add(sky)
  return { sky, map: target.texture }
}

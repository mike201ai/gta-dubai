import * as T from 'three'
import { dress } from './surfaces.js'

// Façades for box shaped buildings. The shader measures the box in metres, so
// a storey is a storey on every tower. Each pane has its own tilt, and behind
// it sits a room drawn by tracing the view ray to its walls.
const vertex = {
  declare: `varying vec2 fUv, fSize; varying float fRoof, fSeed; varying vec3 fU;
    #ifdef USE_INSTANCING
    attribute vec2 look; varying vec2 vLook;
    #endif
  `,
  end: `{
    mat4 full=modelMatrix;
    #ifdef USE_INSTANCING
    full=modelMatrix*instanceMatrix; vLook=look;
    #endif
    vec3 s=vec3(length(full[0].xyz),length(full[1].xyz),length(full[2].xyz)), p=position*s;
    fRoof=step(.5,abs(normal.y)); fSeed=fract(sin(dot(full[3].xz,vec2(12.99,78.23)))*4375.5);
    float side=step(.5,abs(normal.x));
    vec3 u=mix(vec3(sign(normal.z),0.,0.),vec3(0.,0.,-sign(normal.x)),side);
    fU=normalize(mat3(full)*(u/s)*1.);
    fUv=vec2(dot(p,u),p.y)+.5*vec2(mix(s.x,s.z,side),s.y);
    fSize=vec2(mix(s.x,s.z,side),s.y);
  }`,
}
const declare = `
  varying vec2 fUv, fSize; varying float fRoof, fSeed; varying vec3 fU;
  #ifdef USE_INSTANCING
  varying vec2 vLook;
  #endif
  vec3 room(vec2 p,vec2 cell,vec3 d,vec2 id){
    // p in metres inside the pane, d is the view ray with z into the room.
    float deep=4.6; vec3 inv=1./max(abs(d),vec3(1e-3));
    vec3 q=vec3(p,0.), t=(mix(vec3(0),vec3(cell,deep),step(vec3(0),d))-q)*sign(d)*inv;
    float k=min(t.x,min(t.y,t.z)); vec3 h=q+d*k;
    float r=hash1(id+.5);
    vec3 wall=mix(vec3(.34,.29,.23),vec3(.22,.24,.26),step(.5,r));
    vec3 c=k==t.y?(d.y>0.?vec3(.5):vec3(.13,.1,.08)):k==t.z?wall*(.6+.4*step(.4,fract(h.x*.7+r))):wall;
    return c*exp(-h.z*.18);
  }`
const code = `
  float height=2.9, bay=1.5, look=0.;
  #ifdef USE_INSTANCING
  height=vLook.x; look=vLook.y;
  #endif
  if(fRoof>.5){
    albedo=vec3(.36,.335,.3)*(.8+.4*texture2D(detailMap,wPos.xz*.11).r); rough=.95; metal=0.;
  } else {
    // look 0 curtain wall, 1 stone grid, 2 punched windows, 3 old town
    bay=look<.5?mix(1.35,1.8,fSeed):look<1.5?3.2:look<2.5?3.6:3.;
    vec2 cells=max(vec2(1.),floor(fSize/vec2(bay,height)+.5)), cell=fSize/cells, g=fUv/cell, w=fwidth(g);
    vec2 id=floor(g), f=fract(g);
    vec4 margin=look<.5?vec4(.035,.965,.2,.97):look<1.5?vec4(.11,.89,.17,.9):look<2.5?vec4(.2,.8,.12,.8):vec4(.31,.69,.24,.76);
    float pane=stripe(g.x,margin.x,margin.y,w.x)*stripe(g.y,margin.z,margin.w,w.y);
    float near=1.-smoothstep(.2,.75,max(w.x,w.y));
    // Pointed head for the old town windows.
    if(look>2.5&&near>.01){ float x=abs(f.x-.5)/.19; float top=.76-.12*x*x; pane*=mix(1.,smoothstep(0.,.012+w.y,top-f.y),near); }
    // Thin frame that splits wide panes.
    float split=look<.5?0.:stripe(g.x*2.,.485,.515,w.x*2.)*near;
    vec2 cid=id+floor(fSeed*97.);
    float r=hash1(cid), r2=hash1(cid+31.7);
    vec3 N=wN, U=fU, V=vec3(0,1,0);
    vec3 d=vec3(dot(ray,U),ray.y,max(.02,-dot(ray,N)));

    vec3 stone=look<.5?mix(vec3(.12,.14,.15),vec3(.42,.42,.4),step(.55,fSeed))
      :mix(vec3(.60,.52,.41),mix(vec3(.66,.61,.53),vec3(.47,.36,.26),step(.7,fSeed)),step(.35,fSeed));
    if(look>2.5) stone=mix(vec3(.61,.47,.32),vec3(.68,.56,.41),fSeed);
    vec2 q=fUv*.8+fSeed*17.; vec4 fine=texture2D(detailMap,q), wide=texture2D(detailMap,q*.09);
    float run=texture2D(detailMap,vec2(fUv.x*.21+fSeed,fUv.y*.011)).r;
    stone*=1.+.12*(fine.g-.5)+.3*(wide.r-.5); if(look>.5) stone*=mix(vec3(1.),scan(fUv/2.2+fSeed,3),.8);
    if(look>.5) stone*=1.-.24*smoothstep(.5,.85,run);
    // Shade under the head and beside the jambs, as if the pane is set back.
    float inset=look<.5?0.:.3;
    vec2 m=(f-vec2(margin.x,margin.z))*cell, back=(vec2(margin.y,margin.w)-f)*cell;
    float reveal=look<.5?1.:mix(.75,smoothstep(-.05,inset*2.4,back.y)*smoothstep(-.12,inset,min(m.x,back.x))*.6+.4,near);

    vec3 tint=look<.5?mix(vec3(.30,.37,.41),vec3(.40,.37,.31),step(.72,fSeed)):vec3(.27,.31,.34);
    tint*=.92+.16*r2;
    vec3 inside=vec3(.05,.047,.043);
    vec2 pm=f*cell;
    if(near>.02) inside=mix(inside,room(pm,cell,d,cid),near);
    float curtain=step(.62,r2)*smoothstep(.02,.06,f.y-(.2+.7*r));
    inside=mix(inside,vec3(.33,.31,.28),curtain*.45*near+curtain*.12*(1.-near));
    float lit=step(look<.5?.9:.86,r);
    vec3 lamp=mix(vec3(1.,.62,.3),vec3(1.,.83,.62),r2)*lit*(2.6+3.*r2);
    vec3 seen=inside*(lamp+vec3(.22,.21,.2)*openSky(wPos,N));
    float slab=look<.5?stripe(g.y,0.,.2,w.y):0.;

    albedo=mix(stone,tint,pane*(1.-split));
    metal=mix(look<.5?.55:0.,1.,pane*(1.-split));
    rough=mix(look<.5?.38:.86,.055,pane*(1.-split));
    // Opaque glass in front of the floor edge of a curtain wall.
    if(look<.5){ albedo=mix(albedo,tint*.62,slab); rough=mix(rough,.12,slab); metal=mix(metal,1.,slab); }
    albedo*=mix(1.,reveal,pane);
    glow+=seen*pane*(1.-split)*pow(1.-pow(1.-d.z,5.),1.)*.8*reveal;
    vec2 tilt=vec2(hash1(cid+3.1),hash1(cid+8.3))-.5+(textureLod(detailMap,fUv*.03+fSeed,5.).ba-.5)*9.;
    wN=normalize(N+(U*tilt.x+V*tilt.y)*.022*pane+(1.-pane)*(look<.5?0.:.16)*near*(U*(fine.b-.5)+V*(fine.a-.5)));
    albedo*=mix(1.,.72,(1.-smoothstep(.1,1.4,fUv.y))*step(.5,look)*(1.-pane));
  }`

export const facadeMaterial = dress(
  new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }),
  'facade',
  code,
  { vertex, declare },
)
export const looks = { curtain: 0, grid: 1, punched: 2, oldTown: 3 }

// Collects boxes and draws them together.
export function facadeBatch() {
  const items = []
  return {
    add(x, y, z, w, h, d, angle, storey, look) {
      const m = new T.Matrix4().makeRotationY(angle)
      m.scale(new T.Vector3(w, h, d)).setPosition(x, y, z)
      items.push({ m, look: [storey, look] })
    },
    build(scene, shadows = true) {
      const geometry = new T.BoxGeometry()
      geometry.setAttribute('look', new T.InstancedBufferAttribute(new Float32Array(items.flatMap((i) => i.look)), 2))
      const mesh = new T.InstancedMesh(geometry, facadeMaterial, items.length)
      items.forEach((v, i) => mesh.setMatrixAt(i, v.m))
      mesh.castShadow = shadows
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      scene.add(mesh)
      return mesh
    },
  }
}

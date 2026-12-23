"""Stepped, three-wing tower for the Downtown scene. Generate with bpy 5.1."""
import bpy, math, os, random
from math import sin, cos, pi
from collections import defaultdict
os.chdir(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(828)
materials = {}
for key, color in {
    "Glass":"344568", "Shade":"1d2947", "Steel":"8084a7",
    "Sunset":"ec996c", "Edge":"ffd992", "Light":"fff3ba",
    "Rose":"976378","Louvre":"484669","Sky":"626b96","Deck":"2a2545"
}.items():
    m = bpy.data.materials.new(key)
    m.diffuse_color = [(int(color[i:i+2],16)/255)**2.2 for i in (0,2,4)]+[1]
    m.use_nodes=True
    m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=m.diffuse_color
    materials[key]=m

verts, faces, colors=[],[],[]
def face(pts,c):
    faces.append(list(range(len(verts),len(verts)+len(pts))))
    verts.extend(pts)
    colors.append(c)

def commit(name):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    keys=list(dict.fromkeys(colors))
    for k in keys:data.materials.append(materials[k])
    for f,c in zip(data.polygons,colors): f.material_index=keys.index(c)
    ob=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(ob)
    verts.clear();faces.clear();colors.clear()

def panel(p,q,lo,hi,c):
    face([(*p,lo),(*q,lo),(*q,hi),(*p,hi)],c)

def cylinder(x,y,r,z,t,c,sides=20):
    points=[(x+r*cos(a*2*pi/sides),y+r*sin(a*2*pi/sides)) for a in range(sides)]
    for p,q in zip(points,points[1:]+points[:1]):panel(p,q,z,t,c)
    face([(*p,t) for p in points],c)

def wing(a,length,r,z,t,levels):
    # A straight flank blends into a semicircular end cap on every terrace.
    def xy(x,y):return (x*cos(a)+y*sin(a),-x*sin(a)+y*cos(a))
    arc=[xy(r*cos(i*pi/12),length+r*sin(i*pi/12)) for i in range(13)]
    contour=[xy(r,0)]+arc+[xy(-r,0)]
    dz=(t-z)/levels
    for p,q in zip(contour,contour[1:]):
        dx,dy=q[0]-p[0],q[1]-p[1]
        l=math.hypot(dx,dy)
        if l<.001:continue
        exposure=(dy*.78+dx*.63)/l
        c='Shade' if exposure<-.35 else 'Glass' if exposure<.22 else 'Sky' if exposure<.78 else 'Rose'
        cols=max(1,round(l/.43))
        def uv(u,offset=.0):
            return (p[0]+u*dx+dy/l*offset,p[1]+u*dy-dx/l*offset)
        panel(p,q,z,t,c)
        for k in range(levels):
            low=z+k*dz
            panel(uv(0,.009),uv(1,.009),low,low+.086,'Louvre' if exposure<.4 else 'Steel')
            for j in range(cols):
                if rng.random()<.19:
                    panel(uv((j+.15)/cols,.014),uv((j+.84)/cols,.014),low+.17,low+dz*.74,rng.choice(['Edge','Sunset','Steel']))
        for j in range(cols):
            panel(uv(j/cols,.022),uv((j+.076)/cols,.022),z,t,'Sunset' if exposure>.55 else 'Steel')
        panel(uv(0,.04),uv(1,.04),t-.12,t,'Edge' if exposure>-.3 else 'Steel')
        panel(uv(0,.035),uv(1,.035),t-.29,t-.14,'Deck')
    for p in [arc[0],arc[6],arc[-1]]:
        cylinder(*p,.055,z,t,'Edge' if p[0]<0 else 'Steel',6)
    face([(*p,t) for p in contour],'Steel')

# Stagger wing setbacks by one bay, rotating around the hexagonal core.
for i in range(3):
    a=2*pi*i/3
    wing(a,12.6,4.76,0,2.4,3)
    z=2.4
    for j in range(7):
        t=[12,25,38,51,63,74,83][j]+i*(4.15 if j<5 else 3.0)
        wing(a,[9.55,8.35,6.99,5.63,4.29,2.83,1.22][j],
              [3.05,2.92,2.63,2.34,1.85,1.32,.81][j],z,t,round((t-z)/.76))
        z=t
    commit('Wing '+str(i+1))
for z,t,r in [(0,41,4.05),(41,61,3.2),(61,75,2.4),(75,84,1.47),(84,91,.99),(91,95,.69),(95,99,.43),(99,108,.175)]:
    cylinder(0,0,r,z,t,'Glass',24)
    for i in range(8):
        a=i*pi/4
        cylinder(r*cos(a),r*sin(a),.048,z,t,'Steel' if i%2 else 'Sunset',6)
    for k in range(int((t-z)*1.25)):
        cylinder(0,0,r+.04,z+k*.8,z+k*.8+.072,'Steel',24)
    cylinder(0,0,r+.07,t-.15,t,'Light')
cylinder(0,0,.127,108,111,'Edge',8)
cylinder(0,0,.24,110.73,111.1,'Light',8)
commit('Crown and spire')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('burj-khalifa.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.abspath('../src/burj.glb'),export_yup=True)

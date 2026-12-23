"""Generate the editable hero car and export its GLB. Run with bpy 5.1.

The bodywork is a set of smooth surfaces, S(side, y, z) and so on, from which the shell is built.
Wheel wells, windows, lamps and grille are cut out of that shell; trim and shut lines follow it.
Front is -y, up is z, metres. Materials get their final look in src/models.js.
"""
import bpy, math, os
import numpy as np
from mathutils import Vector
from math import sin, cos, pi, sqrt, hypot

os.chdir(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.read_factory_settings(use_empty=True)

FRONT, REAR, HUB = -1.77, 1.748, 0.515


def material(key, hex):
    m = bpy.data.materials.new(key)
    m.diffuse_color = [(int(hex[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)] + [1]
    m.use_nodes = True
    m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = m.diffuse_color
    return m


paint = material('Midnight', '070913')
black = material('Obsidian', '0b0b0c')
silver = material('Platinum', 'c4c6c8')
dim = material('Brushed', '54565a')
chrome = material('Chrome', '8c8e92')
glass = material('Smoke', '0c1424')
lens = material('Lens', 'ffffff')
light = material('Light', 'fff5d3')
red = material('Stop', '5c0509')
rubber = material('Rubber', '101010')
holder = material('Holder', '8a8780')
leather = material('Leather', 'b9a892')
cabin = material('Cabin', '17171a')
seam = material('Seam', '020202')


# ---------------------------------------------------------------- helpers
def mesh(name, verts, faces, m, smooth=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in verts], [], faces)
    data.validate()
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    data.materials.append(m)
    if smooth:
        shade(ob, smooth)
    return ob


def shade(ob, angle=35):
    ob.data.polygons.foreach_set('use_smooth', [True] * len(ob.data.polygons))
    ob.data.set_sharp_from_angle(angle=math.radians(angle))


def apply(ob, md):
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=md.name)


def outward(ob):
    import bmesh
    b = bmesh.new()
    b.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(ob.data)
    b.free()
    return ob


def cut(ob, tool, op='DIFFERENCE'):
    outward(tool)
    md = ob.modifiers.new('Cut', 'BOOLEAN')
    md.operation, md.solver, md.object = op, 'EXACT', tool
    apply(ob, md)
    bpy.data.objects.remove(tool, do_unlink=True)


def box(x, y, z, w, d, h, m, b=0, segments=4):
    v = [(x + i * w / 2, y + j * d / 2, z + k * h / 2) for k in (-1, 1) for j in (-1, 1) for i in (-1, 1)]
    ob = mesh('Trim', v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6)], m)
    if b:
        md = ob.modifiers.new('Edge', 'BEVEL')
        md.width, md.segments = b, segments
        apply(ob, md)
        shade(ob, 40)
    return ob


def rod(a, b, r, m, n=16, r2=None):
    q = (Vector(b) - Vector(a)).to_track_quat('Z', 'Y')
    pts = [Vector(p) + q @ Vector((cos(i * 2 * pi / n) * k, sin(i * 2 * pi / n) * k, 0))
           for p, k in [(a, r), (b, r if r2 is None else r2)] for i in range(n)]
    faces = [list(reversed(range(n))), list(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mesh('Detail', pts, faces, m, 40)


def tube(points, r, m, n=10):
    points = [Vector(p) for p in points]
    v, f = [], []
    for i, p in enumerate(points):
        q = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).to_track_quat('Z', 'Y')
        v += [p + q @ Vector((cos(a * 2 * pi / n) * r, sin(a * 2 * pi / n) * r, 0)) for a in range(n)]
    for i in range(len(points) - 1):
        f += [(i * n + a, i * n + (a + 1) % n, (i + 1) * n + (a + 1) % n, (i + 1) * n + a) for a in range(n)]
    f += [list(reversed(range(n))), list(range(len(v) - n, len(v)))]
    return mesh('Tube', v, f, m, 50)


def curve(table):
    """Smooth monotone interpolation through (z, value) pairs."""
    xs, ys = map(np.array, zip(*table))
    d = np.diff(ys) / np.diff(xs)
    k = np.concatenate([[d[0]], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])], [d[-1]]])

    def f(x):
        x = min(max(x, xs[0]), xs[-1])
        i = min(max(int(np.searchsorted(xs, x)) - 1, 0), len(d) - 1)
        h = xs[i + 1] - xs[i]
        t = (x - xs[i]) / h
        return float((2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h * k[i]
                     + (3 * t**2 - 2 * t**3) * ys[i + 1] + (t**3 - t**2) * h * k[i + 1])
    return f


def step(a, b, x):
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


class Surface:
    """A closed form with soft corners in plan. Charts: side(y, z), front(x, z), rear(x, z)."""

    def __init__(self, W, F, R, corner, power, warp, z0, z1, rim):
        self.W, self.F, self.R, self.corner, self.power, self.warp = W, F, R, corner, power, warp
        self.z0, self.z1, self.rim = z0, z1, rim

    def dims(self, z):
        k = 0
        if z > self.z1 - self.rim:
            t = min((z - self.z1 + self.rim) / self.rim, 1)
            k = self.rim * (1 - sqrt(max(1 - t * t, 0)))
        return self.W(z) - k, self.F(z) + k, self.R(z) - k

    def side(self, y, z, s=1):
        w, f, r = self.dims(z)
        (fx, fy), (rx, ry), n = *self.corner, self.power
        if y < f + fy:
            x = w - fx + fx * max(1 - min((f + fy - y) / fy, 1) ** n, 0) ** (1 / n)
        elif y > r - ry:
            x = w - rx + rx * max(1 - min((y - r + ry) / ry, 1) ** n, 0) ** (1 / n)
        else:
            x = w
        return Vector(self.warp(s * x, y, z))

    def end(self, x, z, back=False):
        w, f, r = self.dims(z)
        (cx, cy), n = self.corner[back], self.power
        t = min(max((abs(x) - w + cx) / cx, 0), 1)
        k = cy * (1 - max(1 - t**n, 0) ** (1 / n))
        return Vector(self.warp(x, r - k if back else f + k, z))

    def front(self, x, z):
        return self.end(x, z)

    def back(self, x, z):
        return self.end(x, z, True)

    def ring(self, z, along=64, round=14, across=20):
        """One closed outline at height z, with evenly divided corners."""
        w, f, r = self.dims(z)
        (fx, fy), (rx, ry), n = *self.corner, self.power
        half = [(x, f) for x in np.linspace(0, w - fx, across, endpoint=False)]
        bend = lambda a: (sin(a) ** (2 / n), cos(a) ** (2 / n) if cos(a) > 1e-9 else 0)
        for a in np.linspace(0, pi / 2, round, endpoint=False):
            i, j = bend(a)
            half.append((w - fx + fx * i, f + fy - fy * j))
        half += [(w, y) for y in np.linspace(f + fy, r - ry, along, endpoint=False)]
        for a in np.linspace(pi / 2, 0, round, endpoint=False):
            i, j = bend(a)
            half.append((w - rx + rx * i, r - ry + ry * j))
        half += [(x, r) for x in np.linspace(w - rx, 0, across, endpoint=False)]
        half.append((0, r))
        loop = half + [(-x, y) for x, y in half[-2:0:-1]]
        return [Vector(self.warp(x, y, z)) for x, y in loop]


def shell(name, S, heights, m, crown=0, inset=0, closed=True, **ring):
    rows = []
    for z in heights:
        p = S.ring(z, **ring)
        if inset:
            n = len(p)
            moved = []
            for i in range(n):
                t = p[(i + 1) % n] - p[i - 1]
                moved.append(p[i] + Vector((-t.y, t.x, 0)).normalized() * inset)
            p = moved
        rows.append(p)
    n = len(rows[0])
    if closed:
        top = rows[-1]
        mid = Vector((0, sum(p.y for p in top) / n, 0))
        for k in (.97, .9, .78, .6, .4, .2):
            rows.append([Vector((p.x * k, mid.y + (p.y - mid.y) * k, p.z + crown * (1 - k * k))) for p in top])
    v = [p for row in rows for p in row]
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i)
         for j in range(len(rows) - 1) for i in range(n)]
    if closed:
        f += [list(reversed(range(n))), list(range(len(v) - n, len(v)))]
    return outward(mesh(name, v, f, m)) if closed else mesh(name, v, f, m, 60)


def rounded(points, r, n=6):
    """Polygon with rounded corners; r is one radius or one per corner."""
    out = []
    P = [Vector(p) for p in points]
    for i, p in enumerate(P):
        a, b = (P[i - 1] - p), (P[(i + 1) % len(P)] - p)
        q = r[i] if isinstance(r, (list, tuple)) else r
        half = a.angle(b) / 2
        reach = min(q / math.tan(half), a.length * .48, b.length * .48)
        A, B = p + a.normalized() * reach, p + b.normalized() * reach
        for t in np.linspace(0, 1, n):
            out.append(A * (1 - t) ** 2 + p * 2 * t * (1 - t) + B * t * t)
    return out


def rect(x0, x1, z0, z1, r, n=6):
    return rounded([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], r, n)


def dense(path, gap=.05, closed=True):
    out = []
    for i, p in enumerate(path if closed else path[:-1]):
        q = path[(i + 1) % len(path)]
        k = max(1, math.ceil((q - p).length / gap))
        out += [p.lerp(q, j / k) for j in range(k)]
    return out if closed else out + [path[-1]]


def normal(chart, u, v, inside):
    e = .004
    n = (chart(u + e, v) - chart(u - e, v)).cross(chart(u, v + e) - chart(u, v - e)).normalized()
    return n if n.dot(chart(u, v) - inside) > 0 else -n


CORE = Vector((0, 0, .9))


def patch(chart, outline, m, lift=.004, sink=.006, rings=7, name='Panel'):
    """A panel that follows the surface, with its edge turned inwards."""
    path = dense([Vector(p) for p in outline])
    c = sum(path, Vector((0, 0))) / len(path)
    n, v, f = len(path), [], []
    for k, h in [(1, -sink), (1, lift * .4), (.985, lift)] + [(1 - (j + 1) / rings, lift) for j in range(rings)]:
        for p in path:
            q = c.lerp(p, max(k, .001))
            v.append(chart(q.x, q.y) + normal(chart, q.x, q.y, CORE) * h)
    for j in range(len(v) // n - 1):
        f += [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for i in range(n)]
    ob = mesh(name, v, f, m)
    face(ob, chart)
    shade(ob, 45)
    return ob


def face(ob, chart):
    """Point the faces of an open strip away from the middle of the car."""
    total = sum((p.normal.dot(p.center - CORE)) * p.area for p in ob.data.polygons)
    if total < 0:
        ob.data.flip_normals()


def ribbon(chart, path, width, lift, m, closed=False, sink=.003, name='Line'):
    """Trim or a shut line along a path on the surface."""
    path = dense([Vector(p) for p in path], .035, closed)
    n, v, f = len(path), [], []
    for i, p in enumerate(path):
        a = path[(i - 1) % n] if closed or i else path[0]
        b = path[(i + 1) % n] if closed or i < n - 1 else path[-1]
        t = (b - a).normalized()
        o = Vector((-t.y, t.x)) * width / 2
        up = normal(chart, p.x, p.y, CORE)
        for k, h in [(-1, -sink), (-.8, lift * .75), (0, lift), (.8, lift * .75), (1, -sink)]:
            q = p + o * k
            v.append(chart(q.x, q.y) + up * h)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        f += [(i * 5 + k, i * 5 + k + 1, j * 5 + k + 1, j * 5 + k) for k in range(4)]
    ob = mesh(name, v, f, m)
    face(ob, chart)
    shade(ob, 60)
    return ob


def prism(outline, axis, a, b):
    """Extrude a 2D outline along x (outline in y, z) or y (outline in x, z)."""
    n = len(outline)
    v = [((k, p.x, p.y) if axis == 'x' else (p.x, k, p.y)) for k in (a, b) for p in outline]
    f = [list(range(n)), list(range(2 * n - 1, n - 1, -1))]
    f += [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    return mesh('Tool', v, f, black)


# ---------------------------------------------------------------- lower body
def body_warp(x, y, z):
    s = 1 if x >= 0 else -1
    a = abs(x)
    side = step(.72, .98, a)
    # Slight barrel along the length, full shoulders above both axles.
    a -= side * .03 * (y / 2.7) ** 2
    a -= side * .022 * step(.34, .52, z) * (1 - step(.56, .84, z)) * step(-1.2, -.7, y) * (1 - step(.7, 1.2, y))
    for hub in (FRONT, REAR):
        d = hypot(y - hub, z - HUB)
        a += side * .034 * (1 - step(.6, .84, d))
    a += side * .014 * step(.9, 1.7, y) * step(.85, 1.1, z)
    k = (a / 1.05) ** 2
    y += .07 * k * step(-1.6, -2.6, y) - .05 * k * step(1.7, 2.6, y)
    # The wings fall away towards the nose, the sill rises towards the tail.
    z -= .04 * step(-1.1, -2.8, y) * step(.8, 1.2, z)
    z += (.05 * step(1.9, 2.7, y) + .03 * step(-2.1, -2.8, y)) * (1 - step(.25, .5, z))
    return s * a, y, z


body = Surface(
    curve([(.235, .955), (.27, .985), (.36, 1.004), (.55, 1.018), (.8, 1.03), (1.0, 1.034), (1.1, 1.027), (1.16, 1.012), (1.253, .985)]),
    curve([(.235, -2.66), (.28, -2.76), (.36, -2.80), (.52, -2.815), (.7, -2.80), (1.0, -2.785), (1.253, -2.755)]),
    curve([(.235, 2.56), (.29, 2.66), (.4, 2.715), (.6, 2.73), (.70, 2.715), (.78, 2.69), (1.0, 2.70), (1.12, 2.695), (1.253, 2.63)]),
    ((.16, .19), (.17, .19)), 2.5, body_warp, .235, 1.253, .055)

levels = [.235, .245, .262, .285, .31, .34, .37, .4, .435, .47, .505, .54, .575, .61, .65, .69, .73, .77, .81, .85, .89,
          .93, .97, 1.005, 1.04, 1.07, 1.1, 1.125, 1.15, 1.17, 1.185, 1.198]
levels = sorted(levels + [(a + b) / 2 for a, b in zip(levels, levels[1:])])
levels += [1.198 + .055 * sin(a) for a in np.linspace(0, pi / 2, 8)[1:]]
low = shell('Coachwork', body, levels, paint, crown=.004, along=150)
for s in (-1, 1):
    for hub in (FRONT, REAR):
        cut(low, rod((s * .70, hub, HUB), (s * 1.4, hub, HUB), .572, black, 96))
cut(low, box(0, .72, 1.0, 1.66, 3.3, 1.0, black))

GRILLE = rounded([(-.455, .56), (.455, .56), (.455, 1.125), (.0, 1.155), (-.455, 1.125)], [.05, .05, .045, .5, .045])
cut(low, prism(GRILLE, 'y', -3.2, -2.62))
LAMP = [rect(s * .75 - .205, s * .75 + .205, .885, 1.06, .035) for s in (-1, 1)]
INTAKE = [rounded([(s * .56, .34), (s * .90, .36), (s * .90, .60), (s * .60, .60)][::s], .04) for s in (-1, 1)]
TAIL = [rect(s * .815 - .085, s * .815 + .085, .81, 1.115, .03) for s in (-1, 1)]
for outline in LAMP + INTAKE:
    cut(low, prism(outline, 'y', -3.2, -2.58))
cut(low, prism(rect(-.5, .5, .315, .455, .03), 'y', -3.2, -2.66))
for outline in TAIL:
    cut(low, prism(outline, 'y', 2.60, 3.2))
PLATE = rect(-.33, .33, .70, .90, .03)
cut(low, prism(PLATE, 'y', 2.672, 3.2))
shade(low, 32)


# ---------------------------------------------------------------- cabin
def cabin_warp(x, y, z):
    k = (abs(x) / .95) ** 2
    y += .15 * k * step(.3, -.6, y) - .09 * k * step(1.6, 2.4, y)
    z -= (.045 * step(.6, 2.5, y) + .02 * step(.3, -.6, y)) * step(1.35, 1.85, z)
    return x, y, z


top = Surface(
    curve([(1.2, .957), (1.3, .945), (1.5, .905), (1.7, .845), (1.8, .806), (1.925, .765)]),
    curve([(1.2, -1.215), (1.4, -.975), (1.6, -.735), (1.78, -.53), (1.925, -.40)]),
    curve([(1.2, 2.60), (1.35, 2.585), (1.6, 2.49), (1.78, 2.40), (1.925, 2.31)]),
    ((.15, .16), (.17, .18)), 2.3, cabin_warp, 1.2, 1.925, .10)

rises = list(np.linspace(1.2, 1.80, 20)) + [1.825 + .1 * sin(a) for a in np.linspace(0, pi / 2, 9)]
upper = shell('Cabin shell', top, rises, paint, crown=.022)
cut(upper, shell('Hollow', top, list(np.linspace(1.15, 1.78, 12)) + [1.84, 1.865], black, crown=.02, inset=.045))
door = [
    rounded([(-.735, 1.285), (.355, 1.285), (.355, 1.745), (-.27, 1.745)], [.03, .025, .025, .10]),
    rounded([(.455, 1.285), (1.44, 1.285), (1.40, 1.742), (.455, 1.745)], .025),
    rounded([(1.53, 1.285), (2.27, 1.30), (1.99, 1.70), (1.485, 1.738)], [.025, .05, .16, .025]),
]
for s in (-1, 1):
    for outline in door:
        cut(upper, prism(outline, 'x', s * .6, s * 1.3))
WIND = rounded([(-.80, 1.262), (.80, 1.262), (.71, 1.765), (-.71, 1.765)], [.05, .05, .07, .07])
HATCH = rounded([(-.76, 1.335), (.76, 1.335), (.67, 1.735), (-.67, 1.735)], [.06, .06, .07, .07])
cut(upper, prism(dense(WIND), 'y', -2, -.2))
cut(upper, prism(dense(HATCH), 'y', 2.2, 3))
shade(upper, 32)
shell('Panoramic glass', top, np.linspace(1.215, 1.80, 14), glass, inset=.014, closed=False)

for s in (-1, 1):
    chart = lambda y, z, s=s: top.side(y, z, s)
    for outline in door:
        ribbon(chart, outline, .013, .003, black, closed=True)
    # Polished surround along the waist and over the doors.
    ribbon(chart, [(-.86, 1.267), (2.33, 1.275)], .02, .008, silver)
    ribbon(chart, [(-.79, 1.285), (-.31, 1.735), (-.22, 1.762), (1.96, 1.752), (2.05, 1.72), (2.33, 1.288)], .012, .005, silver)
    ribbon(chart, [(.405, 1.29), (.405, 1.75)], .088, .002, black)
    ribbon(chart, [(1.483, 1.29), (1.443, 1.745)], .072, .002, black)
    tube([top.side(y, 1.88, s) + Vector((s * .0, 0, h)) for y, h in
          [(-.28, -.012), (-.2, .028), (0, .035), (1.0, .037), (1.85, .037), (2.02, .03), (2.1, -.012)]], .013, dim)
ribbon(top.front, WIND, .02, .002, black, closed=True)
ribbon(top.back, HATCH, .02, .002, black, closed=True)
# Spoiler over the rear window.
lip = []
for x in np.linspace(-.74, .74, 25):
    p = top.back(x, 1.80)
    lip.append((p, 1 - .35 * abs(x / .74) ** 6))
v, f = [], []
for p, k in lip:
    v += [p + Vector(o) for o in [(0, -.14, .075), (0, .0, .068), (0, .085 * k, .047), (0, .095 * k, .036), (0, .08 * k, .024), (0, -.03, .012)]]
for i in range(len(lip) - 1):
    f += [(i * 6 + j, i * 6 + (j + 1) % 6, i * 6 + 6 + (j + 1) % 6, i * 6 + 6 + j) for j in range(6)]
f += [list(range(5, -1, -1)), list(range(len(v) - 6, len(v)))]
shade(outward(mesh('Spoiler', v, f, paint)), 40)
box(0, 2.462, 1.818, .5, .012, .012, red, .003)

# ---------------------------------------------------------------- bonnet
def hood(u, t):
    """u from -1 to 1 across, t from 0 at the nose to 1 at the windscreen."""
    y = -2.795 + 1.80 * t
    half = .60 + .15 * step(0, .9, t)
    x = u * half
    a = abs(x)
    z = 1.215 + .052 * step(0, .75, t) + .012 * t
    z += .024 * (1 - (a / half) ** 2)
    ridge = .435 + .14 * t
    z += .014 * (1 - step(ridge - .05, ridge + .012, a)) + .007 * math.exp(-(a / .018) ** 2) * (1 - t * .5)
    edge = max(abs(u) - .93, 0) / .07
    z -= .055 * (1 - sqrt(max(1 - edge * edge, 0)))
    nose = max(.045 - t, 0) / .045
    z -= .05 * (1 - sqrt(max(1 - nose * nose, 0)))
    y += .07 * (x / .8) ** 2 * (1 - t)
    return Vector((x, y, z))


us = sorted(set([round(x, 5) for x in np.linspace(-.93, .93, 81)] + [s * (.93 + .07 * sin(a)) for s in (-1, 1) for a in np.linspace(0, pi / 2, 7)]))
ts = [.045 - .045 * sin(a) for a in np.linspace(pi / 2, 0, 8)] + list(np.linspace(.07, 1, 34))
v = [hood(u, t) for t in ts for u in us]
n = len(us)
f = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(ts) - 1) for i in range(n - 1)]
bonnet = mesh('Bonnet', v, f, paint)
face(bonnet, None)
shade(bonnet, 50)
for s in (-1, 1):
    # Dark gap and a polished line where bonnet meets wing.
    edge = [hood(s, t) for t in np.linspace(.05, .98, 20)]
    tube([p + Vector((s * .004, 0, .004)) for p in edge], .0055, seam, 6)
box(0, -1.03, 1.262, 1.5, .16, .02, black, .008)
for s in (-1, 1):
    a = Vector((s * .1 - .32, -1.105, 1.297))
    tube([a, a.lerp(top.front(s * .1 + .1, 1.33) + Vector((0, -.012, .01)), .5) + Vector((0, 0, .008)), top.front(s * .1 + .25, 1.315) + Vector((0, -.012, .012))], .006, seam, 6)

# ---------------------------------------------------------------- grille
def frame(outline, y0, y1, width, m, r=.012):
    """Solid polished frame around an outline in x, z."""
    n, v, f = len(outline), [], []
    c = sum(outline, Vector((0, 0))) / n
    for i, p in enumerate(outline):
        t = (outline[(i + 1) % n] - outline[i - 1]).normalized()
        o = Vector((t.y, -t.x))
        if o.dot(p - c) < 0:
            o = -o
        for k, y in [(0, y1), (0, y0 + r), (r * .3, y0 + r * .3), (r, y0), (width - r, y0), (width - r * .3, y0 + r * .3), (width, y0 + r), (width, y1)]:
            q = p + o * (k - width * .35)
            v.append((q.x, y + .07 * (q.x / 1.05) ** 2, q.y))
    for i in range(n):
        j = (i + 1) % n
        f += [(i * 8 + k, i * 8 + (k + 1) % 8, j * 8 + (k + 1) % 8, j * 8 + k) for k in range(8)]
    ob = outward(mesh('Frame', v, f, m))
    shade(ob, 50)
    return ob


frame(dense(GRILLE), -2.885, -2.70, .034, silver)
box(0, -2.70, .85, .96, .02, .66, seam)
for i in range(-11, 12):
    x = i * .0375
    high = 1.118 + .022 * (1 - abs(x) / .455)
    box(x, -2.835 + .07 * x * x, (.575 + high) / 2, .013, .075, high - .575, chrome, .005, 3)
box(0, -2.80, .84, .9, .012, .012, dim)
box(0, -2.892, 1.142, .05, .012, .062, black, .004)
box(0, -2.899, 1.142, .03, .004, .044, silver, .002)
# Mascot: leaning figure with swept wings on a small plinth.
rod((0, -2.735, 1.205), (0, -2.735, 1.236), .032, silver, 24, .024)
tube([(0, -2.73, 1.235), (0, -2.742, 1.262), (0, -2.765, 1.288), (0, -2.785, 1.305)], .0095, silver)
rod((0, -2.783, 1.302), (0, -2.797, 1.318), .010, silver, 12, .006)
for s in (-1, 1):
    mesh('Wing', [(s * .004, -2.765, 1.295), (s * .02, -2.735, 1.312), (s * .058, -2.672, 1.332), (s * .05, -2.668, 1.312), (s * .03, -2.69, 1.285), (s * .004, -2.735, 1.262)],
         [(0, 1, 5), (1, 4, 5), (1, 2, 3, 4)], silver)

# ---------------------------------------------------------------- lamps
for s, lamp, scoop, tail in zip((-1, 1), LAMP, INTAKE, TAIL):
    deep = lambda x, z, d: tuple(body.front(x, z) + Vector((0, d, 0)))
    box(s * .75, -2.56, .97, .46, .02, .24, black)
    ribbon(body.front, lamp, .012, .002, black, closed=True)
    for k in (-.105, .02):
        x = s * (.75 + k)
        rod(deep(x, .965, .10), deep(x, .965, .045), .044, dim, 32, .05)
        rod(deep(x, .965, .06), deep(x, .965, .04), .036, glass, 32, .03)
        rod(deep(x, .965, .052), deep(x, .965, .043), .02, light, 24)
    tray = [body.front(x, 1.036) + Vector((0, .028, 0)) for x in np.linspace(s * .56, s * .925, 12)]
    tray += [body.front(s * .932, z) + Vector((0, .02, 0)) for z in (1.02, .99, .95, .91)]
    tube(tray, .0065, light, 8)
    box(s * .70, -2.70, .905, .26, .08, .012, dim, .003)
    patch(body.front, lamp, lens, .001, .002)
    # Lower intake with fins and a polished blade.
    box(s * .74, -2.57, .47, .42, .02, .32, seam)
    for k in range(4):
        tube([body.front(x, .40 + k * .05) + Vector((0, .05, 0)) for x in np.linspace(s * .57, s * .895, 9)], .006, dim, 6)
    ribbon(body.front, scoop, .012, .004, black, closed=True)
    tube([body.front(x, .352 + .02 * step(.56, .9, abs(x))) + Vector((0, -.004, 0)) for x in np.linspace(s * .565, s * .895, 9)], .008, silver, 8)
    # Tail lamp: dark well, two light bars and a red lens.
    box(s * .815, 2.61, .965, .2, .02, .33, black)
    ribbon(body.back, tail, .012, .003, dim, closed=True)
    inner = rect(s * .815 - .056, s * .815 + .056, .845, 1.08, .018)
    tube([body.back(p.x, p.y) + Vector((0, -.018, 0)) for p in inner + inner[:1]], .0095, red, 8)
    tube([body.back(s * .815, z) + Vector((0, -.018, 0)) for z in np.linspace(.90, 1.03, 5)], .012, red, 8)
    patch(body.back, tail, lens, .001, .002)
    patch(body.back, rect(s * .74 - .13, s * .74 + .13, .545, .567, .008), red, .003)

# ---------------------------------------------------------------- sides
for s in (-1, 1):
    chart = lambda y, z, s=s: body.side(y, z, s)
    gap = .0075
    # Shut lines of the two coach doors, sill and fuel flap.
    ribbon(chart, [(-1.0, 1.235), (-1.0, .80), (-1.03, .62), (-1.03, .40)], gap, .0006, seam)
    ribbon(chart, [(.405, 1.235), (.405, .40)], gap, .0006, seam)
    back = [(1.49, 1.235), (1.485, 1.14)] + [(REAR + .635 * cos(a), HUB + .635 * sin(a)) for a in np.linspace(pi * .62, pi * .94, 12)] + [(1.075, .40)]
    ribbon(chart, back, gap, .0006, seam)
    ribbon(chart, [(-1.03, .40), (1.075, .40)], gap, .0006, seam)
    ribbon(chart, [(-2.44, .70), (-2.36, .73)], gap, .0006, seam)
    if s > 0:
        ribbon(chart, rect(1.86, 2.05, 1.10, 1.17, .02), .005, .0005, seam, closed=True)
    # Shoulder pinstripe and a polished blade low on the doors.
    ribbon(chart, [(-2.30, 1.118), (2.40, 1.128)], .005, .0008, dim)
    ribbon(chart, [(-1.12, .345), (1.10, .345)], .022, .010, silver)
    ribbon(chart, [(-1.14, .275), (1.12, .275)], .05, .006, black)
    # Handles sit back to back at the central pillar.
    for y in (.235, .575):
        patch(chart, rect(y - .105, y + .105, .995, 1.035, .018), seam, .001)
        tube([chart(y + k, 1.018) + Vector((s * h, 0, 0)) for k, h in [(-.108, .002), (-.095, .02), (-.05, .028), (.05, .028), (.095, .02), (.108, .002)]], .0105, silver, 12)
    # Mirror on a slim foot.
    root = top.side(-.80, 1.30, s)
    tube([root, root + Vector((s * .07, -.005, .005)), root + Vector((s * .12, -.02, .03))], .018, black, 10)
    house = box(s * 1.105, -.835, 1.375, .235, .15, .165, paint, .06, 8)
    for q in house.data.vertices:
        k = (q.co.y + .835) / .15
        q.co.x -= s * .05 * max(-k, 0)
        q.co.z += .012 * (q.co.x * s - 1.105) / .12
    box(s * 1.105, -.758, 1.375, .19, .008, .122, chrome, .003)
    ribbon(lambda x, z, s=s: Vector((x, -.913 + 1.6 * (abs(x) - 1.09) ** 2, z)), [(s * 1.03, 1.35), (s * 1.19, 1.355)], .008, .004, light)
    # Rolled lips and black liners in the wheel wells.
    for hub in (FRONT, REAR):
        arc = np.linspace(-.42, pi + .42, 64)
        v, f = [], []
        for a in arc:
            for r, d in [(.596, .0005), (.588, .004), (.578, .003), (.570, -.004), (.567, -.03)]:
                p = chart(hub + cos(a) * r, max(HUB + sin(a) * r, .24))
                v.append(p + Vector((s * d, 0, 0)))
        for i in range(63):
            f += [(i * 5 + k, i * 5 + k + 1, i * 5 + k + 6, i * 5 + k + 5) for k in range(4)]
        ob = mesh('Arch', v, f, paint)
        face(ob, chart)
        shade(ob, 60)
        v = [(s * x, hub + cos(a) * .568, HUB + sin(a) * .568) for a in arc for x in (1.036, .72)]
        mesh('Liner', v, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(63)], seam, 60)

# ---------------------------------------------------------------- nose and tail details
box(0, -2.655, .385, 1.0, .02, .17, seam)
for k in range(3):
    tube([body.front(x, .35 + k * .036) + Vector((0, .035, 0)) for x in np.linspace(-.49, .49, 13)], .006, dim, 6)
ribbon(body.front, [(-.88, .268), (.88, .268)], .035, .012, black)
ribbon(body.back, [(-.9, 1.205), (.9, 1.205)], gap, .0006, seam)
ribbon(body.back, [(-.715, 1.20), (-.715, .66), (-.69, .635), (.69, .635), (.715, .66), (.715, 1.20)], gap, .0006, seam)
ribbon(body.back, [(-.62, .945), (.62, .945)], .02, .010, silver)
box(0, 2.722, 1.01, .036, .01, .056, silver, .003)
ribbon(body.back, [(-.86, .50), (.86, .50)], .012, .004, silver)
ribbon(body.back, [(-.80, .345), (.80, .345)], .13, .006, black)
for s in (-1, 1):
    o = rect(s * .64 - .15, s * .64 + .15, .315, .385, .03)
    frame(o, -2.0, -2.0 + .03, .016, silver).data.transform(__import__('mathutils').Matrix(((1, 0, 0, 0), (0, -1, 0, .735), (0, 0, 1, 0), (0, 0, 0, 1))))
    box(s * .64, 2.722, .35, .29, .01, .065, seam)
for k in range(-3, 4):
    box(k * .11, 2.68, .27, .012, .12, .07, black, .004)
box(0, -2.898, .487, .53, .016, .125, holder, .006)
box(0, 2.683, .80, .53, .014, .15, holder, .006)

# ---------------------------------------------------------------- interior
box(0, .7, .52, 1.62, 3.2, .04, cabin)
box(0, -.86, 1.16, 1.62, .42, .2, cabin, .06)
box(0, -.70, 1.13, 1.5, .1, .05, leather, .02)
box(0, .12, .86, .28, 1.3, .34, cabin, .05)
box(0, 2.16, .98, 1.6, .1, .75, cabin, .03)
for s in (-1, 1):
    box(s * .82, .7, 1.05, .05, 3.0, .36, leather, .02)
    for y in (.02, 1.18):
        box(s * .40, y, .80, .54, .56, .2, leather, .07, 5)
        seat = box(s * .40, y + .34, 1.14, .52, .15, .66, leather, .065, 5)
        for q in seat.data.vertices:
            q.co.y += (q.co.z - .85) * .22
        rest = box(s * .40, y + .48, 1.55, .27, .09, .17, leather, .04, 5)
        rod((s * .35, y + .47, 1.42), (s * .35, y + .48, 1.52), .007, silver, 8)
        rod((s * .45, y + .47, 1.42), (s * .45, y + .48, 1.52), .007, silver, 8)
ring = [Vector((.40 + .185 * cos(a), -.53 + .185 * sin(a) * .34, 1.22 + .185 * sin(a) * .94)) for a in np.linspace(0, 2 * pi, 33)]
tube(ring, .014, cabin, 8)
rod((.40, -.72, 1.16), (.40, -.54, 1.22), .05, cabin, 16, .06)
for a in (0, pi, -pi / 2):
    tube([Vector((.40, -.54, 1.22)), Vector((.40 + .18 * cos(a), -.53 + .06 * sin(a), 1.22 + .17 * sin(a)))], .012, cabin, 6)


# ---------------------------------------------------------------- wheels
def lathe(name, profile, hub, s, m, n=96, angle=35):
    """Turn (radius, x) pairs around the axle; x counts from the outer face inwards."""
    v = [(s * (1.045 - x), hub + cos(i * 2 * pi / n) * r, HUB + sin(i * 2 * pi / n) * r) for i in range(n) for r, x in profile]
    k = len(profile)
    f = [(i * k + j, i * k + j + 1, ((i + 1) % n) * k + j + 1, ((i + 1) % n) * k + j) for i in range(n) for j in range(k - 1)]
    ob = mesh(name, v, f, m)
    centre = Vector((s * .9, hub, HUB))
    if sum(p.normal.dot(p.center - centre) * p.area for p in ob.data.polygons) < 0:
        ob.data.flip_normals()
    shade(ob, angle)
    return ob


tread = [(.395, .022), (.402, .012), (.415, .006), (.440, .000), (.462, .002), (.482, .010), (.496, .022), (.505, .036), (.510, .052)]
for x in (.085, .125, .165, .205):
    tread += [(.5145, x - .006), (.505, x - .0045), (.505, x + .0045), (.5145, x + .006)]
tread += [(.510, .238), (.505, .254), (.482, .280), (.440, .290), (.395, .268)]
SPOKES = 11
for hub, end in ((FRONT, 'F'), (REAR, 'R')):
    for s, hand in ((-1, 'L'), (1, 'R')):
        name = 'Wheel' + end + hand
        lathe(name, tread, hub, s, rubber, 96)
        for r in (.418, .470):
            lathe(name, [(r - .0025, .0045 if r < .43 else .0035), (r, -.0005 if r < .45 else .0015), (r + .0025, .0045 if r < .43 else .0055)], hub, s, rubber, 96)
        # Rim: polished lip, stepped flange, deep barrel.
        lathe(name, [(.398, .024), (.404, .014), (.403, .008), (.396, .006), (.389, .010), (.384, .020), (.378, .030)], hub, s, silver, 96, 60)
        lathe(name, [(.378, .030), (.368, .044), (.362, .10), (.352, .16), (.36, .26)], hub, s, black, 72)
        for i in range(SPOKES):
            a = i * 2 * pi / SPOKES
            for side in (-1, 1):
                rows = []
                for t in np.linspace(0, 1, 9):
                    r = .070 + .312 * t
                    spread = side * (.012 + .026 * t)
                    w = .0125 - .003 * sin(pi * t) + .004 * t**4
                    x = .026 + .024 * sin(pi * min(t * 1.05, 1)) * .6 - .012 * (1 - t) ** 3
                    d = .034 - .010 * t
                    rows.append([(r, spread + k * w, x + h) for k, h in [(-1, d), (-1, .004), (-.72, 0), (.72, 0), (1, .004), (1, d)]])
                v, f = [], []
                for row in rows:
                    for r, o, x in row:
                        v.append((s * (1.045 - x), hub + cos(a) * r - sin(a) * o, HUB + sin(a) * r + cos(a) * o))
                for j in range(8):
                    f += [(j * 6 + k, j * 6 + k + 1, j * 6 + k + 7, j * 6 + k + 6) for k in range(5)]
                ob = mesh(name, v, f, black)
                centre = Vector((0, hub, HUB))
                front_faces = sum(p.normal.x * s * p.area for p in ob.data.polygons)
                if front_faces < 0:
                    ob.data.flip_normals()
                # Diamond-cut faces, black flanks.
                ob.data.materials.append(chrome)
                for p in ob.data.polygons:
                    if p.index % 5 == 2:
                        p.material_index = 1
                shade(ob, 30)
        lathe(name, [(.0, .016), (.040, .017), (.044, .022)], hub, s, black, 40, 60)
        lathe(name, [(.044, .020), (.050, .014), (.058, .016), (.075, .030), (.092, .050), (.095, .08)], hub, s, silver, 48, 60)
        lathe(name, [(.0, .013), (.014, .014), (.016, .018)], hub, s, silver, 24, 60)
        # Ventilated disc.
        lathe(name, [(.10, .088), (.215, .088), (.219, .092), (.219, .112), (.215, .116)], hub, s, dim, 64)
        v, f = [], []
        sweep = np.linspace(-.42, .42, 12) + (pi if hub < 0 else 0)
        for a in sweep:
            for r, x in [(.150, .066), (.228, .066), (.236, .074), (.236, .13), (.150, .13)]:
                v.append((s * (1.045 - x), hub + cos(a) * r, HUB + sin(a) * r))
        for i in range(11):
            f += [(i * 5 + k, i * 5 + (k + 1) % 5, i * 5 + 5 + (k + 1) % 5, i * 5 + 5 + k) for k in range(5)]
        f += [[4, 3, 2, 1, 0], [len(v) - 5 + k for k in range(5)]]
        shade(outward(mesh('Caliper' + end + hand, v, f, black)), 40)

# ---------------------------------------------------------------- save
tris = sum(len(p.vertices) - 2 for ob in bpy.context.scene.objects for p in ob.data.polygons)
print('triangles', tris, 'objects', len(bpy.context.scene.objects))
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('midnight.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath('../src/midnight.glb'), export_apply=True, export_yup=True)

"""Shapes for everything that lives or moves, with color and soft shadow painted onto the corners."""
import math, os, sys
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
from packing import pack

OUT = sys.argv[1] if len(sys.argv) > 1 else "public/models"
os.makedirs(OUT, exist_ok=True)
V = Vector

class Body:
    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def add(self, verts, faces, color):
        n = len(self.v)
        self.v += [V(p) for p in verts]
        self.f += [[n + i for i in f] for f in faces]
        self.c += [color] * len(faces)

    def loft(self, rings, color, close=True, cap=(True, True)):
        """Skin over a stack of rings, each a list of points."""
        k = len(rings[0])
        verts = [p for r in rings for p in r]
        faces = []
        for r in range(len(rings) - 1):
            for i in range(k if close else k - 1):
                a, b = r * k + i, r * k + (i + 1) % k
                faces.append([a, b, b + k, a + k])
        if cap[0]: faces.append(list(range(k))[::-1])
        if cap[1]: faces.append(list(range((len(rings) - 1) * k, len(rings) * k)))
        self.add(verts, faces, color)

    def limb(self, points, radii, color, sides=7):
        """A bent, tapering tube through a few points."""
        points = [V(p) for p in points]
        rings, side = [], None
        for i, p in enumerate(points):
            d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            side = (d.orthogonal() if side is None else (side - d * side.dot(d))).normalized()
            up = d.cross(side)
            rings.append([p + (side * math.cos(t) + up * math.sin(t)) * radii[i] for t in [j * math.tau / sides for j in range(sides)]])
        self.loft(rings, color)

    def ball(self, at, r, color, squash=(1, 1, 1), sides=8, rows=5):
        at = V(at)
        rings = []
        for i in range(1, rows):
            e = -math.pi / 2 + math.pi * i / rows
            rings.append([at + V((math.cos(e) * math.cos(t) * r * squash[0], math.cos(e) * math.sin(t) * r * squash[1], math.sin(e) * r * squash[2])) for t in [j * math.tau / sides for j in range(sides)]])
        self.loft(rings, color)

def oval(x, y, z, rx, ry, n=10, turn=0.0):
    return [V((x + math.cos(t + turn) * rx, y + math.sin(t + turn) * ry, z)) for t in [i * math.tau / n for i in range(n)]]

def bend(start, end, upper, lower, toward):
    """Where the knee or elbow goes, for a limb of two parts that reaches from start to end."""
    way = V(end) - V(start)
    far = min(way.length, (upper + lower) * 0.999)
    way.normalize()
    along = (upper ** 2 - lower ** 2 + far ** 2) / (2 * far)
    side = V(toward) - way * V(toward).dot(way)
    return V(start) + way * along + side.normalized() * math.sqrt(max(0, upper ** 2 - along ** 2))

SKIN, STEEL = (0.50, 0.32, 0.22), (0.42, 0.44, 0.47)

def save(name, body):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata(body.v, [], body.f)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=0.75)
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [list(p.vertices) for p in me.polygons])
    rays = []
    for i in range(48):
        z = 1 - (i + 0.5) / 24
        r, t = math.sqrt(max(0, 1 - z * z)), i * 2.39996
        rays.append(V((r * math.cos(t), r * math.sin(t), z)))
    shade = {}
    def soft(v, n):
        """How open to the sky a corner is; plus cloth and leather that aren't quite one color."""
        key = (v, round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key not in shade:
            p = me.vertices[v].co
            facing = [d for d in rays if d.dot(n) > 0.1]
            open_ = sum((0.55 + 0.45 * max(0, d.z)) for d in facing if tree.ray_cast(p + n * 0.012, d, 0.7)[0] is None) / max(1e-6, sum((0.55 + 0.45 * max(0, d.z)) for d in facing))
            dirt = 1 - 0.35 * max(0, 0.5 - p.z)
            shade[key] = (0.22 + 0.78 * open_) * (0.86 + 0.22 * noise.noise(p * 9)) * dirt
        return shade[key]
    me.calc_loop_triangles()
    normals, seen, at, faces = me.corner_normals, {}, [], []
    for tri in me.loop_triangles:
        color = body.c[tri.polygon_index]
        for l in tri.loops:
            v = me.loops[l].vertex_index
            p, n = me.vertices[v].co, normals[l].vector
            s = 1 if color[0] > 1 else soft(v, n)  # above 1 it glows
            rgb = tuple(min(1, max(0, c * s * 1.75) ** (1 / 2.2)) for c in color)
            key = (v, round(n.x, 2), round(n.y, 2), round(n.z, 2), color)
            if key not in seen:
                seen[key] = len(at)
                at.append(((p.x, p.z, p.y), (n.x, n.z, n.y), rgb))
            faces.append(seen[key])
    pack(f"{OUT}/{name}.bin", at, faces)
    print(name, len(at), "corners", len(faces) // 3, "triangles", flush=True)

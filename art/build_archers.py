"""Builds the people on the keep: a ranger, a man-at-arms with a longbow, and a mage.

    python3 art/build_archers.py [out folder]

Each has a few poses, each pose its own small mesh: resting, drawing and letting go. At the
size you see them in the game, switching between three good poses reads better than bones,
and hundreds cost almost nothing. Colors and soft shadow are painted onto the corners.
Measured in meters here, facing +y; the game scales them down.
"""
import math, os, struct, sys
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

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

LOOKS = {
    # A forest ranger in worn wool and leather.
    "ranger": dict(cloak=(0.13, 0.22, 0.075), hood=(0.17, 0.28, 0.095), tunic=(0.36, 0.25, 0.13), arm=(0.46, 0.38, 0.26), glove=(0.13, 0.08, 0.05),
                   leg=(0.15, 0.12, 0.09), boot=(0.075, 0.05, 0.035), bow=(0.33, 0.20, 0.10), belt=(0.08, 0.05, 0.03), long=0.72),
    # A veteran in mail and steel, with a dark red surcoat like the banners.
    "guard": dict(cloak=(0.24, 0.035, 0.028), hood=None, tunic=(0.25, 0.04, 0.035), arm=(0.24, 0.25, 0.27), glove=(0.17, 0.17, 0.18),
                  leg=(0.20, 0.21, 0.23), boot=(0.11, 0.10, 0.10), bow=(0.42, 0.29, 0.15), belt=(0.10, 0.07, 0.04), long=0.86),
}
SKIN, STEEL, STRING, SHAFT, FEATHER = (0.50, 0.32, 0.22), (0.42, 0.44, 0.47), (0.72, 0.67, 0.55), (0.42, 0.29, 0.16), (0.62, 0.58, 0.50)

def archer(kind, pose):
    k, b = LOOKS[kind], Body()
    lean = -0.03 if pose == "draw" else 0.0
    # Legs: a wide, side-on stance.
    for s, foot, knee in ((1, (0.0, 0.27, 0.06), (0.05, 0.19, 0.5)), (-1, (0.02, -0.25, 0.06), (0.07, -0.15, 0.5))):
        b.limb([(0, 0.08 * s, 0.95), knee, (foot[0], foot[1], 0.42)], [0.115, 0.09, 0.08], k["leg"])
        b.limb([(foot[0], foot[1], 0.44), (foot[0], foot[1], 0.1)], [0.092, 0.075], k["boot"])
        b.ball((foot[0] + 0.06, foot[1], 0.055), 0.12, k["boot"], (1.25, 0.72, 0.5), 7, 4)
    # Tunic with a skirt, belt, chest.
    b.loft([oval(0, 0, 0.66, 0.21, 0.27), oval(0, 0, 0.86, 0.18, 0.22), oval(0, 0, 1.0, 0.155, 0.185), oval(0, lean, 1.22, 0.165, 0.21), oval(0, lean, 1.42, 0.14, 0.22), oval(0, lean, 1.52, 0.08, 0.11)], k["tunic"])
    b.loft([oval(0, 0, 0.965, 0.17, 0.2), oval(0, 0, 1.03, 0.168, 0.198)], k["belt"], cap=(False, False))
    neck = V((0, lean, 1.52))
    head = V((0.015, lean + 0.02, 1.68))
    b.limb([neck, head], [0.06, 0.055], SKIN)
    b.ball(head, 0.118, SKIN, (0.9, 1.0, 1.15))
    b.ball(head + V((0, 0.115, -0.01)), 0.03, SKIN, (0.7, 1, 1), 5, 4)
    if k["hood"]:
        # A deep hood with a point that falls back.
        rings = []
        for i, (y, z, r) in enumerate(((0.10, 1.70, 0.135), (0.03, 1.73, 0.162), (-0.06, 1.735, 0.158), (-0.15, 1.71, 0.11), (-0.23, 1.66, 0.045))):
            rings.append([V((math.cos(t) * r, lean + y - math.sin(t) * 0.02, z + math.sin(t) * r * 1.12)) for t in [j * math.tau / 10 for j in range(10)]])
        b.loft(rings, k["hood"], cap=(False, True))
        b.loft([oval(0, lean, 1.42, 0.2, 0.25), oval(0, lean, 1.52, 0.15, 0.17), oval(0, lean + 0.0, 1.62, 0.12, 0.13)], k["hood"], cap=(False, False))
    else:
        # A plain open helmet with a brim, mail at the neck, plates on the shoulders.
        b.loft([oval(head.x, head.y, 1.69, 0.15, 0.165), oval(head.x, head.y, 1.72, 0.128, 0.143), oval(head.x, head.y, 1.80, 0.118, 0.13), oval(head.x, head.y, 1.875, 0.075, 0.08), oval(head.x, head.y, 1.92, 0.012, 0.012)], STEEL)
        b.loft([oval(0, lean, 1.42, 0.185, 0.24), oval(0, lean, 1.56, 0.115, 0.125), oval(head.x, head.y - 0.02, 1.66, 0.118, 0.115)], (0.22, 0.23, 0.25), cap=(False, False))
        for s in (1, -1):
            b.ball((0, lean + 0.235 * s, 1.45), 0.11, STEEL, (1.05, 0.9, 0.8), 8, 4)
    # Cloak: open in front (+x is the side the body faces), blowing a little.
    rings = []
    for z, r, sway in ((1.5, 0.15, 0), (1.3, 0.25, 0.02), (1.0, 0.30, 0.05), (0.7, 0.36, 0.09), (0.42, 0.42, 0.13)):
        rings.append([V((-math.cos(a) * r * 0.85 - sway, lean + math.sin(a) * r * 1.02 - sway * 0.4, z + 0.025 * math.sin(a * 5 + z * 9))) for a in [(-1.25 + 2.5 * i / 9) for i in range(10)]])
    b.loft(rings, k["cloak"], close=False, cap=(False, False))
    # Quiver on the back, feathers up.
    b.limb([(-0.24, lean - 0.04, 0.98), (-0.20, lean + 0.12, 1.48)], [0.06, 0.075], k["belt"], 7)
    for dx, dy in ((-0.02, 0.0), (0.03, 0.02), (0.0, 0.05), (-0.04, 0.04)):
        b.limb([(-0.2 + dx, lean + 0.12 + dy, 1.46), (-0.185 + dx, lean + 0.16 + dy, 1.62)], [0.02, 0.026], FEATHER, 4)

    ls, rs = V((0.02, lean + 0.21, 1.44)), V((0.02, lean - 0.21, 1.45))
    if pose == "rest":
        grip, le = V((0.22, 0.52, 1.02)), V((0.10, 0.40, 1.17))
        hand, re = V((0.24, 0.02, 1.02)), V((0.13, -0.29, 1.14))
        tilt = 0.55
    else:
        grip, le = V((0.03, lean + 0.84, 1.50)), V((0.05, lean + 0.52, 1.44))
        hand, re = (V((0.09, lean + 0.06, 1.55)), V((0.12, lean - 0.40, 1.58))) if pose == "draw" else (V((0.13, lean - 0.20, 1.60)), V((0.17, lean - 0.50, 1.50)))
        tilt = 0.12
    for shoulder, elbow, end in ((ls, le, grip), (rs, re, hand)):
        b.limb([shoulder, elbow, elbow.lerp(end, 0.55)], [0.085, 0.066, 0.058], k["arm"])
        b.limb([elbow.lerp(end, 0.4), end], [0.066, 0.05], k["glove"])
        b.ball(end, 0.058, k["glove"], sides=6, rows=4)
    # The bow bends when drawn. Thicker than a real one, or you'd never see it.
    long, bend = k["long"], 0.36 if pose == "draw" else 0.17
    along, back = V((math.sin(tilt) * 0.6, -math.sin(tilt) * 0.5, math.cos(tilt))).normalized(), V((0, -1, 0))
    if pose == "rest":
        back = V((-0.25, -0.8, -0.35)).normalized()
    tips = []
    for s in (1, -1):
        pts = [grip + along * (s * long * t) + back * (bend * t ** 1.9) for t in (0, 0.3, 0.6, 0.85, 1.0)]
        b.limb(pts, [0.034, 0.031, 0.026, 0.02, 0.012], k["bow"], 5)
        tips.append(pts[-1])
    pull = hand if pose == "draw" else (tips[0] + tips[1]) / 2
    for t in tips:
        b.limb([t, pull], [0.0075, 0.0075], STRING, 3)
    if pose == "draw":
        aim = (grip - hand).normalized()
        b.limb([hand - aim * 0.04, grip + aim * 0.12], [0.0125, 0.0125], SHAFT, 4)
        b.limb([grip + aim * 0.11, grip + aim * 0.2], [0.026, 0.002], STEEL, 4)
        b.limb([hand - aim * 0.05, hand + aim * 0.09], [0.03, 0.024], FEATHER, 4)
    return b

def mage(pose):
    b = Body()
    robe, trim, beard = (0.09, 0.13, 0.27), (0.30, 0.29, 0.31), (0.45, 0.44, 0.42)
    b.loft([oval(0, 0, 0.02, 0.36, 0.38, 12), oval(0, 0, 0.35, 0.29, 0.31, 12), oval(0, 0, 0.8, 0.205, 0.235, 12), oval(0, 0, 1.02, 0.17, 0.2, 12), oval(0, 0, 1.3, 0.175, 0.24, 12), oval(0, 0, 1.46, 0.13, 0.2, 12), oval(0, 0, 1.54, 0.075, 0.09, 12)], robe)
    b.loft([oval(0, 0, 0.98, 0.18, 0.21, 12), oval(0, 0, 1.05, 0.178, 0.212, 12)], (0.22, 0.15, 0.07), cap=(False, False))
    b.loft([oval(0, 0, 0.0, 0.375, 0.395, 12), oval(0, 0, 0.09, 0.355, 0.375, 12)], trim, cap=(False, False))
    head = V((0, 0.04, 1.67))
    b.ball(head, 0.112, SKIN, (0.95, 1, 1.15))
    # A short beard and a cowl; no pointed hat.
    b.loft([[p + V((0, 0, 0)) for p in oval(0, 0.10, 1.65, 0.085, 0.07, 8)], oval(0, 0.13, 1.55, 0.075, 0.055, 8), oval(0, 0.145, 1.42, 0.02, 0.02, 8)], beard)
    rings = []
    for y, z, r in ((0.13, 1.69, 0.14), (0.05, 1.725, 0.168), (-0.05, 1.725, 0.165), (-0.14, 1.68, 0.115), (-0.19, 1.6, 0.05)):
        rings.append([V((math.cos(t) * r, y, z + math.sin(t) * r * 1.12)) for t in [j * math.tau / 10 for j in range(10)]])
    b.loft(rings, trim, cap=(False, True))
    b.loft([oval(0, 0, 1.36, 0.23, 0.29, 12), oval(0, 0, 1.52, 0.16, 0.18, 12), oval(0, 0.0, 1.62, 0.125, 0.13, 12)], trim, cap=(False, False))
    if pose == "rest":
        staff = [V((0.36, 0.26, 0.0)), V((0.33, 0.22, 1.0)), V((0.31, 0.2, 1.95))]
        right, relbow = V((0.33, 0.22, 1.12)), V((0.33, 0.02, 1.13))
        left, lelbow = V((-0.16, 0.26, 1.05)), V((-0.31, 0.04, 1.14))
    else:
        staff = [V((0.30, 0.12, 0.42)), V((0.33, 0.40, 1.36)), V((0.35, 0.66, 2.26))]
        right, relbow = V((0.33, 0.42, 1.42)), V((0.36, 0.14, 1.3))
        left, lelbow = V((-0.28, 0.62, 1.60)), V((-0.33, 0.28, 1.42))
    for x, elbow, hand in ((0.22, relbow, right), (-0.22, lelbow, left)):
        b.limb([(x, 0, 1.42), elbow, elbow.lerp(hand, 0.8)], [0.095, 0.095, 0.125], robe)
        b.ball(hand, 0.055, SKIN, sides=6, rows=4)
    b.limb(staff, [0.026, 0.028, 0.032], (0.20, 0.13, 0.08), 6)
    top = staff[-1]
    for s in (0, 1, 2):
        t = s * math.tau / 3
        out = V((math.cos(t), math.sin(t), 0))
        b.limb([top - V((0, 0, 0.05)), top + out * 0.085 + V((0, 0, 0.07)), top + out * 0.045 + V((0, 0, 0.2))], [0.022, 0.018, 0.007], (0.20, 0.13, 0.08), 4)
    return b, top + V((0, 0, 0.1))

def save(name, body):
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
            s = soft(v, n)
            rgb = tuple(min(1, max(0, c * s * 1.75) ** (1 / 2.2)) for c in color)
            key = (v, round(n.x, 2), round(n.y, 2), round(n.z, 2), color)
            if key not in seen:
                seen[key] = len(at)
                at.append(((p.x, p.z, p.y), (n.x, n.z, n.y), rgb))
            faces.append(seen[key])
    with open(f"{OUT}/{name}.bin", "wb") as f:
        f.write(struct.pack("<III", len(at), len(faces), 3))
        for part in range(3):
            for v in at:
                f.write(struct.pack("<3f", *v[part]))
        f.write(struct.pack(f"<{len(faces)}H", *faces))
    print(name, len(at), "corners", len(faces) // 3, "triangles", flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
for kind in LOOKS:
    for pose in ("rest", "draw", "loose"):
        save(f"{kind}-{pose}", archer(kind, pose))
for pose in ("rest", "cast"):
    body, tip = mage(pose)
    save(f"mage-{pose}", body)
    print("staff tip", pose, [round(c, 3) for c in (tip.x, tip.z, tip.y)])

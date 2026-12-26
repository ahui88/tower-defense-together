"""Builds the stone keep (the Bolt tower, three levels) and bakes its textures.

    pip install bpy          # Blender as a Python package
    python3 art/build_keep.py [out folder] [texture size]

Every stone is its own block, cut and laid by numbers, then dirt, moss, cracks and soft
shadow are baked into one picture per level. The game only loads the result. One Blender
unit is one cell of the field. All of it is our own design; nothing is taken from a film or game.
"""
import json, math, os, random, struct, sys
import bpy
from mathutils import Vector

OUT = sys.argv[1] if len(sys.argv) > 1 else "public/models"
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
LEVELS = [int(n) for n in sys.argv[3]] if len(sys.argv) > 3 else [1, 2, 3]
os.makedirs(OUT, exist_ok=True)

# ── Laying stones ────────────────────────────────────────────────────────────

class Heap:
    """Collects polygons, sorted by material, with a tint per stone."""
    def __init__(self):
        self.verts, self.faces, self.mats, self.tints = [], [], [], []

    def add(self, verts, faces, mat, tint):
        n = len(self.verts)
        self.verts += [tuple(v) for v in verts]
        for f in faces:
            self.faces.append([n + i for i in f])
            self.mats.append(mat)
            self.tints.append(tint)

    def slab(self, center, size, mat, tint=0.5, chamfer=0.12, turn=0.0, tilt=0.0, skip=()):
        """A box with worn edges: `chamfer` cuts the corners of its outer faces."""
        hx, hy, hz = [s / 2 for s in size]
        c = min(hx, hy, hz) * chamfer * 2
        v = []
        for x in (-1, 1):
            for y in (-1, 1):
                for z in (-1, 1):
                    v += [(x * hx, y * (hy - c), z * (hz - c)), (x * (hx - c), y * hy, z * (hz - c)), (x * (hx - c), y * (hy - c), z * hz)]
        idx = lambda x, y, z, k: ((x > 0) * 4 + (y > 0) * 2 + (z > 0)) * 3 + k
        faces = []
        for s in (-1, 1):
            faces.append([idx(s, -1, -1, 0), idx(s, 1, -1, 0), idx(s, 1, 1, 0), idx(s, -1, 1, 0)][::s])
            faces.append([idx(-1, s, -1, 1), idx(1, s, -1, 1), idx(1, s, 1, 1), idx(-1, s, 1, 1)][::-s])
            faces.append([idx(-1, -1, s, 2), idx(1, -1, s, 2), idx(1, 1, s, 2), idx(-1, 1, s, 2)][::s])
        for a in (-1, 1):
            for b in (-1, 1):
                faces.append([idx(-1, a, b, 1), idx(1, a, b, 1), idx(1, a, b, 2), idx(-1, a, b, 2)][::a * b * -1 or 1])
                faces.append([idx(a, -1, b, 0), idx(a, 1, b, 0), idx(a, 1, b, 2), idx(a, -1, b, 2)][::a * b or 1])
                faces.append([idx(a, b, -1, 0), idx(a, b, 1, 0), idx(a, b, 1, 1), idx(a, b, -1, 1)][::a * b * -1 or 1])
                for d in (-1, 1):
                    faces.append([idx(a, b, d, 0), idx(a, b, d, 1), idx(a, b, d, 2)][::a * b * d or 1])
        ct, st, cl, sl = math.cos(turn), math.sin(turn), math.cos(tilt), math.sin(tilt)
        out = []
        for x, y, z in v:
            y, z = y * cl - z * sl, y * sl + z * cl
            x, y = x * ct - y * st, x * st + y * ct
            out.append((x + center[0], y + center[1], z + center[2]))
        self.add(out, faces, mat, tint)

    def tube(self, a, b, ra, rb, mat, tint=0.5, sides=8, cap=True):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        side = axis.orthogonal().normalized()
        up = axis.cross(side)
        ring = lambda c, r: [c + side * math.cos(i * math.tau / sides) * r + up * math.sin(i * math.tau / sides) * r for i in range(sides)]
        faces = [[i, (i + 1) % sides, sides + (i + 1) % sides, sides + i] for i in range(sides)]
        if cap:
            faces += [list(range(sides))[::-1], list(range(sides, 2 * sides))]
        self.add(ring(a, ra) + ring(b, rb), faces, mat, tint)

def wall(h, rng, half0, half1, z0, z1, course, holes=(), wear=0.0):
    """Four walls of uneven courses, with big cornerstones laid crosswise, in turn."""
    z, row = z0, 0
    while z < z1 - 0.02:
        ch = min(course * rng.uniform(0.82, 1.18), z1 - z)
        if z1 - z - ch < course * 0.4:
            ch = z1 - z
        half = half0 + (half1 - half0) * (z - z0) / (z1 - z0)
        for side in range(4):
            turn = side * math.pi / 2
            put = lambda u, w, out: (math.cos(turn) * u - math.sin(turn) * -(half + out), math.sin(turn) * u + math.cos(turn) * -(half + out))
            long = 0.36 if (row + side) % 2 else 0.2
            stones = [(-half + long / 2, long)]
            u, end = -half + long, half - (0.2 if (row + side) % 2 else 0.36)
            while u < end - 0.02:
                w = rng.uniform(0.17, 0.34)
                if end - u - w < 0.12:
                    w = end - u
                stones.append((u + w / 2, w))
                u += w
            stones.append(((half + end) / 2, half - end))
            for i, (c, w) in enumerate(stones):
                if any(abs(c) < hw + w / 2 - 0.03 and lo < z + ch / 2 < hi and s in (side, None) for hw, lo, hi, s in holes):
                    continue
                corner = i in (0, len(stones) - 1)
                out = rng.uniform(-0.012, 0.018) + (0.012 if corner else 0)
                if rng.random() < wear and not corner:
                    out -= 0.045
                x, y = put(c, w, out - 0.09)
                h.slab((x, y, z + ch / 2), (w - 0.012, 0.18, ch - 0.012), "stone",
                       min(1, max(0, rng.gauss(0.5, 0.2) + (0.1 if corner else 0))), 0.09, turn + rng.uniform(-0.02, 0.02))
        z += ch
        row += 1
    core = half1 - 0.05
    h.slab((0, 0, (z0 + z1) / 2), (core * 2, core * 2, z1 - z0), "mortar", 0.3, 0.02)

def keep(level):
    rng = random.Random(40 + level)
    h = Heap()
    top = [1.2, 1.55, 1.95][level - 1]
    # Footing: rough boulders the rest stands on.
    for side in range(4):
        turn = side * math.pi / 2
        u = -0.93
        while u < 0.9:
            w = rng.uniform(0.24, 0.42)
            c = u + w / 2
            x, y = math.cos(turn) * c + math.sin(turn) * 0.82, math.sin(turn) * c - math.cos(turn) * 0.82
            tall = rng.uniform(0.2, 0.32)
            h.slab((x, y, tall / 2 - 0.04), (w, 0.3, tall), "stone", rng.uniform(0.1, 0.45), 0.2, turn + rng.uniform(-0.1, 0.1), rng.uniform(-0.12, 0.05))
            u += w * 0.95
    slit = lambda lo, hi, s=None: (0.07, lo, hi, s)
    door = (0.17, 0.0, 0.62, 0)
    holes = [door, slit(top - 0.72, top - 0.32, 1), slit(top - 0.72, top - 0.32, 2), slit(top - 0.72, top - 0.32, 3)]
    if level > 1:
        holes.append(slit(top - 0.62, top - 0.24, 0))
    wall(h, rng, 0.8, 0.72, 0.1, top, 0.165, holes, wear=0.14 if level == 1 else 0.06)
    # Door and slits: dark, set back, framed.
    h.slab((0, -0.7, 0.33), (0.36, 0.06, 0.62), "wood", 0.25, 0.05)
    for z in (0.18, 0.48):
        h.slab((0, -0.735, z), (0.36, 0.02, 0.05), "iron", 0.4, 0.1)
    h.slab((0, -0.79, 0.69), (0.52, 0.2, 0.13), "stone", 0.7, 0.12)
    # Corbels carry a wider fighting deck.
    deck = 0.88
    for side in range(4):
        turn = side * math.pi / 2
        for i in range(6):
            c = -0.7 + i * 0.28
            at = lambda out: (math.cos(turn) * c + math.sin(turn) * out, math.sin(turn) * c - math.cos(turn) * out)
            x, y = at(0.77)
            h.slab((x, y, top - 0.03), (0.12, 0.18, 0.13), "stone", rng.uniform(0.3, 0.7), 0.16, turn)
    wall_top = top + 0.07
    for side in range(4):
        turn = side * math.pi / 2
        u = -deck
        while u < deck - 0.02:
            w = min(rng.uniform(0.3, 0.5), deck - u)
            if deck - u - w < 0.15:
                w = deck - u
            c = u + w / 2
            x, y = math.cos(turn) * c + math.sin(turn) * (deck - 0.07), math.sin(turn) * c - math.cos(turn) * (deck - 0.07)
            h.slab((x, y, wall_top + 0.06), (w - 0.01, 0.17, 0.17), "stone", rng.uniform(0.3, 0.75), 0.1, turn)
            u += w
        # Merlons. On the oldest keep some have fallen.
        for i in range(4):
            c = -deck + 0.11 + i * (2 * deck - 0.22) / 3
            if i == 3:
                continue  # the next side lays this corner
            broken = level == 1 and (side, i) in ((0, 2), (1, 1), (3, 2))
            tall = 0.09 if broken else rng.uniform(0.2, 0.24)
            x, y = math.cos(turn) * c + math.sin(turn) * (deck - 0.08), math.sin(turn) * c - math.cos(turn) * (deck - 0.08)
            h.slab((x, y, wall_top + 0.145 + tall / 2), (0.24, 0.19, tall), "stone", rng.uniform(0.35, 0.8), 0.12, turn + rng.uniform(-0.03, 0.03), 0.12 if broken else 0)
            if not broken:
                h.slab((x, y, wall_top + 0.16 + tall), (0.27, 0.22, 0.045), "stone", rng.uniform(0.2, 0.5), 0.2, turn)
    # Planks, raised in the middle so the archers stand clear of the wall.
    for i in range(8):
        c = -0.7 + i * 0.2
        h.slab((c, 0, wall_top + 0.06), (0.19, 1.6, 0.05), "wood", rng.uniform(0.3, 0.7), 0.06, 0, rng.uniform(-0.004, 0.004))
    for i in range(5):
        c = -0.36 + i * 0.18
        h.slab((c, 0, wall_top + 0.15), (0.17, 0.98, 0.13), "wood", rng.uniform(0.35, 0.8), 0.06)

    flames, glow = [], Heap()
    def brazier(x, y, z):
        for a in range(3):
            t = a * math.tau / 3
            h.tube((x + math.cos(t) * 0.08, y + math.sin(t) * 0.08, z), (x - math.cos(t) * 0.015, y - math.sin(t) * 0.015, z + 0.22), 0.012, 0.012, "iron", 0.4, 5)
        h.tube((x, y, z + 0.2), (x, y, z + 0.3), 0.05, 0.1, "iron", 0.5, 8)
        flames.append([x, z + 0.31, y])
    def torch(side, out, z, c):
        turn = side * math.pi / 2
        at = lambda o: (math.cos(turn) * c + math.sin(turn) * o, math.sin(turn) * c - math.cos(turn) * o)
        a, b = at(out), at(out + 0.12)
        h.tube((*a, z), (*b, z + 0.17), 0.018, 0.028, "wood", 0.3, 6)
        h.tube((*b, z + 0.15), (*b, z + 0.21), 0.04, 0.045, "iron", 0.4, 6)
        flames.append([b[0], z + 0.22, b[1]])
    def banner(side, z, tall, wide):
        turn = side * math.pi / 2
        at = lambda c, o: (math.cos(turn) * c + math.sin(turn) * o, math.sin(turn) * c - math.cos(turn) * o)
        rows = 6
        verts, faces = [], []
        for r in range(rows + 1):
            t = r / rows
            for k, c in enumerate((-wide / 2, -wide / 6, wide / 6, wide / 2)):
                drop = tall * t + (0.09 if r == rows and k in (1, 2) else 0)
                x, y = at(c, 0.99 - 0.13 * min(1, t * 2.2) + 0.014 * math.sin(k * 2 + r))
                verts.append((x, y, z - drop))
        for r in range(rows):
            for k in range(3):
                a = r * 4 + k
                faces.append([a, a + 4, a + 5, a + 1])
        h.add(verts, faces, "cloth", 0.5)
        x0, y0 = at(-wide / 2 - 0.05, 0.99); x1, y1 = at(wide / 2 + 0.05, 0.99)
        h.tube((x0, y0, z), (x1, y1, z), 0.018, 0.018, "wood", 0.3, 6)
    if level == 1:
        torch(0, 0.78, 0.62, 0.36)
        # Old timber props where the wall has sunk.
        for c in (-0.5, 0.5):
            h.tube((-0.98, c, 0.0), (-0.76, c * 0.95, 0.82), 0.045, 0.04, "wood", 0.3, 6)
    if level >= 2:
        brazier(0.66, -0.66, wall_top + 0.08)
        brazier(-0.66, 0.66, wall_top + 0.08)
        torch(0, 0.77, 0.66, 0.36)
        torch(3, 0.77, 0.9, 0.36)
        for side in ((0, 3) if level == 2 else (0, 1, 2, 3)):
            banner(side, wall_top + 0.02, 0.62 if level == 2 else 0.8, 0.3)
        # Iron bands hold the old walls together.
        for z in ((0.98,) if level == 2 else (0.92, 1.36)):
            half = 0.8 - 0.08 * (z - 0.1) / (top - 0.1) + 0.02
            for side in range(4):
                turn = side * math.pi / 2
                h.slab((math.sin(turn) * half, -math.cos(turn) * half, z), (half * 2 + 0.03, 0.03, 0.055), "iron", 0.4, 0.2, turn)
                for c in (-0.6, -0.2, 0.2, 0.6):
                    h.slab((math.cos(turn) * c + math.sin(turn) * (half + 0.02), math.sin(turn) * c - math.cos(turn) * (half + 0.02), z), (0.035, 0.03, 0.035), "iron", 0.8, 0.3, turn)
    if level == 3:
        # A stair turret with a slate cap, on the corner away from the camera.
        cx, cy, r = 0.62, 0.62, 0.27
        z = wall_top
        while z < wall_top + 0.78:
            for i in range(9):
                t = (i + (0.5 if int(z * 100) % 2 else 0)) * math.tau / 9 + rng.uniform(-0.03, 0.03)
                h.slab((cx + math.cos(t) * r, cy + math.sin(t) * r, z + 0.065), (0.12, 0.19, 0.125), "stone", rng.gauss(0.5, 0.18), 0.12, t)
            z += 0.13
        h.tube((cx, cy, wall_top), (cx, cy, wall_top + 0.8), r - 0.02, r - 0.02, "mortar", 0.3, 10)
        for ring in range(5):
            z0, z1 = wall_top + 0.78 + ring * 0.15, wall_top + 0.98 + ring * 0.15
            r0, r1 = 0.42 * (1 - ring / 5.4), 0.42 * (1 - (ring + 1.25) / 5.4)
            h.tube((cx, cy, z0), (cx, cy, z1), r0, max(0.02, r1), "slate", 0.35 + 0.1 * (ring % 2), 12)
        h.tube((cx, cy, wall_top + 1.6), (cx, cy, wall_top + 1.86), 0.015, 0.006, "iron", 0.6, 5)
        # Carved runes: straight strokes of our own, cut into the walls above the lower band.
        strokes = [[(0, 0, 0, 1), (0, 0.9, 0.45, 0.6), (0, 0.45, 0.45, 0.15)], [(0, 0, 0, 1), (0.5, 0, 0.5, 1), (0, 0.65, 0.5, 0.35)],
                   [(0.25, 0, 0.25, 1), (0, 0.7, 0.25, 1), (0.5, 0.7, 0.25, 1), (0, 0.25, 0.5, 0.25)], [(0, 0, 0.5, 0.5), (0.5, 0.5, 0, 1), (0.5, 0, 0.5, 1)]]
        for side in range(4):
            turn = side * math.pi / 2
            for n, c0 in enumerate((-0.58, 0.32)):
                for x0, z0, x1, z1 in strokes[(side + n * 2) % 4]:
                    out = 0.775
                    at = lambda c, z: (math.cos(turn) * c + math.sin(turn) * out, math.sin(turn) * c - math.cos(turn) * out, z)
                    glow.tube(at(c0 + x0 * 0.4, 1.02 + z0 * 0.27), at(c0 + x1 * 0.4, 1.02 + z1 * 0.27), 0.016, 0.016, "glow", 0.5, 4)
    return h, glow, {"deck": wall_top + 0.215, "flames": flames}

# ── What things are made of ──────────────────────────────────────────────────

def material(name, image, normal):
    """Paints color, dirt and soft shadow straight into light, so it can be baked in one go."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N = lambda kind, **kw: (lambda n: ([setattr(n, k, v) for k, v in kw.items()], n)[1])(t.nodes.new(kind))
    L = lambda a, b: t.links.new(a, b)
    pos = N("ShaderNodeNewGeometry")
    tint = N("ShaderNodeAttribute", attribute_name="tint")
    def noise(scale, detail=6, rough=0.6, stretch=None):
        n = N("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, rough
        src = pos.outputs["Position"]
        if stretch:
            mp = N("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = stretch
            L(src, mp.inputs["Vector"]); src = mp.outputs["Vector"]
        L(src, n.inputs["Vector"])
        return n.outputs[0]
    def ramp(src, *stops):
        r = N("ShaderNodeValToRGB")
        while len(r.color_ramp.elements) < len(stops):
            r.color_ramp.elements.new(0.5)
        for e, (p, c) in zip(r.color_ramp.elements, stops):
            e.position, e.color = p, (*c, 1) if isinstance(c, tuple) else (c, c, c, 1)
        L(src, r.inputs[0])
        return r.outputs[0]
    def mix(kind, fac, a, b):
        n = N("ShaderNodeMix", data_type="RGBA", blend_type=kind)
        if hasattr(fac, "links") or hasattr(fac, "node"):
            L(fac, n.inputs[0])
        else:
            n.inputs[0].default_value = fac
        for value, socket in ((a, n.inputs[6]), (b, n.inputs[7])):
            if isinstance(value, tuple):
                socket.default_value = (*value, 1)
            else:
                L(value, socket)
        return n.outputs[2]
    height = noise(38, 8, 0.7)
    strength = 0.35
    if name in ("stone", "mortar"):
        c = ramp(tint.outputs["Fac"], (0, (0.11, 0.10, 0.09)), (0.45, (0.23, 0.215, 0.19)), (0.75, (0.33, 0.30, 0.255)), (1, (0.40, 0.37, 0.32))) if name == "stone" else ramp(height, (0, (0.05, 0.045, 0.04)), (1, (0.12, 0.11, 0.095)))
        c = mix("MULTIPLY", 0.75, c, ramp(noise(14, 9, 0.72), (0.32, 0.42), (0.68, 1.0)))
        c = mix("MULTIPLY", 0.8, c, ramp(height, (0.38, 0.35), (0.55, 1.0)))
        c = mix("MULTIPLY", 0.65, c, ramp(noise(7, 5, 0.6, (1.6, 1.6, 0.16)), (0.4, 0.3), (0.62, 1.0)))   # rain streaks
        c = mix("MIX", ramp(noise(5.5, 6, 0.65), (0.60, 0.0), (0.70, 0.6)), c, (0.30, 0.29, 0.20))          # lichen
        sep = N("ShaderNodeSeparateXYZ"); L(pos.outputs["Position"], sep.inputs[0])
        low = ramp(sep.outputs["Z"], (0.05, 1.0), (0.75, 0.12))
        up = N("ShaderNodeSeparateXYZ"); L(pos.outputs["Normal"], up.inputs[0])
        moss = N("ShaderNodeMath", operation="MULTIPLY"); L(ramp(noise(4.2, 7, 0.7), (0.47, 0.0), (0.6, 1.0)), moss.inputs[0])
        lift = N("ShaderNodeMath", operation="MAXIMUM"); L(low, lift.inputs[0])
        flat = N("ShaderNodeMath", operation="MULTIPLY"); L(up.outputs["Z"], flat.inputs[0]); flat.inputs[1].default_value = 0.55
        L(flat.outputs[0], lift.inputs[1]); L(lift.outputs[0], moss.inputs[1])
        c = mix("MIX", moss.outputs[0], c, ramp(noise(30), (0.3, (0.035, 0.06, 0.018)), (0.7, (0.12, 0.16, 0.05))))
        strength = 0.9
    elif name == "wood":
        grain = noise(16, 6, 0.65, (1, 0.12, 1))
        c = mix("MULTIPLY", 0.8, ramp(tint.outputs["Fac"], (0, (0.07, 0.045, 0.028)), (1, (0.24, 0.165, 0.105))), ramp(grain, (0.35, 0.3), (0.65, 1.0)))
    elif name == "iron":
        c = mix("MIX", ramp(noise(12, 6, 0.7), (0.45, 0.0), (0.62, 0.85)), (0.075, 0.075, 0.08), (0.17, 0.075, 0.035))  # rust
    elif name == "cloth":
        c = mix("MULTIPLY", 0.7, mix("MULTIPLY", 0.6, (0.30, 0.035, 0.03), ramp(noise(9, 6, 0.7), (0.3, 0.3), (0.65, 1.0))), ramp(noise(60, 2), (0.3, 0.6), (0.6, 1.0)))
    else:  # slate
        c = mix("MULTIPLY", 0.8, ramp(tint.outputs["Fac"], (0, (0.05, 0.06, 0.075)), (1, (0.17, 0.19, 0.22))), ramp(noise(22, 7, 0.7), (0.3, 0.35), (0.65, 1.0)))
    ao = N("ShaderNodeAmbientOcclusion", samples=12); ao.inputs["Distance"].default_value = 0.42
    deep = N("ShaderNodeAmbientOcclusion", samples=12); deep.inputs["Distance"].default_value = 0.05
    c = mix("MULTIPLY", 0.9, c, ramp(ao.outputs["AO"], (0.0, 0.12), (0.85, 1.0)))
    c = mix("MULTIPLY", 0.8, c, ramp(deep.outputs["AO"], (0.15, 0.15), (0.75, 1.0)))
    emit, out = N("ShaderNodeEmission"), N("ShaderNodeOutputMaterial")
    emit.inputs["Strength"].default_value = {"stone": 2.0, "wood": 1.05, "slate": 1.7, "cloth": 1.7}.get(name, 1.5)
    L(c, emit.inputs[0]); L(emit.outputs[0], out.inputs[0])
    bsdf, bump = N("ShaderNodeBsdfDiffuse"), N("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = strength, 0.02
    L(height, bump.inputs["Height"]); L(bump.outputs[0], bsdf.inputs["Normal"])
    target = N("ShaderNodeTexImage", image=image)
    def aim(kind):
        target.image = normal if kind == "NORMAL" else image
        t.nodes.active = target
        L(bsdf.outputs[0] if kind == "NORMAL" else emit.outputs[0], out.inputs[0])
    return m, aim

def mesh_from(heap, name):
    me = bpy.data.meshes.new(name)
    me.from_pydata(heap.verts, [], heap.faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    return ob, me

def fix_normals(ob):
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")

def cut_hidden(me):
    """Removes every face that no camera from above can see. Most of a wall is hidden joints."""
    from mathutils.bvhtree import BVHTree
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(bm)
    looks = [Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) for e in (0.35, 0.75, 1.1, 1.45) for a in [i * math.tau / 16 for i in range(16)]]
    hidden = []
    for f in bm.faces:
        mid = f.calc_center_median()
        spots = [mid] + [mid.lerp(v.co, 0.8) for v in f.verts]
        if not any(d.dot(f.normal) > 0.03 and tree.ray_cast(p + f.normal * 0.0015, d)[0] is None for d in looks for p in spots):
            hidden.append(f)
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    bm.to_mesh(me); bm.free()

def write_mesh(path, me, uv=True, color=None):
    """positions, normals, then uvs or colors, then indices. Blender's z is the game's y."""
    me.calc_loop_triangles()
    seen, at, faces = {}, [], []
    uvs = me.uv_layers.active.data if uv else None
    cols = me.color_attributes[color].data if color else None
    normals = me.corner_normals
    for tri in me.loop_triangles:
        for l in tri.loops:
            p, n = me.vertices[me.loops[l].vertex_index].co, normals[l].vector
            extra = tuple(uvs[l].uv) if uv else tuple(cols[l].color[:3]) if color else ()
            key = tuple(round(v, 4) for v in (*p, *n, *extra))
            if key not in seen:
                seen[key] = len(at)
                at.append(((p.x, p.z, p.y), (n.x, n.z, n.y), extra))
            faces.append(seen[key])
    width = len(at[0][2])
    with open(path, "wb") as f:
        f.write(struct.pack("<III", len(at), len(faces), width))
        for part in range(3):
            for v in at:
                f.write(struct.pack(f"<{len(v[part])}f", *v[part]))
        f.write(struct.pack(f"<{len(faces)}H", *faces))
    return len(at), len(faces) // 3

def bake(ob, kind, image, aims, samples, path, quality):
    for aim in aims:
        aim(kind)
    sc = bpy.context.scene
    sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind, margin=6)
    sc.render.image_settings.file_format = "WEBP"
    sc.render.image_settings.quality = quality
    sc.view_settings.view_transform = "Standard"
    image.save_render(path)

def main():
    info = {}
    for level in LEVELS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.device = "CPU"
        h, glow, data = keep(level)
        ob, me = mesh_from(h, f"keep{level}")
        image = bpy.data.images.new("color", SIZE, SIZE)
        normal = bpy.data.images.new("normal", SIZE, SIZE)
        normal.colorspace_settings.name = "Non-Color"
        names = ["stone", "mortar", "wood", "iron", "cloth", "slate"]
        aims = []
        for name in names:
            m, aim = material(name, image, normal)
            me.materials.append(m)
            aims.append(aim)
        tint = me.attributes.new("tint", "FLOAT", "FACE")
        for i, poly in enumerate(me.polygons):
            poly.material_index = names.index(h.mats[i])
            tint.data[i].value = h.tints[i]
        fix_normals(ob)
        whole = me.copy()  # the shadows in the joints still come from the whole thing
        cut_hidden(me)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0015)
        bpy.ops.object.mode_set(mode="OBJECT")
        # The hidden faces come back as a second object that only throws shadow.
        shade = bpy.data.objects.new("shade", whole)
        sc.collection.objects.link(shade)
        shade.scale = (0.9995, 0.9995, 0.9995)
        # A floor, so the foot of the tower gets its shadow too.
        bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bake(ob, "EMIT", image, aims, 24, f"{OUT}/keep{level}.webp", 86)
        bake(ob, "NORMAL", normal, aims, 4, f"{OUT}/keep{level}-n.webp", 82)
        verts, tris = write_mesh(f"{OUT}/keep{level}.bin", me)
        if glow.faces:
            gob, gme = mesh_from(glow, "glow")
            fix_normals(gob)
            write_mesh(f"{OUT}/keep{level}-glow.bin", gme, uv=False)
        info[level] = data
        print(f"keep {level}: {verts} corners, {tris} triangles", flush=True)
    with open(f"{OUT}/keep.json", "w") as f:
        json.dump(info, f, separators=(",", ":"))

main()

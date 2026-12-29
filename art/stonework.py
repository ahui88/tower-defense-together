"""Laying stones and baking them: what all the towers share. See build_towers.py."""
import math, os, sys
import bpy
from mathutils import Vector
from packing import pack

OUT = sys.argv[1] if len(sys.argv) > 1 else "public/models"
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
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

def wall(h, rng, half0, half1, z0, z1, course, holes=(), wear=0.0, widths=(0.17, 0.34), corners=(0.36, 0.2), chamfer=0.09, inset=0):
    """Four walls of uneven courses, with big cornerstones laid crosswise, in turn.

    `inset`: half the width left free in the middle, for one big stone."""
    big, small = corners
    z, row = z0, 0
    while z < z1 - 0.02:
        ch = min(course * rng.uniform(0.82, 1.18), z1 - z)
        if z1 - z - ch < course * 0.4:
            ch = z1 - z
        half = half0 + (half1 - half0) * (z - z0) / (z1 - z0)
        for side in range(4):
            turn = side * math.pi / 2
            put = lambda u, w, out: (math.cos(turn) * u - math.sin(turn) * -(half + out), math.sin(turn) * u + math.cos(turn) * -(half + out))
            long = big if (row + side) % 2 else small
            stones = [(-half + long / 2, long)]
            u, end = -half + long, half - (small if (row + side) % 2 else big)
            while u < end - 0.02:
                w = rng.uniform(*widths)
                if end - u - w < widths[0] * 0.7:
                    w = end - u
                stones.append((u + w / 2, w))
                u += w
            stones.append(((half + end) / 2, half - end))
            if inset:
                parts = [part for c, w in stones for part in ((c - w / 2, min(c + w / 2, -inset)), (max(c - w / 2, inset), c + w / 2))]
                stones = [((a + b) / 2, b - a) for a, b in parts if b - a > 0.05]
            for i, (c, w) in enumerate(stones):
                if any(abs(c) < hw + w / 2 - 0.03 and lo < z + ch / 2 < hi and s in (side, None) for hw, lo, hi, s in holes):
                    continue
                corner = i in (0, len(stones) - 1)
                out = rng.uniform(-0.012, 0.018) + (0.012 if corner else 0)
                if rng.random() < wear and not corner:
                    out -= 0.045
                x, y = put(c, w, out - 0.09)
                h.slab((x, y, z + ch / 2), (w - 0.012, 0.18, ch - 0.012), "stone",
                       min(1, max(0, rng.gauss(0.5, 0.2) + (0.1 if corner else 0))), chamfer, turn + rng.uniform(-0.02, 0.02))
        z += ch
        row += 1
    core = half1 - 0.05
    h.slab((0, 0, (z0 + z1) / 2), (core * 2, core * 2, z1 - z0), "mortar", 0.3, 0.02)

def drum(h, rng, r0, r1, z0, z1, course, wear=0.0, stone=0.3, mat="stone", gap=None):
    """A round wall. `gap(angle, height)` says where a stone is missing."""
    z, row = z0, 0
    while z < z1 - 0.02:
        ch = min(course * rng.uniform(0.85, 1.15), z1 - z)
        if z1 - z - ch < course * 0.4:
            ch = z1 - z
        r = r0 + (r1 - r0) * (z - z0) / (z1 - z0)
        n = max(7, round(math.tau * r / stone))
        shift = rng.random()
        for i in range(n):
            t = (i + shift) * math.tau / n
            if gap and gap(t % math.tau, z + ch / 2):
                continue
            out = rng.uniform(-0.012, 0.02) - (0.045 if rng.random() < wear else 0)
            w = math.tau * (r + 0.02) / n - 0.012
            h.slab((math.cos(t) * (r + out - 0.09), math.sin(t) * (r + out - 0.09), z + ch / 2), (w, 0.18, ch - 0.012), mat,
                   min(1, max(0, rng.gauss(0.5, 0.2))), 0.1, t + math.pi / 2 + rng.uniform(-0.03, 0.03))
        z += ch
        row += 1
    h.tube((0, 0, z0 - 0.05), (0, 0, z1 - 0.01), r0 - 0.1, r1 - 0.07, "mortar", 0.3, 16)

def boulders(h, rng, r, low=0.18, high=0.3):
    """Rough stones around the foot of a round tower."""
    t = 0.0
    while t < math.tau - 0.15:
        w = min(rng.uniform(0.24, 0.42), (math.tau - t) * r)
        a = t + w / r / 2
        tall = rng.uniform(low, high)
        h.slab((math.cos(a) * r, math.sin(a) * r, tall / 2 - 0.04), (w, 0.28, tall), "stone", rng.uniform(0.1, 0.45), 0.2, a + math.pi / 2 + rng.uniform(-0.1, 0.1), rng.uniform(-0.05, 0.12))
        t += w * 0.95 / r

def carve(h, rng, strokes, half, depth, wide, thick, place):
    """Cuts strokes into the face of one big stone, as a chisel would: slanted walls and a narrow floor.

    Lays the stone in the heap. Returns what shines, the floor of the cuts, and the light it throws
    on their walls and on the stone around them. Both as lists of (corners, faces, colors). `place` turns (along, deep, up) into a spot in the tower.
    """
    def solid(name, verts, faces):
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        fix_normals(ob)
        return ob
    block = Heap()
    block.slab((0, thick / 2, 0), (half[0] * 2, thick, half[1] * 2), "stone", 0.5, 0.1)
    stone = solid("stone", block.verts, block.faces)
    over = 0.02  # the chisel starts above the surface
    for n, (x0, z0, x1, z1) in enumerate(strokes):
        a, b = Vector((x0, 0, z0)), Vector((x1, 0, z1))
        along = (b - a).normalized()
        side = Vector((-along.z, 0, along.x))
        a, b = a - along * wide * 0.3, b + along * wide * 0.3
        deep = depth * (1 - n * 0.04)  # never two floors at one height
        lip, floor = wide / 2 * (1 + 0.45 * over / depth), wide / 2 * 0.42
        verts = [end + side * w * s + along * back * w * 0.6 + Vector((0, y, 0))
                 for w, y in ((lip, -over), (floor, deep)) for end, back in ((a, 1), (b, -1)) for s in (1, -1)]
        faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6]]
        chisel = solid("chisel", verts, faces)
        cut = stone.modifiers.new("cut", "BOOLEAN")
        cut.operation, cut.solver, cut.object = "DIFFERENCE", "EXACT", chisel
        bpy.context.view_layer.objects.active = stone
        bpy.ops.object.modifier_apply(modifier="cut")
        bpy.data.objects.remove(chisel)
    me = stone.data
    inside = lambda f: all(abs(me.vertices[i].co.x) < half[0] * 0.95 and abs(me.vertices[i].co.z) < half[1] * 0.95 and me.vertices[i].co.y < depth * 1.1 for i in f.vertices) and f.center.y > 0.0005
    floor = lambda f: inside(f) and all(me.vertices[i].co.y > depth * 0.8 for i in f.vertices)
    spots = [place(*v.co) for v in me.vertices]
    # The cut walls are stone like the rest. Only the floor shines, and the walls catch its light.
    h.add(spots, [list(f.vertices) for f in me.polygons if not floor(f)], "stone", 0.62)
    glow = (spots, [list(f.vertices) for f in me.polygons if floor(f)], [(0.55, 0.93, 1.0)] * len(spots))
    def lit(deep):
        t = min(1, max(0, deep / depth))
        return (0.02 * t, 0.02 + 0.24 * t * t, 0.04 + 0.42 * t * t)
    walls = (spots,
             [list(f.vertices) for f in me.polygons if inside(f) and not floor(f)], [lit(v.co.y) for v in me.vertices])
    def away(x, z):
        best = 9
        for x0, z0, x1, z1 in strokes:
            dx, dz = x1 - x0, z1 - z0
            t = min(1, max(0, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz)))
            best = min(best, math.hypot(x - x0 - dx * t, z - z0 - dz * t))
        return best
    nx, nz = 14, 20
    corners, colors = [], []
    for i in range(nx + 1):
        for j in range(nz + 1):
            x, z = (i / nx * 2 - 1) * half[0] * 0.93, (j / nz * 2 - 1) * half[1] * 0.95
            t = max(0, 1 - away(x, z) / 0.17) ** 2 * (0 if i in (0, nx) or j in (0, nz) else 1)
            corners.append(place(x, -0.01, z))
            colors.append((0.05 * t, 0.34 * t, 0.55 * t))
    row = nz + 1
    spill = (corners, [[i * row + j, i * row + row + j, i * row + row + j + 1, i * row + j + 1] for i in range(nx) for j in range(nz)], colors)
    bpy.data.objects.remove(stone)
    return [glow], [walls, spill]

def write_light(path, parts):
    """Shapes that only shine, with a color per corner."""
    verts, faces, colors = [], [], []
    for v, f, c in parts:
        faces += [[len(verts) + i for i in face] for face in f]
        verts += v
        colors += c
    me = bpy.data.meshes.new("light")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    paint = me.color_attributes.new("light", "FLOAT_COLOR", "CORNER")
    for loop in me.loops:
        paint.data[loop.index].color = (*colors[loop.vertex_index], 1)
    return write_mesh(path, me, uv=False, color="light")

# ── What things are made of ──────────────────────────────────────────────────

def material(name, image, normal, style=None):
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
        calm = style == "calm"  # the keep: whole blocks of color, no moss, lichen or cracks
        if calm and name == "stone":
            c = ramp(tint.outputs["Fac"], (0, (0.14, 0.128, 0.108)), (0.5, (0.205, 0.188, 0.16)), (1, (0.285, 0.262, 0.222)))
        c = mix("MULTIPLY", 0.18 if calm else 0.75, c, ramp(noise(14, 9, 0.72), (0.32, 0.42), (0.68, 1.0)))
        c = mix("MULTIPLY", 0.0 if calm else 0.8, c, ramp(height, (0.38, 0.35), (0.55, 1.0)))
        c = mix("MULTIPLY", 0.25 if calm else 0.65, c, ramp(noise(7, 5, 0.6, (1.6, 1.6, 0.16)), (0.4, 0.3), (0.62, 1.0)))   # rain streaks
        c = mix("MIX", ramp(noise(5.5, 6, 0.65), (0.60, 0.0), (0.70, 0.0 if calm else 0.6)), c, (0.30, 0.29, 0.20))          # lichen
        sep = N("ShaderNodeSeparateXYZ"); L(pos.outputs["Position"], sep.inputs[0])
        low = ramp(sep.outputs["Z"], (0.05, 1.0), (0.75, 0.12))
        up = N("ShaderNodeSeparateXYZ"); L(pos.outputs["Normal"], up.inputs[0])
        moss = N("ShaderNodeMath", operation="MULTIPLY"); L(ramp(noise(4.2, 7, 0.7), (0.47, 0.0), (0.6, 1.0)), moss.inputs[0])
        lift = N("ShaderNodeMath", operation="MAXIMUM"); L(low, lift.inputs[0])
        flat = N("ShaderNodeMath", operation="MULTIPLY"); L(up.outputs["Z"], flat.inputs[0]); flat.inputs[1].default_value = 0.55
        L(flat.outputs[0], lift.inputs[1]); L(lift.outputs[0], moss.inputs[1])
        if style == "burnt":  # soot, thickest where the fire licks upward
            c = mix("MULTIPLY", 1.0, c, (0.52, 0.44, 0.40))
            c = mix("MULTIPLY", 0.9, c, ramp(noise(3.6, 7, 0.7, (1, 1, 0.5)), (0.40, 0.22), (0.64, 1.0)))
        elif style == "cold":  # snow lies on whatever faces up, and frost creeps over the rest
            c = mix("MULTIPLY", 1.0, c, (0.80, 0.93, 1.10))
            c = mix("MIX", ramp(noise(6, 7, 0.7), (0.50, 0.0), (0.66, 0.5)), c, (0.34, 0.42, 0.50))
            lies = N("ShaderNodeMath", operation="MULTIPLY")  # in drifts, not everywhere
            L(ramp(up.outputs["Z"], (0.45, 0.0), (0.8, 0.92)), lies.inputs[0]); L(ramp(noise(3.4, 6, 0.65), (0.42, 0.0), (0.52, 1.0)), lies.inputs[1])
            c = mix("MIX", lies.outputs[0], c, ramp(noise(18), (0.3, (0.29, 0.34, 0.41)), (0.6, (0.37, 0.42, 0.47))))
        elif not calm:
            c = mix("MIX", moss.outputs[0], c, ramp(noise(30), (0.3, (0.035, 0.06, 0.018)), (0.7, (0.12, 0.16, 0.05))))
        strength = 0.2 if calm else 0.9
    elif name == "wood":
        grain = noise(16, 6, 0.65, (1, 0.12, 1))
        c = mix("MULTIPLY", 0.8, ramp(tint.outputs["Fac"], (0, (0.07, 0.045, 0.028)), (1, (0.24, 0.165, 0.105))), ramp(grain, (0.35, 0.3), (0.65, 1.0)))
    elif name == "iron":
        c = mix("MIX", ramp(noise(12, 6, 0.7), (0.45, 0.0), (0.62, 0.85)), (0.075, 0.075, 0.08), (0.17, 0.075, 0.035))  # rust
    elif name == "copper":  # green where the rain runs
        c = mix("MIX", ramp(noise(9, 7, 0.7, (1, 1, 0.4)), (0.46, 0.0), (0.60, 0.8)), (0.36, 0.155, 0.065), (0.12, 0.27, 0.21))
    elif name == "cinder":  # glassy black rock
        c = mix("MULTIPLY", 0.7, ramp(tint.outputs["Fac"], (0, (0.030, 0.026, 0.028)), (1, (0.085, 0.072, 0.070))), ramp(noise(16, 7, 0.7), (0.35, 0.4), (0.62, 1.0)))
    elif name == "cloth":
        c = mix("MULTIPLY", 0.7, mix("MULTIPLY", 0.6, (0.30, 0.035, 0.03), ramp(noise(9, 6, 0.7), (0.3, 0.3), (0.65, 1.0))), ramp(noise(60, 2), (0.3, 0.6), (0.6, 1.0)))
    elif name == "ice":
        c = mix("MULTIPLY", 0.6, ramp(tint.outputs["Fac"], (0, (0.10, 0.27, 0.42)), (1, (0.42, 0.68, 0.80))), ramp(noise(11, 6, 0.6, (1, 1, 0.3)), (0.35, 0.45), (0.62, 1.0)))
    else:  # slate
        c = mix("MULTIPLY", 0.8, ramp(tint.outputs["Fac"], (0, (0.05, 0.06, 0.075)), (1, (0.17, 0.19, 0.22))), ramp(noise(22, 7, 0.7), (0.3, 0.35), (0.65, 1.0)))
    ao = N("ShaderNodeAmbientOcclusion", samples=12); ao.inputs["Distance"].default_value = 0.42
    deep = N("ShaderNodeAmbientOcclusion", samples=12); deep.inputs["Distance"].default_value = 0.05
    c = mix("MULTIPLY", 0.9, c, ramp(ao.outputs["AO"], (0.0, 0.12), (0.85, 1.0)))
    c = mix("MULTIPLY", 0.8, c, ramp(deep.outputs["AO"], (0.15, 0.15), (0.75, 1.0)))
    emit, out = N("ShaderNodeEmission"), N("ShaderNodeOutputMaterial")
    emit.inputs["Strength"].default_value = {"stone": 2.0, "wood": 1.05, "slate": 1.7, "cloth": 1.7, "ice": 1.6}.get(name, 1.5)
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
    pack(path, at, faces)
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

def build(name, h, glow, style=None, size=None):
    """Turns a heap of stones into a mesh with one baked picture for color and one for bumps."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    size = min(SIZE, size or SIZE)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    ob, me = mesh_from(h, name)
    image = bpy.data.images.new("color", size, size)
    normal = bpy.data.images.new("normal", size, size)
    normal.colorspace_settings.name = "Non-Color"
    names = ["stone", "mortar", "wood", "iron", "cloth", "slate", "ice", "copper", "cinder"]
    aims = []
    for kind in names:
        m, aim = material(kind, image, normal, style)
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
    bake(ob, "EMIT", image, aims, 24, f"{OUT}/{name}.webp", 84)
    bake(ob, "NORMAL", normal, aims, 4, f"{OUT}/{name}-n.webp", 60 if size < 1024 else 55)
    verts, tris = write_mesh(f"{OUT}/{name}.bin", me)
    if glow.faces:
        gob, gme = mesh_from(glow, "glow")
        fix_normals(gob)
        write_mesh(f"{OUT}/{name}-glow.bin", gme, uv=False)
    print(f"{name}: {verts} corners, {tris} triangles", flush=True)

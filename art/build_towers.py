"""Builds the towers: the stone keep (Bolt), the gun bastion (Cannon) and the Mage's tower.

    pip install bpy          # Blender as a Python package
    python3 art/build_towers.py [out folder] [texture size] [which, like cannon1,mage3-ice]

Every stone is its own block, cut and laid by numbers, then soft shadow is baked into one picture
per level. The towers are plain and clean ("calm"); the gate and the shrine also get dirt, moss and
cracks. The game only loads the result. One Blender unit is one cell of the field. All of it is
our own design; nothing is taken from a film or game.
What moves (people, guns) comes from build_people.py.
"""
import json, math, os, random, sys
sys.path.insert(0, os.path.dirname(__file__))
from stonework import OUT, Heap, boulders, build, drum, wall, write_colored

ONLY = sys.argv[3].split(",") if len(sys.argv) > 3 else None

def keep(level, path=None):
    """The Bolt. At level 4 it becomes a rune tower (pierce) or a spiked archers' fort (volley).

    Kept plain on purpose: few, big stones and one new thing per level, so the outline and the
    archers are what you see from the normal camera. The only fire is the torch, see `torch`.
    """
    rng = random.Random(40 + level + (10 if path == "volley" else 0))
    h = Heap()
    top = 2.0 if path == "volley" else [1.2, 1.55, 1.95, 2.3][level - 1]
    turns = [side * math.pi / 2 for side in range(4)]
    # A spot on one of the four sides: along the wall, out from the middle, and up.
    at = lambda turn, c, out, z: (math.cos(turn) * c + math.sin(turn) * out, math.sin(turn) * c - math.cos(turn) * out, z)
    face = lambda z: 0.8 - 0.08 * (z - 0.1) / (top - 0.1)  # how far out the wall is at this height

    # A foot of big stones, then the walls.
    h.slab((0, 0, 0.09), (1.84, 1.84, 0.2), "stone", 0.2, 0.2)
    for turn in turns:
        for c, w in ((-0.62, 0.6), (0.0, 0.62), (0.62, 0.6)):
            h.slab(at(turn, c, 0.8, 0.09), (w, 0.3, 0.26), "stone", rng.uniform(0.15, 0.4), 0.2, turn)
    wall(h, rng, 0.8, 0.72, 0.1, top, 0.29, widths=(0.36, 0.56), corners=(0.5, 0.3), chamfer=0.14)
    # A door in front, a window on the other sides.
    h.slab((0, -0.77, 0.33), (0.36, 0.12, 0.62), "wood", 0.3, 0.05)
    h.slab((0, -0.81, 0.69), (0.54, 0.2, 0.15), "stone", 0.8, 0.12)
    for turn in turns[1:] if path != "pierce" else ():  # the rune hovers there
        z = top - 0.5
        h.slab(at(turn, 0, face(z) - 0.04, z), (0.1, 0.12, 0.4), "iron", 0.2, 0.05, turn)
    # The wider top: a ledge and three teeth a side.
    deck, wall_top = 0.88, top + 0.07
    for turn in turns:
        for c in (-0.44, 0.44):
            h.slab(at(turn, c, deck - 0.09, wall_top + 0.02), (0.87, 0.22, 0.26), "stone", rng.uniform(0.4, 0.65), 0.12, turn)
        for i in range(2):  # the next side lays the last corner
            h.slab(at(turn, -deck + 0.16 + i * (deck - 0.16), deck - 0.12, wall_top + 0.26), (0.36, 0.26, 0.26), "stone", rng.uniform(0.55, 0.85), 0.14, turn)
    # Broad planks, raised in the middle so the archers stand clear of the wall.
    h.slab((0, 0, wall_top + 0.06), (1.56, 1.56, 0.05), "wood", 0.35, 0.06)
    for i in range(4):
        h.slab((-0.375 + i * 0.25, 0, wall_top + 0.15), (0.235, 1.0, 0.13), "wood", (0.5, 0.7, 0.55, 0.75)[i], 0.08)

    def banner(turn, z, tall, wide):
        rows, half = 4, wide / 2
        verts = [at(turn, c, 0.99 - 0.13 * min(1, r / rows * 2.2), z - tall * r / rows - (0.1 if r == rows and c == 0 else 0)) for r in range(rows + 1) for c in (-half, 0, half)]
        h.add(verts, [[a, a + 3, a + 4, a + 1] for r in range(rows) for a in (r * 3, r * 3 + 1)], "cloth", 0.5)
        h.tube(at(turn, -half - 0.05, 0.99, z), at(turn, half + 0.05, 0.99, z), 0.022, 0.022, "wood", 0.3, 6)
    if level in (2, 3) or path == "volley":
        for turn in turns if level > 2 else (turns[0], turns[3]):
            banner(turn, wall_top + 0.02, 0.62 if level == 2 else 0.8, 0.36)
    if level >= 3 and path != "volley":
        # A stair turret with a slate cap, on the corner away from the camera.
        x, y = 0.62, 0.62
        h.tube((x, y, wall_top), (x, y, wall_top + 0.8), 0.32, 0.30, "stone", 0.55, 10)
        h.tube((x, y, wall_top + 0.74), (x, y, wall_top + 1.6), 0.44, 0.02, "slate", 0.6, 10)
    if path == "volley":
        # Slanted timber shields over the walls, sharpened stakes below them.
        for turn in turns:
            for c in (-0.56, 0.56):  # the banner hangs between them
                h.slab(at(turn, c, 0.985, wall_top + 0.21), (0.58, 0.06, 0.46), "wood", rng.uniform(0.4, 0.7), 0.1, turn, 0.18)
                h.tube(at(turn, c, 0.74, top - 0.56), at(turn, c, 1.18, top - 0.16), 0.06, 0.004, "wood", 0.8, 6)
    return h, Heap(), {"deck": wall_top + 0.215, "flames": []}

def torch():
    """Stands on a corner of the keep. The game picks the corner, so it is always behind the archers."""
    h = Heap()
    h.tube((0, 0, -0.05), (0, 0, 0.3), 0.035, 0.045, "wood", 0.3, 6)
    h.tube((0, 0, 0.0), (0, 0, 0.05), 0.075, 0.06, "iron", 0.4, 8)
    h.tube((0, 0, 0.26), (0, 0, 0.4), 0.06, 0.11, "iron", 0.5, 8)
    paint = {"wood": (0.33, 0.21, 0.13), "iron": (0.2, 0.2, 0.22)}
    parts = [(h.verts, [f for f, m in zip(h.faces, h.mats) if m == kind], [color] * len(h.verts)) for kind, color in paint.items()]
    write_colored(f"{OUT}/torch.bin", parts)

def ring(h, rng, r, z, count, size, tints=(0.4, 0.7), shift=0.0, skip=lambda t: False, chamfer=0.14):
    """Equal stones in a circle. `size` is (how thick, how high); together they close the circle."""
    for i in range(count):
        t = (i + shift) * math.tau / count
        if not skip(t):
            wide = 2 * (r + size[0] / 2) * math.tan(math.pi / count) - 0.012
            h.slab((math.cos(t) * r, math.sin(t) * r, z), (wide, *size), "stone", rng.uniform(*tints), chamfer, t + math.pi / 2)

def cannon(level):
    """A low round bastion, so it never looks like the keep: the gun is what you see.

    Plain like the keep, with one new thing per level: four corner towers, then slate caps and
    the furnace inside. The only fire is on the gunner's pole.
    """
    rng = random.Random(70 + level)
    h, glow = Heap(), Heap()
    top, r = [0.62, 0.82, 1.02][level - 1], 0.84
    front = lambda t: abs((t - math.pi * 1.5 + math.pi) % math.tau - math.pi) < 0.2
    ring(h, rng, 0.86, 0.1, 14, (0.24, 0.24), (0.15, 0.4), 0.5, front, 0.2)
    drum(h, rng, r - 0.02, r - 0.06, 0.08, top, 0.24, 0, 0.48, gap=lambda t, z: front(t) and z < 0.46)
    h.slab((0, -0.83, 0.24), (0.4, 0.12, 0.48), "wood", 0.3, 0.05)
    h.slab((0, -0.85, 0.52), (0.54, 0.22, 0.12), "stone", 0.8, 0.12)
    # A flared rim, and low teeth the gun can shoot over in every direction.
    # The teeth stand far out, so the crew can walk around with the gun, and leave the corners free.
    ring(h, rng, 0.92, top + 0.04, 16, (0.24, 0.16))
    for i in range(8):
        t = (i + 0.5) * math.tau / 8
        h.slab((math.cos(t) * 0.975, math.sin(t) * 0.975, top + 0.18), (0.3, 0.12, 0.15), "stone", rng.uniform(0.6, 0.85), 0.14, t + math.pi / 2)
    # Broad planks, cut to a circle, and the turntable the gun stands on.
    for i in range(6):
        c = -0.7 + i * 0.28
        h.slab((c, 0, top + 0.11), (0.27, 2 * math.sqrt(0.88 ** 2 - (abs(c) + 0.08) ** 2), 0.09), "wood", (0.35, 0.5, 0.4, 0.55, 0.35, 0.5)[i], 0.06)
    h.tube((0, 0, top + 0.1), (0, 0, top + 0.17), 0.5, 0.5, "wood", 0.85, 16)
    if level >= 2:   # Heavy corner towers take the kick of the bigger gun.
        for i in range(4):
            turn = math.pi / 4 + i * math.pi / 2
            x, y = math.cos(turn) * 1.12, math.sin(turn) * 1.12
            tall, rows = top + (0.13 if level == 2 else 0.2), level + 1
            for k in range(rows):
                size = 0.40 - 0.10 * k / (rows - 1)
                h.slab((x, y, (k + 0.5) * tall / rows), (size, size, tall / rows - 0.012), "stone", rng.uniform(0.3, 0.6), 0.12, turn)
            h.slab((x, y, tall + 0.045), (0.38, 0.38, 0.1), "stone", 0.75, 0.16, turn)
            if level == 3:
                h.tube((x, y, tall + 0.09), (x, y, tall + 0.42), 0.21, 0.01, "slate", 0.6, 8)
    if level == 3:
        # A furnace burns inside: you see it through gratings between the corner towers.
        for i in (0, 1, 2):
            t = i * math.pi / 2
            at = lambda c, d, z: (math.cos(t) * d - math.sin(t) * c, math.sin(t) * d + math.cos(t) * c, z)
            h.slab(at(0, 0.80, 0.47), (0.46, 0.14, 0.36), "iron", 0.4, 0.08, t + math.pi / 2)
            for c in (-0.13, 0.0, 0.13):
                glow.slab(at(c, 0.868, 0.47), (0.075, 0.02, 0.24), "glow", 0.5, 0.1, t + math.pi / 2)
    return h, glow, {"deck": round(top + 0.165, 3), "flames": []}

def mage(level, element=None):
    """The Mage: slim and round, open at the top, with a wide crown that two people can turn around on.

    Plain like the keep. Each element has one bold thing, and it grows from level to level:
    fire:  black claws around the top; the windows glow, and at last it burns between the claws
    ice:   a huge shard that grows up behind the mages
    storm: tall copper rods, one more at each level
    """
    rng = random.Random(200 + level * 7 + {None: 0, "fire": 100, "ice": 200, "storm": 300}[element])
    h, glow, flames = Heap(), Heap(), []
    top = [1.25, 1.45, 1.65, 1.8][level - 1]
    r0, r1, rim = 0.56, 0.47, 0.66
    around = lambda t, r, z: (math.cos(t) * r, math.sin(t) * r, z)
    apart = lambda a, b: abs((a - b + math.pi) % math.tau - math.pi)
    front = lambda t: apart(t, math.pi * 1.5) < 0.3
    behind = math.pi / 4   # the corner that is away from you however the camera is turned
    wide = {2: 0.24, 3: 0.34, 4: 0.44}[level] if element == "ice" else 0
    shard = lambda t: apart(t, behind) < wide

    ring(h, rng, 0.64, 0.1, 10, (0.26, 0.24), (0.15, 0.4), 0.5, front, 0.2)
    drum(h, rng, r0, r1, 0.06, top - 0.12, 0.24, 0, 0.38, gap=lambda t, z: front(t) and z < 0.5)
    h.slab((0, -0.56, 0.27), (0.34, 0.12, 0.52), "wood", 0.3, 0.05)
    h.slab((0, -0.58, 0.58), (0.48, 0.2, 0.13), "stone", 0.8, 0.12)
    # Windows, and a fire behind them once the tower burns.
    middle = 0.62 * top
    for t in (0, math.pi / 2, math.pi, math.pi * 1.5):
        r = r0 + (r1 - r0) * middle / top + 0.005
        h.slab(around(t, r + 0.02, middle), (0.14, 0.1, 0.36), "iron", 0.2, 0.05, t + math.pi / 2)
        if element == "fire":
            glow.slab(around(t, r + 0.068, middle), (0.09, 0.02, 0.3), "glow", 0.5, 0.1, t + math.pi / 2)
    # The crown steps out over the wall.
    ring(h, rng, 0.48, top - 0.13, 10, (0.2, 0.14), (0.25, 0.5), 0.5, shard)
    ring(h, rng, rim - 0.06, top + 0.01, 12, (0.24, 0.16), skip=shard)
    h.tube((0, 0, top - 0.1), (0, 0, top + 0.06), 0.52, 0.52, "wood", 0.3, 16)
    for i in range(5):
        c = -0.44 + i * 0.22
        h.slab((c, 0, top + 0.1), (0.21, 2 * math.sqrt(0.585 ** 2 - (abs(c) + 0.06) ** 2), 0.08), "wood", (0.5, 0.7, 0.55, 0.75, 0.6)[i], 0.06)

    rods = {2: 2, 3: 3, 4: 4}[level] if element == "storm" else 0
    rod_at = [i * math.tau / rods + behind for i in range(rods)]
    if element != "fire":   # low teeth; the rods stand on teeth of their own
        for t in [i * math.tau / 6 + math.pi / 6 for i in range(6)] if not rods else [t + math.tau / rods * k / (6 // rods if rods < 4 else 2) for t in rod_at for k in range(6 // rods if rods < 4 else 2)]:
            if apart(t, behind) >= wide + 0.12 * (wide > 0):
                h.slab(around(t, rim, top + 0.14), (0.24, 0.13, 0.16), "stone", rng.uniform(0.6, 0.85), 0.14, t + math.pi / 2)
    if element == "fire":
        count, most = [(5, 0.42), (6, 0.66), (8, 0.95)][level - 2]
        for i in range(count):
            t = (i + 0.5) * math.tau / count
            tall = most * (1 - 0.45 * apart(t, behind) / math.pi)   # lower in front, to see the mages
            a, b, c = around(t, rim, top + 0.04), around(t, rim + 0.09, top + 0.06 + tall * 0.45), around(t, rim + 0.04, top + 0.06 + tall)
            h.tube(a, b, 0.11, 0.09, "cinder", 0.5, 6)
            h.tube(b, c, 0.09, 0.004, "cinder", 0.8, 6)
        if level == 4:
            for i in range(4):   # it burns between the claws
                x, y, z = around(i * math.pi / 2, rim + 0.04, top + 0.08)
                flames.append([round(x, 3), round(z, 3), round(y, 3)])
    def spike(at, to, size, tint):
        mid = [a + (b - a) * 0.62 for a, b in zip(at, to)]
        h.tube(at, mid, size, size * 0.8, "ice", tint, 6)
        h.tube(mid, to, size * 0.8, 0.004, "ice", min(1, tint + 0.25), 6)
    if element == "ice":
        up, size = [(0.75, 0.19), (1.05, 0.24), (1.4, 0.3)][level - 2]
        spike(around(behind, 0.72, 0), around(behind, 0.94, top + up), size, 0.6)
        for side in (-1, 1) if level > 2 else ():   # smaller ones lean away from it
            spike(around(behind + side * 0.4, 0.72, 0), around(behind + side * 0.52, 0.98, top + up * 0.35), size * 0.62, 0.4)
    for t in rod_at:
        tall = [0.62, 0.78, 0.9][level - 2]
        h.tube(around(t, rim + 0.01, top + 0.2), around(t, rim + 0.01, top + tall), 0.03, 0.022, "iron", 0.5, 6)
        for k in range(3):
            z = top + tall * (0.5 + 0.13 * k)
            h.tube(around(t, rim + 0.01, z), around(t, rim + 0.01, z + 0.05), 0.055, 0.055, "copper", 0.5, 8)
        ball = [(-0.065, 0.03), (-0.035, 0.065), (0.025, 0.065), (0.065, 0.01)]
        for (z0, a), (z1, b) in zip(ball, ball[1:]):
            h.tube(around(t, rim + 0.01, top + tall + z0), around(t, rim + 0.01, top + tall + z1), a, b, "copper", 0.7, 8)
    return h, glow, {"deck": round(top + 0.14, 3), "flames": flames}

def block():
    """The Wall: big plain stones you build mazes from. It fills its ground, so a row reads as one wall."""
    rng = random.Random(150)
    h = Heap()
    for side in range(4):   # a foot like the keep's
        turn = side * math.pi / 2
        for c in (-0.61, 0.0, 0.61):
            h.slab((math.cos(turn) * c + math.sin(turn) * 0.84, math.sin(turn) * c - math.cos(turn) * 0.84, 0.09), (0.6, 0.22, 0.24), "stone", rng.uniform(0.15, 0.4), 0.2, turn)
    wall(h, rng, 0.9, 0.86, 0, 0.74, 0.25, widths=(0.4, 0.6), corners=(0.55, 0.32), chamfer=0.14)
    for i in range(3):   # broad slabs on top
        for k in range(3):
            h.slab((-0.6 + i * 0.6, -0.6 + k * 0.6, 0.78 + rng.uniform(-0.015, 0.015)), (0.588, 0.588, 0.14), "stone", rng.uniform(0.45, 0.8), 0.14)
    return h, Heap(), {"deck": 0.8, "flames": []}

def gate():
    """Where they come from: a broken gatehouse, two cells wide inside."""
    rng = random.Random(120)
    h, flames = Heap(), []
    for s in (-1, 1):
        x, z = s * 1.38, 0.0
        tall = 2.35 if s < 0 else 1.95
        while z < tall - 0.03:
            ch = min(rng.uniform(0.2, 0.3), tall - z)
            size = 0.70 - 0.12 * z / tall
            for k in (-1, 1):   # two stones per course, crosswise in turn
                if int(z * 4) % 2:
                    at, dim = (x + k * size / 4, 0), (size / 2 - 0.012, size, ch - 0.012)
                else:
                    at, dim = (x, k * size / 4), (size, size / 2 - 0.012, ch - 0.012)
                h.slab((at[0] + rng.uniform(-0.015, 0.015), at[1], z + ch / 2), dim, "stone", rng.uniform(0.05, 0.6), 0.1, rng.uniform(-0.04, 0.04))
            z += ch
        for i in range(5):
            t = i * math.tau / 5 + s
            h.slab((x + math.cos(t) * 0.45, math.sin(t) * 0.42, 0.1), (rng.uniform(0.25, 0.4), 0.3, rng.uniform(0.2, 0.34)), "stone", rng.uniform(0.1, 0.4), 0.2, t, rng.uniform(-0.2, 0.2))
        h.tube((x - s * 0.33, -0.34, 1.12), (x - s * 0.33, -0.50, 1.32), 0.025, 0.035, "wood", 0.3, 6)
        h.tube((x - s * 0.33, -0.48, 1.30), (x - s * 0.33, -0.48, 1.38), 0.055, 0.06, "iron", 0.4, 6)
        flames.append([x - s * 0.33, 1.4, -0.48])
    # The arch is long gone. A beam with chains and spikes replaces it.
    h.tube((-1.7, 0, 2.0), (1.75, 0.02, 1.88), 0.095, 0.085, "wood", 0.3, 8)
    for i in range(7):
        x = -0.95 + i * 0.32
        long = rng.uniform(0.18, 0.42)
        h.tube((x, 0, 1.93), (x + rng.uniform(-0.03, 0.03), 0, 1.93 - long), 0.014, 0.014, "iron", 0.5, 4)
        h.tube((x, 0, 1.95 - long), (x, 0, 1.75 - long), 0.05, 0.005, "iron", 0.7, 5)
    for s in (-1, 1):
        for k in range(3):
            h.tube((s * (1.2 + k * 0.17), 0, (2.35 if s < 0 else 1.95) - 0.02), (s * (1.12 + k * 0.24), 0.02, (2.35 if s < 0 else 1.95) + 0.34), 0.035, 0.004, "iron", 0.5, 5)
    return h, Heap(), {"deck": 0, "flames": flames}

def shrine():
    """What you defend: a ring of old stone that holds the crystal, with your banners and fires around it."""
    rng = random.Random(130)
    h, flames = Heap(), []
    boulders(h, rng, 0.93, 0.12, 0.2)
    drum(h, rng, 0.86, 0.84, 0, 0.2, 0.2, 0.05, 0.36)
    drum(h, rng, 0.62, 0.58, 0.2, 0.42, 0.22, 0.05, 0.32)
    for r, z, n in ((0.76, 0.2, 16), (0.50, 0.43, 11), (0.24, 0.43, 6)):
        for i in range(n):
            t = i * math.tau / n
            h.slab((math.cos(t) * r, math.sin(t) * r, z), (math.tau * r / n - 0.012, 0.25, 0.05), "stone", rng.uniform(0.4, 0.85), 0.14, t + math.pi / 2)
    for i in range(4):
        t = math.pi / 4 + i * math.pi / 2
        x, y = math.cos(t) * 0.78, math.sin(t) * 0.78
        for a in range(4):
            h.slab((x - math.cos(t) * 0.025 * a, y - math.sin(t) * 0.025 * a, 0.28 + a * 0.17), (0.2 - a * 0.012, 0.2 - a * 0.012, 0.16), "stone", rng.uniform(0.35, 0.8), 0.1, t + rng.uniform(-0.05, 0.05))
        x, y = x - math.cos(t) * 0.075, y - math.sin(t) * 0.075
        h.tube((x, y, 0.86), (x, y, 0.95), 0.05, 0.11, "iron", 0.5, 8)
        flames.append([x, 0.96, y])
    return h, Heap(), {"deck": 0.45, "flames": flames}

def main():
    path = f"{OUT}/towers.json"
    info = json.load(open(path)) if os.path.exists(path) else {}
    levels = [1, 2, 3]
    looks = {"block": [1], "keep": levels + ["4-pierce", "4-volley"], "cannon": levels, "mage": [1] + [f"{l}-{e}" for e in ("fire", "ice", "storm") for l in (2, 3, 4)]}
    for kind, make in (("block", block), ("keep", keep), ("cannon", cannon), ("mage", mage)):
        for look in looks[kind]:
            name = f"{kind}{look}"
            if ONLY and name not in ONLY:
                continue
            level, _, element = str(look).partition("-")
            h, glow, data = make() if kind == "block" else make(int(level), element) if element else make(int(level))
            style = {"fire": "calm burnt", "ice": "calm cold", "storm": "calm wet"}.get(element, "calm")
            build(name, h, glow, style, 512)
            info.setdefault(kind, {})[str(look)] = data
    info.pop("frost", None)
    if not ONLY or "torch" in ONLY:
        torch()
    for name, make in (("gate", gate), ("shrine", shrine)):
        if not ONLY or name in ONLY:
            h, glow, info[name] = make()
            build(name, h, glow)
    with open(path, "w") as f:
        json.dump(info, f, separators=(",", ":"))

main()

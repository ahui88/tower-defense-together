"""Builds the towers: the stone keep (Bolt), the gun bastion (Cannon) and the Mage's tower.

    pip install bpy          # Blender as a Python package
    python3 art/build_towers.py [out folder] [texture size] [which, like cannon1,mage3-ice]

Every stone is its own block, cut and laid by numbers, then dirt, moss, cracks and soft
shadow are baked into one picture per level. The game only loads the result. One Blender
unit is one cell of the field. All of it is our own design; nothing is taken from a film or game.
What moves (people, guns, the floating ice) comes from build_people.py.
"""
import json, math, os, random, sys
sys.path.insert(0, os.path.dirname(__file__))
from stonework import OUT, Heap, boulders, build, drum, wall

ONLY = sys.argv[3].split(",") if len(sys.argv) > 3 else None

def keep(level, path=None):
    """The Bolt. At level 4 it becomes a rune tower (pierce) or a spiked archers' fort (volley)."""
    rng = random.Random(40 + level + (10 if path == "volley" else 0))
    h = Heap()
    top = 2.0 if path == "volley" else [1.2, 1.55, 1.95, 2.3][level - 1]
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
        for side in ((0, 3) if level == 2 else () if path == "pierce" else (0, 1, 2, 3)):
            banner(side, wall_top + 0.02, 0.62 if level == 2 else 0.8, 0.3)
        # Iron bands hold the old walls together.
        for z in ((0.98,) if level == 2 else (0.92, 1.36)):
            half = 0.8 - 0.08 * (z - 0.1) / (top - 0.1) + 0.02
            for side in range(4):
                turn = side * math.pi / 2
                h.slab((math.sin(turn) * half, -math.cos(turn) * half, z), (half * 2 + 0.03, 0.03, 0.055), "iron", 0.4, 0.2, turn)
                for c in (-0.6, -0.2, 0.2, 0.6):
                    h.slab((math.cos(turn) * c + math.sin(turn) * (half + 0.02), math.sin(turn) * c - math.cos(turn) * (half + 0.02), z), (0.035, 0.03, 0.035), "iron", 0.8, 0.3, turn)
    if level >= 3 and path != "volley":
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
    if path == "pierce":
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
        # Iron thorns on the corners, the first sign that something else moved in.
        for x, y in ((-0.82, -0.82), (0.82, -0.82), (-0.82, 0.82)):
            h.tube((x, y, wall_top + 0.3), (x * 1.06, y * 1.06, wall_top + 0.62), 0.05, 0.035, "iron", 0.5, 6)
            h.tube((x * 1.06, y * 1.06, wall_top + 0.62), (x * 0.92, y * 0.92, wall_top + 0.98), 0.035, 0.004, "iron", 0.5, 6)
    if path == "volley":
        # Slanted timber shields over the walls, sharpened stakes below them, arrows by the barrel.
        for side in range(4):
            turn = side * math.pi / 2
            at = lambda c, o, z: (math.cos(turn) * c + math.sin(turn) * o, math.sin(turn) * c - math.cos(turn) * o, z)
            for i in range(9):
                c = -0.76 + i * 0.19
                if 3 <= i <= 5:
                    continue  # the banner hangs here
                tall = rng.uniform(0.40, 0.48)
                h.slab(at(c, 0.985, wall_top - 0.02 + tall / 2), (0.175, 0.045, tall), "wood", rng.uniform(0.25, 0.8), 0.08, turn, 0.18)
            for c in (-0.57, 0.57):
                h.slab(at(c, 1.0, wall_top + 0.10), (0.6, 0.03, 0.05), "iron", 0.4, 0.2, turn, 0.18)
            for c in (-0.72, -0.44, 0.44, 0.72):
                h.tube(at(c, 0.76, top - 0.52), at(c, 1.08, top - 0.24), 0.038, 0.034, "wood", 0.6, 6)
                h.tube(at(c, 1.08, top - 0.24), at(c, 1.16, top - 0.17), 0.034, 0.003, "wood", 0.9, 6)
        for x, y in ((0.62, 0.62), (-0.66, -0.66)):
            h.tube((x, y, wall_top + 0.08), (x, y, wall_top + 0.34), 0.10, 0.115, "wood", 0.35, 9)
            h.tube((x, y, wall_top + 0.26), (x, y, wall_top + 0.30), 0.119, 0.119, "iron", 0.5, 9)
            for i in range(9):
                t = i * 2.4
                d = 0.075 * math.sqrt(i / 9)
                px, py = x + math.cos(t) * d, y + math.sin(t) * d
                h.tube((px, py, wall_top + 0.3), (px + math.cos(t) * 0.05, py + math.sin(t) * 0.05, wall_top + 0.6 + rng.uniform(-0.04, 0.04)), 0.011, 0.011, "wood", 0.9, 4)
                h.tube((px + math.cos(t) * 0.035, py + math.sin(t) * 0.035, wall_top + 0.51), (px + math.cos(t) * 0.05, py + math.sin(t) * 0.05, wall_top + 0.6), 0.026, 0.026, "cloth", 0.5, 4)
    return h, glow, {"deck": wall_top + 0.215, "flames": flames}

def cannon(level):
    """A low round bastion, so it never looks like the keep: the gun is what you see."""
    rng = random.Random(70 + level)
    h, glow, flames = Heap(), Heap(), []
    top, r = [0.62, 0.82, 1.02][level - 1], 0.84
    boulders(h, rng, 0.86)
    doorway = lambda t, z: abs(t - math.pi * 1.5) < 0.2 and z < 0.46
    drum(h, rng, r, r - 0.05, 0.08, top, 0.15, 0.12 if level == 1 else 0.05, 0.3, gap=doorway)
    h.slab((0, -0.70, 0.24), (0.34, 0.06, 0.46), "wood", 0.25, 0.05)
    h.slab((0, -0.735, 0.3), (0.34, 0.02, 0.05), "iron", 0.4, 0.1)
    h.slab((0, -0.79, 0.52), (0.5, 0.2, 0.12), "stone", 0.7, 0.12)
    # A flared rim, and a low parapet the gun can shoot over in every direction.
    n = 18
    for i in range(n):
        t = i * math.tau / n + 0.05
        at = lambda d: (math.cos(t) * d, math.sin(t) * d)
        h.slab((*at(0.82), top + 0.04), (0.3, 0.2, 0.12), "stone", rng.uniform(0.3, 0.75), 0.1, t + math.pi / 2)
        if level == 1 and i in (3, 4, 11):
            continue  # fallen long ago
        if i % 2 == 0:
            h.slab((*at(0.83), top + 0.17), (0.25, 0.17, 0.15), "stone", rng.uniform(0.35, 0.8), 0.13, t + math.pi / 2, rng.uniform(-0.04, 0.04))
    # Planks, cut to a circle, and the iron-bound turntable the gun stands on.
    for i in range(8):
        c = -0.66 + i * 0.19
        h.slab((c, 0, top + 0.06), (0.18, 2 * math.sqrt(0.76 ** 2 - c * c), 0.05), "wood", rng.uniform(0.3, 0.7), 0.06)
    h.tube((0, 0, top + 0.08), (0, 0, top + 0.13), 0.5, 0.5, "iron", 0.4, 18)
    for i in range(5):
        c = -0.36 + i * 0.18
        h.slab((c, 0, top + 0.135), (0.17, 2 * math.sqrt(0.46 ** 2 - c * c), 0.03), "wood", rng.uniform(0.35, 0.8), 0.06)

    def barrel(x, y, z=0.0, size=1.0):
        rings = ((0, 0.085), (0.09, 0.105), (0.19, 0.105), (0.28, 0.085))
        for (a, ra), (b, rb) in zip(rings, rings[1:]):
            h.tube((x, y, z + a * size), (x, y, z + b * size), ra * size, rb * size, "wood", rng.uniform(0.3, 0.6), 9)
        for a in (0.05, 0.215):
            h.tube((x, y, z + a * size), (x, y, z + (a + 0.025) * size), 0.108 * size, 0.108 * size, "iron", 0.5, 9)
    def shot_pile(x, y):
        for a in range(3):
            t = a * math.tau / 3 + 0.4
            ball(x + math.cos(t) * 0.085, y + math.sin(t) * 0.085, 0.07, 0.075)
        ball(x, y, 0.19, 0.075)
    def ball(x, y, z, size):
        steps = [(-0.9, 0.44), (-0.5, 0.87), (0, 1.0), (0.5, 0.87), (0.9, 0.44)]
        for (a, ra), (b, rb) in zip(steps, steps[1:]):
            h.tube((x, y, z + a * size), (x, y, z + b * size), ra * size, rb * size, "iron", 0.5, 8)
    def brazier(x, y, z):
        h.tube((x, y, z), (x, y, z + 0.06), 0.05, 0.1, "iron", 0.5, 8)
        flames.append([x, z + 0.07, y])
    corner = lambda i, d: (math.cos(math.pi / 4 + i * math.pi / 2) * d, math.sin(math.pi / 4 + i * math.pi / 2) * d)
    # A round tower leaves the corners of its plot free. Powder and shot go there.
    if level == 1:
        x, y = corner(3, 1.17); barrel(x, y); barrel(x - 0.2, y - 0.05, 0, 0.85)
        x, y = corner(2, 1.17); shot_pile(x, y)
        for t in (0.5, 2.5):
            h.tube((math.cos(t) * 1.0, math.sin(t) * 1.0, 0), (math.cos(t) * 0.8, math.sin(t) * 0.8, top - 0.05), 0.045, 0.04, "wood", 0.3, 6)
        h.tube((0.3, -0.8, 0.42), (0.3, -0.93, 0.56), 0.018, 0.028, "wood", 0.3, 6)
        h.tube((0.3, -0.92, 0.54), (0.3, -0.92, 0.6), 0.04, 0.045, "iron", 0.4, 6)
        flames.append([0.3, 0.61, -0.92])
    else:
        # Heavy corner towers take the kick of the bigger gun.
        for i in range(4):
            x, y = corner(i, 1.08)
            tall = top + (0.02 if level == 2 else 0.2)
            z, turn = 0.0, math.pi / 4 + i * math.pi / 2
            while z < tall - 0.03:
                ch = min(rng.uniform(0.17, 0.24), tall - z)
                if tall - z - ch < 0.08: ch = tall - z
                s = 0.40 - 0.14 * z / tall
                h.slab((x, y, z + ch / 2), (s, s, ch - 0.012), "stone", rng.uniform(0.25, 0.75), 0.1, turn + rng.uniform(-0.04, 0.04))
                z += ch
            h.slab((x, y, tall + 0.03), (0.34, 0.34, 0.06), "stone", 0.7, 0.2, turn)
            if level == 2 and i % 2:
                brazier(x, y, tall + 0.05)
            elif level == 3:
                brazier(x, y, tall + 0.05)
                for k in range(3):  # iron thorns around the fire
                    a = turn + (k - 1) * 1.0
                    h.tube((x + math.cos(a) * 0.13, y + math.sin(a) * 0.13, tall + 0.03), (x + math.cos(a) * 0.17, y + math.sin(a) * 0.17, tall + 0.3), 0.026, 0.004, "iron", 0.5, 5)
        for z in ((0.62,) if level == 2 else (0.56, 0.86)):
            rr = r - 0.05 * z / top + 0.03
            h.tube((0, 0, z - 0.03), (0, 0, z + 0.03), rr, rr, "iron", 0.4, 22, cap=False)
        x, y = corner(3, 1.17)
    if level == 3:
        # A furnace burns inside: you see it through gratings between the corner towers.
        for i in (0, 1, 2):
            t = i * math.pi / 2
            at = lambda c, d, z: (math.cos(t) * d - math.sin(t) * c, math.sin(t) * d + math.cos(t) * c, z)
            for c in (-0.12, -0.04, 0.04, 0.12):
                glow.tube(at(c, 0.835, 0.27), at(c, 0.835, 0.47), 0.017, 0.017, "glow", 0.5, 4)
            for z in (0.23, 0.51):
                h.tube(at(-0.19, 0.85, z), at(0.19, 0.85, z), 0.03, 0.03, "iron", 0.5, 6)
    return h, glow, {"deck": round(top + 0.15, 3), "flames": flames}

def mage(level, element=None):
    """The Mage: slim and round, open at the top. Its element eats the tower from level to level.

    fire:  the stone blackens and cracks, embers glow inside; at last only a black crown and flames
    ice:   frost creeps up the walls; at last a huge shard has split the tower open
    storm: copper and iron rods; at last its top hangs in the air in pieces (see `debris`)
    """
    rng = random.Random(200 + level * 7 + {None: 0, "fire": 100, "ice": 200, "storm": 300}[element])
    h, glow, flames = Heap(), Heap(), []
    top = [1.25, 1.45, 1.65, 1.8][level - 1]
    r0, r1 = 0.52, 0.42
    around = lambda t, r, z: (math.cos(t) * r, math.sin(t) * r, z)
    radius = lambda z: r0 + (r1 - r0) * z / top
    boulders(h, rng, 0.68, 0.10, 0.22)
    door = lambda t, z: abs(t - math.pi * 1.5) < 0.32 and z < 0.52
    slit = lambda t, z: any(abs(t - a) < 0.17 for a in (0.55, 2.6, 4.71)) and 0.74 < z < 1.02
    torn = lambda t, z: False
    if element == "fire" and level == 4:
        torn = lambda t, z: z > top - 0.16 - 0.24 * (0.5 + 0.5 * math.sin(t * 3 + 1))
    if element == "ice" and level >= 3:
        wide = 0.16 if level == 3 else 0.42
        torn = lambda t, z: abs((t - 2.4 + math.pi) % math.tau - math.pi) < wide * (z / top) and z > 0.5
    if element == "storm" and level == 4:
        top -= 0.28
        torn = lambda t, z: z > top - 0.12 - 0.14 * (0.5 + 0.5 * math.sin(t * 4))
    drum(h, rng, r0, r1, 0.06, top, 0.145, 0.1 if level == 1 else 0.05, 0.25, gap=lambda t, z: door(t, z) or slit(t, z) or torn(t, z))
    h.slab((0, -0.42, 0.27), (0.26, 0.06, 0.5), "wood", 0.25, 0.05)
    h.slab((0, -0.50, 0.57), (0.40, 0.18, 0.11), "stone", 0.7, 0.12)
    # A ledge halfway, so the outline isn't a plain pipe.
    n = 14
    for i in range(n):
        t = i * math.tau / n
        if not torn(t, 0.66):
            h.slab(around(t, radius(0.66) - 0.02, 0.66), (math.tau * radius(0.66) / n + 0.03, 0.18, 0.06), "stone", rng.uniform(0.4, 0.75), 0.15, t + math.pi / 2)

    broken = level == 4 and element in ("fire", "storm")
    if not broken:
        # The platform reaches out over the wall and carries a low rim.
        for i in range(10):
            t = i * math.tau / 10 + 0.1
            h.slab(around(t, r1 + 0.04, top - 0.03), (0.09, 0.2, 0.13), "stone", rng.uniform(0.3, 0.6), 0.16, t + math.pi / 2)
        n = 14
        for i in range(n):
            t = i * math.tau / n
            if torn(t, top):
                continue
            h.slab(around(t, r1 + 0.09, top + 0.06), (0.27, 0.19, 0.1), "stone", rng.uniform(0.35, 0.8), 0.12, t + math.pi / 2)
            if i % 2 == 0:
                h.slab(around(t, r1 + 0.12, top + 0.17), (0.17, 0.12, 0.13), "stone", rng.uniform(0.3, 0.75), 0.14, t + math.pi / 2)
    h.tube((0, 0, top - 0.02), (0, 0, top + 0.05), r1 - 0.02, r1 - 0.02, "cinder" if element == "fire" and level > 2 else "wood", 0.5, 16)
    for i in range(5):
        c = -0.3 + i * 0.15
        h.slab((c, 0, top + 0.075), (0.14, 2 * math.sqrt(0.38 ** 2 - c * c), 0.035), "stone" if element else "wood", rng.uniform(0.4, 0.8), 0.06)

    def crack(t, z, steps, size=0.014, lean=0.0):
        """A crooked glowing line up the wall."""
        at = around(t, radius(z) + 0.012, z)
        for _ in range(steps):
            t2, z2 = t + rng.uniform(-0.16, 0.16) + lean, z + rng.uniform(0.07, 0.12)
            if z2 > top - 0.04:
                break
            to = around(t2, radius(z2) + 0.012, z2)
            glow.tube(at, to, size, size * 0.8, "glow", 0.5, 4)
            if rng.random() < 0.4:
                t3, z3 = t2 + rng.choice((-1, 1)) * rng.uniform(0.1, 0.18), z2 + rng.uniform(-0.02, 0.06)
                glow.tube(to, around(t3, radius(z3) + 0.012, z3), size * 0.7, size * 0.3, "glow", 0.5, 4)
            at, t, z = to, t2, z2
    def spike(at, to, size, mat, tint, sides=6):
        mid = [a + (b - a) * 0.62 for a, b in zip(at, to)]
        h.tube(at, mid, size, size * 0.78, mat, tint, sides, cap=False)
        h.tube(mid, to, size * 0.78, 0.004, mat, min(1, tint + 0.2), sides, cap=False)
    def bracket(t, z):
        """An iron arm with a fire bowl."""
        r = radius(z)
        h.tube(around(t, r - 0.02, z - 0.1), around(t, r + 0.17, z), 0.018, 0.02, "iron", 0.5, 5)
        h.tube(around(t, r + 0.17, z), around(t, r + 0.17, z + 0.07), 0.045, 0.085, "iron", 0.5, 8)
        x, y, zz = around(t, r + 0.17, z + 0.08)
        flames.append([x, zz, y])

    if element is None:
        bracket(-0.9, 0.86)
        # The apprentice reads by candle; a few books lie on the rim.
        for i, t in enumerate((0.9, 1.05)):
            h.slab(around(t, 0.30, top + 0.12 + i * 0.035), (0.13, 0.1, 0.035), "cloth", 0.4, 0.05, t + i * 0.4)
    if element == "fire":
        for t in ((-0.9, 2.2) if level == 2 else (-0.9, 0.6, 2.2, 3.8)):
            bracket(t, 0.90)
        for k in range([0, 3, 7, 11][level - 1]):
            crack(k * 2.4 + 0.3, rng.uniform(0.16, 0.4), 2 + level * 2, 0.012 + level * 0.002)
        if level >= 3:
            for i in range(7 if level == 3 else 11):   # a crown of black glass, bent inward like claws
                t = i * math.tau / (7 if level == 3 else 11) + 0.2
                tall = rng.uniform(0.26, 0.36) if level == 3 else rng.uniform(0.34, 0.66)
                a, b, c = around(t, r1 + 0.05, top - 0.12), around(t, r1 + 0.20, top + tall * 0.45), around(t, r1 + (0.10 if level == 3 else 0.04), top + tall)
                h.tube(a, b, 0.07, 0.055, "cinder", rng.uniform(0.2, 0.8), 5, cap=False)
                h.tube(b, c, 0.055, 0.004, "cinder", rng.uniform(0.4, 1), 5, cap=False)
            for i in range(5):
                t = i * 2.4 + 1
                spike(around(t, 0.62, 0.02), around(t, 0.82, rng.uniform(0.28, 0.42)), 0.07, "cinder", rng.uniform(0.2, 0.7), 5)
        if level == 4:
            for i in range(6):   # it burns between the claws
                x, y, z = around(i * math.tau / 6 + 0.45, r1 + 0.07, top + 0.04)
                flames.append([x, z, y])
            for i in range(12):
                t = i * math.tau / 12
                glow.tube(around(t, 0.35, top + 0.098), around(t + math.tau / 12, 0.35, top + 0.098), 0.012, 0.012, "glow", 0.5, 4)
    if element == "ice":
        for k in range([0, 7, 13, 18][level - 1]):
            t, z = k * 2.4, 0.1 + (k % 5) * [0, 0.08, 0.2, 0.26][level - 1]
            long = rng.uniform(0.18, 0.3) * (1 + 0.1 * level)
            r = radius(z)
            spike(around(t, r - 0.06, z), around(t + 0.05, r + long, z + long * rng.uniform(0.5, 1.3)), rng.uniform(0.05, 0.085), "ice", rng.uniform(0.2, 0.8))
        for i in range(12):
            t = i * math.tau / 12 + rng.uniform(-0.1, 0.1)
            if not torn(t, top):
                h.tube(around(t, r1 + 0.14, top + 0.02), around(t, r1 + 0.15, top - rng.uniform(0.1, 0.26)), 0.025, 0.003, "ice", rng.uniform(0.5, 1), 5, cap=False)
        if level == 3:
            for i in range(4):
                t = 2.4 + (i - 1.5) * 0.3
                spike(around(t, 0.30, top - 0.3), around(t, 0.52, top + rng.uniform(0.3, 0.6)), 0.085, "ice", rng.uniform(0.3, 0.8))
        if level == 4:
            # The great shard grew up from below and pushed the wall apart. It leans over the mage's shoulder.
            spike(around(2.4, 0.30, 0.1), around(2.4, 0.50, top + 1.15), 0.25, "ice", 0.55)
            for dt, size, up in ((-0.45, 0.14, 0.72), (0.42, 0.15, 0.86), (-0.8, 0.10, 0.35), (0.8, 0.10, 0.42)):
                spike(around(2.4 + dt, 0.34, 0.5), around(2.4 + dt * 1.15, 0.66, top + up), size, "ice", rng.uniform(0.35, 0.8))
            for k in range(4):
                crack(k * 1.5 - 1.2, 0.2, 7, 0.011)
    if element == "storm":
        for z in ([1.18] if level == 2 else [0.88, 1.24] if level == 3 else [0.88, 1.2]):
            r = radius(z) + 0.015
            h.tube((0, 0, z - 0.03), (0, 0, z + 0.03), r + 0.01, r + 0.008, "copper", 0.5, 18, cap=False)
        rods = [0, 2, 3, 4][level - 1]
        for i in range(rods):
            t = i * math.tau / rods + (2.5 if level == 2 else 0.6)
            foot, r = around(t, r1 + (0.13 if level < 4 else 0.16), top - 0.45), r1 + (0.17 if level < 4 else 0.24)
            tall = [0, 0.62, 0.78, 0.72][level - 1]
            tip = around(t, r, top + tall)
            h.tube(foot, tip, 0.022, 0.014, "iron", 0.5, 6)
            for k in range(5):   # a coil around the upper half
                z = top + tall * (0.35 + 0.11 * k)
                x, y, _ = around(t, r - 0.01, 0)
                h.tube((x, y, z), (x, y, z + 0.028), 0.042, 0.042, "copper", 0.5, 7)
            ball = [(-0.045, 0.02), (-0.025, 0.045), (0.012, 0.045), (0.045, 0.006)]
            for (z0, a), (z1, b) in zip(ball, ball[1:]):
                h.tube((tip[0], tip[1], tip[2] + z0), (tip[0], tip[1], tip[2] + z1), a, b, "copper", 0.7, 8)
            h.tube(around(t, r1 - 0.02, top - 0.2), around(t, r1 + 0.15, top - 0.2), 0.016, 0.016, "iron", 0.5, 5)
        for k in range([0, 0, 3, 6][level - 1]):
            crack(k * 2.4 + 0.8, 0.2, 5 + level, 0.011)
    return h, glow, {"deck": round(top + 0.09, 3), "flames": flames}

def block(level):
    """The Wall: rough old masonry you build mazes from. It fills its ground, so a row reads as one wall."""
    rng = random.Random(150)
    h = Heap()
    for side in range(4):   # a few fallen stones at its foot
        turn = side * math.pi / 2
        for c in (-0.55, 0.15, 0.6):
            u = c + rng.uniform(-0.12, 0.12)
            x, y = math.cos(turn) * u + math.sin(turn) * 0.86, math.sin(turn) * u - math.cos(turn) * 0.86
            h.slab((x, y, 0.06), (rng.uniform(0.2, 0.34), 0.2, rng.uniform(0.14, 0.24)), "stone", rng.uniform(0.1, 0.4), 0.2, turn + rng.uniform(-0.3, 0.3), rng.uniform(-0.2, 0.2))
    wall(h, rng, 0.9, 0.86, 0, 0.78, 0.21, (), 0.16)
    # The top: broad slabs, uneven, a few of them sunk or gone.
    for i in range(4):
        for k in range(4):
            sunk = 0.09 if (i, k) in ((2, 1), (0, 3)) else 0   # two have sunk in, and weeds grow there
            x, y = -0.645 + i * 0.43 + rng.uniform(-0.02, 0.02), -0.645 + k * 0.43 + rng.uniform(-0.02, 0.02)
            h.slab((x, y, 0.79 - sunk + rng.uniform(-0.035, 0.035)), (rng.uniform(0.41, 0.45), rng.uniform(0.41, 0.45), 0.13), "stone", rng.uniform(0.3, 0.8), 0.14, rng.uniform(-0.06, 0.06), rng.uniform(-0.05, 0.05))
    for x, y in ((0.62, 0.6), (-0.6, -0.64), (-0.2, 0.66)):   # what is left of a parapet
        h.slab((x, y, 0.93), (rng.uniform(0.26, 0.38), 0.24, rng.uniform(0.16, 0.26)), "stone", rng.uniform(0.3, 0.7), 0.16, rng.uniform(-0.2, 0.2), rng.uniform(-0.08, 0.08))
    return h, Heap(), {"deck": 0.8, "flames": []}

def debris():
    """Pieces of the storm tower's top. The game lets them hang in the air and turn."""
    rng = random.Random(77)
    h = Heap()
    for i in range(9):
        t = i * math.tau / 9 + rng.uniform(-0.12, 0.12)
        r, z = rng.uniform(0.50, 0.66), [0.0, 0.17, 0.32][i % 3] + rng.uniform(-0.04, 0.04)
        h.slab((math.cos(t) * r, math.sin(t) * r, z), (rng.uniform(0.15, 0.26), rng.uniform(0.12, 0.17), rng.uniform(0.09, 0.15)), "stone", rng.uniform(0.3, 0.8), 0.14, t + math.pi / 2 + rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4))
    return h, Heap(), {}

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
            h, glow, data = make(int(level), element) if element else make(int(level))
            build(name, h, glow, {"fire": "burnt", "ice": "cold"}.get(element), {"mage": 768, "block": 512}.get(kind))
            info.setdefault(kind, {})[str(look)] = data
    info.pop("frost", None)
    if not ONLY or "debris" in ONLY:
        h, glow, _ = debris()
        build("debris", h, glow, None, 256)
    for name, make in (("gate", gate), ("shrine", shrine)):
        if not ONLY or name in ONLY:
            h, glow, info[name] = make()
            build(name, h, glow)
    with open(path, "w") as f:
        json.dump(info, f, separators=(",", ":"))

main()

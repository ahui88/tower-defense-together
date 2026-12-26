"""Builds the enemies: a warband in bone masks, each kind with a walk of eight pictures.

    python3 art/build_enemies.py [out folder]

  walker: a hunched raider with a round shield and a hooked blade
  runner: a starved hound with a ridge of spines
  brute:  a troll whose back has grown over with stone, dragging a club
  flyer:  a starved carrion bird with torn wings and a hooked bone mask
  boss:   the Warlord, a great dark troll with an antler crown, iron plates and torn banners

Eight small meshes per kind, shown one after another, need no skeleton and can be drawn by
the hundred. The game picks the picture by how far the creature has walked, so its feet
don't slide. Measured in meters, facing +y; the game scales them. Our own designs.
"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(__file__))
from figures import Body, V, bend, oval, save

STEPS = 8
BONE, EYE, IRON, RUST = (0.56, 0.50, 0.38), (2.0, 0.62, 0.10), (0.15, 0.145, 0.15), (0.26, 0.12, 0.055)

def stride(p, long, high):
    """Where a foot is in its step, p from 0 to 1: it pushes back along the ground, then swings forward."""
    p %= 1
    if p < 0.55:
        return long * (0.5 - p / 0.55), 0.0
    q = (p - 0.55) / 0.45
    return long * (-0.5 + q), math.sin(q * math.pi) * high

def mask(b, at, size, tilt=0.0, tusks=False, long=1.0):
    """A carved bone face with burning eyes: what all of them share."""
    turn = lambda x, y, z: V(at) + V((x * size, (y * math.cos(tilt) - z * math.sin(tilt)) * size, (y * math.sin(tilt) + z * math.cos(tilt)) * size))
    rows = [(0.62, 0.55, 0.30), (0.34, 0.80, 0.62), (0.02, 0.74, 0.80), (-0.42 * long, 0.48, 0.92), (-0.86 * long, 0.22, 0.86)]
    b.loft([[turn(math.cos(t) * w, math.sin(t) * d, z) for t in [math.pi * (0.02 + 0.96 * i / 6) for i in range(7)]] for z, w, d in rows], BONE, close=False, cap=(False, False))
    for s in (1, -1):
        b.ball(turn(0.33 * s, 0.73, 0.12), 0.17 * size, EYE, (1.25, 0.6, 0.75), 6, 4)
        b.limb([turn(0.08 * s, 0.86, 0.30), turn(0.62 * s, 0.62, 0.44)], [0.07 * size, 0.05 * size], BONE, 4)
        if tusks:
            b.limb([turn(0.36 * s, 0.80, -0.55), turn(0.60 * s, 1.20, -0.42), turn(0.62 * s, 1.35, 0.05)], [0.15 * size, 0.11 * size, 0.01], (0.62, 0.56, 0.42), 5)

def raider(p):
    b = Body()
    skin, hide, rag, leather = (0.40, 0.385, 0.33), (0.30, 0.085, 0.05), (0.38, 0.075, 0.04), (0.10, 0.07, 0.05)
    sway = math.sin(p * math.tau)
    bob = 0.035 * math.cos(p * 2 * math.tau)
    hip = 0.82 + bob
    for s, phase in ((1, p), (-1, p + 0.5)):
        y, z = stride(phase, 0.72, 0.2)
        ankle, top = V((0.15 * s, y - 0.02, 0.1 + z)), V((0.11 * s, 0, hip))
        knee = bend(top, ankle, 0.42, 0.42, (0.15 * s, 1, 0))
        b.limb([top, knee], [0.12, 0.085], hide)
        b.limb([knee, ankle], [0.08, 0.06], skin)
        b.limb([knee.lerp(ankle, 0.35), ankle], [0.092, 0.08], leather)   # wrapped shins
        b.ball(ankle + V((0, 0.07, -0.04)), 0.115, leather, (0.75, 1.35, 0.5), 7, 4)
    # Hunched: the spine leans well forward.
    spine = [V((0, -0.02, hip - 0.12)), V((0, 0.0, hip + 0.08)), V((0.02 * sway, 0.12, hip + 0.32)), V((0.03 * sway, 0.25, hip + 0.50)), V((0.03 * sway, 0.36, hip + 0.56))]
    b.loft([[c + V((math.cos(t) * w, math.sin(t) * d, -math.sin(t) * k)) for t in [i * math.tau / 10 for i in range(10)]] for c, w, d, k in zip(spine, (0.19, 0.18, 0.235, 0.22, 0.1), (0.15, 0.14, 0.16, 0.14, 0.09), (0, 0.02, 0.08, 0.1, 0.07))], hide)
    b.loft([[V((math.cos(t) * r, math.sin(t) * r * 0.82 + drag, z + (0.05 * math.sin(i * 2.6) if z < hip - 0.2 else 0))) for i, t in enumerate([j * math.tau / 12 for j in range(12)])] for z, r, drag in ((hip + 0.08, 0.195, 0), (hip - 0.1, 0.23, -0.01), (hip - 0.36, 0.27, -0.05))], rag, cap=(False, False))
    b.loft([oval(0, 0, hip + 0.03, 0.205, 0.165), oval(0, 0.005, hip + 0.10, 0.2, 0.16)], leather, cap=(False, False))
    head = spine[-1] + V((0, 0.12, 0.12))
    b.limb([spine[3], head], [0.1, 0.07], skin)
    b.ball(head, 0.125, skin, (0.9, 1, 1.1))
    mask(b, head + V((0, 0.05, 0.01)), 0.205, 0.42)
    # A dented iron cap with one horn left; the other is a stump.
    b.loft([[head + V((math.cos(t) * r, math.sin(t) * r * 1.0 - 0.05, z)) for t in [i * math.tau / 9 for i in range(9)]] for z, r in ((0.06, 0.155), (0.11, 0.145), (0.18, 0.095), (0.21, 0.02))], RUST)
    b.limb([head + V((0.13, -0.02, 0.09)), head + V((0.27, -0.03, 0.17)), head + V((0.29, 0.01, 0.34))], [0.045, 0.035, 0.006], BONE, 6)
    b.limb([head + V((-0.13, -0.02, 0.09)), head + V((-0.21, -0.03, 0.13))], [0.045, 0.036], BONE, 6)
    # A fur collar.
    for i in range(9):
        t = i * math.tau / 9
        root = spine[3] + V((math.cos(t) * 0.2, math.sin(t) * 0.12 - 0.02, 0.02))
        b.limb([root, root + V((math.cos(t) * 0.12, math.sin(t) * 0.1 - 0.07, -0.08))], [0.075, 0.01], leather, 5)
    swing = 0.12 * sway
    # Shield on the left, blade on the right.
    for s, hand, toward in ((-1, V((-0.34, 0.46 - swing, hip + 0.16)), (-1, -0.4, -0.3)), (1, V((0.40, 0.36 + swing, hip + 0.10)), (1, -0.6, -0.2))):
        shoulder = spine[3] + V((0.21 * s, -0.02, -0.01))
        elbow = bend(shoulder, hand, 0.3, 0.3, toward)
        b.limb([shoulder, elbow], [0.09, 0.066], skin)
        b.limb([elbow, hand], [0.068, 0.05], leather)
        b.ball(hand, 0.06, skin, sides=6, rows=4)
        b.ball(shoulder + V((0.03 * s, 0, 0.03)), 0.115, IRON if s > 0 else hide, (1, 1.05, 0.75), 8, 4)
    c = V((-0.40, 0.55 - swing, hip + 0.12))
    face = V((-0.45, 0.86, 0.12)).normalized()
    side = face.cross(V((0, 0, 1))).normalized()
    up = side.cross(face)
    disc = lambda r, out: [c + face * out + (side * math.cos(t) + up * math.sin(t)) * r for t in [i * math.tau / 12 for i in range(12)]]
    b.loft([disc(0.28, -0.015), disc(0.29, 0.02), disc(0.24, 0.035)], (0.25, 0.155, 0.085))
    b.loft([disc(0.29, 0.0), disc(0.305, 0.022), disc(0.265, 0.04)], RUST, cap=(False, False))
    b.ball(c + face * 0.045, 0.075, IRON, sides=7, rows=4)
    hand = V((0.40, 0.36 + swing, hip + 0.10))
    point = V((0.12, 0.55, 0.62)).normalized()
    b.limb([hand - point * 0.12, hand + point * 0.14], [0.026, 0.026], leather, 5)
    across = V((0, -point.z, point.y)).normalized()
    outline = [(0.12, -0.035), (0.42, -0.055), (0.62, -0.17), (0.60, 0.03), (0.46, 0.075), (0.12, 0.045)]
    b.loft([[hand + point * a + across * w + V((d, 0, 0)) for a, w in outline] for d in (-0.012, 0.012)], (0.36, 0.35, 0.35))
    return b

def hound(p):
    b = Body()
    fur, dark, belly = (0.46, 0.42, 0.34), (0.10, 0.075, 0.06), (0.30, 0.22, 0.17)
    flex = math.sin(p * math.tau)              # the back folds and stretches in a gallop
    lift = 0.07 * math.sin(p * math.tau + 0.6)
    chest, rump = V((0, 0.30 + 0.05 * flex, 0.86 + lift)), V((0, -0.36 - 0.05 * flex, 0.80 - lift * 0.6))
    mid = (chest + rump) / 2 + V((0, 0, 0.05 - 0.05 * flex))
    spine = [rump + V((0, -0.12, 0)), rump, rump.lerp(mid, 0.6), mid.lerp(chest, 0.4), chest, chest + V((0, 0.13, 0.10)), chest + V((0, 0.22, 0.24))]
    b.loft([[c + V((math.cos(t) * w, 0, math.sin(t) * h - drop)) for t in [i * math.tau / 9 for i in range(9)]] for c, w, h, drop in zip(spine, (0.05, 0.135, 0.105, 0.14, 0.165, 0.12, 0.09), (0.06, 0.155, 0.125, 0.19, 0.215, 0.15, 0.11), (0, 0, 0, 0.04, 0.05, 0.02, 0))], fur)
    for y in (0.05, 0.14, 0.23):   # you can count its ribs
        c = mid.lerp(chest, 0.35 + y * 1.6)
        for s in (1, -1):
            b.limb([c + V((0.10 * s, 0, 0.10)), c + V((0.168 * s, 0.01, -0.05)), c + V((0.09 * s, 0.03, -0.20))], [0.014, 0.022, 0.012], belly, 4)
    for i in range(8):
        t = i / 7
        k = t * 5
        a = spine[int(min(4, k)) + 1].lerp(spine[min(6, int(min(4, k)) + 2)], k - int(min(4, k)))
        tall = 0.05 + 0.07 * t
        b.limb([a + V((0, 0, 0.09)), a + V((0, -0.10, 0.10 + tall))], [0.042, 0.004], dark, 4)
    for i in range(14):   # a ragged mane on neck and shoulders
        t = i / 13
        root = spine[4].lerp(spine[6], (t * 3) % 1) + V((0.13 * math.sin(i * 2.4), 0, 0.10 + 0.05 * math.cos(i * 2.4)))
        b.limb([root, root + V((0.10 * math.sin(i * 2.4), -0.17, 0.07 + 0.04 * math.sin(i * 1.3)))], [0.075, 0.006], dark if i % 3 else RUST, 5)
    # Front legs almost together, then the back legs.
    for s, y0, phase, hind in ((1, 0.28, 0.0, False), (-1, 0.28, 0.12, False), (1, -0.36, 0.5, True), (-1, -0.36, 0.62, True)):
        y, z = stride(p + phase, 0.78, 0.24)
        root = (rump if hind else chest) + V((0.11 * s, 0, -0.03))
        paw = V((0.12 * s, y0 + y, 0.045 + z))
        if hind:
            hock = paw + V((0, -0.15, 0.29))
            knee = bend(root, hock, 0.32, 0.29, (0, 1, 0.2))
            b.limb([root, knee, hock, paw], [0.125, 0.085, 0.045, 0.042], fur, 6)
        else:
            knee = bend(root, paw, 0.44, 0.41, (0, -1, 0))
            b.limb([root, knee, paw], [0.10, 0.058, 0.042], fur, 6)
        b.ball(paw + V((0, 0.04, -0.01)), 0.055, dark, (0.85, 1.4, 0.65), 6, 4)
    neck = spine[-1]
    head = neck + V((0, 0.13, 0.05 - 0.04 * flex))
    b.limb([neck, head], [0.105, 0.09], fur)
    b.ball(head, 0.115, fur, (0.95, 1.1, 0.95))
    # A long skull mask: a muzzle with teeth below.
    for z, y1, r0, r1, color in ((0.015, 0.30, 0.125, 0.06, BONE), (-0.075, 0.25, 0.08, 0.04, dark)):
        b.loft([[head + V((math.cos(t) * r * 0.9, y, z + math.sin(t) * r * 0.75 - y * 0.18)) for t in [i * math.tau / 8 for i in range(8)]] for y, r in ((0.0, r0), (0.11, r0 * 0.92), (0.17, (r0 + r1) * 0.45), (y1, r1))], color)
    for s in (1, -1):
        b.ball(head + V((0.078 * s, 0.115, 0.045)), 0.032, EYE, sides=6, rows=4)
        b.limb([head + V((0.07 * s, -0.03, 0.07)), head + V((0.12 * s, -0.14, 0.23))], [0.045, 0.006], dark, 5)
        for y in (0.19, 0.27):
            b.limb([head + V((0.04 * s, y, -0.02 - y * 0.18)), head + V((0.042 * s, y, -0.09 - y * 0.18))], [0.015, 0.002], (0.7, 0.66, 0.55), 4)
    wag = 0.05 * math.cos(p * math.tau)
    b.limb([rump + V((0, -0.1, 0.03)), rump + V((wag, -0.26, -0.02)), rump + V((wag * 2, -0.40, -0.18))], [0.05, 0.045, 0.01], dark, 5)
    return b

def troll(p, lord=False):
    b = Body()
    hide, stone, moss, belt = (0.235, 0.225, 0.185), (0.30, 0.285, 0.255), (0.12, 0.16, 0.055), (0.13, 0.085, 0.05)
    if lord:
        hide, stone, moss = (0.17, 0.105, 0.085), (0.10, 0.095, 0.10), (0.15, 0.14, 0.145)
    sway = math.sin(p * math.tau)
    hip = 1.02 + 0.05 * math.cos(p * 2 * math.tau)
    lean = 0.06 * sway
    for s, phase in ((1, p), (-1, p + 0.5)):
        y, z = stride(phase, 0.80, 0.2)
        ankle, top = V((0.31 * s, y, 0.14 + z)), V((0.23 * s, 0, hip))
        knee = bend(top, ankle, 0.50, 0.50, (0.35 * s, 1, 0))
        b.limb([top, knee, ankle], [0.27, 0.205, 0.17], hide, 9)
        b.ball(ankle + V((0, 0.10, -0.03)), 0.21, hide, (0.9, 1.3, 0.55), 8, 4)
        for x in (-0.09, 0.0, 0.09):
            b.ball(ankle + V((x, 0.33, -0.08)), 0.055, stone, sides=5, rows=4)
    spine = [V((0, -0.02, hip - 0.22)), V((0, 0.02, hip + 0.05)), V((lean * 0.5, 0.10, hip + 0.42)), V((lean, 0.26, hip + 0.82)), V((lean, 0.42, hip + 1.02))]
    b.loft([[c + V((math.cos(t) * w, math.sin(t) * d, -math.sin(t) * k)) for t in [i * math.tau / 12 for i in range(12)]] for c, w, d, k in zip(spine, (0.36, 0.43, 0.52, 0.56, 0.2), (0.30, 0.38, 0.40, 0.33, 0.2), (0, 0, 0.08, 0.16, 0.12))], hide)
    # Loincloth and a chain belt.
    b.loft([oval(0, 0, hip - 0.02, 0.42, 0.37, 12), oval(0, 0, hip + 0.08, 0.445, 0.395, 12)], belt, cap=(False, False))
    for y, d in ((0.40, 1), (-0.37, -1)):
        b.loft([[V((x, y + d * 0.02 - 0.1 * (0.0 if k == 0 else 0.4 * k), hip + 0.04 - 0.28 * k + 0.05 * math.sin(x * 14) * k)) for x in (-0.2, -0.07, 0.07, 0.2)] for k in (0, 1, 2)], RUST, close=False, cap=(False, False))
    # Boulders have grown out of its back and shoulders.
    rng = random.Random(5)
    for x, y, z, r in ((0, -0.18, 0.62, 0.30), (0.30, -0.06, 0.82, 0.27), (-0.32, -0.05, 0.80, 0.29), (0.02, -0.02, 1.00, 0.25), (0.20, -0.20, 0.38, 0.21), (-0.22, -0.20, 0.40, 0.23), (0.56, 0.16, 0.90, 0.24), (-0.57, 0.16, 0.90, 0.24)):
        at = V((x + lean, y, hip + z))
        rings = []
        for h, w in ((-0.75, 0.5), (-0.25, 1.0), (0.35, 0.88), (0.85, 0.36)):
            rings.append([at + V((math.cos(t) * r * w * rng.uniform(0.82, 1.15), math.sin(t) * r * w * rng.uniform(0.82, 1.15), h * r * rng.uniform(0.85, 1.15))) for t in [i * math.tau / 6 + 0.3 for i in range(6)]])
        b.loft(rings[:3], stone, cap=(True, False))
        b.loft(rings[2:], moss if r > 0.24 else stone, cap=(False, True))
    head = spine[-1] + V((0, 0.17, 0.05))
    b.limb([spine[3], head], [0.25, 0.17], hide, 8)
    b.ball(head, 0.215, hide, (0.95, 1, 1))
    mask(b, head + V((0, 0.06, 0.02)), 0.30, 0.22, tusks=True, long=0.8)
    if lord:
        # A crown of antlers and iron, and two torn banners on its back.
        b.limb([head + V((-0.24, -0.02, 0.10)), head + V((0, 0.13, 0.17)), head + V((0.24, -0.02, 0.10))], [0.05, 0.06, 0.05], IRON, 6)
        for s in (1, -1):
            beam = [head + V((0.16 * s, -0.04, 0.14)), head + V((0.42 * s, -0.10, 0.36)), head + V((0.62 * s, -0.02, 0.66)), head + V((0.56 * s, 0.10, 0.98))]
            b.limb(beam, [0.075, 0.062, 0.045, 0.008], BONE, 7)
            for k, tip in ((1, (0.30, 0.16, 0.28)), (2, (0.26, 0.10, 0.22)), (1, (0.10, 0.22, 0.36))):
                b.limb([beam[k], beam[k] + V((tip[0] * s, tip[1], tip[2]))], [0.045, 0.006], BONE, 5)
            foot = spine[3] + V((0.26 * s, -0.36, -0.30))
            top = foot + V((0.20 * s + 0.05 * sway, -0.22, 1.75))
            b.limb([foot, top], [0.04, 0.03], (0.16, 0.10, 0.06), 6)
            b.limb([top + V((-0.05 * s, 0, -0.10)), top + V((0.52 * s, -0.03, -0.12))], [0.022, 0.018], (0.16, 0.10, 0.06), 5)
            b.loft([[top + V(((0.02 + 0.47 * u) * s, -0.05 * k * (1 + 0.5 * math.sin(p * math.tau + u * 4)), -0.13 - 0.27 * k * (1 + (0.35 * math.sin(u * 17 + s) if k == 3 else 0)))) + V((0, d, 0)) for u, d in [(i / 5, 0.012) for i in range(6)] + [(1 - i / 5, -0.012) for i in range(6)]] for k in range(4)], (0.36, 0.035, 0.02))
            # Iron plates over the shoulders, with spikes.
            for k in range(3):
                b.ball(spine[3] + V(((0.50 + 0.07 * k) * s, 0.0, 0.16 - 0.12 * k)), 0.31 - 0.03 * k, IRON, (1, 1.05, 0.5), 9, 4)
            for k in range(3):
                root = spine[3] + V(((0.42 + 0.12 * k) * s, 0.02, 0.27 - 0.05 * k))
                b.limb([root, root + V((0.10 * s * k, 0, 0.26))], [0.05, 0.004], BONE, 5)
    # Long arms: one swings free, one drags a tree with iron driven through it.
    swing = 0.26 * sway
    for s, hand in ((-1, V((-0.72, 0.36 + swing, hip - 0.22))), (1, V((0.76, 0.30 - swing * 0.5, hip - 0.10)))):
        shoulder = spine[3] + V((0.50 * s, 0, 0.0))
        elbow = bend(shoulder, hand, 0.58, 0.58, (0.8 * s, -0.7, 0))
        b.limb([shoulder, elbow, hand], [0.23, 0.155, 0.13], hide, 9)
        b.limb([elbow.lerp(hand, 0.45), elbow.lerp(hand, 0.85)], [0.165, 0.155], IRON, 9)
        b.ball(hand, 0.165, hide, (0.9, 1, 1.1), 7, 5)
    hand = V((0.76, 0.30 - swing * 0.5, hip - 0.10))
    point = V((0.10, 0.80, 0.42)).normalized()
    b.limb([hand - point * 0.3, hand + point * 0.3, hand + point * 0.85, hand + point * 1.05], [0.065, 0.085, 0.165, 0.13], (0.21, 0.135, 0.08), 8)
    for d in (0.55, 0.86):
        b.limb([hand + point * (d - 0.035), hand + point * (d + 0.035)], [0.15 + d * 0.03, 0.15 + d * 0.03], IRON, 8)
    out = point.orthogonal().normalized()
    across = point.cross(out)
    for i in range(6):
        t = i * math.tau / 6
        root = hand + point * (0.70 if i % 2 else 0.95)
        way = out * math.cos(t) + across * math.sin(t)
        b.limb([root + way * 0.10, root + way * 0.29], [0.035, 0.004], IRON, 4)
    return b

def carrion(p):
    """A starved bird of prey as big as a raider, on torn wings, with a hooked bone mask."""
    b = Body()
    fur, dark, skin, web = (0.20, 0.17, 0.16), (0.075, 0.06, 0.065), (0.34, 0.24, 0.19), (0.13, 0.055, 0.05)
    beat = math.sin(p * math.tau)
    late = math.sin(p * math.tau - 0.9)   # the tips follow the arm
    up = -0.07 * beat
    spine = [V((0, y, 0.9 + up + z)) for y, z in ((-0.42, 0.02), (-0.25, 0.03), (-0.02, 0.05), (0.20, 0.06), (0.36, 0.10), (0.50, 0.15))]
    b.loft([[c + V((math.cos(t) * w, 0, math.sin(t) * h)) for t in [i * math.tau / 9 for i in range(9)]] for c, w, h in zip(spine, (0.05, 0.13, 0.17, 0.20, 0.13, 0.085), (0.05, 0.12, 0.17, 0.20, 0.13, 0.09))], fur)
    for i in range(12):   # a ruff of quills
        t = math.pi * (i / 11)
        root = spine[4] + V((math.cos(t) * 0.12, 0, math.sin(t) * 0.12))
        b.limb([root, root + V((math.cos(t) * 0.12, -0.20, math.sin(t) * 0.13 + 0.03))], [0.05, 0.004], dark if i % 2 else RUST, 4)
    head = spine[5] + V((0, 0.10, 0.05))
    b.ball(head, 0.105, fur, (0.95, 1.1, 1))
    # The mask: a long hooked beak of bone.
    b.loft([[head + V((math.cos(t) * r, y, z + math.sin(t) * r * 0.9)) for t in [i * math.tau / 8 for i in range(8)]] for y, z, r in ((0.0, 0.01, 0.12), (0.10, 0.0, 0.10), (0.24, -0.02, 0.055), (0.36, -0.07, 0.03), (0.40, -0.15, 0.006))], BONE)
    for s in (1, -1):
        b.ball(head + V((0.085 * s, 0.085, 0.04)), 0.032, EYE, sides=6, rows=4)
        b.limb([head + V((0.07 * s, -0.02, 0.08)), head + V((0.13 * s, -0.17, 0.20))], [0.04, 0.005], BONE, 5)
        # Wings: arm, forearm and three long fingers with torn skin between them.
        shoulder = spine[3] + V((0.15 * s, 0.02, 0.09))
        elbow = shoulder + V((0.42 * s, 0.10, 0.36 * beat + 0.06))
        wrist = elbow + V((0.46 * s, 0.08, 0.30 * beat + 0.16 * late))
        b.limb([shoulder, elbow, wrist], [0.075, 0.05, 0.034], skin, 6)
        tips = [wrist + V((0.62 * s, 0.02, 0.34 * late)), wrist + V((0.46 * s, -0.36, 0.26 * late)), wrist + V((0.14 * s, -0.58, 0.14 * late))]
        for tip in tips:
            b.limb([wrist, wrist.lerp(tip, 0.55) + V((0, 0, 0.03)), tip], [0.026, 0.017, 0.004], skin, 4)
        flank = spine[1] + V((0.10 * s, 0, 0.02))
        edge = [wrist, tips[0], tips[1], tips[2], elbow + V((-0.02 * s, -0.46, -0.02)), flank]
        hold = [wrist, wrist, wrist, wrist, elbow, shoulder]
        for i in range(1, len(edge) - 1):
            a, c = edge[i], edge[i + 1]
            sag = a.lerp(c, 0.5).lerp(hold[i], 0.30)   # the skin is torn back between two fingers
            for tri in ((hold[i], a, sag), (hold[i], sag, hold[i + 1]), (hold[i + 1], sag, c)):
                if (tri[0] - tri[1]).length < 1e-4 or (tri[1] - tri[2]).length < 1e-4 or (tri[2] - tri[0]).length < 1e-4:
                    continue
                b.loft([[q + V((0, 0, d)) for q in tri] for d in (0.007, -0.007)], web)
        # Talons, tucked under and swinging.
        hip = spine[1] + V((0.08 * s, 0.03, -0.08))
        foot = hip + V((0.02 * s, -0.10 - 0.04 * beat, -0.24))
        b.limb([hip, foot], [0.06, 0.03], skin, 5)
        for a in (-0.5, 0, 0.5):
            b.limb([foot, foot + V((math.sin(a) * 0.09, 0.08, -0.05)), foot + V((math.sin(a) * 0.10, 0.09, -0.13))], [0.022, 0.018, 0.003], dark, 4)
    for i in range(5):   # tail quills
        a = (i - 2) * 0.24
        b.limb([spine[0], spine[0] + V((math.sin(a) * 0.36, -0.42 + abs(a) * 0.12, -0.02 - 0.05 * beat))], [0.045, 0.010], dark, 4)
    return b

ONLY = sys.argv[2].split(",") if len(sys.argv) > 2 else None
for kind, make in (("walker", raider), ("runner", hound), ("brute", troll), ("flyer", carrion), ("boss", lambda p: troll(p, True))):
    if ONLY and kind not in ONLY:
        continue
    for step in range(STEPS):
        save(f"{kind}-{step}", make(step / STEPS))

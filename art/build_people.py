"""Builds the people on the towers, the guns and the floating ice.

    python3 art/build_people.py [out folder]

Each has a few poses, each pose its own small mesh: resting, drawing and letting go. At the
size you see them in the game, switching between three good poses reads better than bones,
and hundreds cost almost nothing. Colors and soft shadow are painted onto the corners.
Measured in meters here, facing +y; the game scales them down.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from figures import SKIN, STEEL, Body, V, oval, save

LOOKS = {
    # A forest ranger in worn wool and leather.
    "ranger": dict(cloak=(0.13, 0.22, 0.075), hood=(0.17, 0.28, 0.095), tunic=(0.36, 0.25, 0.13), arm=(0.46, 0.38, 0.26), glove=(0.13, 0.08, 0.05),
                   leg=(0.15, 0.12, 0.09), boot=(0.075, 0.05, 0.035), bow=(0.33, 0.20, 0.10), belt=(0.08, 0.05, 0.03), long=0.72),
    # A veteran in mail and steel, with a dark red surcoat like the banners.
    "guard": dict(cloak=(0.24, 0.035, 0.028), hood=None, tunic=(0.25, 0.04, 0.035), arm=(0.24, 0.25, 0.27), glove=(0.17, 0.17, 0.18),
                  leg=(0.20, 0.21, 0.23), boot=(0.11, 0.10, 0.10), bow=(0.42, 0.29, 0.15), belt=(0.10, 0.07, 0.04), long=0.86),
}
STRING, SHAFT, FEATHER = (0.72, 0.67, 0.55), (0.42, 0.29, 0.16), (0.62, 0.58, 0.50)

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

# robe, trim, beard
ROBES = {
    "mage": ((0.09, 0.13, 0.27), (0.30, 0.29, 0.31), (0.45, 0.44, 0.42)),
    "novice": ((0.30, 0.24, 0.16), (0.19, 0.15, 0.10), None),
    "pyro": ((0.27, 0.055, 0.025), (0.085, 0.065, 0.06), (0.10, 0.07, 0.05)),
    "cryo": ((0.42, 0.50, 0.57), (0.60, 0.64, 0.67), (0.62, 0.64, 0.66)),
    "stormer": ((0.125, 0.095, 0.24), (0.34, 0.20, 0.09), (0.30, 0.28, 0.27)),
}

def mage(pose, who="mage"):
    b = Body()
    robe, trim, beard = ROBES[who]
    b.loft([oval(0, 0, 0.02, 0.36, 0.38, 12), oval(0, 0, 0.35, 0.29, 0.31, 12), oval(0, 0, 0.8, 0.205, 0.235, 12), oval(0, 0, 1.02, 0.17, 0.2, 12), oval(0, 0, 1.3, 0.175, 0.24, 12), oval(0, 0, 1.46, 0.13, 0.2, 12), oval(0, 0, 1.54, 0.075, 0.09, 12)], robe)
    b.loft([oval(0, 0, 0.98, 0.18, 0.21, 12), oval(0, 0, 1.05, 0.178, 0.212, 12)], (0.22, 0.15, 0.07), cap=(False, False))
    b.loft([oval(0, 0, 0.0, 0.375, 0.395, 12), oval(0, 0, 0.09, 0.355, 0.375, 12)], trim, cap=(False, False))
    head = V((0, 0.04, 1.67))
    b.ball(head, 0.112, SKIN, (0.95, 1, 1.15))
    # A short beard and a cowl; no pointed hat.
    if beard: b.loft([[p + V((0, 0, 0)) for p in oval(0, 0.10, 1.65, 0.085, 0.07, 8)], oval(0, 0.13, 1.55, 0.075, 0.055, 8), oval(0, 0.145, 1.42, 0.02, 0.02, 8)], beard)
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

def gunner(pose):
    """Leather apron, iron cap, soot. Stands behind the gun with a burning match on a pole."""
    b = Body()
    shirt, apron, leg, boot, wood = (0.17, 0.25, 0.33), (0.17, 0.095, 0.05), (0.13, 0.12, 0.13), (0.07, 0.05, 0.04), (0.25, 0.17, 0.10)
    fires = pose == "fire"
    low = 0.1 if fires else 0.0
    for s in (1, -1):
        foot = V((0.17 * s, 0.16 * s if fires else 0.04, 0.06))
        b.limb([(0.09 * s, -0.02, 0.92 - low), (0.15 * s, foot.y * 0.5 + 0.1, 0.5 - low / 2), (foot.x, foot.y, 0.4)], [0.125, 0.1, 0.085], leg)
        b.limb([(foot.x, foot.y, 0.42), (foot.x, foot.y, 0.1)], [0.1, 0.085], boot)
        b.ball((foot.x, foot.y + 0.06, 0.055), 0.125, boot, (0.72, 1.25, 0.5), 7, 4)
    f = 0.14 if fires else 0.03   # leaning in
    b.loft([oval(0, 0, 0.82 - low, 0.23, 0.18), oval(0, 0, 0.98 - low, 0.215, 0.165), oval(0, f * 0.6, 1.24 - low, 0.245, 0.175), oval(0, f, 1.42 - low, 0.25, 0.15), oval(0, f, 1.52 - low, 0.11, 0.09)], shirt)
    b.loft([[V((x, y + f * max(0, z - 0.95), z - low)) for x, y in ((-0.2 * w, 0.12 * d), (-0.1 * w, 0.2 * d), (0.1 * w, 0.2 * d), (0.2 * w, 0.12 * d))] for z, w, d in ((0.5, 1.25, 1.25), (0.95, 1.12, 1.0), (1.36, 0.8, 1.0))], apron, close=False, cap=(False, False))
    b.loft([oval(0, 0, 0.95 - low, 0.232, 0.19), oval(0, 0, 1.02 - low, 0.232, 0.19)], boot, cap=(False, False))
    head = V((0, f + 0.05, 1.67 - low))
    b.limb([(0, f, 1.5 - low), head], [0.07, 0.06], SKIN)
    b.ball(head, 0.12, SKIN, (0.92, 1, 1.12))
    b.loft([oval(0, head.y + 0.09, head.z - 0.04, 0.08, 0.05, 7), oval(0, head.y + 0.10, head.z - 0.15, 0.05, 0.035, 7)], (0.12, 0.07, 0.04))
    b.loft([oval(0, head.y, head.z + 0.03, 0.185, 0.195), oval(0, head.y, head.z + 0.05, 0.13, 0.14), oval(0, head.y, head.z + 0.13, 0.105, 0.115), oval(0, head.y, head.z + 0.18, 0.03, 0.03)], (0.20, 0.19, 0.19))
    right = V((0.30, 0.52, 1.15 - low)) if fires else V((0.36, 0.2, 1.12))
    left = V((-0.17, f + 0.1, 1.70 - low)) if fires else V((-0.30, 0.12, 0.98))   # a hand over one ear
    for s, hand, elbow in ((1, right, V((0.40, 0.18, 1.14 - low))), (-1, left, V((-0.46, f + 0.02, 1.42 - low)) if fires else V((-0.38, -0.04, 1.16)))):
        shoulder = V((0.24 * s, f, 1.43 - low))
        b.limb([shoulder, elbow, elbow.lerp(hand, 0.3)], [0.095, 0.08, 0.082], shirt)
        b.limb([elbow.lerp(hand, 0.25), hand], [0.066, 0.05], SKIN)
        b.ball(hand, 0.062, SKIN, sides=6, rows=4)
    a, c = (V((0.37, 0.02, 1.02)), V((0.16, 1.15, 1.16))) if fires else (V((0.36, 0.2, 0.05)), V((0.36, 0.2, 2.0)))
    b.limb([a, c], [0.022, 0.018], wood, 5)
    b.ball(c, 0.045, (1.6, 0.55, 0.12), sides=6, rows=4)
    return b

def gun(level):
    """An iron bombard, forged from staves and hoops, on an oak carriage. Points along +y."""
    b = Body()
    iron, hoop, oak, rust = (0.105, 0.105, 0.115), (0.20, 0.19, 0.185), (0.27, 0.17, 0.09), (0.24, 0.11, 0.055)
    size, long = [0.145, 0.175, 0.205][level - 1], [0.80, 0.94, 1.02][level - 1]
    up = 0.30
    turn = lambda x, y, z: V((x, y * math.cos(up) - z * math.sin(up), y * math.sin(up) + z * math.cos(up) + 0.40 + size * 0.5))
    def ring(y, r, n=12):
        return [turn(math.cos(t) * r, y, math.sin(t) * r) for t in [i * math.tau / n for i in range(n)]]
    back = -0.42
    front = back + long
    # The powder chamber is narrow, the barrel wide, the mouth flares; then back inside, dark.
    b.loft([ring(back - 0.05, size * 0.3), ring(back, size * 0.8), ring(back + 0.24, size * 0.84), ring(back + 0.29, size * 1.12), ring(front - 0.12, size * 1.02), ring(front - 0.03, size * 1.3), ring(front, size * 1.28), ring(front, size * 0.82)], iron, cap=(True, False))
    b.loft([ring(front, size * 0.82), ring(front - 0.22, size * 0.74)], (0.012, 0.011, 0.01))
    for i in range(3 + level):
        y = back + 0.05 + i * (long - 0.2) / (2 + level)
        r = size * (0.93 if y < back + 0.26 else 1.2)
        b.loft([ring(y - 0.022, r * 0.9), ring(y - 0.018, r), ring(y + 0.018, r), ring(y + 0.022, r * 0.9)], hoop if i % 2 else rust, cap=(False, False))
    b.ball(turn(0, back - 0.08, 0), size * 0.36, iron, sides=7, rows=4)
    # Carriage: two thick cheeks, crossbars, four small wheels.
    w = size * 1.22
    for s in (1, -1):
        side = [(-0.52, 0.10), (0.34, 0.10), (0.40, 0.30), (0.20, 0.46 + size * 0.35), (-0.02, 0.42 + size * 0.25), (-0.30, 0.27), (-0.52, 0.22)]
        b.loft([[V((s * (w + d), y, z)) for y, z in side] for d in (0.0, 0.075)], oak)
        b.limb([(s * w, 0.10, 0.36), (s * (w + 0.12), 0.10, 0.36)], [0.05, 0.05], hoop, 8)
        for y in (-0.36, 0.24):
            b.limb([(s * (w + 0.075), y, 0.11), (s * (w + 0.14), y, 0.11)], [0.115, 0.115], (0.20, 0.125, 0.07), 10)
            b.limb([(s * (w + 0.13), y, 0.11), (s * (w + 0.165), y, 0.11)], [0.035, 0.03], hoop, 6)
    for y in (-0.36, 0.24):
        b.limb([(-w, y, 0.13), (w, y, 0.13)], [0.05, 0.05], oak, 6)
    if level >= 2:   # an iron shield protects the crew
        for s in (1, -1):
            b.loft([[V((s * x, 0.30 + d, z)) for x, z in ((w + 0.08, 0.22), (w + 0.30, 0.20), (w + 0.33, 0.62), (w + 0.24, 0.80), (w + 0.08, 0.72))] for d in (0, 0.03)], (0.17, 0.16, 0.16))
    if level == 3:   # a crown of iron teeth, and a hot vent
        for i in range(7):
            t = i * math.tau / 7 + math.pi / 2
            b.limb([turn(math.cos(t) * size * 1.2, front - 0.05, math.sin(t) * size * 1.2), turn(math.cos(t) * size * 1.75, front + 0.10, math.sin(t) * size * 1.75)], [0.042, 0.005], hoop, 5)
        for i in range(3):
            y = back + 0.36 + i * 0.13
            b.loft([ring(y - 0.012, size * 1.13), ring(y + 0.012, size * 1.12)], (1.5, 0.42, 0.06), cap=(False, False))
    return b

def shard(level):
    """The ice in the claws. Level 1 is a rough lump, level 3 a long clean blade with splinters."""
    b = Body()
    def crystal(at, tall, wide, lean, color, seed):
        n = 6
        rings = []
        for z, r in ((-0.5, 0.05), (-0.22, 0.85), (0.12, 1.0), (0.5, 0.03)):
            rings.append([V(at) + V((math.cos(t) * r * wide * (1 + 0.22 * math.sin(seed + i * 2.3)) + lean[0] * z * tall, math.sin(t) * r * wide * (1 + 0.22 * math.cos(seed + i * 1.7)) + lean[1] * z * tall, z * tall + 0.05 * tall * math.sin(seed * 3 + i * 1.9) * (r > 0.5))) for i, t in enumerate([j * math.tau / n for j in range(n)])])
        b.loft(rings, color)
    deep, pale = (0.10, 0.30, 0.46), (0.28, 0.54, 0.68)
    tall = [0.62, 0.8, 1.05][level - 1]
    crystal((0, 0, 0), tall * 1.15, 0.14 + 0.02 * level, (0.1, 0.05), pale, 1)
    for i in range(1 + level):
        t = i * 2.3 + 0.4
        crystal((math.cos(t) * 0.15, math.sin(t) * 0.15, -tall * 0.17), tall * 0.55, 0.09, (math.cos(t) * 0.5, math.sin(t) * 0.5), deep, i + 3)
    return b

def icicle():
    """What a frost mage throws: a long clean spear of ice, pointing along +y."""
    b = Body()
    rings = [[V((math.cos(t) * r, y, math.sin(t) * r)) for t in [i * math.tau / 6 for i in range(6)]] for y, r in ((-0.30, 0.004), (-0.20, 0.045), (0.02, 0.06), (0.42, 0.003))]
    b.loft(rings, (0.40, 0.62, 0.74))
    for i in range(3):
        t = i * math.tau / 3
        x, z = math.cos(t) * 0.055, math.sin(t) * 0.055
        b.limb([(x, -0.22, z), (x * 1.5, -0.02, z * 1.5)], [0.028, 0.003], (0.26, 0.48, 0.62), 5)
    return b

def rock():
    """A meteor: glowing cracks in black stone."""
    import random
    rng = random.Random(4)
    b = Body()
    rings = []
    for i in range(1, 6):
        a = math.pi * i / 6
        rings.append([V((math.sin(a) * math.cos(t), math.sin(a) * math.sin(t), math.cos(a))) * 0.42 * rng.uniform(0.8, 1.15) for t in [k * math.tau / 8 for k in range(8)]])
    for i, pair in enumerate(zip(rings, rings[1:])):
        b.loft(pair, (1.5, 0.45, 0.08) if i in (1, 3) else (0.07, 0.055, 0.05), cap=(i == 0, i == 3))
    return b

def heart():
    """The crystal you defend: tall, clear, with six clean sides."""
    b = Body()
    rings = []
    for z, r in ((-0.62, 0.02), (-0.28, 0.27), (0.22, 0.31), (0.72, 0.02)):
        rings.append([V((math.cos(t) * r, math.sin(t) * r, z)) for t in [i * math.tau / 6 for i in range(6)]])
    b.loft(rings, (0.30, 0.55, 0.66))
    return b

def arrow(heavy):
    """In cells, not meters. Points along +y, its middle at 0. Heavy: the war arrow that goes through a whole row."""
    b = Body()
    half, thick = (0.36, 0.0135) if heavy else (0.27, 0.0105)
    wood, steel = ((0.13, 0.095, 0.07), (0.50, 0.53, 0.57)) if heavy else ((0.27, 0.185, 0.11), (0.40, 0.41, 0.43))
    b.limb([(0, -half, 0), (0, half * 0.78, 0)], [thick, thick], wood, 5)
    # The head: a narrow bodkin for the heavy one, a flat leaf for the other.
    w, d = (0.017, 0.017) if heavy else (0.030, 0.009)
    at = lambda y, k: [V((w * k, y, 0)), V((0, y, d * k)), V((-w * k, y, 0)), V((0, y, -d * k))]
    b.loft([at(half * 0.72, 0.5), at(half * 0.82, 1.0), at(half * 1.12, 0.02)], steel)
    b.limb([(0, half * 0.62, 0), (0, half * 0.74, 0)], [thick * 1.35, thick * 1.25], (0.16, 0.13, 0.10), 5)
    # Three trimmed feathers, one a different color as archers do, a little ragged.
    for i in range(3):
        t = i * math.tau / 3 + 0.5
        out = V((math.cos(t), 0, math.sin(t)))
        side = V((-out.z, 0, out.x)) * 0.002
        shape = [(-0.94, 0.3), (-0.90, 1.0), (-0.74, 0.88), (-0.66, 0.62), (-0.52, 0.2)]
        color = (0.30, 0.09, 0.06) if i == 0 else (0.36, 0.34, 0.30)
        inner = [V((0, half * y, 0)) + out * thick * 0.8 for y, _ in shape]
        outer = [V((0, half * y, 0)) + out * (thick + 0.032 * k) for y, k in shape]
        for s in (side, -side):
            b.loft([[p + s for p in inner], [p + s for p in outer]], color, close=False, cap=(False, False))
    return b

def splinter():
    """A spike of ice, broken off below. Each side is its own piece, so its edges stay sharp."""
    b = Body()
    foot = [V((math.cos(t) * r, math.sin(t) * r, -0.12)) for t, r in ((0.2, 0.062), (1.5, 0.045), (2.6, 0.066), (4.0, 0.05), (5.2, 0.058))]
    knee = [p * 0.86 + V((0.008, 0, 0.16)) for p in foot]
    tip = V((0.018, -0.012, 0.24))
    for i in range(5):
        j = (i + 1) % 5
        color = ((0.52, 0.70, 0.78), (0.17, 0.36, 0.50), (0.36, 0.57, 0.68), (0.22, 0.42, 0.56), (0.44, 0.64, 0.74))[i]
        b.loft([[foot[i], foot[j]], [knee[i], knee[j]], [tip, tip]], color, close=False, cap=(False, False))
    return b

def main():
    for kind in LOOKS:
        for pose in ("rest", "draw", "loose"):
            save(f"{kind}-{pose}", archer(kind, pose))
    for pose, who in [(p, w) for p in ("rest", "cast") for w in ROBES]:
        body, tip = mage(pose, who)
        save(f"{who}-{pose}", body)
        print("staff tip", pose, [round(c, 3) for c in (tip.x, tip.z, tip.y)])
    for pose in ("rest", "fire"):
        save(f"gunner-{pose}", gunner(pose))
    for level in (1, 2, 3):
        save(f"gun{level}", gun(level))
    save("shard", shard(2))
    save("icicle", icicle())
    save("rock", rock())
    save("splinter", splinter())
    save("heart", heart())
    save("arrow", arrow(False))
    save("bodkin", arrow(True))

main()

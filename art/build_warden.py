"""Builds the Warden: a grey-bearded knight in mail with a two-handed sword, sworn to the crystal.

    python3 art/build_warden.py [out folder]

Poses, each its own small mesh, facing +y, in meters: at his post, four steps of a run, sword raised,
struck, and on one knee after a fall. Our own design.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from figures import SKIN, STEEL, Body, V, bend, oval, save

MAIL, PLATE, CLOTH, TRIM = (0.17, 0.18, 0.20), (0.46, 0.48, 0.52), (0.055, 0.12, 0.25), (0.45, 0.40, 0.28)
CLOAK, LEATHER, BEARD, LIGHT = (0.05, 0.095, 0.19), (0.10, 0.07, 0.045), (0.44, 0.43, 0.41), (1.05, 1.9, 2.4)

def warden(feet, hips, lean, turn, hands, sword, flow, bow=0.0):
    """feet: two ankles; hips: height; lean: forward; hands: (right, left); sword: the way it points; flow: how far the cloak trails"""
    b = Body()
    spin = lambda p: V((p[0] * math.cos(turn) - p[1] * math.sin(turn), p[0] * math.sin(turn) + p[1] * math.cos(turn), p[2]))
    # Legs in plate.
    for s, ankle in zip((1, -1), feet):
        ankle, top = V(ankle), V((0.12 * s, 0, hips))
        knee = bend(top, ankle, 0.45, 0.45, (0.12 * s, 1, 0))
        b.limb([top, knee], [0.125, 0.1], MAIL)
        b.limb([knee, ankle], [0.098, 0.082], PLATE)
        b.ball(knee + V((0, 0.045, 0)), 0.095, PLATE, (0.9, 0.8, 0.9), 7, 4)
        b.ball(ankle + V((0, 0.08, -0.05)), 0.12, PLATE, (0.72, 1.4, 0.5), 7, 4)
    up = lambda h, k=1.0: V((0, lean * h * k, hips + h))
    ring = lambda h, rx, ry: [spin(p - up(h)) + up(h) for p in [q + up(h) for q in oval(0, 0, 0, rx, ry, 12)]]
    # Mail skirt, a long surcoat split in front, belt, breastplate.
    b.loft([[p + V((0, -0.02, -0.40)) for p in oval(0, 0, hips, 0.29, 0.27, 12)], ring(-0.1, 0.22, 0.20), ring(0.06, 0.19, 0.16)], MAIL)
    for y, d in ((0.0, 1), (0.0, -1)):
        b.loft([[V((x, d * (0.19 + 0.05 * k) + lean * 0.05 + 0.02 * math.sin(x * 20 + k), hips + 0.03 - 0.17 * k)) for x in (-0.15, -0.05, 0.05, 0.15)] for k in range(4)], CLOTH, close=False, cap=(False, False))
    b.loft([ring(0.04, 0.195, 0.165), ring(0.11, 0.195, 0.165)], LEATHER, cap=(False, False))
    b.loft([ring(0.08, 0.185, 0.155), ring(0.26, 0.205, 0.17), ring(0.44, 0.235, 0.175), ring(0.55, 0.17, 0.14), ring(0.61, 0.09, 0.09)], CLOTH)
    chest = up(0.36)
    b.loft([[chest + spin((x * w, 0.16 + 0.025 * (1 - abs(x) * 4), z)) for x in (-0.13, -0.05, 0.05, 0.13)] for z, w in ((-0.14, 0.8), (0.0, 1.15), (0.13, 1.2))], PLATE, close=False, cap=(False, False))
    # The crystal of his oath on the breast.
    b.loft([[chest + spin((math.cos(t) * r, 0.20, math.sin(t) * r * 1.6)) for t in [i * math.tau / 4 for i in range(4)]] for r in (0.045, 0.002)], LIGHT)
    head = up(0.75, 1.0 + bow) + V((0, 0.03 + bow * 0.1, -bow * 0.12))
    b.limb([up(0.58), head], [0.075, 0.065], MAIL)
    b.ball(head, 0.115, SKIN, (0.92, 1, 1.12))
    look = lambda x, y, z: head + V((x, y * math.cos(bow * 1.2) + z * math.sin(bow * 1.2) * 0.8, z * math.cos(bow * 1.2) - y * math.sin(bow * 1.2)))
    b.loft([[look(math.cos(t) * r, 0.07 + math.sin(t) * r * 0.7, z) for t in [i * math.tau / 8 for i in range(8)]] for z, r in ((-0.03, 0.095), (-0.12, 0.08), (-0.24, 0.02))], BEARD)
    # An open helm with a nose guard and a low crest.
    b.loft([[look(math.cos(t) * r, math.sin(t) * r * 1.08 - 0.01, z) for t in [i * math.tau / 10 for i in range(10)]] for z, r in ((0.02, 0.148), (0.05, 0.135), (0.12, 0.125), (0.20, 0.08), (0.24, 0.012))], PLATE)
    b.loft([[look(math.cos(t) * r, math.sin(t) * r * 1.08 - 0.02, z) for t in [math.pi * (1.0 + i / 6) for i in range(7)]] for z, r in ((0.05, 0.142), (-0.08, 0.15), (-0.17, 0.17))], MAIL, close=False, cap=(False, False))
    b.limb([look(0, 0.142, 0.07), look(0, 0.152, -0.04)], [0.02, 0.016], PLATE, 4)
    b.limb([look(0, 0.12, 0.13), look(0, 0.02, 0.265), look(0, -0.12, 0.17)], [0.014, 0.022, 0.014], TRIM, 4)
    # Shoulders, arms.
    grip = (V(hands[0]) + V(hands[1])) / 2
    for s, hand in zip((1, -1), hands):
        hand = V(hand)
        shoulder = up(0.50) + spin((0.235 * s, 0, 0))
        elbow = bend(shoulder, hand, 0.31, 0.31, (0.9 * s, -0.5, -0.6))
        b.limb([shoulder, elbow], [0.095, 0.075], MAIL)
        b.limb([elbow, hand], [0.082, 0.062], PLATE)
        b.ball(hand, 0.066, LEATHER, sides=6, rows=4)
        for k, r in ((0.0, 0.145), (0.05, 0.12)):
            b.ball(shoulder + spin((0.035 * s, 0, 0.045 + k)), r, PLATE, (1, 1.05, 0.62), 8, 4)
    # Cloak, thrown back over both shoulders.
    rows = []
    for i, (h, r) in enumerate(((0.56, 0.16), (0.42, 0.27), (0.15, 0.32), (-0.2, 0.37), (-0.55, 0.43), (-0.80 if hips > 0.7 else -0.42, 0.47))):
        back = flow * (i / 5) ** 1.4
        rows.append([up(h, 0.9 if h > 0 else 0) + spin((math.sin(a) * r, -math.cos(a) * r * 0.72 - back, 0.03 * math.sin(a * 6 + i) * (i / 5) + back * 0.35)) for a in [-1.35 + 2.7 * j / 10 for j in range(11)]])
    b.loft(rows, CLOAK, close=False, cap=(False, False))
    # The sword: as long as he can swing, and a little broader than real so you can see it.
    way = V(sword).normalized()
    side = way.cross(V((0, 0, 1)) if abs(way.z) < 0.9 else V((0, 1, 0))).normalized()
    thin = way.cross(side)
    b.limb([grip - way * 0.17, grip + way * 0.13], [0.022, 0.024], LEATHER, 6)
    b.ball(grip - way * 0.2, 0.04, TRIM, sides=6, rows=4)
    guard = grip + way * 0.15
    b.limb([guard - side * 0.19 + way * 0.02, guard, guard + side * 0.19 + way * 0.02], [0.018, 0.028, 0.018], TRIM, 5)
    edge = lambda d, w, k: [grip + way * d + side * w, grip + way * d + thin * k, grip + way * d - side * w, grip + way * d - thin * k]
    b.loft([edge(0.16, 0.050, 0.014), edge(0.70, 0.046, 0.013), edge(1.16, 0.034, 0.010), edge(1.32, 0.002, 0.002)], (0.62, 0.66, 0.72))
    for k in (0.0145, -0.0145):   # a line of light along the blade
        b.loft([[grip + way * d + side * w + thin * k for w in (-0.011, 0.011)] for d in (0.2, 0.98)], LIGHT, close=False, cap=(False, False))
    return b

def run(p):
    feet = []
    for q in (p, p + 0.5):
        q %= 1
        y, z = (0.75 * (0.5 - q / 0.5), 0.0) if q < 0.5 else (0.75 * (-0.5 + (q - 0.5) / 0.5), math.sin((q - 0.5) * math.tau) * 0.24)
        feet.append(y)
        feet.append(z)
    bob = 0.03 * math.cos(p * 2 * math.tau)
    return dict(feet=((0.13, feet[0], 0.11 + feet[1]), (-0.13, feet[2], 0.11 + feet[3])), hips=0.90 + bob, lean=0.32, turn=0.12 * math.sin(p * math.tau),
                hands=((0.24, 0.34, 1.02 + bob), (0.10, 0.44, 1.10 + bob)), sword=(0.75, -0.45, 0.62), flow=0.34)

POSES = {
    "rest": dict(feet=((0.17, 0.06, 0.11), (-0.17, -0.06, 0.11)), hips=0.97, lean=0.0, turn=0.0, hands=((0.045, 0.40, 1.30), (-0.04, 0.40, 1.20)), sword=(0, 0.10, -1), flow=0.05),
    **{f"run{i}": run(i / 4) for i in range(4)},
    "raise": dict(feet=((0.20, -0.30, 0.11), (-0.16, 0.30, 0.11)), hips=0.92, lean=-0.10, turn=-0.45, hands=((0.24, 0.02, 1.80), (0.13, 0.12, 1.84)), sword=(0.45, -0.75, 0.75), flow=0.10),
    "strike": dict(feet=((0.20, -0.42, 0.11), (-0.16, 0.44, 0.11)), hips=0.82, lean=0.42, turn=0.45, hands=((-0.02, 0.66, 0.98), (-0.12, 0.60, 0.92)), sword=(-0.35, 0.86, -0.32), flow=0.30),
    "fallen": dict(feet=((0.18, 0.30, 0.11), (-0.16, -0.42, 0.10)), hips=0.52, lean=0.28, turn=0.0, hands=((0.10, 0.50, 0.92), (0.03, 0.52, 0.98)), sword=(0, 0.04, -1), flow=0.06, bow=0.55),
}
for name, pose in POSES.items():
    save(f"warden-{name}", warden(**pose))

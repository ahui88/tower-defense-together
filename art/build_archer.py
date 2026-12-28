"""Makes the archer's still meshes and picture.

    python3 art/build_archer.py [out folder]

The figures in art/archer/ have a skeleton with three poses: rest, draw and loose. Open them in
Blender to change them. original.glb is the detailed figure from Tripo. Measured in meters, facing +x, aiming at +y.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from baking import FLAT, HERE, bake, picture, skin
from surfaces import colors, relief, shape

known = shape(f"{HERE}/archer/original.glb")
isSkin = lambda r, g, b, place: (r > 0.62) & (r > g * 1.18) & (g > b) & (b > r * 0.45) & ((place[..., 2] > 1.35) | (abs(place[..., 1]) > 0.45))
picture(colors(known, skin(f"{HERE}/archer/archer.glb"), isSkin), "archer")
picture(relief(known, f"{HERE}/archer/archer-longcape.glb"), "archer-n", below=FLAT)
for name in ("archer", "archer-longcape"):
    bake(f"{HERE}/archer/{name}.glb", name, ("rest", "draw", "loose"))
